"""Real disposable PostgreSQL + shipped Flask/receipt/quota routes. No external I/O.

QA_PG_BIN must point at existing initdb/pg_ctl binaries. No hosted URL/key is used.
"""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, ExitStack
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from threading import Event, Lock
from types import SimpleNamespace
from unittest.mock import Mock, patch
from urllib.parse import urlsplit
from uuid import uuid4
import io
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'server'))
with patch.dict(os.environ, clear=True), patch.dict(sys.modules, {'dotenv': None}):
    import server as api
# Reuse the imported class: the dotenv import-isolation patch restores sys.modules.
# Reimporting Flask-dependent modules afterward would create a second context registry.
AskReplay = type(api.ask_replay)
A, B = '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'


@contextmanager
def postgres():
    binaries = Path(os.environ['QA_PG_BIN'])
    with tempfile.TemporaryDirectory(prefix='nova-ask-replay-') as temp:
        data = Path(temp) / 'data'
        password = secrets.token_urlsafe(24)
        password_file = Path(temp) / 'password'
        password_file.write_text(password)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        subprocess.run([binaries/'initdb','-D',data,'-U','postgres','-A','scram-sha-256','--pwfile',password_file,'--no-locale','--encoding=UTF8'],check=True,stdout=subprocess.DEVNULL)
        ctl = [binaries/'pg_ctl','-D',data,'-w']
        log = Path(temp)/'server.log'
        subprocess.run([*ctl,'start','-l',log,'-o',f"-h 127.0.0.1 -p {port} -c unix_socket_directories='' -c shared_buffers=16MB"],check=True,stdout=subprocess.DEVNULL)
        try:
            yield dict(host='127.0.0.1',port=port,user='postgres',password=password,dbname='postgres')
        finally:
            subprocess.run([*ctl,'stop','-m','fast'],check=True,stdout=subprocess.DEVNULL)


