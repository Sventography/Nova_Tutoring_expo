"""Production-copy harness for 20261209120000_production_wallet.sql (+ bank + down script).

Runs against a LOCAL database "novacopy" rebuilt from a read-only pull of
production (fetch.py -> build_copy.py -> load_copy.sh). Never touches a hosted
database. Usage (from the repo root):
  NOVA_COPY_DIR=/secure/dir PGHOST=/tmp PGPORT=55439 python3 scripts/prod-copy/test_prod_copy.py
Needs psycopg 3 and a local PostgreSQL 17 server (trust auth for user postgres).
"""
import json, os, subprocess, uuid, sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import psycopg
from psycopg.types.json import Jsonb
ROOT=Path(__file__).resolve().parents[2]
OPT=dict(host=os.environ.get('PGHOST','/tmp'),port=int(os.environ.get('PGPORT','55439')),user='postgres',dbname='novacopy')
MIG=str(ROOT/'supabase/migrations/20261209120000_production_wallet.sql')
BANK=str(ROOT/'supabase/migrations/20261209120100_verified_quiz_bank.sql')
DOWN=str(ROOT/'supabase/rollback/20261209120000_production_wallet_down.sql')
results=[]
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS ' if cond else 'FAIL ')+name+(' :: '+str(detail) if detail else ''))
def apply(path):
    r=subprocess.run(['psql','-h',OPT['host'],'-p',str(OPT['port']),'-U','postgres','-d','novacopy','-v','ON_ERROR_STOP=1','-q','-f',path],capture_output=True,text=True)
    return r.returncode, r.stderr
def as_user(db, uid, role='authenticated'):
    db.execute("select set_config('request.jwt.claims',%s,true)", (json.dumps({'sub':str(uid),'role':role}),))
    db.execute(f"set local role {role}")
def try_sql(uid, sql, args=(), role='authenticated'):
    with psycopg.connect(**OPT) as db:
        try:
            with db.transaction():
                as_user(db, uid, role)
                cur=db.execute(sql, args)
                res=cur.rowcount, (cur.fetchall() if cur.description else None)
                raise RuntimeError(('ROLLBACK', res))
        except RuntimeError as e:
            return 'ok', e.args[0][1]
        except psycopg.Error as e:
            return 'err', (e.sqlstate, str(e).splitlines()[0])
def svc(db, sql, args=()):
    return db.execute(sql, args).fetchone()[0]

subprocess.run([str(ROOT/'scripts/prod-copy/load_copy.sh')],check=True,capture_output=True)
with psycopg.connect(**OPT, autocommit=True) as db:
    db.execute("create table if not exists public.username_change_history(user_id uuid, old_username text, new_username text, changed_at timestamptz)")
    users=[r[0] for r in db.execute("select id from profiles order by coins desc").fetchall()]
    rich=users[0]; poor=db.execute("select id from profiles order by coins asc limit 1").fetchone()[0]
    pairs_before=set(db.execute("select distinct user_id,item_id from purchases").fetchall())
    coins_before=dict(db.execute("select id,coins from profiles").fetchall())
    # Stripe-plus-coins duplicate: the later Stripe row must be the one kept.
    sp=db.execute("select user_id,item_id from purchases group by 1,2 having count(*)>1 order by 1,2 limit 1").fetchone()
    stripe_id=db.execute("insert into purchases(user_id,item_id,source,stripe_session_id,created_at) values (%s,%s,'stripe','cs_test_fixture',now()) returning id",sp).fetchone()[0]
    tx_before=db.execute("select count(*) from transactions").fetchone()[0]
    write_policies_before=db.execute("select count(*) from pg_policies where schemaname='public' and tablename in ('purchases','transactions') and cmd<>'SELECT'").fetchone()[0]
    acl_before=db.execute("select c.relname, c.relacl::text, (select coalesce(string_agg(a.attname||'='||a.attacl::text, ';' order by a.attname),'') from pg_attribute a where a.attrelid=c.oid and a.attacl is not null) from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('purchases','transactions','profiles') order by 1").fetchall()
    policies_before=db.execute("select schemaname,tablename,policyname,permissive,roles::text,cmd,qual,with_check from pg_policies where schemaname='public' order by 1,2,3").fetchall()
    rows_before=db.execute("select count(*) from purchases").fetchone()[0]

