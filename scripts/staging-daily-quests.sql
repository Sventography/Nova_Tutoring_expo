-- Requires either daily-quest-existing-wallet.sql (existing Nova wallet) OR
-- staging-wallet-hardening-phase2.sql (disposable staging wallet), then phase3
-- verified-quiz tables. Never apply staging phase2 over existing wallet tables.
begin;

-- Existing staging installs need this resume-score contract update too.
create or replace function public.nova_quiz_current(p_user_id uuid,p_attempt_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.nova_verified_quiz_attempts%rowtype; q public.nova_verified_quiz_questions%rowtype;
begin
 select * into a from public.nova_verified_quiz_attempts where id=p_attempt_id and user_id=p_user_id;
 if not found then return jsonb_build_object('status','unavailable'); end if;
 if a.status='complete' then return jsonb_build_object('status','complete','attempt_id',a.id,'correct_count',a.correct_count,'total',20); end if;
 if a.status<>'active' or a.expires_at<=now() or a.day_key<>timezone('America/New_York',now())::date then return jsonb_build_object('status','expired'); end if;
 select * into strict q from public.nova_verified_quiz_questions where attempt_id=a.id and step=a.next_step;
 return jsonb_build_object('status','question','attempt_id',a.id,'topic_id',a.topic_id,'question_id',q.id,'step',a.next_step,'total',20,'prompt',q.prompt,'choices',q.choices,'correct_count',a.correct_count);
end; $$;
revoke all on function public.nova_quiz_current(uuid,uuid) from public,anon,authenticated;
grant execute on function public.nova_quiz_current(uuid,uuid) to service_role;

create table public.nova_daily_quest_claims (
 user_id uuid not null references auth.users(id) on delete cascade,
 day_key date not null,
 quest_id text not null check(quest_id in ('complete_quiz','quiz_correct_10','quiz_score_80','bonus')),
 coins_awarded integer not null check(coins_awarded > 0),
 primary key(user_id, day_key, quest_id)
);
alter table public.nova_daily_quest_claims enable row level security;
revoke all on public.nova_daily_quest_claims from public,anon,authenticated;
grant select,insert on public.nova_daily_quest_claims to service_role;

create function public.nova_daily_quests(p_user_id uuid, p_claim text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_day date := timezone('America/New_York',now())::date;
 v_number integer := v_day - date '1970-01-01';
 v_targets integer[] := array[1+abs(v_number)%2, 5+5*(abs(v_number)%3), 1+abs(v_number/2)%2];
 v_rewards integer[] := array[15+5*(abs(v_number)%2),20+5*(abs(v_number)%3),20+5*(abs(v_number/2)%2)];
 v_ids text[] := array['complete_quiz','quiz_correct_10','quiz_score_80'];
 v_progress integer[]; v_claimed jsonb := '{}'::jsonb; v_quests jsonb := '[]'::jsonb;
 v_balance bigint; v_amount integer := 0; v_applied integer := 0; v_index integer;
 v_multiplier numeric := 1;
 v_status text := 'status'; v_result jsonb; v_all boolean := true; v_bonus boolean;
begin
 if p_user_id is null or (p_claim is not null and not p_claim=any(v_ids || array['bonus'])) then raise exception 'Invalid quest'; end if;
 -- Every claim and existing wallet operation takes this same profile lock.
 select coalesce(coins,0) into v_balance from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Profile required'; end if;
 -- Only authoritative purchases can activate the existing Aetherwyrm bonus.
 if exists(select 1 from public.purchases where user_id=p_user_id and item_id='companion:aetherwyrm') then v_multiplier := 1.2; end if;
 for v_index in 1..3 loop v_rewards[v_index] := round(v_rewards[v_index]*v_multiplier); end loop;
 -- Only trusted, server-graded attempts count. Legacy quiz_results and local
 -- progress are intentionally not financial authority.
 select array[count(*) filter(where status='complete'),coalesce(sum(correct_count),0),count(*) filter(where status='complete' and correct_count>=16)]::integer[]
 into v_progress from public.nova_verified_quiz_attempts where user_id=p_user_id and day_key=v_day;
 for v_index in 1..3 loop
  v_all := v_all and v_progress[v_index]>=v_targets[v_index];
 end loop;
 if p_claim is not null then
  if exists(select 1 from public.nova_daily_quest_claims where user_id=p_user_id and day_key=v_day and quest_id=p_claim) then v_status := 'duplicate';
  else
   v_index := array_position(v_ids,p_claim);
   if (p_claim='bonus' and v_all) or (v_index is not null and v_progress[v_index]>=v_targets[v_index]) then
    v_amount := case when p_claim='bonus' then round(40*v_multiplier)::integer else v_rewards[v_index] end;
    v_result := public.nova_wallet_record(p_user_id,'daily-quest:'||p_user_id::text||':'||v_day::text||':'||p_claim,'verified_reward',v_amount);
    if v_result->>'status'<>'applied' then raise exception 'Quest wallet conflict'; end if;
    insert into public.nova_daily_quest_claims values(p_user_id,v_day,p_claim,v_amount);
    v_balance := (v_result->>'balance')::bigint;
    v_applied := coalesce((v_result->>'net_coins')::integer, v_amount);
    v_status := 'applied';
   else v_status := 'incomplete'; end if;
  end if;
 end if;
 for v_index in 1..3 loop
  v_quests := v_quests || jsonb_build_array(jsonb_build_object('id',v_ids[v_index],'target',v_targets[v_index], 'rewardCoins',v_rewards[v_index], 'progress',least(v_targets[v_index],v_progress[v_index]), 'claimed',exists(select 1 from public.nova_daily_quest_claims where user_id=p_user_id and day_key=v_day and quest_id=v_ids[v_index])));
 end loop;
 select exists(select 1 from public.nova_daily_quest_claims where user_id=p_user_id and day_key=v_day and quest_id='bonus') into v_bonus;
 return jsonb_build_object('status',v_status,'dateKey',v_day::text,'coins_awarded',v_applied,'debt_paid',coalesce((v_result->>'debt_paid')::integer,0),'balance',v_balance,'quests',v_quests,'bonusClaimed',v_bonus,'bonusRewardCoins',round(40*v_multiplier)::integer);
end; $$;
revoke all on function public.nova_daily_quests(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_daily_quests(uuid,text) to service_role;
commit;
