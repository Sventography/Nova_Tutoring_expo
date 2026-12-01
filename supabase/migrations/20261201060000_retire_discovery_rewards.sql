-- Upgraded installs may have either earlier Discover award entry point.
-- Keep historical wallet balances, ledger receipts and prior engagement records.
begin;
drop function if exists public.nova_mark_discovery_streak(date);
drop function if exists public.nova_claim_discovery_streak(uuid);
commit;