# BEFORE: copy reproduces prod's hole
s,_=try_sql(rich,"update profiles set coins=coins+1000000 where id=auth.uid()")
ok('before: authenticated CAN edit own coins on the copy (reproduces prod)', s=='ok')
s,_=try_sql(rich,"insert into purchases(user_id,item_id,source) values (auth.uid(),'theme:free','coins')")
ok('before: authenticated CAN insert own purchases on the copy', s=='ok')

for i in (1,2):
    rc,err=apply(MIG); ok(f'apply wallet migration run {i}', rc==0, err.strip().splitlines()[-1] if rc else '')
    rc,err=apply(BANK); ok(f'apply quiz bank run {i}', rc==0, err.strip()[-300:] if rc else '')

with psycopg.connect(**OPT, autocommit=True) as db:
    n=db.execute("select count(*) from purchases").fetchone()[0]
    ok('purchases deduped to one row per pair', n==len(pairs_before), n)
    ok('entitlement set unchanged by dedupe', set(db.execute("select user_id,item_id from purchases").fetchall())==pairs_before)
    b=db.execute("select count(*) from backup_20261209.purchases_dedupe_removed").fetchone()[0]
    ok('every removed row backed up', b==rows_before-len(pairs_before), (b, rows_before))
    kept_wrong=db.execute("""select count(*) from purchases p where exists(select 1 from backup_20261209.purchases_dedupe_removed r
       where r.user_id=p.user_id and r.item_id=p.item_id and ((r.source='stripe')::int,-extract(epoch from r.created_at))>((p.source='stripe')::int,-extract(epoch from p.created_at)))""").fetchone()[0]
    ok('kept row per pair: Stripe first, then earliest', kept_wrong==0, kept_wrong)
    ok('Stripe+coins dupe keeps the Stripe row', db.execute("select id from purchases where user_id=%s and item_id=%s",sp).fetchone()[0]==stripe_id)
    ok('client write policies on purchases/transactions dropped', db.execute("select count(*) from pg_policies where schemaname='public' and tablename in ('purchases','transactions') and cmd<>'SELECT'").fetchone()[0]==0)
    ok('dropped policies recorded for the down script', db.execute("select count(*) from backup_20261209.wallet_dropped_policies").fetchone()[0]==write_policies_before, write_policies_before)
    ok('island trigger intentionally NOT attached (105-107 still write island_xp on prod)', db.execute("select count(*) from pg_trigger where tgname='nova_protect_quiz_island_xp'").fetchone()[0]==0)
    ok('unique index purchases_user_item_uidx present', db.execute("select indisunique from pg_index where indexrelid='public.purchases_user_item_uidx'::regclass").fetchone()[0])
    ok('balances unchanged by migration', dict(db.execute("select id,coins from profiles").fetchall())==coins_before)
    ok('legacy transactions untouched', db.execute("select count(*) from transactions").fetchone()[0]==tx_before)
    for f in ['nova_wallet_record(uuid,text,text,bigint)','nova_wallet_buy(uuid,text,bigint)','nova_wallet_offer(uuid)','nova_begin_verified_quiz(uuid,text,uuid)','nova_quiz_current(uuid,uuid)','nova_claim_quiz_reward(uuid,uuid,uuid,integer)','nova_daily_quests(uuid,text)','nova_night_studio_reward(uuid,text)']:
        anon=db.execute("select has_function_privilege('anon',%s,'execute') or has_function_privilege('authenticated',%s,'execute')",(f,f)).fetchone()[0]
        srv=db.execute("select has_function_privilege('service_role',%s,'execute')",(f,)).fetchone()[0]
        ok(f'{f}: service_role only', srv and not anon)
    ok('nova_claim_daily_login(): authenticated execute', db.execute("select has_function_privilege('authenticated','nova_claim_daily_login()','execute') and not has_function_privilege('anon','nova_claim_daily_login()','execute')").fetchone()[0])
    ok('hotfix grant: authenticated can execute profile helpers', db.execute("select has_function_privilege('authenticated','profile_username_is_placeholder(text)','execute') and has_function_privilege('authenticated','profile_avatar_url_is_durable(text)','execute')").fetchone()[0])

