-- WO-ASA-QA-FIXES-001 (2026-12-24): analyses run on the server and survive a phone that goes to sleep.
--
-- Before: the page held one request open for the whole run, so a locked phone lost it. Now the page
-- starts a job, asks how it is going, and picks up the result whenever it reconnects.
--
-- Additive: one new table and four functions. No existing row, balance or column changes. Safe to run
-- while the previous version is live.

-- One row per run the page asked for. The id is made by the page, so sending the same request twice
-- (a lost reply) finds the same job and never charges twice. Rows are deleted after two days; the
-- finished report lives in analysis_history.
create table if not exists public.analysis_jobs (
  id uuid primary key,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  run_id uuid references public.analysis_runs(id) on delete set null,  -- the charge; null for a free re-run
  input jsonb not null,
  state text not null default 'working' check (state in ('working', 'done')),
  progress jsonb not null default '[]',
  result jsonb not null default '{}',
  attempts integer not null default 1,
  created_at timestamptz not null default now(),
  beat_at timestamptz not null default now()      -- the server says "still working" every few seconds
);
create index if not exists idx_analysis_jobs_user on public.analysis_jobs (user_id, created_at desc);
create index if not exists idx_analysis_jobs_working on public.analysis_jobs (beat_at) where state = 'working';
alter table public.analysis_jobs enable row level security;
revoke all on table public.analysis_jobs from anon, authenticated;
grant select, insert, update, delete on table public.analysis_jobs to service_role;
drop policy if exists "Server only" on public.analysis_jobs;
create policy "Server only" on public.analysis_jobs for all to service_role using (true) with check (true);

-- Charge and create the job in one step. The profile row is locked first, so two copies of the same
-- request, sent at the same moment, cannot both charge.
create or replace function public.start_job(p_user uuid, p_id uuid, p_tickers text[], p_compare boolean, p_charge boolean, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.user_profiles; j public.analysis_jobs; paid jsonb;
begin
  p := public.refresh_allowance(p_user);
  if p.id is null then return jsonb_build_object('ok', false, 'reason', 'no_profile'); end if;
  select * into j from public.analysis_jobs where id = p_id;
  if found then
    if j.user_id <> p_user then return jsonb_build_object('ok', false, 'reason', 'not_yours'); end if;
    return jsonb_build_object('ok', true, 'existing', true, 'input', j.input);
  end if;
  if (select count(*) from public.analysis_jobs where user_id = p_user and state = 'working') >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  if p_charge then
    paid := public.spend_analyses(p_user, p_tickers, p_compare);
    if not (paid->>'ok')::boolean then return paid; end if;
  else
    paid := jsonb_build_object('ok', true, 'compare', p_compare) || public.balance_json(p);
  end if;
  insert into public.analysis_jobs (id, user_id, run_id, input)
    values (p_id, p_user, (paid->>'run_id')::uuid, p_input || jsonb_build_object('compare', (paid->>'compare')::boolean));
  return paid || jsonb_build_object('existing', false);
end $$;

-- Take over a job whose server went away (a restart or a new version). Only one server can win.
create or replace function public.claim_job(p_id uuid, p_stale_seconds integer)
returns setof public.analysis_jobs language sql security definer set search_path = '' as $$
  update public.analysis_jobs set beat_at = now(), attempts = attempts + 1
    where id = p_id and state = 'working' and beat_at < now() - make_interval(secs => p_stale_seconds)
    returning *;
$$;

-- Finish: refund what was not delivered, save the report to History, and close the job, all or
-- nothing and only once however often it is called.
create or replace function public.finish_job(p_id uuid, p_progress jsonb, p_result jsonb, p_delivered text[], p_history jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j public.analysis_jobs; p public.user_profiles; bal jsonb; h public.analysis_history; r jsonb;
begin
  select * into j from public.analysis_jobs where id = p_id for update;
  if not found then raise exception 'unknown job'; end if;
  if j.state = 'done' then return j.result; end if;
  if j.run_id is not null then
    bal := public.settle_analyses(j.run_id, p_delivered);
  else
    p := public.refresh_allowance(j.user_id);
    bal := public.balance_json(p) || jsonb_build_object('charged', 0);
  end if;
  if p_history is not null then
    insert into public.analysis_history (user_id, tickers, methodology, snapshots, recommendation, comparative_analysis, plain_summary)
      values (j.user_id, p_delivered, p_history->>'methodology', p_history->'snapshots', p_history->'recommendation',
              p_history->>'comparative_analysis', p_history->>'plain_summary')
      returning * into h;
  end if;
  r := p_result || jsonb_build_object('balance', bal, 'history_id', h.id, 'saved_at', h.created_at);
  update public.analysis_jobs set state = 'done', progress = p_progress, result = r, beat_at = now() where id = p_id;
  return r;
end $$;

-- The last price this person typed for each ticker, from their own saved reports. Runs with the
-- caller's rights, so row level security limits it to their own rows.
create or replace function public.my_last_prices(p_tickers text[])
returns table (ticker text, price numeric, entered_on date) language sql stable security invoker set search_path = '' as $$
  select distinct on (s->>'ticker') s->>'ticker', (s->>'price')::numeric, (s->>'price_entered_on')::date
  from public.analysis_history h,
       jsonb_array_elements(case when jsonb_typeof(h.snapshots) = 'array' then h.snapshots else '[]'::jsonb end) s
  where h.user_id = auth.uid() and h.tickers && p_tickers
    and s->>'ticker' = any (p_tickers)
    and jsonb_typeof(s->'price') = 'number' and s->>'price_entered_on' ~ '^\d{4}-\d{2}-\d{2}$'
  order by s->>'ticker', h.created_at desc;
$$;

revoke all on function public.start_job(uuid, uuid, text[], boolean, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.claim_job(uuid, integer) from public, anon, authenticated;
revoke all on function public.finish_job(uuid, jsonb, jsonb, text[], jsonb) from public, anon, authenticated;
revoke all on function public.my_last_prices(text[]) from public, anon;
grant execute on function public.start_job(uuid, uuid, text[], boolean, boolean, jsonb) to service_role;
grant execute on function public.claim_job(uuid, integer) to service_role;
grant execute on function public.finish_job(uuid, jsonb, jsonb, text[], jsonb) to service_role;
grant execute on function public.my_last_prices(text[]) to authenticated, service_role;
