-- Award days match the registered wallet's daily login and quiz economy.
-- Existing streaks and reward event keys remain valid across the upgrade.
begin;

create or replace function public.nova_claim_discovery_streak(p_expected_owner uuid)
returns table (awarded boolean, streak_count integer, last_local_date date, coins_awarded integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_day date := pg_catalog.timezone('America/New_York', pg_catalog.now())::date;
  v_last date;
  v_count integer;
  v_reward constant integer := 5;
begin
  if v_owner is null or p_expected_owner is distinct from v_owner
     or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Registered account required' using errcode = '42501';
  end if;

  insert into public.discovery_engagement(user_id) values (v_owner)
    on conflict (user_id) do nothing;
  select e.last_local_date, e.streak_count into v_last, v_count
    from public.discovery_engagement e where e.user_id = v_owner for update;

  -- A legacy device could already have recorded tomorrow. Never rewind it.
  if v_day <= v_last then
    return query select false, v_count, v_last, 0;
    return;
  end if;
  v_count := case when v_last = v_day - 1 then v_count + 1 else 1 end;
  insert into public.economy_reward_events
    (user_id, event_key, source, base_coins, actual_coins, metadata)
    values (v_owner, 'discovery_streak:' || v_day::text, 'discovery_streak', v_reward, v_reward,
      pg_catalog.jsonb_build_object('localDate', v_day, 'streakCount', v_count))
    on conflict (user_id, event_key) do nothing;
  awarded := found;
  if awarded then
    update public.profiles set coins = coalesce(coins, 0) + v_reward, updated_at = pg_catalog.now()
      where id = v_owner;
    if not found then raise exception 'Wallet profile required'; end if;
  end if;
  update public.discovery_engagement set last_local_date = v_day, streak_count = v_count, updated_at = pg_catalog.now()
    where user_id = v_owner;
  return query select awarded, v_count, v_day, case when awarded then v_reward else 0 end;
end;
$$;

revoke all on function public.nova_claim_discovery_streak(uuid) from public, anon;
grant execute on function public.nova_claim_discovery_streak(uuid) to authenticated;

-- Keep released clients compatible. The client date never controls a grant.
create or replace function public.nova_mark_discovery_streak(p_local_date date)
returns table (awarded boolean, streak_count integer, last_local_date date, coins_awarded integer)
language sql security invoker set search_path = ''
as $$ select * from public.nova_claim_discovery_streak(auth.uid()); $$;
revoke all on function public.nova_mark_discovery_streak(date) from public, anon;
grant execute on function public.nova_mark_discovery_streak(date) to authenticated;

commit;
