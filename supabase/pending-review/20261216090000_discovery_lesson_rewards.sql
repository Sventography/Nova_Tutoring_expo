-- Review only. Fixed award for each first completion, no practice requirement.
-- Completion is self-reported. The server restricts the catalog and number of credits.
begin;
-- Reuse the wallet ledger. Each event key is unique to the account and lesson.
create function public.nova_complete_discovery_lesson(p_user_id uuid, p_lesson_id text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  prior_balance bigint;
  new_balance bigint;
  net bigint;
  receipt jsonb;
begin
  if p_user_id is null or p_lesson_id is null or p_lesson_id not in (
    'film-cut', 'film-sound', 'art-color', 'art-depth', 'music-octave',
    'music-mood', 'space-gravity', 'space-light', 'astro-history', 'astro-calendar',
    'science-shadow', 'science-ice', 'math-scale', 'math-chance', 'history-sources',
    'history-map', 'tech-search', 'tech-pixels', 'writing-pov', 'writing-payoff',
    'film-framing', 'film-lens', 'film-light', 'film-continuity', 'film-montage',
    'film-foley', 'film-pace', 'film-palette', 'art-negative', 'art-value',
    'art-palette', 'art-perspective', 'art-texture', 'art-composition', 'art-symmetry',
    'art-layers', 'music-rhythm', 'music-timbre', 'music-dynamics', 'music-tempo',
    'music-motif', 'music-meter', 'music-inversion', 'music-rest', 'space-phases',
    'space-eclipse', 'space-orbit', 'space-seasons', 'space-spectra', 'space-lightyear',
    'space-transit', 'space-galaxy', 'astro-zodiac', 'astro-constellations', 'astro-precession',
    'astro-seasons', 'astro-lunar', 'astro-symbols', 'astro-evidence', 'astro-almanacs',
    'science-waves', 'science-light', 'science-force', 'science-density', 'science-heat',
    'science-plants', 'science-mixtures', 'science-variables', 'math-fractions', 'math-rates',
    'math-symmetry', 'math-patterns', 'math-percent', 'math-average', 'math-geometry',
    'math-graphs', 'history-chronology', 'history-artifacts', 'history-trade', 'history-agriculture',
    'history-printing', 'history-oral', 'history-causes', 'history-maps', 'tech-algorithm',
    'tech-binary', 'tech-compression', 'tech-networks', 'tech-debug', 'tech-encryption',
    'tech-accessibility', 'tech-sampling', 'writing-dialogue', 'writing-character', 'writing-tension',
    'writing-symbol', 'writing-pacing', 'writing-setting', 'writing-revision', 'writing-theme'
  ) then raise exception 'Unknown lesson or learner'; end if;

  select coalesce(coins,0) into strict prior_balance from public.profiles where id=p_user_id for update;
  receipt := public.nova_wallet_record(
    p_user_id, 'discovery_lesson:' || p_user_id::text || ':' || p_lesson_id,
    'verified_reward', 5::bigint
  );
  if coalesce(receipt->>'status','') not in ('applied','duplicate') then
    raise exception 'Lesson credit unavailable';
  end if;

  -- A debt trigger can absorb part or all of a credit. Report only spendable coins.
  select coins into strict new_balance from public.profiles where id=p_user_id;
  net := new_balance-prior_balance;
  if net is null or net not between 0 and 5 or (receipt->>'status'='duplicate' and net<>0) then
    raise exception 'Unexpected wallet change';
  end if;
  return jsonb_build_object('status',receipt->>'status','lesson_id',p_lesson_id,
                            'balance',new_balance,'coins_awarded',net);
end;
$$;
revoke all on function public.nova_complete_discovery_lesson(uuid,text) from public,anon,authenticated;
grant execute on function public.nova_complete_discovery_lesson(uuid,text) to service_role;
commit;
