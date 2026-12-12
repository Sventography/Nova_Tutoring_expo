begin;

-- Seven-argument requests remain compatible with earlier queues. Conditional
-- requests identify the content the learner saw and any superseded sends.
create or replace function public.nova_apply_journal_mutation(
  p_owner uuid, p_client uuid, p_sequence bigint, p_mutation uuid,
  p_op text, p_id text, p_note jsonb, p_expected jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_previous public.journal_mutation_cursors;
  v_expected public.journal_notes;
  v_note public.journal_notes;
  v_base jsonb := p_expected->'base';
  v_attempt jsonb;
  v_fork boolean := false;
  v_inserted boolean;
  v_applied boolean;
  v_status text;
begin
  if v_owner is null or v_owner is distinct from p_owner
     or coalesce(auth.jwt()->>'is_anonymous','false') = 'true' then
    raise exception 'Registered Journal owner required' using errcode = '42501';
  end if;
  if p_client is null or p_mutation is null or p_sequence is null or p_sequence not between 1 and 9007199254740991
     or p_id is null or length(p_id) not between 1 and 100 or p_op is null or p_op not in ('save','delete')
     or v_base is null or jsonb_typeof(v_base) not in ('null','object')
     or coalesce(jsonb_typeof(p_expected->'attempts'), '') <> 'array' then
    raise exception 'Invalid Journal mutation';
  end if;

  insert into public.journal_mutation_cursors(user_id, client_id, last_sequence, last_mutation)
    values(v_owner, p_client, p_sequence, p_mutation) on conflict(user_id,client_id) do nothing;
  v_inserted := found;
  select * into strict v_previous from public.journal_mutation_cursors
    where user_id = v_owner and client_id = p_client for update;

  if not v_inserted and v_previous.last_sequence >= p_sequence then
    v_status := case when v_previous.last_sequence = p_sequence and v_previous.last_mutation = p_mutation
      then 'replayed' else 'conflict' end;
  else
    -- This row is locked until the write commits. A delayed, superseded send
    -- cannot slip between choosing the base and accepting the new intent.
    for v_attempt in select value from jsonb_array_elements(p_expected->'attempts') order by (value->>'sequence')::bigint desc
    loop
      if (v_attempt->>'client')::uuid is distinct from p_client then
        v_fork := true;
        exit;
      end if;
      if v_inserted or v_previous.last_sequence < (v_attempt->>'sequence')::bigint then
        continue;
      end if;
      if v_previous.last_sequence = (v_attempt->>'sequence')::bigint then
        if v_previous.last_mutation is distinct from (v_attempt->>'mutation')::uuid then
          v_fork := true;
        else
          v_base := v_attempt->'note';
        end if;
        exit;
      end if;
      -- The receipt only records the newest sequence. An intervening write by
      -- a restored copy makes the predecessor's delivery indeterminate.
      v_fork := true;
      exit;
    end loop;

    if not v_fork then
      v_expected := jsonb_populate_record(null::public.journal_notes, nullif(v_base,'null'::jsonb));
      v_expected.user_id := v_owner;
      v_expected.id := p_id;
      if p_op = 'save' then
        v_note := jsonb_populate_record(null::public.journal_notes, p_note);
        v_note.user_id := v_owner;
        v_note.id := p_id;
        if v_base = 'null'::jsonb then
          insert into public.journal_notes select v_note.* on conflict(user_id,id) do nothing;
        else
          update public.journal_notes j set (title,body,subject,pinned,created_at,updated_at) =
            (v_note.title,v_note.body,v_note.subject,v_note.pinned,v_note.created_at,v_note.updated_at)
            where j.user_id = v_owner and j.id = p_id and j = v_expected;
        end if;
        v_applied := found;
      else
        delete from public.journal_notes j where j.user_id = v_owner and j.id = p_id and j = v_expected;
        v_applied := found or not exists(select 1 from public.journal_notes where user_id = v_owner and id = p_id);
      end if;
    end if;
    -- A lost conflict response never lets a later retry apply this intent.
    update public.journal_mutation_cursors set last_sequence = p_sequence,
      last_mutation = case when v_applied then p_mutation else null end
      where user_id = v_owner and client_id = p_client;
    v_status := case when v_applied then 'applied' else 'changed' end;
  end if;
  return jsonb_build_object('status',v_status,'present',
    exists(select 1 from public.journal_notes where user_id = v_owner and id = p_id));
end;
$$;
revoke all on function public.nova_apply_journal_mutation(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) from public, anon;
grant execute on function public.nova_apply_journal_mutation(uuid,uuid,bigint,uuid,text,text,jsonb,jsonb) to authenticated;
commit;