# Coin lockdown
s,d=try_sql(rich,"update profiles set coins=coins+1000000 where id=auth.uid()"); ok('after: authenticated cannot change own coins', s=='err' and d[0]=='42501', d)
s,d=try_sql(rich,"update profiles set coins=0 where id=auth.uid()"); ok('after: authenticated cannot zero own coins', s=='err', d)
s,d=try_sql(rich,"update profiles set purchases=purchases||'{\"theme:free\":true}' where id=auth.uid()"); ok('after: authenticated cannot edit profiles.purchases map', s=='err', d)
s,d=try_sql(rich,"update profiles set island_xp=island_xp+5 where id=auth.uid()"); ok('after: legacy client island_xp save still works (no island trigger yet)', s=='ok', d)
s,d=try_sql(rich,"update profiles set avatar_url='https://example.com/a.png', ask_personality='playful' where id=auth.uid() returning avatar_url, ask_personality"); ok('after: authenticated CAN update photo + personality', s=='ok' and d[1]==[('https://example.com/a.png','playful')], d)
s,d=try_sql(rich,"update profiles set avatar_key='k1', contact_email='x@example.com', equipped_companion_id='companion:nova-bunny', coins=coins, purchases=purchases where id=auth.uid()"); ok('after: update with unchanged coins/purchases in payload still OK', s=='ok' and d[0]==1, d)
s,d=try_sql(rich,"select public.change_username('Nova_T1')"); ok('after: authenticated CAN change username via change_username RPC', s=='ok', d)
s,d=try_sql(rich,"update profiles set username='Nova_T2' where id=auth.uid()"); ok('after: direct username UPDATE still blocked by pre-existing guard (unchanged behavior)', s=='err' and 'USERNAME_CHANGE_REQUIRES_RPC' in d[1], d)
s,d=try_sql(poor,"insert into purchases(user_id,item_id,source) values (auth.uid(),'theme:free','coins')"); ok('after: authenticated cannot insert purchases', s=='err' and d[0]=='42501', d)
s,d=try_sql(rich,"delete from purchases where user_id=auth.uid()"); ok('after: authenticated cannot delete purchases', s=='err', d)
s,d=try_sql(rich,"insert into transactions(user_id,amount,kind) values (auth.uid(),100,'add_coins')"); ok('after: authenticated cannot insert transactions', s=='err', d)
s,d=try_sql(rich,"select count(*) from purchases"); ok('after: authenticated can still read own purchases', s=='ok' and d[1][0][0]>0, d)
s,d=try_sql(rich,"select coins from profiles where id=auth.uid()"); ok('after: authenticated can still read own coins', s=='ok')
s,d=try_sql(rich,"select public.nova_wallet_buy(auth.uid(),'theme:neon',100000)"); ok('after: authenticated cannot call nova_wallet_buy directly', s=='err' and d[0]=='42501', d)
newid=uuid.uuid4()
with psycopg.connect(**OPT, autocommit=True) as db:
    db.execute("insert into auth.users(id,raw_app_meta_data) values (%s,'{\"nova_registration_eligible\":true}')",(newid,))
s,d=try_sql(newid,"insert into profiles(id,username,ask_personality,updated_at) values (auth.uid(),'newkid1','encouraging',now())"); ok('after: new-account profile seed insert (2.0 client shape) still OK', s=='ok', d)
s,d=try_sql(newid,"insert into profiles(id,username,coins) values (auth.uid(),'newkid2',99999)"); ok('after: profile insert with coins blocked', s=='err', d)

