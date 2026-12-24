-- Runs that survive a lost connection (WO-ASA-QA-FIXES-001), checked by scripts/test-db.mjs.
\set ON_ERROR_STOP on
create or replace function pg_temp.eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL % : got %, want %', what, got, want; end if;
  raise notice 'ok %', what; end $$;
create or replace function pg_temp.newuser(e text, credits int) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email) values (u, e);
  insert into public.user_profiles (id, email, credits_remaining) values (u, e, credits); return u; end $$;
do $t$
declare u uuid := pg_temp.newuser('job@t', 5); v uuid := pg_temp.newuser('other@t', 5); k uuid := gen_random_uuid(); k2 uuid; j jsonb; n int;
  hist jsonb := '{"methodology":"Growth & Quality","snapshots":[{"ticker":"A","price":12.5,"price_entered_on":"2026-12-20"}],"recommendation":{},"comparative_analysis":null,"plain_summary":"x"}';
begin
  j := public.start_job(u, k, array['A','B','C'], true, true, '{"tickers":["A","B","C"]}');
  perform pg_temp.eq('job charged', (j->>'credits_remaining')::int, 2);
  perform pg_temp.eq('compare decided by the plan, stored on the job', (select input->>'compare' from public.analysis_jobs where id = k), 'false');
  j := public.start_job(u, k, array['A','B','C'], true, true, '{"tickers":["A","B","C"]}');
  perform pg_temp.eq('same request again: same job', (j->>'existing')::boolean, true);
  perform pg_temp.eq('and no second charge', (select credits_remaining from public.user_profiles where id = u), 2);
  j := public.start_job(v, k, array['A'], false, true, '{}');
  perform pg_temp.eq('someone else cannot use the id', j->>'reason', 'not_yours');
  perform pg_temp.eq('and is not charged', (select credits_remaining from public.user_profiles where id = v), 5);
  select count(*) into n from public.claim_job(k, 45);
  perform pg_temp.eq('a live job cannot be taken over', n, 0);
  update public.analysis_jobs set beat_at = now() - interval '46 seconds' where id = k;
  select count(*) into n from public.claim_job(k, 45);
  perform pg_temp.eq('an abandoned one can', n, 1);
  select count(*) into n from public.claim_job(k, 45);
  perform pg_temp.eq('by one server only', n, 0);
  j := public.finish_job(k, '[]', '{"a":1}', array['A'], hist);
  perform pg_temp.eq('undelivered tickers refunded', (j->'balance'->>'credits_remaining')::int, 4);
  perform pg_temp.eq('report saved to History', (select count(*)::int from public.analysis_history where user_id = u), 1);
  j := public.finish_job(k, '[]', '{"a":2}', array['A','B','C'], hist);
  perform pg_temp.eq('finishing twice keeps the first result', (j->>'a')::int, 1);
  perform pg_temp.eq('one refund', (select credits_remaining from public.user_profiles where id = u), 4);
  perform pg_temp.eq('one report', (select count(*)::int from public.analysis_history where user_id = u), 1);
  -- free re-run
  k2 := gen_random_uuid();
  j := public.start_job(u, k2, array['A'], false, false, '{}');
  j := public.finish_job(k2, '[]', '{}', array['A'], hist);
  perform pg_temp.eq('a re-run is free', (select credits_remaining from public.user_profiles where id = u), 4);
  -- nothing delivered: full refund, nothing saved
  k2 := gen_random_uuid();
  j := public.start_job(u, k2, array['A','B'], false, true, '{}');
  j := public.finish_job(k2, '[]', '{}', '{}', null);
  perform pg_temp.eq('a failed run is refunded in full', (j->'balance'->>'credits_remaining')::int, 4);
  perform pg_temp.eq('and saves nothing', (select count(*)::int from public.analysis_history where user_id = u), 2);
  j := public.start_job(u, gen_random_uuid(), array['1','2','3','4','5'], false, true, '{}');
  perform pg_temp.eq('over balance refused', j->>'reason', 'insufficient');
  perform public.start_job(u, gen_random_uuid(), array['A'], false, false, '{}') from generate_series(1, 3);
  j := public.start_job(u, gen_random_uuid(), array['A'], false, false, '{}');
  perform pg_temp.eq('at most three at once', j->>'reason', 'busy');
end $t$;

-- The last price comes only from the caller's own reports.
insert into public.analysis_history (user_id, tickers, snapshots) select id, array['A','B'], '[{"ticker":"A","price":99,"price_entered_on":"2026-12-24"},{"ticker":"B","price":7}]' from public.user_profiles where email = 'job@t';
insert into public.analysis_history (user_id, tickers, snapshots) select id, array['A'], '[{"ticker":"A","price":55,"price_entered_on":"2026-12-24"}]' from public.user_profiles where email = 'other@t';
insert into public.analysis_history (user_id, tickers, snapshots) select id, array['A'], '{"ticker":"A"}' from public.user_profiles where email = 'job@t';
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, false), set_config('request.jwt.claim.sub', id::text, false) as sub from public.user_profiles where email = 'job@t' \gset
set role authenticated;
select pg_temp.eq('newest own price', (select string_agg(ticker || '=' || price || '@' || entered_on, ',') from public.my_last_prices(array['A','B'])), 'A=99@2026-12-24');
do $d$ begin
  begin perform public.start_job(auth.uid(), gen_random_uuid(), array['A'], false, false, '{}'); raise exception 'FAIL browser can start jobs';
  exception when insufficient_privilege then raise notice 'ok the browser cannot call the server functions'; end;
  begin perform count(*) from public.analysis_jobs; raise exception 'FAIL browser can read jobs';
  exception when insufficient_privilege then raise notice 'ok nor read the jobs table'; end;
end $d$;
reset role;