def exercise(params):
    def sql(statement, args=(), service=True):
        with psycopg.connect(**params,row_factory=dict_row) as db:
            if service: db.execute('set local role service_role')
            result=db.execute(statement,args)
            return result.fetchall() if result.description else []
    with psycopg.connect(**params,autocommit=True) as db:
        db.execute("""create role anon;create role authenticated;create role service_role bypassrls;
          create schema auth;create table auth.users(id uuid primary key);
          create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
          create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now();return new;end $$;
          create table ai_plans(id text primary key,monthly_question_limit int,price_usd numeric,updated_at timestamptz);
          insert into ai_plans values('free',5,null,now());
          create table ai_subscriptions(user_id uuid,plan_id text,period_start timestamptz,period_end timestamptz,questions_used int);
          create table ai_usage(request_id uuid,user_id uuid,plan_id text,question_counted boolean,model text,prompt_tokens int,completion_tokens int,estimated_cost_usd numeric,created_at timestamptz);
        """)
        db.execute('insert into auth.users values(%s),(%s)',[A,B])
        for file in ['20260806192000_nova_ai_usage_v2.sql','20260806192500_fix_ai_quota_rpc_ambiguity.sql',
                     '20261201000000_ask_memory_storage.sql','20261201000100_ask_disclosure_consent.sql',
                     '20261201000110_trim_ask_memory.sql','20261201080000_atomic_ask_turn.sql','20261211010000_ask_request_replay.sql']:
            db.execute((ROOT/'supabase/migrations'/file).read_text())
    for owner in [A,B]:
        sql("insert into nova_ai_consents(user_id,disclosure_version) values(%s,'ask-openai-v1')",[owner])
    flags={}
    orders={
      'nova_ask_replay_read':['p_owner','p_revision','p_turn','p_stage'],
      'nova_ask_replay_claim':['p_owner','p_revision','p_turn','p_stage','p_fingerprint','p_executor'],
      'nova_ask_replay_complete':['p_owner','p_revision','p_turn','p_stage','p_executor','p_status','p_result'],
      'reserve_ai_question':['p_user_id','p_plan_id','p_period_start','p_period_end','p_question_limit','p_request_id','p_model'],
      'finalize_ai_question':['p_request_id','p_model','p_prompt_tokens','p_cached_input_tokens','p_completion_tokens','p_cost_usd_snapshot'],
      'release_ai_question':['p_request_id','p_error_code'],
    }
    def transport(_session, method, url, **kw):
        assert urlsplit(url).hostname=='db.invalid', 'External I/O forbidden'
        name=urlsplit(url).path.rsplit('/',1)[-1]
        payload=kw.get('json',{})
        if method.upper()=='GET' and name=='nova_ai_consents':
            owner=kw['params']['user_id'].removeprefix('eq.')
            value=sql('select disclosure_version,memory_revision from nova_ai_consents where user_id=%s',[owner])
        elif method.upper()=='POST' and name in orders:
            if flags.pop('before_'+name,False):raise requests.Timeout('fixture lost before commit')
            args=[Jsonb(payload[k]) if k=='p_result' else Decimal(str(payload[k])) if k=='p_cost_usd_snapshot' else payload[k] for k in orders[name]]
            quota=name in ['reserve_ai_question','finalize_ai_question','release_ai_question']
            value=sql(('select * from ' if quota else 'select ') + name + '('+','.join(['%s']*len(args))+')' + ('' if quota else ' result'),args)
            if not quota:value=value[0]['result']
            if flags.pop('after_'+name,False):raise requests.Timeout('fixture discarded committed acknowledgement')
        else: raise AssertionError((method,name))
        response=requests.Response();response.status_code=200;response._content=json.dumps(value,default=str).encode();return response
    calls={'ask':0,'transcribe':0}
    held=Event(); entered=Event(); mutex=Lock()
    def completion(**kwargs):
        with mutex:calls['ask']+=1
        entered.set()
        if flags.get('hold_provider'):assert held.wait(15)
        return SimpleNamespace(usage=None,choices=[SimpleNamespace(message=SimpleNamespace(content='Saved fixture answer'))])
    provider=Mock();provider.with_options.return_value=provider
    provider.chat.completions.create.side_effect=completion
    def speech(**kwargs):
        with mutex:calls['transcribe']+=1
        return SimpleNamespace(text='Synthetic voice question',usage=None)
    provider.audio.transcriptions.create.side_effect=speech
    def auth(token):return {'id': A if token=='a' else B,'app_metadata':{'nova_ai_eligible':True}}
    headers=lambda owner='a',key=None:dict({'Authorization':'Bearer '+owner,'X-Nova-AI-Disclosure':'ask-openai-v1'},**({'X-Nova-Ask-Turn':key} if key else {}))
    def ask(key, question='Synthetic question', owner='a', path='/api/ask'):
        return api.app.test_client().post(path,headers=headers(owner,key),json={'question':question,'archive_client_managed':True})
    def status(key,owner='a',stage='ask'):
        return api.app.test_client().get('/api/ask/turns/'+key+'?stage='+stage,headers=headers(owner))
    def counts(owner=A):return sql('select questions_used,questions_reserved from ai_usage_periods where user_id=%s',[owner],service=False)
    with ExitStack() as stack:
        stack.enter_context(patch.multiple(api,SUPABASE_URL='https://db.invalid',SUPABASE_SERVICE_ROLE_KEY='fixture'))
        stack.enter_context(patch.object(api.ask_privacy,'table_url','https://db.invalid/rest/v1/nova_ai_consents'))
        stack.enter_context(patch.object(api.ask_privacy,'verify_user',side_effect=auth))
        stack.enter_context(patch.object(requests.sessions.Session,'request',transport))
        stack.enter_context(patch.object(api,'openai_client',provider))
        stack.enter_context(patch.object(api,'fetch_profile_ask_settings',return_value=(0,'free',api.ASK_PERSONALITY_FREE)))
        stack.enter_context(patch.object(api,'resolve_ai_entitlement',return_value={'plan_id':'free','question_limit':100,'memory_message_limit':0,'period_start':'2026-12-01T00:00:00Z','period_end':'2027-01-01T00:00:00Z'}))
        key=str(uuid4());flags['hold_provider']=True
        with ThreadPoolExecutor(max_workers=10) as pool:
            original=pool.submit(ask,key)
            assert entered.wait(10)
            repeats=list(pool.map(ask,[key]*8))
            assert all(r.status_code==202 for r in repeats),[(r.status_code,r.json) for r in repeats]
            assert calls['ask']==1 and counts()[0]=={'questions_used':0,'questions_reserved':1}
            held.set();first=original.result(timeout=10)
        flags.clear();assert first.status_code==200,first.json
        assert counts()[0]=={'questions_used':1,'questions_reserved':0}
        assert len(sql('select * from ai_usage_events where user_id=%s',[A],service=False))==1
        # Simulate fresh worker objects, dropped HTTP response and both URL aliases.
        with patch.object(api,'ask_replay',AskReplay(api.ask_privacy,lambda:('https://db.invalid','fixture'),api.parse_voice_upload)):
            assert status(key).json['answer']=='Saved fixture answer'
            assert ask(key,path='/ask').json['ask_replay']['replayed'] is True
        assert calls['ask']==1 and counts()[0]['questions_used']==1
        child=subprocess.run([sys.executable,__file__,'--recover-worker'],input=json.dumps({'params':params,'turn':key}),
          text=True,capture_output=True,check=True)
        assert 'PASS fresh Python worker' in child.stdout
        print('PASS fresh Python worker recovered committed answer with zero provider calls.')
        assert counts()[0]['questions_used']==1
        assert ask(key,'Different question').status_code==409 and calls['ask']==1
        assert status(key,'b').json['ask_replay']['state']=='new'
        # Lost result-write acknowledgement: result committed before the caller times out.
        key2=str(uuid4());flags['after_nova_ask_replay_complete']=True
        assert ask(key2).status_code==503
        assert status(key2).json['answer']=='Saved fixture answer'
        assert ask(key2).status_code==200 and calls['ask']==2 and counts()[0]['questions_used']==2
        # Storage failure after provider success: never steal/reopen a processing receipt.
        key3=str(uuid4());flags['before_nova_ask_replay_complete']=True
        assert ask(key3).status_code==503;assert status(key3).status_code==202
        for _ in range(4):assert ask(key3).status_code==202
        assert calls['ask']==3 and counts()[0]['questions_used']==3
        # Lost claim acknowledgement: no provider or reservation is allowed to begin.
        key4=str(uuid4());flags['after_nova_ask_replay_claim']=True
        assert ask(key4).status_code==503;assert ask(key4).status_code==202
        assert calls['ask']==3 and counts()[0]['questions_used']==3
        # Completed terminal errors and exhausted allowance are replayed, not re-executed.
        key5=str(uuid4());provider.chat.completions.create.side_effect=RuntimeError('synthetic provider error')
        assert ask(key5).status_code==500 or status(key5).json['ask_replay']['state']=='complete'
        initial_events=len(sql('select * from ai_usage_events where user_id=%s',[A],service=False));call_count=provider.chat.completions.create.call_count
        ask(key5);assert len(sql('select * from ai_usage_events where user_id=%s',[A],service=False))==initial_events
        assert provider.chat.completions.create.call_count==call_count
        provider.chat.completions.create.side_effect=completion
        # Multipart boundaries change; canonical audio bytes still bind the same turn.
        audio_key=str(uuid4());wave=b'RIFF'+b'\0'*4+b'WAVEfmt '+b'\0'*100
        def transcribe():return api.app.test_client().post('/api/ask/transcribe',headers=headers(key=audio_key),data={'audio':(io.BytesIO(wave),'fixture.wav')})
        result=transcribe();assert result.status_code==200,result.json
        assert transcribe().json['transcript']=='Synthetic voice question' and calls['transcribe']==1
        assert counts()[0]['questions_used']==3
        provider.with_options.assert_called_with(max_retries=0)
        combined_key=str(uuid4());before_voice=calls.copy()
        def combined():return api.app.test_client().post('/api/ask/voice',headers=headers('b',combined_key),
          data={'audio':(io.BytesIO(wave),'fixture.wav'),'archive_client_managed':'true'})
        assert combined().status_code==200
        assert combined().json['ask_replay']['replayed'] is True
        assert calls['ask']==before_voice['ask']+1 and calls['transcribe']==before_voice['transcribe']+1
        assert counts(B)[0]=={'questions_used':1,'questions_reserved':0}
        # Withdrawal and clear scrub server payloads and invalidate even delayed writers.
        sql('select nova_clear_ask_memory(%s)',[A]);assert status(key).json['ask_replay']['state']=='revoked'
        assert sql('select count(*) n from nova_ask_replays where user_id=%s and result is not null',[A])[0]['n']==0
        assert ask(key).status_code==403
        sql('delete from nova_ai_consents where user_id=%s',[A]);assert status(key).status_code==403
        assert counts()[0]['questions_used']==3
        # Independent database connections all compete for one execution, not an in-process mutex.
        revision=sql('select memory_revision from nova_ai_consents where user_id=%s',[B])[0]['memory_revision']
        concurrent=str(uuid4())
        def claim(_):return sql('select nova_ask_replay_claim(%s,%s,%s,\'ask\',%s,%s) result',[B,revision,concurrent,'f'*64,uuid4()])[0]['result']['state']
        with ThreadPoolExecutor(max_workers=12) as pool:states=list(pool.map(claim,range(24)))
        assert states.count('acquired')==1 and states.count('processing')==23,states
        with psycopg.connect(**params,autocommit=True) as db:
            db.execute((ROOT/'supabase/rollback/20261211010000_ask_request_replay_disable.sql').read_text())
        old_calls=calls.copy();assert ask(str(uuid4()),owner='b').status_code==503
        assert calls==old_calls
        print('PASS fail-closed rollback preserves receipts and does not dispatch AI.')
    print('PASS real PostgreSQL + Flask: 8 simultaneous retries -> 1 provider call / 1 question used;')
    print('fresh worker and alias recovery, lost claim/result acknowledgements, failed result persistence,')
    print('terminal errors, audio dedupe, payload conflicts, consent/clear/privacy, 24 independent SQL claims -> 1 executor.')

