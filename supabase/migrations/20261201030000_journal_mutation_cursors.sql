begin;

-- One high-water mark per signed-in account and client installation. No note IDs,
-- text or per-edit history are retained. Old devices can retry without a TTL.
create table if not exists public.journal_mutation_cursors (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null,
  last_sequence bigint not null check (last_sequence > 0),
  primary key (user_id, client_id)
);
alter table public.journal_mutation_cursors enable row level security;
revoke all on public.journal_mutation_cursors from public, anon, authenticated;
grant select, delete on public.journal_mutation_cursors to service_role;

create or replace function public.nova_apply_journal_mutation(
  p_owner uuid, p_client uuid, p_sequence bigint, p_op text, p_id text, p_note jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_new boolean;
begin
  if v_owner is null or v_owner is distinct from p_owner
     or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Registered Journal owner required' using errcode = '42501';
  end if;
  if p_client is null or p_sequence is null or p_sequence < 1 or p_sequence > 9007199254740991
     or p_id is null or length(p_id) not between 1 and 100
     or p_op is null or p_op not in ('save', 'delete', 'confirm') then
    raise exception 'Invalid Journal operation';
  end if;
  if p_op = 'confirm' then
    perform 1 from public.journal_mutation_cursors
      where user_id = v_owner and client_id = p_client and last_sequence >= p_sequence;
    if not found then raise exception 'Unconfirmed Journal operation'; end if;
    v_new := false;
  else
    -- Concurrent requests for this installation serialize on this row. A failure
    -- changing journal_notes rolls the cursor back in the very same transaction.
    insert into public.journal_mutation_cursors as c (user_id, client_id, last_sequence)
      values (v_owner, p_client, p_sequence)
      on conflict (user_id, client_id) do update set last_sequence = excluded.last_sequence
      where c.last_sequence < excluded.last_sequence;
    v_new := found;
    if v_new and p_op = 'save' then
      insert into public.journal_notes (user_id, id, title, subject, body, pinned, created_at, updated_at)
        values (v_owner, p_id, p_note->>'title', p_note->>'subject', p_note->>'body',
          (p_note->>'pinned')::boolean, (p_note->>'created_at')::timestamptz, (p_note->>'updated_at')::timestamptz)
        on conflict (user_id, id) do update set title = excluded.title, subject = excluded.subject,
          body = excluded.body, pinned = excluded.pinned, created_at = excluded.created_at, updated_at = excluded.updated_at;
    elsif v_new and p_op = 'delete' then
      delete from public.journal_notes where user_id = v_owner and id = p_id;
    end if;
  end if;
  return pg_catalog.jsonb_build_object('status', case when v_new then 'applied' else 'replayed' end,
    'present', exists(select 1 from public.journal_notes where user_id = v_owner and id = p_id));
end;
$$;
revoke all on function public.nova_apply_journal_mutation(uuid,uuid,bigint,text,text,jsonb) from public, anon;
grant execute on function public.nova_apply_journal_mutation(uuid,uuid,bigint,text,text,jsonb) to authenticated;

commit;