def race(n, sql, args):
    bar=Barrier(n)
    def w(_):
        with psycopg.connect(**OPT, autocommit=True) as c:
            c.execute("set role service_role"); bar.wait(10)
            return c.execute(sql,args).fetchone()[0]
    with ThreadPoolExecutor(n) as ex: return list(ex.map(w, range(n)))

with psycopg.connect(**OPT, autocommit=True) as db:
    db.execute("set role service_role")
    # pick a user and give a clean balance via service role (allowed)
    u=db.execute("select id from profiles where id<>%s order by coins asc limit 1",(rich,)).fetchone()[0]
    db.execute("update profiles set coins=20000 where id=%s",(u,))
    ok('service_role CAN set coins (trusted path)', svc(db,"select coins from profiles where id=%s",(u,))==20000)
    offer=svc(db,"select public.nova_wallet_offer(%s)",(u,)); ok('nova_wallet_offer runs', offer['status'] in ('offer','none'), offer)
    if offer['status']=='offer':
        item=offer['itemId']; price=offer['discountedCoinPrice']
        r=svc(db,"select public.nova_wallet_buy(%s,%s,%s)",(u,item,price-1)); ok('buy below price -> price_changed', r['status']=='price_changed', r)
        rs=race(6,"select public.nova_wallet_buy(%s,%s,%s)",(u,item,price))
        ok('6 concurrent buys -> 1 applied + 5 owned', sorted(x['status'] for x in rs)==['applied']+['owned']*5, [x['status'] for x in rs])
        ok('balance debited exactly once', svc(db,"select coins from profiles where id=%s",(u,))==20000-price)
        ok('one purchases row + one ledger row', db.execute("select (select count(*) from purchases where user_id=%s and item_id=%s),(select count(*) from transactions where user_id=%s and event_key=%s)",(u,item,u,f'coin_shop:{u}:{item}')).fetchone()==(1,1))
    r=svc(db,"select public.nova_wallet_buy(%s,'theme:neon',100000)",(rich,)); ok('buy already-owned legacy item (alias match) -> owned, no charge', r['status']=='owned', r)
    r=svc(db,"select public.nova_wallet_buy(%s,'theme:does-not-exist',100000)",(u,)); ok('buy unknown item -> unavailable', r['status']=='unavailable', r)
    db.execute("update profiles set coins=10 where id=%s",(u,))
    r=svc(db,"select public.nova_wallet_buy(%s,'theme:mint',100000)",(u,)); ok('buy with too few coins -> insufficient', r['status']=='insufficient' and r['balance']==10, r)
    # Out-of-range legacy Island values must be repaired, not raise.
    db.execute("update profiles set coins=1000, island_xp=-5, island_level=0 where id=%s",(u,))
    # quiz
    topic=svc(db,"select topic_id from nova_verified_quiz_bank where enabled group by 1 having count(*)>=20 order by 1 limit 1")
    r=svc(db,"select public.nova_begin_verified_quiz(%s,%s,%s)",(u,topic,uuid.uuid4())); ok('nova_begin_verified_quiz -> question', r['status']=='question' and r['total']==20 and 'correct_index' not in r, {k:r.get(k) for k in ('status','step','total')})
    att=r['attempt_id']
    cur=svc(db,"select public.nova_quiz_current(%s,%s)",(u,att)); ok('nova_quiz_current -> same question + island_quiz_xp', cur['status']=='question' and cur['question_id']==r['question_id'] and 'island_quiz_xp' in cur)
    r2=svc(db,"select public.nova_begin_verified_quiz(%s,%s,%s)",(u,topic,uuid.uuid4())); ok('second begin while active -> active_attempt', r2['status']=='active_attempt')
    other=svc(db,"select public.nova_quiz_current(%s,%s)",(rich,att)); ok("other user can't read attempt", other['status']=='unavailable')
    total=0
    for step in range(1,21):
        ci=svc(db,"select correct_index from nova_verified_quiz_questions where id=%s",(r['question_id'],))
        args=(u,att,r['question_id'],ci)
        if step==20:
            ans=race(6,"select public.nova_claim_quiz_reward(%s,%s,%s,%s)",args)
            ok('final answer raced x6 -> 1 answered + 5 duplicate', sorted(a['status'] for a in ans)==['answered']+['duplicate']*5)
            a=[x for x in ans if x['status']=='answered'][0]
        else:
            a=svc(db,"select public.nova_claim_quiz_reward(%s,%s,%s,%s)",args)
        total+=a['coins_awarded']+a.get('perfect_bonus',0); r=a['next']
    ok('perfect quiz: 20x5 + 50 bonus = 150 coins', total==150 and svc(db,"select coins from profiles where id=%s",(u,))==1150, total)
    ok('quiz complete with island_quiz_xp=90', r['status']=='complete' and r.get('island_quiz_xp')==90, r)
    ru=svc(db,"select public.nova_begin_verified_quiz(%s,'no-such-topic',%s)",(u,uuid.uuid4())); ok('unknown topic -> unavailable', ru['status']=='unavailable')
    ok('out-of-range Island (level 0, xp -5) normalised, then +90 XP', db.execute("select island_level,island_xp from profiles where id=%s",(u,)).fetchone()==(1,90))
    db.execute("update profiles set island_xp=100000, island_level=1 where id=%s",(u,))
    r3=svc(db,"select public.nova_begin_verified_quiz(%s,%s,%s)",(u,topic,uuid.uuid4()))
    if r3['status']=='question':
        ci=svc(db,"select correct_index from nova_verified_quiz_questions where id=%s",(r3['question_id'],))
        a3=svc(db,"select public.nova_claim_quiz_reward(%s,%s,%s,%s)",(u,r3['attempt_id'],r3['question_id'],ci))
        lv,xp=db.execute("select island_level,island_xp from profiles where id=%s",(u,)).fetchone()
        ok('saved xp far above threshold: multi-level-up loop, no raise', a3['status']=='answered' and lv>2 and 0<=xp<150+(lv-1)*50, (lv,xp))
    else:
        ok('third quiz attempt available for island loop test', False, r3)
    led=db.execute("select count(*),sum(amount) from transactions where user_id=%s and kind='verified_quiz'",(u,)).fetchone(); ok('quiz ledger rows', led==(21,150), led)
    # daily quests
    q=svc(db,"select public.nova_daily_quests(%s,null)",(u,)); ok('nova_daily_quests list', q['status']=='status' and len(q['quests'])==3, [ (x['id'],x['progress'],x['target']) for x in q['quests']])
    done=[x for x in q['quests'] if x['progress']>=x['target']]
    if done:
        c=svc(db,"select public.nova_daily_quests(%s,%s)",(u,done[0]['id'])); ok('claim completed quest -> applied', c['status']=='applied' and c['coins_awarded']==done[0]['rewardCoins'], c['status'])
        c=svc(db,"select public.nova_daily_quests(%s,%s)",(u,done[0]['id'])); ok('re-claim -> duplicate', c['status']=='duplicate')
    notdone=[x for x in q['quests'] if x['progress']<x['target']]
    if notdone:
        c=svc(db,"select public.nova_daily_quests(%s,%s)",(u,notdone[0]['id'])); ok('claim unfinished quest -> incomplete', c['status']=='incomplete')
    # night studio
    r=svc(db,"select public.nova_night_studio_reward(%s,'photo-1')",(u,)); ok('night studio without note -> note_pending', r['status']=='note_pending')
    db.execute("reset role")
    db.execute("insert into journal_notes(user_id,id,title) values (%s,'night-studio-photo-1','Portrait')",(u,))
    bal=None
    rs=race(6,"select public.nova_night_studio_reward(%s,'photo-1')",(u,))
    ok('night studio raced x6 -> 1 applied (+8) + 5 duplicate', sorted(x['status'] for x in rs)==['applied']+['duplicate']*5, [x['status'] for x in rs])
    db.execute("set role service_role")
    # existing secdef/invoker writers still work under the new trigger + unique index
    db.execute("update profiles set coins=1000 where id=%s",(u,))
    r=svc(db,"select public.nova_buy_companion_cosmetic(%s,'cosmetic:aurora-burst')",(u,)); ok('existing nova_buy_companion_cosmetic still works', r['status']=='applied', r)
    r=svc(db,"select public.nova_buy_companion_cosmetic(%s,'cosmetic:aurora-burst')",(u,)); ok('existing cosmetic re-buy -> owned', r['status']=='owned', r)
