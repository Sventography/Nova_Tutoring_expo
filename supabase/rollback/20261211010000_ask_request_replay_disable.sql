begin;
-- Fail closed for keyed clients. Preserve receipts/tombstones: dropping them could
-- let an already processed key execute again after a later forward rollout.
-- Existing unkeyed binaries are unchanged; never claim replay protection for them.
revoke execute on function public.nova_ask_replay_read(uuid,uuid,uuid,text),
  public.nova_ask_replay_claim(uuid,uuid,uuid,text,text,uuid),
  public.nova_ask_replay_complete(uuid,uuid,uuid,text,uuid,integer,jsonb) from service_role;
-- Keep scrub triggers and expiry housekeeping active for privacy.
commit;
