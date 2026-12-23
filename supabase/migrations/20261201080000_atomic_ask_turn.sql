begin;

-- A temporary, content-free receipt handles a lost response even if a later
-- turn already trimmed both messages. Withdrawal/account erasure cascades.
create table if not exists public.nova_ask_write_receipts (
  user_id uuid not null references public.nova_ai_consents(user_id) on delete cascade,
  request_id uuid not null,
  expires_at timestamptz not null,
  primary key (user_id, request_id)
);
alter table public.nova_ask_write_receipts enable row level security;
revoke all on public.nova_ask_write_receipts from public, anon, authenticated;
grant select, insert, delete on public.nova_ask_write_receipts to service_role;

create or replace function public.nova_save_ask_turn(p_owner uuid, p_revision uuid, p_request uuid,
  p_started_at timestamptz, p_question text, p_answer text, p_limit integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_request is null or p_started_at is null then
    raise exception 'Invalid tutoring memory request';
  end if;
  -- Serialize writes and trimming from concurrent servers with an explicit clear.
  perform 1 from public.nova_ai_consents where user_id = p_owner and memory_revision = p_revision
    and disclosure_version = 'ask-openai-v1' for update;
  if not found then return false; end if;
  if p_started_at + interval '10 minutes' <= clock_timestamp()
    or p_started_at > clock_timestamp() + interval '1 minute' then return false; end if;

  delete from public.nova_ask_write_receipts where user_id = p_owner and expires_at <= clock_timestamp();
  insert into public.nova_ask_write_receipts(user_id, request_id, expires_at)
    values (p_owner, p_request, p_started_at + interval '10 minutes')
    on conflict do nothing;
  if not found then return true; end if;

  perform public.nova_store_ask_turn(p_owner, p_revision, p_question, p_answer);
  perform public.nova_trim_ask_memory(p_owner, p_revision, p_limit);
  return true;
end;
$$;
revoke all on function public.nova_save_ask_turn(uuid,uuid,uuid,timestamptz,text,text,integer) from public, anon, authenticated;
grant execute on function public.nova_save_ask_turn(uuid,uuid,uuid,timestamptz,text,text,integer) to service_role;

create or replace function public.nova_clear_ask_memory(p_owner uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.nova_ai_consents(user_id, disclosure_version) values(p_owner, 'none')
    on conflict(user_id) do update set memory_revision = gen_random_uuid();
  delete from public.ask_messages where user_id = p_owner;
  delete from public.ai_memory_summaries where user_id = p_owner;
  delete from public.nova_ask_write_receipts where user_id = p_owner;
end;
$$;

-- A repeated clear acknowledges the original intent. A clear started against a
-- different revision must be confirmed again before it may erase newer turns.
alter table public.nova_ai_consents add column if not exists last_memory_clear uuid;
create or replace function public.nova_begin_ask_clear(p_owner uuid) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare revision uuid;
begin
  insert into public.nova_ai_consents(user_id, disclosure_version) values (p_owner, 'none')
    on conflict do nothing;
  select memory_revision into strict revision from public.nova_ai_consents where user_id = p_owner;
  return jsonb_build_object('revision', revision, 'request_id', gen_random_uuid());
end;
$$;
create or replace function public.nova_finish_ask_clear(p_owner uuid, p_revision uuid, p_request uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare current_revision uuid; last_request uuid;
begin
  if p_request is null or p_revision is null then return false; end if;
  select memory_revision, last_memory_clear into current_revision, last_request
    from public.nova_ai_consents where user_id = p_owner for update;
  if not found then return false; end if;
  if last_request = p_request then return true; end if;
  if current_revision <> p_revision then return false; end if;
  perform public.nova_clear_ask_memory(p_owner);
  update public.nova_ai_consents set last_memory_clear = p_request where user_id = p_owner;
  return true;
end;
$$;
revoke all on function public.nova_begin_ask_clear(uuid),
  public.nova_finish_ask_clear(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.nova_begin_ask_clear(uuid),
  public.nova_finish_ask_clear(uuid,uuid,uuid) to service_role;
commit;