s,d=try_sql(u,"select public.nova_claim_daily_login()"); 
with psycopg.connect(**OPT, autocommit=True) as db:
    db.execute("select set_config('request.jwt.claims',%s,false)",(json.dumps({'sub':str(u),'role':'authenticated'}),)); db.execute("set role authenticated")
    a=svc(db,"select public.nova_claim_daily_login()"); b=svc(db,"select public.nova_claim_daily_login()")
    ok('daily login: first awarded 5, second not', a['awarded'] and a['coins_awarded']==5 and not b['awarded'], (a,b))


# Island level-up: closed form vs reference (binary search on exact integers, plus the old loop for small values)
def ref_level(level, xp):
    cost=lambda k: 25*k*k+(50*level+75)*k
    lo,hi=0,1
    while cost(hi)<=xp: hi*=2
    while lo<hi:
        mid=(lo+hi+1)//2
        if cost(mid)<=xp: lo=mid
        else: hi=mid-1
    return min(level+lo,2147483647), xp-cost(lo)
def old_loop(level, xp):
    t=150+(level-1)*50
    while xp>=t: xp-=t; level+=1; t=150+(level-1)*50
    return level, xp
import random
random.seed(20261209)
cases=[]
for lv in (1,2,3,10,1000,10**6,2**31-2,2**31-1):
    base=50*lv+75
    for k in (0,1,2,5,1000):
        c=25*k*k+base*k
        for d in (-2,-1,0,1): 
            if c+d>=0: cases.append((lv,c+d))
