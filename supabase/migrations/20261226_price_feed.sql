-- WO-ASA-MARKETSTACK-001 (2026-12-26): daily closing prices, and a monthly count of requests to the price source.
--
-- Additive. Nothing reads or writes these tables while PRICE_FEED_ENABLED is off on the server, which is how it
-- is deployed. No existing row, balance or column changes.

-- One row per ticker. `closes` is [["2026-12-24", 51.29, 1], ...] oldest first: the day, the close as reported
-- that day, and the split factor taking effect that day (1 = none).
create table if not exists public.price_history (
  ticker text primary key,
  status text not null default 'ok' check (status in ('ok', 'not_carried')),
  closes jsonb not null default '[]',
  checked_on date not null,                       -- the last day (New York) the source was asked; once a day at most
  updated_at timestamptz not null default now()
);
alter table public.price_history enable row level security;
revoke all on table public.price_history from anon, authenticated;
grant select, insert, update, delete on table public.price_history to service_role;
drop policy if exists "Server only" on public.price_history;
create policy "Server only" on public.price_history for all to service_role using (true) with check (true);

-- One row per calendar month. `used` is our own count; `plan_used` is what the source last said was used.
create table if not exists public.price_feed_usage (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),
  used integer not null default 0,
  plan_used integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.price_feed_usage enable row level security;
revoke all on table public.price_feed_usage from anon, authenticated;
grant select, insert, update, delete on table public.price_feed_usage to service_role;
drop policy if exists "Server only" on public.price_feed_usage;
create policy "Server only" on public.price_feed_usage for all to service_role using (true) with check (true);

-- Count requests BEFORE they are sent. False, and nothing counted, when they would pass the limit.
create or replace function public.price_feed_take(p_n integer, p_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m text := to_char(now() at time zone 'utc', 'YYYY-MM');
begin
  if p_n is null or p_n < 1 then raise exception 'p_n must be at least 1'; end if;
  insert into public.price_feed_usage (month) values (m) on conflict (month) do nothing;
  update public.price_feed_usage set used = used + p_n, updated_at = now()
    where month = m and greatest(used, plan_used) + p_n <= p_cap;
  return found;
end $$;

-- What the source says has been used on the plan. Kept apart from our own count.
create or replace function public.price_feed_seen(p_plan_used integer)
returns void language sql security definer set search_path = '' as $$
  update public.price_feed_usage set plan_used = p_plan_used, updated_at = now()
    where month = to_char(now() at time zone 'utc', 'YYYY-MM');
$$;
revoke all on function public.price_feed_take(integer, integer) from public, anon, authenticated;
revoke all on function public.price_feed_seen(integer) from public, anon, authenticated;
grant execute on function public.price_feed_take(integer, integer) to service_role;
grant execute on function public.price_feed_seen(integer) to service_role;

-- The remembered price stays the price the person TYPED. A closing price chosen on the price screen is saved
-- with price_close_on, and is not offered back later as "your last price". Same function otherwise.
create or replace function public.my_last_prices(p_tickers text[])
returns table (ticker text, price numeric, entered_on date) language sql stable security invoker set search_path = '' as $$
  select distinct on (s->>'ticker') s->>'ticker', (s->>'price')::numeric, (s->>'price_entered_on')::date
  from public.analysis_history h,
       jsonb_array_elements(case when jsonb_typeof(h.snapshots) = 'array' then h.snapshots else '[]'::jsonb end) s
  where h.user_id = auth.uid() and h.tickers && p_tickers
    and s->>'ticker' = any (p_tickers)
    and jsonb_typeof(s->'price') = 'number' and s->>'price_entered_on' ~ '^\d{4}-\d{2}-\d{2}$'
    and s->>'price_close_on' is null
  order by s->>'ticker', h.created_at desc;
$$;
revoke all on function public.my_last_prices(text[]) from public, anon;
grant execute on function public.my_last_prices(text[]) to authenticated, service_role;
