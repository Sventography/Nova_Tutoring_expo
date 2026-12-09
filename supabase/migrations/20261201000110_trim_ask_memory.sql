begin;
create or replace function public.nova_store_ask_turn(p_owner uuid, p_revision uuid, p_question text, p_answer text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.nova_ai_consents
    where user_id = p_owner and memory_revision = p_revision for share;
  if not found then return; end if;
  -- Legacy projects can have UUID keys rather than monotonic integer IDs.
  -- Give the two parts of this turn a definite order for either schema.
  insert into public.ask_messages(user_id, role, content, created_at)
    values (p_owner, 'user', p_question, statement_timestamp()),
           (p_owner, 'assistant', p_answer, statement_timestamp() + interval '1 microsecond');
end;
$$;

-- PostgREST returns numbers for integer IDs and strings for UUIDs. Keep ID
-- selection and deletion in one owner-scoped statement inside PostgreSQL.
create or replace function public.nova_trim_ask_memory(p_owner uuid, p_revision uuid, p_limit integer)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_limit is null or p_limit < 0 then raise exception 'Invalid memory limit'; end if;
  perform 1 from public.nova_ai_consents
    where user_id = p_owner and memory_revision = p_revision for share;
  if not found then return; end if;

  delete from public.ask_messages m
  where m.user_id = p_owner and m.pinned is not true and m.id in (
    select id from public.ask_messages
    where user_id = p_owner and pinned is not true
    order by created_at desc nulls last, id desc offset p_limit
  );
end;
$$;
revoke all on function public.nova_trim_ask_memory(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.nova_trim_ask_memory(uuid, uuid, integer) to service_role;
commit;
