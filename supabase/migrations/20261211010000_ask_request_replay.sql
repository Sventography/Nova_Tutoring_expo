begin;

-- Never delete/reuse a turn key while the account exists. Payloads are short-lived;
-- the content-free tombstone is what prevents redispatch after expiry or revocation.
create table public.nova_ask_replays (
  user_id uuid not null references auth.users(id) on delete cascade,
  turn_id uuid not null,
  stage text not null check (stage in ('ask','transcribe','voice')),
  revision uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  executor uuid not null,
  state text not null default 'processing' check (state in ('processing','complete','expired','revoked')),
  status integer,
  result jsonb,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours'),
  primary key (user_id, turn_id, stage),
  check ((state = 'complete' and status between 200 and 599 and jsonb_typeof(result) = 'object')
    or (state <> 'complete' and result is null))
);
alter table public.nova_ask_replays enable row level security;
revoke all on public.nova_ask_replays from public, anon, authenticated;
grant select, insert, update, delete on public.nova_ask_replays to service_role;
create index nova_ask_replays_expiry on public.nova_ask_replays(expires_at) where result is not null;

create function public.nova_ask_replay_read(p_owner uuid, p_revision uuid, p_turn uuid, p_stage text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.nova_ask_replays;
begin
  -- Same lock order as clear/withdraw/claim/complete; never return erased content.
  perform 1 from public.nova_ai_consents where user_id=p_owner and memory_revision=p_revision
    and disclosure_version='ask-openai-v1' for update;
  if not found then return jsonb_build_object('state','revoked'); end if;
  select * into r from public.nova_ask_replays where user_id=p_owner and turn_id=p_turn and stage=p_stage for update;
  if not found then return jsonb_build_object('state','new'); end if;
  if r.revision <> p_revision or r.state='revoked' then return jsonb_build_object('state','revoked'); end if;
  if r.expires_at <= clock_timestamp() or r.state='expired' then
    update public.nova_ask_replays set state='expired',result=null,status=null
      where user_id=p_owner and turn_id=p_turn and stage=p_stage;
    return jsonb_build_object('state','expired');
  end if;
  return jsonb_build_object('state',r.state,'status',r.status,'result',r.result);
end;
$$;

create function public.nova_ask_replay_claim(p_owner uuid,p_revision uuid,p_turn uuid,p_stage text,p_fingerprint text,p_executor uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.nova_ask_replays; snapshot jsonb;
begin
  if p_stage not in ('ask','transcribe','voice') or p_fingerprint !~ '^[0-9a-f]{64}$' or p_executor is null then
    raise exception 'Invalid replay intent';
  end if;
  snapshot := public.nova_ask_replay_read(p_owner,p_revision,p_turn,p_stage);
  if snapshot->>'state'='revoked' then return snapshot; end if;
  insert into public.nova_ask_replays(user_id,turn_id,stage,revision,fingerprint,executor)
    values(p_owner,p_turn,p_stage,p_revision,p_fingerprint,p_executor) on conflict do nothing;
  if found then return jsonb_build_object('state','acquired'); end if;
  select * into strict r from public.nova_ask_replays where user_id=p_owner and turn_id=p_turn and stage=p_stage;
  if r.fingerprint <> p_fingerprint then return jsonb_build_object('state','conflict'); end if;
  -- Even a repeated executor token may NOT acquire twice after a lost RPC reply.
  return snapshot;
end;
$$;

create function public.nova_ask_replay_complete(p_owner uuid,p_revision uuid,p_turn uuid,p_stage text,p_executor uuid,p_status integer,p_result jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare r public.nova_ask_replays; snapshot jsonb;
begin
  if p_status not between 200 and 599 or jsonb_typeof(p_result) <> 'object'
    or octet_length(p_result::text)>1000000 then raise exception 'Invalid replay result'; end if;
  snapshot := public.nova_ask_replay_read(p_owner,p_revision,p_turn,p_stage);
  if snapshot->>'state' not in ('processing','complete') then return false; end if;
  select * into strict r from public.nova_ask_replays where user_id=p_owner and turn_id=p_turn and stage=p_stage;
  if r.executor <> p_executor then return false; end if;
  if r.state='complete' then return r.status=p_status and r.result=p_result; end if;
  update public.nova_ask_replays set state='complete',status=p_status,result=p_result
    where user_id=p_owner and turn_id=p_turn and stage=p_stage;
  return true;
end;
$$;

-- Clear/withdraw must erase cached answers and transcripts, including inflight writers.
-- Retain only a tombstone until account deletion, which cascades the whole receipt.
-- Definer is necessary for auth.users cascade initiated by the restricted Auth
-- admin role; it has no direct access to the replay table. No caller arguments.
create function public.nova_scrub_ask_replays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.nova_ask_replays set state='revoked',result=null,status=null where user_id=old.user_id;
  return null;
end;
$$;
create trigger nova_scrub_ask_replays_on_delete after delete on public.nova_ai_consents
  for each row execute function public.nova_scrub_ask_replays();
create trigger nova_scrub_ask_replays_on_revision after update of memory_revision,disclosure_version on public.nova_ai_consents
  for each row when (old.memory_revision is distinct from new.memory_revision or old.disclosure_version is distinct from new.disclosure_version)
  execute function public.nova_scrub_ask_replays();

-- Run through the authorized housekeeping process at rollout. Reads also expire
-- lazily. No scheduler/hosted change is installed by this migration file.
create function public.nova_expire_ask_replays() returns bigint
language plpgsql security invoker set search_path = '' as $$
declare changed bigint;
begin
  update public.nova_ask_replays set state='expired',result=null,status=null
    where expires_at <= clock_timestamp() and state in ('processing','complete');
  get diagnostics changed = row_count;
  return changed;
end;
$$;
revoke all on function public.nova_ask_replay_read(uuid,uuid,uuid,text),
  public.nova_ask_replay_claim(uuid,uuid,uuid,text,text,uuid),
  public.nova_ask_replay_complete(uuid,uuid,uuid,text,uuid,integer,jsonb),
  public.nova_expire_ask_replays(),public.nova_scrub_ask_replays() from public,anon,authenticated;
grant execute on function public.nova_ask_replay_read(uuid,uuid,uuid,text),
  public.nova_ask_replay_claim(uuid,uuid,uuid,text,text,uuid),
  public.nova_ask_replay_complete(uuid,uuid,uuid,text,uuid,integer,jsonb),
  public.nova_expire_ask_replays(),public.nova_scrub_ask_replays() to service_role;
commit;
