-- Down script for 20261209110000_lift_registration_block.sql. NOT a migration.
-- WARNING: re-running the (idempotent) up migration 20261209110000 after this
-- down script lifts the block again. Don't re-push or re-apply it unless intended.
-- Re-blocks every signup unless app_metadata.nova_registration_eligible = true.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '120s';
drop trigger if exists nova_require_registration_eligibility on auth.users;
create trigger nova_require_registration_eligibility before insert on auth.users
  for each row execute function public.nova_require_registration_eligibility();
delete from supabase_migrations.schema_migrations where version = '20261209110000';
commit;
