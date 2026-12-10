-- Evening build: journal time capsules, daily-quest campfire logs, adventure bosses.
-- Apply only through the normal migration path. Safe to run again.
-- Authenticated clients cannot write these tables or call these functions.
-- Coin changes go through nova_wallet_record. A copied flag cannot call them
-- from the app; the backend sends the user id from a verified access token.

begin;

create table if not exists public.journal_time_capsules (
  user_id uuid not null,
  note_id text not null check (char_length(note_id) between 1 and 100),
  prompt_a text not null,
  choices_a jsonb not null,
  correct_a smallint not null check (correct_a between 0 and 3),
  prompt_b text not null,
  choices_b jsonb not null,
  correct_b smallint not null check (correct_b between 0 and 3),
  created_at timestamptz not null default now(),
  primary key (user_id, note_id)
);

create table if not exists public.nova_campfire (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  logs_held integer not null default 0 check (logs_held between 0 and 1),
  logs_bought integer not null default 0 check (logs_bought >= 0),
  protected_day date,
  best integer not null default 0 check (best >= 0)
);

create table if not exists public.nova_adventure_bosses (
  user_id uuid not null references public.profiles(id) on delete cascade,
  adventure_id text not null check (adventure_id in ('silent-film', 'moon-outpost', 'music-studio', 'art-exhibition')),
  cosmetic_id text not null,
  cleared_at timestamptz not null default now(),
  primary key (user_id, adventure_id)
);

alter table public.journal_time_capsules enable row level security;
alter table public.journal_time_capsules force row level security;
alter table public.nova_campfire enable row level security;
alter table public.nova_campfire force row level security;
alter table public.nova_adventure_bosses enable row level security;
alter table public.nova_adventure_bosses force row level security;

revoke all on public.journal_time_capsules, public.nova_campfire, public.nova_adventure_bosses
  from public, anon, authenticated;
grant select, insert, update, delete on public.journal_time_capsules, public.nova_campfire, public.nova_adventure_bosses
  to service_role;

create or replace function public.nova_capsule_choices(p_correct text, p_decoys text[], p_salt text)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_pool text[] := '{}';
  v_item text;
  v_index integer;
  v_choices text[] := array[null, null, null, null];
  v_slot integer := 1;
begin
  if p_correct is null or btrim(p_correct) = '' then raise exception 'Capsule choice required'; end if;
  foreach v_item in array p_decoys loop
    if lower(v_item) is distinct from lower(p_correct) and not v_item = any(v_pool) then
      v_pool := v_pool || v_item;
    end if;
    exit when coalesce(array_length(v_pool, 1), 0) >= 3;
  end loop;
  if coalesce(array_length(v_pool, 1), 0) < 3 then raise exception 'Capsule choices unavailable'; end if;
  v_index := mod(abs(hashtext(p_salt)), 4);
  v_choices[v_index + 1] := left(btrim(p_correct), 160);
  foreach v_item in array v_pool loop
    while v_choices[v_slot] is not null loop v_slot := v_slot + 1; end loop;
    v_choices[v_slot] := v_item;
  end loop;
  return jsonb_build_object('choices', to_jsonb(v_choices), 'correct', v_index);
end;
$$;

revoke all on function public.nova_capsule_choices(text, text[], text) from public, anon, authenticated;
grant execute on function public.nova_capsule_choices(text, text[], text) to service_role;

