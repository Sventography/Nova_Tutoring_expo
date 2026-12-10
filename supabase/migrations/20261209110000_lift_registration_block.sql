-- Re-open account creation (approved by Eric, 2026-12-09).
-- 20261201081000 added a BEFORE INSERT trigger on auth.users that rejected
-- every signup unless app_metadata.nova_registration_eligible = true, which no
-- client or server path sets. Only the trigger is dropped; the function
-- public.nova_require_registration_eligibility() is kept so this is reversible:
--   create trigger nova_require_registration_eligibility before insert on auth.users
--     for each row execute function public.nova_require_registration_eligibility();
begin;
drop trigger if exists nova_require_registration_eligibility on auth.users;
-- The function is only meaningful as a trigger; nobody should call it directly.
revoke all on function public.nova_require_registration_eligibility() from public, anon, authenticated;
commit;
