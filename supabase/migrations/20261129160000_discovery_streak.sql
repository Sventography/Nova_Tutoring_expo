-- Discovery engagement streak.
-- The app sends the device's local calendar date. One signed-in account can
-- receive the coin bonus only once for that date, including repeated calls
-- and overlapping claims from two devices. A gap since the previous local
-- date starts the streak again at 1.
--
-- Apply this in Supabase when ready. The client does not run migrations.

begin;

create table if not exists public.discovery_engagement (
  user_id uuid primary key references auth.users(id) on delete cascade,
  streak_count integer not null default 0 check (streak_count >= 0),
  last_local_date date,
  updated_at timestamptz not null default now()
);

alter table public.discovery_engagement enable row level security;
revoke all on public.discovery_engagement from anon, authenticated;

create or replace function public.nova_mark_discovery_streak(p_local_date date)
returns table (
  awarded boolean,
  streak_count integer,
  last_local_date date,
  coins_awarded integer
)
language plpgsql
security definer
set search_path to public
as $function$
declare
  v_uid uuid := auth.uid();
  v_utc date := (timezone('utc', now()))::date;
  v_last date;
  v_count integer := 0;
  v_next integer := 1;
  v_coins integer := 5;
  v_inserted boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- A device date can be one UTC day either side of the server clock.
  -- Dates further away are rejected so a client cannot farm old days.
  if p_local_date is null
     or p_local_date < v_utc - 1
     or p_local_date > v_utc + 1 then
    raise exception 'Invalid local date';
  end if;

  insert into public.discovery_engagement (user_id, streak_count, last_local_date)
  values (v_uid, 0, null)
  on conflict (user_id) do nothing;

  select e.streak_count, e.last_local_date
    into v_count, v_last
  from public.discovery_engagement e
  where e.user_id = v_uid
  for update;

  if v_last = p_local_date then
    return query select false, coalesce(v_count, 0), v_last, 0;
    return;
  end if;

  if v_last is not null and p_local_date = v_last + 1 then
    v_next := greatest(v_count, 0) + 1;
  else
    v_next := 1;
  end if;

  update public.discovery_engagement
  set
    streak_count = v_next,
    last_local_date = p_local_date,
    updated_at = now()
  where user_id = v_uid;

  insert into public.economy_reward_events (
    user_id,
    event_key,
    source,
    topic_id,
    base_coins,
    bonus_coins,
    actual_coins,
    metadata
  ) values (
    v_uid,
    'discovery_streak:' || p_local_date::text,
    'discovery_streak',
    null,
    v_coins,
    0,
    v_coins,
    jsonb_build_object('localDate', p_local_date, 'streakCount', v_next)
  )
  on conflict (user_id, event_key) do nothing
  returning true into v_inserted;

  if not coalesce(v_inserted, false) then
    return query select false, v_next, p_local_date, 0;
    return;
  end if;

  update public.profiles
  set
    coins = coalesce(coins, 0) + v_coins,
    updated_at = now()
  where id = v_uid;

  if not found then
    raise exception 'Profile row not found for authenticated user';
  end if;

  return query select true, v_next, p_local_date, v_coins;
end;
$function$;

revoke all on function public.nova_mark_discovery_streak(date) from public;
grant execute on function public.nova_mark_discovery_streak(date) to authenticated;

commit;
