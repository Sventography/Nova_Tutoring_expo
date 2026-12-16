-- For a disposable local fixture only. Load the staging phase 2 and phase 3
-- scripts, the Apple debt trigger with a minimal synthetic debt table and the
-- pending quiz check first. No external API, real payments or existing users.
begin;
insert into public.nova_verified_quiz_bank(topic_id,prompt,choices,correct_index,enabled)
  select 'fixture_split', 'Question ' || n, array['a','b','c','d'], 1, true
  from generate_series(1,20) n;
do $test$
declare
  learner uuid;
  attempt uuid;
  item uuid;
  answer integer;
  part integer;
  state jsonb;
  receipt jsonb;
  replay jsonb;
begin
  for part in 0..5 loop
    learner := gen_random_uuid();
    insert into auth.users(id) values(learner);
    insert into public.profiles(id,coins) values(learner,10);
    insert into public.apple_one_time_transactions(transaction_id,user_id,coin_debt)
      values('fixture-' || part, learner, 5-part);
    state := public.nova_begin_verified_quiz(learner,'fixture_split',gen_random_uuid());
    attempt := (state->>'attempt_id')::uuid;
    item := (state->>'question_id')::uuid;
    select correct_index into strict answer from public.nova_verified_quiz_questions where id=item;
    set local role service_role;
    receipt := public.nova_claim_quiz_reward(learner,attempt,item,answer);
    replay := public.nova_claim_quiz_reward(learner,attempt,item,answer);
    reset role;
    if receipt->>'status' is distinct from 'answered'
      or (receipt->>'coins_awarded')::integer is distinct from part
      or (receipt->>'debt_paid')::integer is distinct from 5-part
      or (receipt->>'balance')::integer is distinct from 10+part
      or replay->>'status' is distinct from 'duplicate'
      or (replay->>'coins_awarded')::integer is distinct from 0
      or (select count(*) from public.transactions where user_id=learner and amount=5) <> 1
      or (select coins from public.profiles where id=learner) is distinct from 10+part
      or (select coin_debt from public.apple_one_time_transactions where user_id=learner) is distinct from 0 then
      raise exception 'Incorrect partial credit or replay for %', part;
    end if;
    begin
      update public.nova_verified_quiz_questions set coins_awarded=6 where id=item;
      raise exception 'Award cap exceeded';
    exception when check_violation then null; end;
  end loop;
end;
$test$;
select 'PASS zero through five spendable coins, debt, replay, ledger and cap';
rollback;
