-- Run only in a disposable test database that has the wallet schema, wallet
-- helper, auth roles, pending lesson RPC and two synthetic profiles.
-- Replace these two placeholder IDs with fixture users. No live accounts.
begin;
do $test$
declare
  learner uuid := '00000000-0000-4000-8000-000000000001';
  second_learner uuid := '00000000-0000-4000-8000-000000000002';
  wanted uuid;
  prior bigint;
  balance_after bigint;
  first_claim jsonb;
  replay jsonb;
begin
  if has_function_privilege('authenticated','public.nova_complete_discovery_lesson(uuid,text)','EXECUTE')
    or has_function_privilege('anon','public.nova_complete_discovery_lesson(uuid,text)','EXECUTE')
    or not has_function_privilege('service_role','public.nova_complete_discovery_lesson(uuid,text)','EXECUTE') then
    raise exception 'Unexpected grant';
  end if;
  foreach wanted in array array[learner,second_learner] loop
    select coalesce(coins,0) into strict prior from public.profiles where id=wanted;
    first_claim := public.nova_complete_discovery_lesson(wanted,'science-shadow');
    select coins into strict balance_after from public.profiles where id=wanted;
    if balance_after is null or balance_after-prior not between 0 and 5
      or first_claim is distinct from jsonb_build_object('status','applied',
        'balance',balance_after,'lesson_id','science-shadow','coins_awarded',balance_after-prior) then
      raise exception 'Initial claim did not match the wallet';
    end if;
    replay := public.nova_complete_discovery_lesson(wanted,'science-shadow');
    if replay is distinct from jsonb_build_object('status','duplicate','balance',balance_after,
        'lesson_id','science-shadow','coins_awarded',0)
      or (select coins from public.profiles where id=wanted) is distinct from balance_after
      or (select count(*) from public.transactions where user_id=wanted and kind='verified_reward'
        and event_key='discovery_lesson:' || wanted::text || ':science-shadow' and amount=5) <> 1 then
      raise exception 'Duplicate or ledger mismatch';
    end if;
  end loop;
  begin
    perform public.nova_complete_discovery_lesson(learner,'not-a-lesson');
    raise exception 'Unknown lesson accepted';
  exception when others then
    if sqlerrm <> 'Unknown lesson or learner' then raise; end if;
  end;
end;
$test$;
rollback;
