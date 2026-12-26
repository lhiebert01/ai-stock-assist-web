#!/usr/bin/env node
// Runs tests/plans.sql, tests/jobs.sql and tests/prices.sql, then a burst of simultaneous requests, against a throwaway local database.
// Never touches production. Needs Docker.   npm run test:db
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
const run = promisify(execFile);
const NAME = `asa-test-db-${process.pid}`;
const IMAGE = 'supabase/postgres:17.6.1.155';
const MIG = 'supabase/migrations/20261223_plans_and_atomic_allowance.sql';
const MIG2 = 'supabase/migrations/20261224_analysis_jobs.sql';
const MIG3 = 'supabase/migrations/20261226_price_feed.sql';
const HISTORY = 'supabase/migrations/2026-07-08-watchlists-and-history.sql';
const GRANTS = 'supabase/migrations/20261102_least_privilege_api_grants.sql';
const psql = (input) => execFileSync('docker', ['exec', '-i', NAME, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtA'], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const one = (sql) => run('docker', ['exec', NAME, 'psql', '-U', 'postgres', '-qtAc', sql]).then((r) => r.stdout.trim());

execFileSync('docker', ['run', '-d', '--rm', '--name', NAME, '-e', 'POSTGRES_PASSWORD=localtest', IMAGE], { stdio: 'ignore' });
try {
  // The image restarts once while it sets itself up: wait for three good answers in a row over TCP.
  for (let good = 0, i = 0; good < 3; i++) {
    if (i > 90) throw new Error('database did not start');
    try { execFileSync('docker', ['exec', '-e', 'PGPASSWORD=localtest', NAME, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-qtAc', 'select 1 from auth.users limit 1'], { stdio: 'ignore' }); good++; } catch { good = 0; }
    await new Promise((r) => setTimeout(r, 500));
  }
  const base = readFileSync('supabase/migration.sql', 'utf8');
  psql(base);
  psql(`insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111','buyer@old.test'),('22222222-2222-2222-2222-222222222222','free@old.test');
    insert into public.user_profiles (id, email, credits_remaining, total_purchases) values ('11111111-1111-1111-1111-111111111111','buyer@old.test',40,1),('22222222-2222-2222-2222-222222222222','free@old.test',3,0);`);
  const mig = readFileSync(MIG, 'utf8');
  psql(mig);
  psql("update public.user_profiles set credits_remaining = 40 where email = 'buyer@old.test'");
  psql(mig); // a second run must change nothing
  psql(readFileSync(HISTORY, 'utf8'));
  psql(readFileSync(GRANTS, 'utf8'));
  psql(readFileSync(MIG2, 'utf8'));
  psql(readFileSync(MIG2, 'utf8'));
  psql(readFileSync(MIG3, 'utf8'));
  psql(readFileSync(MIG3, 'utf8'));
  const out = ['tests/plans.sql', 'tests/jobs.sql', 'tests/prices.sql'].map((f) => execFileSync('docker', ['exec', '-i', NAME, 'sh', '-c', 'psql -U postgres -v ON_ERROR_STOP=1 -qtA 2>&1'], { input: readFileSync(f, 'utf8'), encoding: 'utf8' })).join('');
  console.log(`${(out.match(/NOTICE: {2}ok /g) || []).length} database checks passed`);

  // 20 requests at once with 4 analyses left: exactly 4 may run.
  psql("insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333','burst@t'); insert into public.user_profiles (id, email, credits_remaining) values ('33333333-3333-3333-3333-333333333333','burst@t',4)");
  const res = await Promise.all(Array.from({ length: 20 }, () => one("select public.spend_analyses('33333333-3333-3333-3333-333333333333', array['A'], false)->>'ok'")));
  const okCount = res.filter((r) => r === 'true').length;
  const left = await one("select credits_remaining || '/' || (select count(*) from public.analysis_runs where user_id = p.id) from public.user_profiles p where email='burst@t'");
  console.log(`burst: 20 requests, 4 credits -> ${okCount} ran, balance/runs ${left}`);
  if (okCount !== 4 || left !== '0/4') throw new Error('burst test failed');
  // One request sent 8 times at once (a phone retrying): one job, one charge.
  psql("update public.user_profiles set credits_remaining = 4 where email='burst@t'");
  await Promise.all(Array.from({ length: 8 }, () => one("select public.start_job('33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444', array['A'], false, true, '{}')")));
  const jobs = await one("select credits_remaining || '/' || (select count(*) from public.analysis_jobs where user_id = p.id) from public.user_profiles p where email='burst@t'");
  console.log(`burst: 8 copies of one run request -> balance/jobs ${jobs}`);
  if (jobs !== '3/1') throw new Error('duplicate run test failed');
  // 30 price requests at once with room for 7: exactly 7 go out.
  psql("insert into public.price_feed_usage (month, used) values (to_char(now() at time zone 'utc', 'YYYY-MM'), 8993)");
  const sent = (await Promise.all(Array.from({ length: 30 }, () => one('select public.price_feed_take(1, 9000)')))).filter((r) => r === 't').length;
  console.log(`burst: 30 price requests, room for 7 -> ${sent} sent`);
  if (sent !== 7) throw new Error('price request limit test failed');
  psql("update public.user_profiles set credits_remaining = 0 where email='burst@t'");
  // The same Stripe event delivered 8 times at once: credited once.
  await Promise.all(Array.from({ length: 8 }, () => one("select public.grant_pack('33333333-3333-3333-3333-333333333333','cs_burst',5,999,null)")));
  const after = await one("select credits_remaining from public.user_profiles where email='burst@t'");
  console.log(`burst: 8 copies of one payment -> ${after} credits`);
  if (after !== '5') throw new Error('duplicate payment test failed');
} catch (e) {
  console.error((e.stdout || '') + (e.stderr || '') || e);
  process.exitCode = 1;
} finally {
  execFileSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' });
}