BIG=2**63-1
cases+=[(1,BIG-60),(1,BIG-1),(5,BIG-60),(2**31-1,BIG-60),(2**31-2,BIG-60),(1000,10**18),(1,0),(1,149),(1,150)]
cases+=[(random.randint(1,5000),random.randint(0,10**7)) for _ in range(40)]
cases+=[(random.randint(1,2**31-1),random.randint(0,BIG-60)) for _ in range(20)]
with psycopg.connect(**OPT, autocommit=True) as db:
    iu=db.execute("select id from profiles order by id desc limit 1").fetchone()[0]
    topic2=db.execute("select topic_id from nova_verified_quiz_bank group by 1 having count(*)>=20 order by 1 limit 1").fetchone()[0]
    mism=[]; checked=0; i=0; loops=0
    while i<len(cases):
        db.execute("reset role"); db.execute("update nova_verified_quiz_attempts set status='expired' where user_id=%s and status='active'",(iu,))
        db.execute("delete from nova_verified_quiz_attempts where user_id=%s",(iu,))
        db.execute("set role service_role")
        r=svc(db,"select public.nova_begin_verified_quiz(%s,%s,%s)",(iu,topic2,uuid.uuid4()))
        for step in range(1,21):
            if i>=len(cases) or r.get('status')!='question': break
            lv,xp=cases[i]; i+=1; earned=2 if step<20 else 52
            db.execute("reset role"); db.execute("update profiles set island_level=%s, island_xp=%s where id=%s",(lv,xp,iu)); db.execute("set role service_role")
            ci=svc(db,"select correct_index from nova_verified_quiz_questions where id=%s",(r['question_id'],))
            a=svc(db,"select public.nova_claim_quiz_reward(%s,%s,%s,%s)",(iu,r['attempt_id'],r['question_id'],ci))
            got=db.execute("select island_level,island_xp from profiles where id=%s",(iu,)).fetchone()
            exp=ref_level(lv,xp+earned); checked+=1
            if xp+earned<10**7 and lv<5000:
                loops+=1
                if old_loop(lv,xp+earned)!=exp: mism.append(('loop-vs-ref',lv,xp,earned))
            if tuple(got)!=exp or not (0<=got[1]) : mism.append((lv,xp,earned,got,exp))
            r=a['next']
    ok(f'island closed form == reference on {checked} cases ({loops} also checked against the old loop), incl. xp near bigint max and level near int max', not mism and checked==len(cases), mism[:3])

