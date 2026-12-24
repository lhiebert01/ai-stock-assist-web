-- WO-ASA-PRICING-001 (2026-12-23): Investor and Pro plans, one 5-analysis pack, atomic charging.
--
-- Additive: no column is dropped or renamed, no credit balance is changed. Safe to run while the
-- previous app version is live. All writes happen through the functions below with the server key.
--
-- Balances on user_profiles:
--   credits_remaining    free sign-up, pack and earlier-pack credits. Never expire. (unchanged)
--   legacy_credits       how many of those were bought before this change. They keep Multi-Stock
--                        Compare. Effective value is least(legacy_credits, credits_remaining).
--   allowance_remaining  what is left of this month's plan allowance. Reset, never carried over.
-- plan_period_end is "paid through": it only moves when Stripe reports a PAID invoice.

alter table public.user_profiles
  add column if not exists legacy_credits integer not null default 0 check (legacy_credits >= 0),
  add column if not exists plan text check (plan in ('investor', 'pro')),
  add column if not exists plan_interval text check (plan_interval in ('month', 'year')),
  add column if not exists plan_status text,
  add column if not exists plan_period_start timestamptz,
  add column if not exists plan_period_end timestamptz,
  add column if not exists plan_cancel_at_period_end boolean not null default false,
  add column if not exists stripe_subscription_id text,
  add column if not exists allowance_total integer not null default 0 check (allowance_total >= 0),
  add column if not exists allowance_remaining integer not null default 0 check (allowance_remaining >= 0),
  add column if not exists allowance_resets_at timestamptz;

-- One row per analysis request: what was charged, from which balance, and what was delivered.
create table if not exists public.analysis_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  tickers text[] not null,
  compare boolean not null default false,
  from_allowance integer not null default 0,
  from_credits integer not null default 0,
  from_legacy integer not null default 0,
  delivered text[],
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists idx_analysis_runs_user on public.analysis_runs (user_id, created_at desc);
alter table public.analysis_runs enable row level security;
revoke all on table public.analysis_runs from anon, authenticated;
grant select, insert, update, delete on table public.analysis_runs to service_role;
drop policy if exists "Server only" on public.analysis_runs;
create policy "Server only" on public.analysis_runs for all to service_role using (true) with check (true);