create or replace function public.nova_time_capsule(
  p_user_id uuid, p_note_id text default null, p_a integer default null, p_b integer default null
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_note record;
  v_row public.journal_time_capsules%rowtype;
  v_line text;
  v_title jsonb;
  v_body jsonb;
  v_event text;
  v_balance bigint;
  v_receipt jsonb;
  v_prompts jsonb;
begin
  if p_user_id is null then raise exception 'Account owner required'; end if;
  if pg_catalog.to_regclass('public.journal_notes') is null then
    return jsonb_build_object('status', 'none');
  end if;

  if p_note_id is not null then
    if p_a is null or p_b is null or p_a not between 0 and 3 or p_b not between 0 and 3 then
      raise exception 'Invalid capsule answer';
    end if;
    if pg_catalog.to_regclass('public.transactions') is not null then
      v_event := 'time-capsule:' || p_user_id::text || ':' || p_note_id;
      if exists (select 1 from public.transactions where user_id = p_user_id and event_key = v_event) then
        select coalesce(coins, 0) into v_balance from public.profiles where id = p_user_id;
        return jsonb_build_object('status', 'duplicate', 'note_id', p_note_id, 'balance', coalesce(v_balance, 0), 'coins_awarded', 0);
      end if;
    end if;
    select * into v_row from public.journal_time_capsules where user_id = p_user_id and note_id = p_note_id;
    if not found then return jsonb_build_object('status', 'none'); end if;
    if p_a <> v_row.correct_a or p_b <> v_row.correct_b then
      return jsonb_build_object('status', 'incorrect', 'note_id', p_note_id);
    end if;
    v_event := 'time-capsule:' || p_user_id::text || ':' || p_note_id;
    v_receipt := public.nova_wallet_record(p_user_id, v_event, 'verified_reward', 12);
    return jsonb_build_object(
      'status', v_receipt->>'status',
      'note_id', p_note_id,
      'balance', (v_receipt->>'balance')::bigint,
      'coins_awarded', case when v_receipt->>'status' = 'applied' then 12 else 0 end
    );
  end if;

  select id, title, subject, body into v_note
  from public.journal_notes
  where user_id = p_user_id
    and created_at <= now() - interval '7 days'
    and not exists (
      select 1 from public.transactions t
      where t.user_id = p_user_id and t.event_key = 'time-capsule:' || p_user_id::text || ':' || public.journal_notes.id
    )
  order by created_at asc, id asc
  limit 1;
  if not found then return jsonb_build_object('status', 'none'); end if;

  select * into v_row from public.journal_time_capsules where user_id = p_user_id and note_id = v_note.id;
  if not found then
    v_line := btrim(split_part(replace(coalesce(v_note.body, ''), chr(13), ''), chr(10), 1));
    if v_line = '' then v_line := btrim(coalesce(v_note.subject, '')); end if;
    if v_line = '' then v_line := 'A blank page'; end if;
    v_title := public.nova_capsule_choices(v_note.title, array[
      'A shopping list', 'Practice problems', 'Something I noticed', 'A question for later', 'Notes from class', 'An untitled scrap'
    ], p_user_id::text || ':' || v_note.id || ':title');
    v_body := public.nova_capsule_choices(left(v_line, 80), array[
      'The river was low that week.', 'I finished the whole set.', 'Ask again tomorrow.', 'The diagram needed a label.', 'We left the window open.', 'The example used a circle.'
    ], p_user_id::text || ':' || v_note.id || ':line');
    insert into public.journal_time_capsules(user_id, note_id, prompt_a, choices_a, correct_a, prompt_b, choices_b, correct_b)
    values (
      p_user_id, v_note.id,
      'Which title did you give this note?', v_title->'choices', (v_title->>'correct')::smallint,
      'Which line is from that note?', v_body->'choices', (v_body->>'correct')::smallint
    )
    on conflict (user_id, note_id) do nothing;
    select * into v_row from public.journal_time_capsules where user_id = p_user_id and note_id = v_note.id;
  end if;
  v_prompts := jsonb_build_array(
    jsonb_build_object('prompt', v_row.prompt_a, 'choices', v_row.choices_a),
    jsonb_build_object('prompt', v_row.prompt_b, 'choices', v_row.choices_b)
  );
  return jsonb_build_object('status', 'quiz', 'note_id', v_row.note_id, 'prompts', v_prompts);
end;
$$;

revoke all on function public.nova_time_capsule(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.nova_time_capsule(uuid, text, integer, integer) to service_role;

create or replace function public.nova_campfire_resolve(
  p_kept date[], p_today date, p_logs integer, p_protected date, p_best integer
) returns jsonb
language plpgsql immutable security invoker set search_path = '' as $$
declare
  v_kept date[] := coalesce(p_kept, '{}'::date[]);
  v_held integer := case when coalesce(p_logs, 0) > 0 then 1 else 0 end;
  v_shield date := case when p_protected is not null and p_protected <= p_today then p_protected else null end;
  v_anchor date := case when p_today = any(v_kept) then p_today else p_today - 1 end;
  v_cursor date;
  v_prev date;
  v_streak integer := 0;
  v_best integer := greatest(coalesce(p_best, 0), 0);
begin
  if not (v_anchor = any(v_kept)) then
    if v_held > 0 and v_shield is null and (v_anchor - 1) = any(v_kept) then
      v_shield := v_anchor;
      v_held := 0;
      v_cursor := v_anchor - 1;
    elsif v_shield = v_anchor and (v_anchor - 1) = any(v_kept) then
      v_cursor := v_anchor - 1;
    else
      return jsonb_build_object('streak', 0, 'logs_held', v_held, 'protected_day', v_shield, 'best', v_best, 'flame', 0);
    end if;
  else
    v_cursor := v_anchor;
  end if;

  while v_cursor = any(v_kept) loop
    v_streak := v_streak + 1;
    v_prev := v_cursor - 1;
    if v_prev = any(v_kept) then
      v_cursor := v_prev;
    elsif v_shield = v_prev and (v_prev - 1) = any(v_kept) then
      v_cursor := v_prev - 1;
    elsif v_held > 0 and v_shield is null and (v_prev - 1) = any(v_kept) then
      v_shield := v_prev;
      v_held := 0;
      v_cursor := v_prev - 1;
    else
      exit;
    end if;
  end loop;
  v_best := greatest(v_best, v_streak);
  return jsonb_build_object(
    'streak', v_streak,
    'logs_held', v_held,
    'protected_day', v_shield,
    'best', v_best,
    'flame', case when v_streak <= 0 then 0 when v_streak = 1 then 1 when v_streak < 4 then 2 when v_streak < 7 then 3 when v_streak < 14 then 4 else 5 end
  );
end;
$$;

revoke all on function public.nova_campfire_resolve(date[], date, integer, date, integer) from public, anon, authenticated;
grant execute on function public.nova_campfire_resolve(date[], date, integer, date, integer) to service_role;

create or replace function public.nova_campfire(p_user_id uuid, p_action text)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_today date := (timezone('America/New_York', now()))::date;
  v_kept date[];
  v_row public.nova_campfire%rowtype;
  v_state jsonb;
  v_balance bigint;
  v_next integer;
  v_event text;
  v_receipt jsonb;
begin
  if p_user_id is null or p_action not in ('state', 'buy-log') then raise exception 'Invalid campfire'; end if;
  if pg_catalog.to_regclass('public.nova_daily_quest_claims') is null then
    return jsonb_build_object('status', 'unavailable');
  end if;
  select coalesce(coins, 0) into v_balance from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Profile required'; end if;

  select coalesce(array_agg(day_key), '{}') into v_kept from (
    select day_key from public.nova_daily_quest_claims
    where user_id = p_user_id
    group by day_key
    having bool_or(quest_id = 'bonus')
        or count(distinct quest_id) filter (where quest_id <> 'bonus') = 3
  ) days;

  insert into public.nova_campfire(user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into v_row from public.nova_campfire where user_id = p_user_id for update;
  v_state := public.nova_campfire_resolve(v_kept, v_today, v_row.logs_held, v_row.protected_day, v_row.best);
  update public.nova_campfire set
    logs_held = (v_state->>'logs_held')::integer,
    protected_day = nullif(v_state->>'protected_day', '')::date,
    best = (v_state->>'best')::integer
  where user_id = p_user_id
  returning * into v_row;

  if p_action = 'state' then
    return jsonb_build_object(
      'status', 'ready', 'streak', (v_state->>'streak')::integer, 'logs_held', v_row.logs_held,
      'best', v_row.best, 'flame', (v_state->>'flame')::integer, 'balance', v_balance
    );
  end if;

  if (v_state->>'streak')::integer <= 0 then
    return jsonb_build_object(
      'status', 'unavailable', 'streak', 0, 'logs_held', v_row.logs_held,
      'best', v_row.best, 'flame', 0, 'balance', v_balance
    );
  end if;
  if v_row.logs_held >= 1 then
    return jsonb_build_object(
      'status', 'held', 'streak', (v_state->>'streak')::integer, 'logs_held', v_row.logs_held,
      'best', v_row.best, 'flame', (v_state->>'flame')::integer, 'balance', v_balance
    );
  end if;

  v_next := v_row.logs_bought + 1;
  v_event := 'campfire-log:' || p_user_id::text || ':' || v_next::text;
  v_receipt := public.nova_wallet_record(p_user_id, v_event, 'coin_shop', -40);
  if v_receipt->>'status' = 'insufficient' then
    return jsonb_build_object(
      'status', 'insufficient', 'streak', (v_state->>'streak')::integer, 'logs_held', v_row.logs_held,
      'best', v_row.best, 'flame', (v_state->>'flame')::integer, 'balance', (v_receipt->>'balance')::bigint
    );
  end if;
  if v_receipt->>'status' in ('applied', 'duplicate') then
    update public.nova_campfire
    set logs_held = 1, logs_bought = greatest(logs_bought, v_next)
    where user_id = p_user_id;
    return jsonb_build_object(
      'status', v_receipt->>'status', 'streak', (v_state->>'streak')::integer, 'logs_held', 1,
      'best', v_row.best, 'flame', (v_state->>'flame')::integer, 'balance', (v_receipt->>'balance')::bigint
    );
  end if;
  raise exception 'Campfire log was not confirmed';
end;
$$;

revoke all on function public.nova_campfire(uuid, text) from public, anon, authenticated;
grant execute on function public.nova_campfire(uuid, text) to service_role;

create or replace function public.nova_adventure_boss(
  p_user_id uuid, p_adventure_id text, p_a integer default null, p_b integer default null
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_cosmetic text;
  v_prompt_a text;
  v_choices_a jsonb;
  v_correct_a integer;
  v_prompt_b text;
  v_choices_b jsonb;
  v_correct_b integer;
  v_cleared boolean;
begin
  if p_user_id is null then raise exception 'Account owner required'; end if;
  if p_adventure_id = 'silent-film' then
    v_cosmetic := 'cosmetic:boss-film-slate';
    v_prompt_a := 'What does the shot after a face change?';
    v_choices_a := '["What the audience thinks the expression means","The actor''s real age","How loud the room is","The length of the film"]'::jsonb;
    v_correct_a := 0;
    v_prompt_b := 'Why can the same face suggest two different stories?';
    v_choices_b := '["The following shot gives the expression a context","Faces change when the camera moves","Only one story can be edited","Sound is required to change meaning"]'::jsonb;
    v_correct_b := 0;
  elsif p_adventure_id = 'moon-outpost' then
    v_cosmetic := 'cosmetic:boss-lunar-pin';
    v_prompt_a := 'The same takeoff speed on the Moon makes the jump…';
    v_choices_a := '["Higher and longer","Lower and shorter","The same as on Earth","Impossible without air"]'::jsonb;
    v_correct_a := 0;
    v_prompt_b := 'Why does that jump last longer?';
    v_choices_b := '["Weaker gravity slows the upward motion less quickly","The Moon has more air","The suit makes every jump shorter","Light travels slower on the Moon"]'::jsonb;
    v_correct_b := 0;
  elsif p_adventure_id = 'music-studio' then
    v_cosmetic := 'cosmetic:boss-score-ribbon';
    v_prompt_a := 'A slow, sparse major chord can hold comfort and also…';
    v_choices_a := '["Room for uncertainty","Only a chase","No feeling at all","A guaranteed fright"]'::jsonb;
    v_correct_a := 0;
    v_prompt_b := 'A gentle minor chord has to sound frightening.';
    v_choices_b := '["No. It can suggest reflection","Yes. Minor always means fear","Only if it is loud","Only in a major key"]'::jsonb;
    v_correct_b := 0;
  elsif p_adventure_id = 'art-exhibition' then
    v_cosmetic := 'cosmetic:boss-gallery-frame';
    v_prompt_a := 'Larger, clearer nearby details suggest…';
    v_choices_a := '["Depth","That the paint is still wet","A flat pattern only","The title of the piece"]'::jsonb;
    v_correct_a := 0;
    v_prompt_b := 'A shape that blocks another is usually read as…';
    v_choices_b := '["Closer","Farther away","The same distance","Outside the picture"]'::jsonb;
    v_correct_b := 0;
  else
    raise exception 'Invalid adventure';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Profile required';
  end if;
  select exists (
    select 1 from public.nova_adventure_bosses where user_id = p_user_id and adventure_id = p_adventure_id
  ) into v_cleared;

  if p_a is null and p_b is null then
    if v_cleared then
      return jsonb_build_object('status', 'cleared', 'adventure_id', p_adventure_id, 'cosmetic', v_cosmetic, 'chapter', 2);
    end if;
    return jsonb_build_object('status', 'quiz', 'adventure_id', p_adventure_id, 'prompts', jsonb_build_array(
      jsonb_build_object('prompt', v_prompt_a, 'choices', v_choices_a),
      jsonb_build_object('prompt', v_prompt_b, 'choices', v_choices_b)
    ));
  end if;
  if p_a is null or p_b is null or p_a not between 0 and 3 or p_b not between 0 and 3 then
    raise exception 'Invalid boss answer';
  end if;
  if v_cleared then
    return jsonb_build_object('status', 'duplicate', 'adventure_id', p_adventure_id, 'cosmetic', v_cosmetic, 'chapter', 2);
  end if;
  if p_a <> v_correct_a or p_b <> v_correct_b then
    return jsonb_build_object('status', 'incorrect', 'adventure_id', p_adventure_id);
  end if;

  update public.profiles
  set purchases = coalesce(purchases, '{}'::jsonb) || jsonb_build_object(v_cosmetic, true)
  where id = p_user_id;
  if pg_catalog.to_regclass('public.purchases') is not null then
    execute $q$
      insert into public.purchases(user_id, item_id, source)
      select $1, $2, 'boss'
      where not exists (
        select 1 from public.purchases existing
        where existing.user_id = $1 and existing.item_id = $2
      )
    $q$ using p_user_id, v_cosmetic;
  end if;
  insert into public.nova_adventure_bosses(user_id, adventure_id, cosmetic_id)
  values (p_user_id, p_adventure_id, v_cosmetic);
  return jsonb_build_object('status', 'applied', 'adventure_id', p_adventure_id, 'cosmetic', v_cosmetic, 'chapter', 2);
exception
  when unique_violation then
    return jsonb_build_object('status', 'duplicate', 'adventure_id', p_adventure_id, 'cosmetic', v_cosmetic, 'chapter', 2);
end;
$$;

revoke all on function public.nova_adventure_boss(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.nova_adventure_boss(uuid, text, integer, integer) to service_role;

-- Same account erasure as the companion migration, plus the evening tables.
create or replace function public.nova_erase_account_data(p_owner uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_owner is null then raise exception 'Account owner required'; end if;
  if pg_catalog.to_regclass('public.nova_ask_write_receipts') is not null then
    delete from public.nova_ask_write_receipts where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.nova_ai_consents') is not null then
    delete from public.nova_ai_consents where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.ai_memory_summaries') is not null then
    delete from public.ai_memory_summaries where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.ask_messages') is not null then
    delete from public.ask_messages where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.transactions') is not null then
    delete from public.transactions where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.companion_friendship_daily') is not null then
    delete from public.companion_friendship_daily where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.companion_friendship') is not null then
    delete from public.companion_friendship where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.journal_time_capsules') is not null then
    delete from public.journal_time_capsules where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.nova_campfire') is not null then
    delete from public.nova_campfire where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.nova_adventure_bosses') is not null then
    delete from public.nova_adventure_bosses where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.journal_notes') is not null then
    delete from public.journal_notes where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.journal_mutation_cursors') is not null then
    delete from public.journal_mutation_cursors where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.nova_archive_verification') is not null then
    delete from public.nova_archive_verification where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.username_change_history') is not null then
    delete from public.username_change_history where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.parent_corner_pins') is not null then
    delete from public.parent_corner_pins where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.economy_streak_state') is not null then
    delete from public.economy_streak_state where user_id = p_owner;
  end if;
  if pg_catalog.to_regclass('public.profiles') is not null then
    delete from public.profiles where id = p_owner;
  end if;
  return true;
end;
$$;

revoke all on function public.nova_erase_account_data(uuid) from public, anon, authenticated;
grant execute on function public.nova_erase_account_data(uuid) to service_role;

commit;
