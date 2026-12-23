begin;

-- Unreleased cursor-only candidates could not distinguish divergent device restores.
-- Retain their cursor positions, but never acknowledge a new intent by sequence alone.
alter table public.journal_mutation_cursors add column if not exists last_mutation uuid;
drop function if exists public.nova_apply_journal_mutation(uuid,uuid,bigint,text,text,jsonb);

create or replace function public.nova_apply_journal_mutation(
  p_owner uuid, p_client uuid, p_sequence bigint, p_mutation uuid, p_op text, p_id text, p_note jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_new boolean;
  v_status text;
begin
  if v_owner is null or v_owner is distinct from p_owner
     or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Registered Journal owner required' using errcode = '42501';
  end if;
  if p_client is null or p_mutation is null or p_sequence is null or p_sequence < 1 or p_sequence > 9007199254740991
     or p_id is null or length(p_id) not between 1 and 100
     or p_op is null or p_op not in ('save', 'delete', 'confirm') then
    raise exception 'Invalid Journal operation';
  end if;
  if p_op = 'confirm' then
    perform 1 from public.journal_mutation_cursors
      where user_id = v_owner and client_id = p_client and last_sequence >= p_sequence;
    if not found then raise exception 'Unconfirmed Journal operation'; end if;
    -- Only clients with a durably acknowledged write use this read-only check.
    v_status := 'replayed';
  else
    -- Concurrent requests for this installation serialize on this row. A failure
    -- changing journal_notes rolls the cursor back in the very same transaction.
    insert into public.journal_mutation_cursors as c (user_id, client_id, last_sequence, last_mutation)
      values (v_owner, p_client, p_sequence, p_mutation)
      on conflict (user_id, client_id) do update set last_sequence = excluded.last_sequence, last_mutation = excluded.last_mutation
      where c.last_sequence < excluded.last_sequence;
    v_new := found;
    if v_new then
      v_status := 'applied';
    else
      select case when last_sequence = p_sequence and last_mutation = p_mutation
                  then 'replayed' else 'conflict' end into v_status
        from public.journal_mutation_cursors where user_id = v_owner and client_id = p_client;
    end if;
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
  return pg_catalog.jsonb_build_object('status', v_status,
    'present', exists(select 1 from public.journal_notes where user_id = v_owner and id = p_id));
end;
$$;
revoke all on function public.nova_apply_journal_mutation(uuid,uuid,bigint,uuid,text,text,jsonb) from public, anon;
grant execute on function public.nova_apply_journal_mutation(uuid,uuid,bigint,uuid,text,text,jsonb) to authenticated;

commit;
