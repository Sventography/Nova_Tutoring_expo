begin;

-- Progress PIN for Parent Corner. Only the hash and salt are stored.
-- Practice counts stay on the device with the other learning history.
-- Deleting the auth user cascades this row, and account erasure deletes it
-- before that final auth step.

create table if not exists public.parent_corner_pins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pin_hash text not null,
  pin_salt text not null,
  pin_iterations integer not null,
  updated_at timestamptz not null default now(),
  constraint parent_corner_pins_material_check check (
    pin_hash ~ '^[0-9a-f]{64}$'
    and pin_salt ~ '^[0-9a-f]{32}$'
    and pin_iterations between 1000 and 2000000
  )
);

alter table public.parent_corner_pins enable row level security;
alter table public.parent_corner_pins force row level security;

revoke all on public.parent_corner_pins from public, anon;
grant select, insert, update, delete on public.parent_corner_pins to authenticated;
grant select, insert, update, delete on public.parent_corner_pins to service_role;

drop policy if exists parent_corner_pins_select_own on public.parent_corner_pins;
create policy parent_corner_pins_select_own on public.parent_corner_pins
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists parent_corner_pins_insert_own on public.parent_corner_pins;
create policy parent_corner_pins_insert_own on public.parent_corner_pins
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists parent_corner_pins_update_own on public.parent_corner_pins;
create policy parent_corner_pins_update_own on public.parent_corner_pins
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists parent_corner_pins_delete_own on public.parent_corner_pins;
create policy parent_corner_pins_delete_own on public.parent_corner_pins
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Keep every previous account-data delete, and remove the progress PIN too.
-- Missing tables are skipped so this replacement can run before a partial install.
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
  if pg_catalog.to_regclass('public.profiles') is not null then
    delete from public.profiles where id = p_owner;
  end if;
  return true;
end;
$$;

revoke all on function public.nova_erase_account_data(uuid) from public, anon, authenticated;
grant execute on function public.nova_erase_account_data(uuid) to service_role;

commit;
