begin;

-- Flask supplies only the UUID returned by Supabase Auth for the bearer.
-- Keep app data deletion atomic and preserve the login on a schema/permission error.
-- Each delete is skipped when that table is not installed yet, so this can be
-- applied and called before every later account table exists. Later migrations
-- replace this function with the same deletes plus the tables they add.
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
  -- This historical table was never installed in some projects. Check the
  -- database itself so a transient API/schema-cache failure cannot skip a table.
  if pg_catalog.to_regclass('public.username_change_history') is not null then
    delete from public.username_change_history where user_id = p_owner;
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