def recover_worker(input):
    params=input['params']
    def revision(_):
        with psycopg.connect(**params) as db:
            return str(db.execute('select memory_revision from nova_ai_consents where user_id=%s',[A]).fetchone()[0])
    def rpc(name,payload):
        assert name=='nova_ask_replay_read'
        with psycopg.connect(**params) as db:
            db.execute('set local role service_role')
            return db.execute('select nova_ask_replay_read(%s,%s,%s,%s)',[payload[k] for k in ['p_owner','p_revision','p_turn','p_stage']]).fetchone()[0]
    provider=Mock()
    with patch.object(api.ask_privacy,'verify_user',return_value={'id':A,'app_metadata':{'nova_ai_eligible':True}}), \
         patch.object(api.ask_privacy,'memory_revision',side_effect=revision), \
         patch.object(api.ask_replay,'rpc',side_effect=rpc),patch.object(api,'openai_client',provider):
        response=api.app.test_client().get('/api/ask/turns/'+input['turn'],headers={'Authorization':'Bearer fixture','X-Nova-AI-Disclosure':'ask-openai-v1'})
        assert response.status_code==200,response.json
        assert response.json['answer']=='Saved fixture answer'
        provider.chat.completions.create.assert_not_called()
        print('PASS fresh Python worker')

if __name__=='__main__':
    if '--recover-worker' in sys.argv:recover_worker(json.load(sys.stdin))
    else:
        with postgres() as params:exercise(params)