# idempotency after activity
with psycopg.connect(**OPT, autocommit=True) as db:
    snap=lambda: db.execute("select (select json_agg(x order by id) from (select id,coins,island_xp,island_level from profiles) x)::text,(select count(*) from purchases),(select count(*) from transactions),(select count(*) from backup_20261209.purchases_dedupe_removed),(select count(*) from nova_wallet_catalog),(select count(*) from nova_verified_quiz_bank)").fetchone()
    s1=snap()
rc,err=apply(MIG); rc2,_=apply(BANK)
with psycopg.connect(**OPT, autocommit=True) as db:
    s2=db.execute("select (select json_agg(x order by id) from (select id,coins,island_xp,island_level from profiles) x)::text,(select count(*) from purchases),(select count(*) from transactions),(select count(*) from backup_20261209.purchases_dedupe_removed),(select count(*) from nova_wallet_catalog),(select count(*) from nova_verified_quiz_bank)").fetchone()
ok('3rd apply after live activity: no errors, no data change', rc==0 and rc2==0 and s1==s2, err[-200:])
# Down script, then re-apply
with psycopg.connect(**OPT, autocommit=True) as db:
    n_before_down=db.execute("select count(*) from purchases").fetchone()[0]
    n_backup=db.execute("select count(*) from backup_20261209.purchases_dedupe_removed").fetchone()[0]
rc,err=apply(DOWN); ok('down script runs', rc==0, err.strip()[-300:])
with psycopg.connect(**OPT, autocommit=True) as db:
    ok('down: duplicate rows restored', db.execute("select count(*) from purchases").fetchone()[0]==n_before_down+n_backup)
    acl_after=db.execute("select c.relname, c.relacl::text, (select coalesce(string_agg(a.attname||'='||a.attacl::text, ';' order by a.attname),'') from pg_attribute a where a.attrelid=c.oid and a.attacl is not null) from pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('purchases','transactions','profiles') order by 1").fetchall()
    ok('down: table AND column-level ACLs identical to pre-migration', acl_after==acl_before, [(a,b) for a,b in zip(acl_before,acl_after) if a!=b])
    pol_after=db.execute("select schemaname,tablename,policyname,permissive,roles::text,cmd,qual,with_check from pg_policies where schemaname='public' order by 1,2,3").fetchall()
    ok('down: full pg_policies set identical to pre-migration (no leftover _read policies)', pol_after==policies_before, (set(pol_after)^set(policies_before)))
    ok('down: no generated _read policies remain', db.execute("select count(*) from pg_policies where policyname like '%\\_read' and tablename in ('purchases','transactions')").fetchone()[0]==0)
    ok('down: wallet RPCs and financial trigger removed', db.execute("select to_regprocedure('public.nova_wallet_buy(uuid,text,bigint)') is null and to_regprocedure('public.nova_wallet_record(uuid,text,text,bigint)') is null and not exists(select 1 from pg_trigger where tgname='nova_protect_financial_profile')").fetchone()[0])
    ok('down: unique index removed', db.execute("select to_regclass('public.purchases_user_item_uidx') is null").fetchone()[0])
s,d=try_sql(rich,"update profiles set coins=coins+1 where id=auth.uid()"); ok('down: old behaviour back (client coin write allowed)', s=='ok', d)
rc,err=apply(MIG); rc2,err2=apply(BANK); ok('re-apply after down', rc==0 and rc2==0, (err+err2).strip()[-300:])
with psycopg.connect(**OPT, autocommit=True) as db:
    ok('re-apply: deduped again', db.execute("select count(*) = count(distinct (user_id,item_id)) from purchases").fetchone()[0])
print(f"\n{sum(1 for r in results if r[1])}/{len(results)} passed")
sys.exit(0 if all(r[1] for r in results) else 1)