-- One row per Stripe payment already applied, so a repeated webhook can never credit twice.
create table if not exists public.stripe_payments (
  stripe_id text primary key,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  kind text not null,
  amount_cents integer not null default 0,
  credits_added integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_stripe_payments_user on public.stripe_payments (user_id);
alter table public.stripe_payments enable row level security;
revoke all on table public.stripe_payments from anon, authenticated;
grant select, insert, update, delete on table public.stripe_payments to service_role;
drop policy if exists "Server only" on public.stripe_payments;
create policy "Server only" on public.stripe_payments for all to service_role using (true) with check (true);

-- Credits bought before today keep the features they were sold with. The table comment marks that this
-- has run, so running the file again does not turn newer credits into earlier ones.
do $m$ begin
  if obj_description('public.user_profiles'::regclass, 'pg_class') is distinct from 'legacy_credits seeded 2026-12-23' then
    update public.user_profiles set legacy_credits = credits_remaining
      where total_purchases > 0 and credits_remaining > 0;
    comment on table public.user_profiles is 'legacy_credits seeded 2026-12-23';
  end if;
end $m$;

-- Is the plan usable right now? A cancelling plan stops exactly at its paid-through date; a renewing
-- one gets a day for Stripe to finalize and collect the renewal invoice.
create or replace function public.plan_is_active(p public.user_profiles) returns boolean
language sql stable set search_path = '' as $$
  select p.plan is not null and p.plan_status in ('active', 'trialing') and p.plan_period_end is not null
     and now() < p.plan_period_end + case when p.plan_cancel_at_period_end then interval '0' else interval '1 day' end;
$$;

-- Next monthly reset after p_now, counted from the period start (so Jan 31 -> Feb 28 -> Mar 31),
-- never later than the paid-through date.
create or replace function public.next_allowance_reset(p_start timestamptz, p_end timestamptz, p_now timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select least(p_end, (
    select min(((p_start at time zone 'UTC') + make_interval(months => k)) at time zone 'UTC')
    from generate_series(1, 13) k
    where ((p_start at time zone 'UTC') + make_interval(months => k)) at time zone 'UTC' > p_now));
$$;

-- Lock a profile and bring it up to date: annual plans get their monthly allowance here (Stripe sends
-- no monthly event for them); an ended plan loses what is left of its allowance.
create or replace function public.refresh_allowance(p_user uuid) returns public.user_profiles
language plpgsql security definer set search_path = '' as $$
declare p public.user_profiles;
begin
  select * into p from public.user_profiles where id = p_user for update;
  if not found or p.plan is null then return p; end if;
  if not public.plan_is_active(p) then
    if p.allowance_remaining > 0 then
      update public.user_profiles set allowance_remaining = 0 where id = p_user returning * into p;
    end if;
  elsif p.allowance_resets_at <= now() and now() < p.plan_period_end then
    update public.user_profiles
      set allowance_remaining = allowance_total,
          allowance_resets_at = public.next_allowance_reset(plan_period_start, plan_period_end, now())
      where id = p_user returning * into p;
  end if;
  return p;
end $$;

create or replace function public.balance_json(p public.user_profiles) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'plan', case when public.plan_is_active(p) then p.plan end,
    'allowance_remaining', p.allowance_remaining, 'allowance_total', p.allowance_total,
    'allowance_resets_at', p.allowance_resets_at,
    'credits_remaining', p.credits_remaining,
    'legacy_credits', least(p.legacy_credits, p.credits_remaining),
    'remaining', p.allowance_remaining + p.credits_remaining);
$$;

-- What the signed-in user has right now. The browser calls this; it can only see its own row.
create or replace function public.my_balance() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.user_profiles;
begin
  p := public.refresh_allowance(auth.uid());
  if p.id is null then return null; end if;
  return public.balance_json(p);
end $$;

-- Charge BEFORE the work starts, in one locked step, so simultaneous requests cannot share a credit.
-- Order: month's allowance first, then credits. The one exception is Multi-Stock Compare for someone
-- who is not on Pro: it is a feature of earlier credits, so those pay for it.
create or replace function public.spend_analyses(p_user uuid, p_tickers text[], p_compare boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.user_profiles;
  n integer := coalesce(cardinality(p_tickers), 0);
  is_pro boolean; do_compare boolean;
  a integer := 0; c integer := 0; l integer := 0;
  run uuid;
begin
  if n < 1 or n > 10 then raise exception 'between 1 and 10 tickers'; end if;
  p := public.refresh_allowance(p_user);
  if p.id is null then return jsonb_build_object('ok', false, 'reason', 'no_profile'); end if;
  is_pro := public.plan_is_active(p) and p.plan = 'pro';
  do_compare := coalesce(p_compare, false) and n >= 2
                and (is_pro or least(p.legacy_credits, p.credits_remaining) >= n);
  if do_compare and not is_pro then
    c := n; l := n;
  else
    a := least(n, p.allowance_remaining);
    c := n - a;
  end if;
  if c > p.credits_remaining then
    return jsonb_build_object('ok', false, 'reason', 'insufficient', 'needed', n) || public.balance_json(p);
  end if;
  update public.user_profiles
    set allowance_remaining = allowance_remaining - a,
        credits_remaining = credits_remaining - c,
        legacy_credits = least(legacy_credits - l, credits_remaining - c)
    where id = p_user returning * into p;
  insert into public.analysis_runs (user_id, tickers, compare, from_allowance, from_credits, from_legacy)
    values (p_user, p_tickers, do_compare, a, c, l) returning id into run;
  return jsonb_build_object('ok', true, 'run_id', run, 'compare', do_compare) || public.balance_json(p);
end $$;

-- After the work: give back whatever was not delivered, credits before allowance. Runs once per run.
create or replace function public.settle_analyses(p_run uuid, p_delivered text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.analysis_runs; p public.user_profiles;
  d integer := coalesce(cardinality(p_delivered), 0);
  back integer; bc integer; ba integer;
begin
  select * into r from public.analysis_runs where id = p_run;
  if not found then raise exception 'unknown run'; end if;
  p := public.refresh_allowance(r.user_id);
  update public.analysis_runs set delivered = coalesce(p_delivered, '{}'), settled_at = now()
    where id = p_run and settled_at is null returning * into r;
  if not found then return jsonb_build_object('charged', null) || public.balance_json(p); end if;
  back := greatest(0, cardinality(r.tickers) - d);
  bc := least(back, r.from_credits);
  ba := back - bc;
  update public.user_profiles
    set credits_remaining = credits_remaining + bc,
        legacy_credits = legacy_credits + least(bc, r.from_legacy),
        allowance_remaining = case when public.plan_is_active(p)
          then least(allowance_total, allowance_remaining + ba) else allowance_remaining end,
        analyses_total_lifetime = analyses_total_lifetime + d
    where id = r.user_id returning * into p;
  return jsonb_build_object('charged', cardinality(r.tickers) - back) || public.balance_json(p);
end $$;

-- A paid pack. False when this Stripe session was already applied.
create or replace function public.grant_pack(p_user uuid, p_session text, p_credits integer, p_cents integer,
  p_customer text, p_legacy boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.stripe_payments (stripe_id, user_id, kind, amount_cents, credits_added)
    values (p_session, p_user, 'pack', p_cents, p_credits) on conflict do nothing;
  if not found then return false; end if;
  update public.user_profiles
    set credits_remaining = credits_remaining + p_credits,
        legacy_credits = case when p_legacy then least(legacy_credits, credits_remaining) + p_credits
                              else least(legacy_credits, credits_remaining) end,
        credits_lifetime = credits_lifetime + p_credits,
        total_purchases = total_purchases + 1,
        total_spent_cents = total_spent_cents + p_cents,
        stripe_customer_id = coalesce(p_customer, stripe_customer_id)
    where id = p_user;
  return true;
end $$;

-- Bring a profile in line with its Stripe subscription. Called with the CURRENT state read back from
-- Stripe, so repeated or out-of-order events settle on the same answer.
--   p_paid false: only status and cancellation change; nothing is granted.
--   p_paid true:  new period -> full allowance; same period, other plan -> adjust by the difference.
create or replace function public.apply_subscription(p_user uuid, p_sub text, p_customer text, p_plan text,
  p_interval text, p_status text, p_start timestamptz, p_end timestamptz, p_cancel boolean, p_total integer,
  p_paid boolean, p_invoice text default null, p_cents integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.user_profiles; fresh boolean; paid_month boolean;
begin
  p := public.refresh_allowance(p_user);
  if p.id is null then raise exception 'no profile for subscription %', p_sub; end if;

  if not p_paid then
    -- Another subscription's news never touches the one on file.
    if p.stripe_subscription_id is distinct from p_sub then return public.balance_json(p); end if;
    -- A failed charge for a change inside a month that is already paid (an upgrade) does not take that
    -- month away. A failed renewal has a new period start, so the allowance stops until it is paid.
    paid_month := p.plan_period_start is not distinct from p_start and p_status in ('past_due', 'unpaid');
    update public.user_profiles
      set plan_status = case when paid_month then 'active' else p_status end,
          plan_cancel_at_period_end = p_cancel,
          allowance_remaining = case when paid_month or p_status in ('active', 'trialing') then allowance_remaining else 0 end
      where id = p_user returning * into p;
    return public.balance_json(p);
  end if;

  if p_invoice is not null then
    insert into public.stripe_payments (stripe_id, user_id, kind, amount_cents)
      values (p_invoice, p_user, 'plan', p_cents) on conflict do nothing;
    if found then
      update public.user_profiles set total_spent_cents = total_spent_cents + p_cents,
        total_purchases = total_purchases + 1 where id = p_user;
    end if;
  end if;

  fresh := p.stripe_subscription_id is distinct from p_sub or p.plan_period_start is distinct from p_start;
  update public.user_profiles
    set plan = p_plan, plan_interval = p_interval, plan_status = p_status,
        plan_period_start = p_start, plan_period_end = p_end, plan_cancel_at_period_end = p_cancel,
        stripe_subscription_id = p_sub, stripe_customer_id = coalesce(p_customer, stripe_customer_id),
        allowance_total = p_total,
        allowance_remaining = case when fresh then p_total
          else least(p_total, greatest(0, allowance_remaining + p_total - allowance_total)) end,
        allowance_resets_at = case when fresh then public.next_allowance_reset(p_start, p_end, now())
          else allowance_resets_at end
    where id = p_user returning * into p;
  return public.balance_json(p);
end $$;

-- Subscription over. Credits stay; the allowance goes.
create or replace function public.end_subscription(p_user uuid, p_sub text) returns void
language sql security definer set search_path = '' as $$
  update public.user_profiles
    set plan = null, plan_interval = null, plan_status = 'canceled', plan_cancel_at_period_end = false,
        allowance_total = 0, allowance_remaining = 0, allowance_resets_at = null
    where id = p_user and stripe_subscription_id = p_sub;
$$;

-- Functions are executable by PUBLIC unless revoked. Only my_balance() is for the browser.
revoke all on function public.plan_is_active(public.user_profiles) from public, anon, authenticated;
revoke all on function public.next_allowance_reset(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.refresh_allowance(uuid) from public, anon, authenticated;
revoke all on function public.balance_json(public.user_profiles) from public, anon, authenticated;
revoke all on function public.my_balance() from public, anon;
revoke all on function public.spend_analyses(uuid, text[], boolean) from public, anon, authenticated;
revoke all on function public.settle_analyses(uuid, text[]) from public, anon, authenticated;
revoke all on function public.grant_pack(uuid, text, integer, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.apply_subscription(uuid, text, text, text, text, text, timestamptz, timestamptz, boolean, integer, boolean, text, integer) from public, anon, authenticated;
revoke all on function public.end_subscription(uuid, text) from public, anon, authenticated;

grant execute on function public.plan_is_active(public.user_profiles) to service_role;
grant execute on function public.next_allowance_reset(timestamptz, timestamptz, timestamptz) to service_role;
grant execute on function public.refresh_allowance(uuid) to service_role;
grant execute on function public.balance_json(public.user_profiles) to service_role;
grant execute on function public.my_balance() to authenticated, service_role;
grant execute on function public.spend_analyses(uuid, text[], boolean) to service_role;
grant execute on function public.settle_analyses(uuid, text[]) to service_role;
grant execute on function public.grant_pack(uuid, text, integer, integer, text, boolean) to service_role;
grant execute on function public.apply_subscription(uuid, text, text, text, text, text, timestamptz, timestamptz, boolean, integer, boolean, text, integer) to service_role;
grant execute on function public.end_subscription(uuid, text) to service_role;
