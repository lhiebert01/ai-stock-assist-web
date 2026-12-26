-- Closing prices and the monthly request count (WO-ASA-MARKETSTACK-001), checked by scripts/test-db.mjs.
\set ON_ERROR_STOP on
create or replace function pg_temp.eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL % : got %, want %', what, got, want; end if;
  raise notice 'ok %', what; end $$;
do $t$
declare u uuid := gen_random_uuid(); m text := to_char(now() at time zone 'utc', 'YYYY-MM'); r record; f text;
begin
  perform pg_temp.eq('first request of a month is counted', public.price_feed_take(1, 9000), true);
  perform pg_temp.eq('count', (select used from public.price_feed_usage where month = m), 1);
  update public.price_feed_usage set used = 8999 where month = m;
  perform pg_temp.eq('two more would pass the limit', public.price_feed_take(2, 9000), false);
  perform pg_temp.eq('a refused request is not counted', (select used from public.price_feed_usage where month = m), 8999);
  perform pg_temp.eq('request 9,000 is allowed', public.price_feed_take(1, 9000), true);
  perform pg_temp.eq('request 9,001 is not', public.price_feed_take(1, 9000), false);
  update public.price_feed_usage set used = 5 where month = m;
  perform public.price_feed_seen(9000);
  perform pg_temp.eq('the source''s own count also stops us', public.price_feed_take(1, 9000), false);
  begin
    perform public.price_feed_take(-5, 9000);
    raise exception 'FAIL a negative count was accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok a negative count is refused';
  end;
  delete from public.price_feed_usage;

  -- Browsers reach none of it.
  for r in select unnest(array['anon','authenticated']) as role loop
    perform pg_temp.eq(r.role || ' cannot read prices', has_table_privilege(r.role, 'public.price_history', 'select'), false);
    perform pg_temp.eq(r.role || ' cannot read the count', has_table_privilege(r.role, 'public.price_feed_usage', 'select'), false);
    perform pg_temp.eq(r.role || ' cannot count requests', has_function_privilege(r.role, 'public.price_feed_take(integer,integer)', 'execute'), false);
    perform pg_temp.eq(r.role || ' cannot set the count', has_function_privilege(r.role, 'public.price_feed_seen(integer)', 'execute'), false);
  end loop;
  perform pg_temp.eq('row level security is on', (select bool_and(relrowsecurity) from pg_class where oid in ('public.price_history'::regclass, 'public.price_feed_usage'::regclass)), true);

  -- The remembered price is the last one TYPED.
  insert into auth.users (id, email) values (u, 'close@t');
  insert into public.user_profiles (id, email) values (u, 'close@t');
  insert into public.analysis_history (user_id, tickers, methodology, snapshots, created_at) values
    (u, array['VZ'], 'Growth & Quality', '[{"ticker":"VZ","price":50.10,"price_entered_on":"2026-12-20"}]', now() - interval '2 days'),
    (u, array['VZ'], 'Growth & Quality', '[{"ticker":"VZ","price":51.29,"price_entered_on":"2026-12-26","price_close_on":"2026-12-24"}]', now());
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform pg_temp.eq('a chosen close is not offered as your last price', (select price from public.my_last_prices(array['VZ'])), 50.10);
end $t$;
