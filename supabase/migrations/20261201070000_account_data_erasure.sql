begin;

-- Flask supplies only the UUID returned by Supabase Auth for the bearer.
-- Keep app data deletion atomic and preserve the login on a schema/permission error.
create function public.nova_erase_account_data(p_owner uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_owner is null then raise exception 'Account owner required'; end if;
  delete from public.nova_ai_consents where user_id = p_owner;
  delete from public.ai_memory_summaries where user_id = p_owner;
  delete from public.ask_messages where user_id = p_owner;
  delete from public.transactions where user_id = p_owner;
  -- This historical table was never installed in some projects. Check the
  -- database itself so a transient API/schema-cache failure cannot skip a table.
  if pg_catalog.to_regclass('public.username_change_history') is not null then
    delete from public.username_change_history where user_id = p_owner;
  end if;
  delete from public.profiles where id = p_owner;
  return true;
end;
$$;

revoke all on function public.nova_erase_account_data(uuid) from public, anon, authenticated;
grant execute on function public.nova_erase_account_data(uuid) to service_role;
commit;
