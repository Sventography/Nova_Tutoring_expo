begin;
create table if not exists public.nova_ai_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  disclosure_version text not null,
  memory_revision uuid not null default gen_random_uuid()
);
alter table public.nova_ai_consents enable row level security;
revoke all on public.nova_ai_consents from public, anon, authenticated;
grant select, insert, update, delete on public.nova_ai_consents to service_role;

-- Erasure and writes serialize on the same consent row. A request started
-- before erasure/withdrawal cannot restore old messages or their summary.
create or replace function public.nova_clear_ask_memory(p_owner uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.nova_ai_consents(user_id, disclosure_version) values(p_owner, 'none')
    on conflict(user_id) do update set memory_revision = gen_random_uuid();
  delete from public.ask_messages where user_id = p_owner;
  delete from public.ai_memory_summaries where user_id = p_owner;
end;
$$;

create or replace function public.nova_store_ask_turn(p_owner uuid, p_revision uuid, p_question text, p_answer text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.nova_ai_consents
    where user_id = p_owner and memory_revision = p_revision for share;
  if not found then return; end if;
  insert into public.ask_messages(user_id, role, content)
    values (p_owner, 'user', p_question), (p_owner, 'assistant', p_answer);
end;
$$;

create or replace function public.nova_store_ask_summary(p_owner uuid, p_revision uuid, p_summary text,
  p_limit integer, p_count integer, p_compacted_at timestamptz, p_model text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.nova_ai_consents
    where user_id = p_owner and memory_revision = p_revision for share;
  if not found then return; end if;
  insert into public.ai_memory_summaries(user_id, summary, source_memory_limit,
    summarized_message_count, last_compacted_message_at, model)
  values(p_owner, p_summary, p_limit, p_count, p_compacted_at, p_model)
  on conflict(user_id) do update set summary = excluded.summary,
    source_memory_limit = excluded.source_memory_limit,
    summarized_message_count = excluded.summarized_message_count,
    last_compacted_message_at = excluded.last_compacted_message_at, model = excluded.model;
end;
$$;

revoke all on function public.nova_clear_ask_memory(uuid),
  public.nova_store_ask_turn(uuid, uuid, text, text),
  public.nova_store_ask_summary(uuid, uuid, text, integer, integer, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.nova_clear_ask_memory(uuid),
  public.nova_store_ask_turn(uuid, uuid, text, text),
  public.nova_store_ask_summary(uuid, uuid, text, integer, integer, timestamptz, text)
  to service_role;
commit;
