-- Install after Journal and the verified wallet on isolated staging.
begin;
create or replace function public.nova_night_studio_reward(p_user_id uuid,p_lesson_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt jsonb; event text;
begin
 if p_user_id is null or p_lesson_id is null or p_lesson_id !~ '^[a-z0-9-]{1,60}$' then raise exception 'Invalid lesson'; end if;
 event := 'night_studio:' || p_user_id::text || ':' || p_lesson_id;
 -- A retry after the first transaction committed remains valid even if the
 -- learner subsequently deleted the original note.
 if not exists(select 1 from public.transactions where event_key=event and user_id=p_user_id) and
    not exists(select 1 from public.journal_notes where user_id=p_user_id and id='night-studio-'||p_lesson_id) then
   return jsonb_build_object('status','note_pending');
 end if;
 receipt := public.nova_wallet_record(p_user_id,event,'verified_reward',8);
 return receipt || jsonb_build_object('lesson_id',p_lesson_id);
end; $$;
revoke all on function public.nova_night_studio_reward(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_night_studio_reward(uuid,text) to service_role;
commit;
