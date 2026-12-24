-- Money rules of WO-ASA-PRICING-001, run against a local database by scripts/test-db.mjs.
\set ON_ERROR_STOP on
create or replace function pg_temp.eq(what text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL % : got %, want %', what, got, want; end if;
  raise notice 'ok %', what; end $$;
create or replace function pg_temp.newuser(e text, credits int) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, email) values (u, e);
  insert into public.user_profiles (id, email, credits_remaining) values (u, e, credits); return u; end $$;
create or replace function pg_temp.prof(u uuid) returns public.user_profiles language sql as $$ select * from public.user_profiles where id = u $$;

do $t$
declare u uuid; j jsonb; p public.user_profiles; t0 timestamptz := date_trunc('second', now()); ok boolean;
begin
  -- Seeding (rows were inserted before the migration by the runner)
  select * into p from public.user_profiles where email = 'buyer@old.test';
  perform pg_temp.eq('earlier buyer keeps every credit', p.credits_remaining, 40);
  perform pg_temp.eq('earlier buyer credits marked legacy', p.legacy_credits, 40);
  select * into p from public.user_profiles where email = 'free@old.test';
  perform pg_temp.eq('free user not legacy', p.legacy_credits, 0);

  -- Free: 3 analyses, then a hard stop
  u := pg_temp.newuser('free@t', 3);
  j := public.spend_analyses(u, array['A','B'], true);
  perform pg_temp.eq('free batch runs', (j->>'ok')::boolean, true);
  perform pg_temp.eq('free batch has no compare', (j->>'compare')::boolean, false);
  j := public.settle_analyses((j->>'run_id')::uuid, array['A']);
  perform pg_temp.eq('undelivered ticker refunded', (j->>'credits_remaining')::int, 2);
  j := public.spend_analyses(u, array['A','B','C'], false);
  perform pg_temp.eq('over balance refused', (j->>'reason'), 'insufficient');
  perform pg_temp.eq('refusal charges nothing', (pg_temp.prof(u)).credits_remaining, 2);
  j := public.spend_analyses(u, array['A','B'], false);
  j := public.spend_analyses(u, array['A'], false);
  perform pg_temp.eq('zero balance refused', (j->>'ok')::boolean, false);

  -- Pack: applied once however often Stripe repeats the event
  ok := public.grant_pack(u, 'cs_1', 5, 999, 'cus_1'); perform pg_temp.eq('pack applied', ok, true);
  ok := public.grant_pack(u, 'cs_1', 5, 999, 'cus_1'); perform pg_temp.eq('pack repeat ignored', ok, false);
  perform pg_temp.eq('pack is 5', (pg_temp.prof(u)).credits_remaining, 5);

  -- Investor monthly: allowance first, pack after
  perform public.apply_subscription(u,'sub_1','cus_1','investor','month','active',t0,t0+interval '1 month',false,15,true,'in_1',1900);
  perform public.apply_subscription(u,'sub_1','cus_1','investor','month','active',t0,t0+interval '1 month',false,15,true,'in_1',1900);
  p := pg_temp.prof(u);
  perform pg_temp.eq('investor gets 15', p.allowance_remaining, 15);
  perform pg_temp.eq('repeat invoice counted once', p.total_spent_cents, 999 + 1900);
  j := public.spend_analyses(u, array['1','2','3','4','5','6','7','8','9','10'], true);
  perform pg_temp.eq('investor has no compare', (j->>'compare')::boolean, false);
  j := public.spend_analyses(u, array['1','2','3','4','5','6','7'], false);
  perform pg_temp.eq('allowance used first', (j->>'allowance_remaining')::int, 0);
  perform pg_temp.eq('then the pack', (j->>'credits_remaining')::int, 3);
  j := public.settle_analyses((j->>'run_id')::uuid, array['1','2','3','4']);
  perform pg_temp.eq('refund gives pack credits back first', (j->>'credits_remaining')::int, 5);
  perform pg_temp.eq('then allowance', (j->>'allowance_remaining')::int, 1);
  -- a repeated paid event must not refill a used allowance
  perform public.apply_subscription(u,'sub_1','cus_1','investor','month','active',t0,t0+interval '1 month',false,15,true,'in_1',1900);
  perform pg_temp.eq('repeat event does not refill', (pg_temp.prof(u)).allowance_remaining, 1);

  -- Upgrade in the same period: +25, compare on. 14 used stays used.
  perform public.apply_subscription(u,'sub_1','cus_1','pro','month','active',t0,t0+interval '1 month',false,40,true,'in_2',1000);
  perform pg_temp.eq('upgrade adds the difference', (pg_temp.prof(u)).allowance_remaining, 26);
  j := public.spend_analyses(u, array['A','B'], true);
  perform pg_temp.eq('pro has compare', (j->>'compare')::boolean, true);
  perform pg_temp.eq('pro compare uses allowance', (j->>'allowance_remaining')::int, 24);

  -- An upgrade charge that fails inside a paid month takes nothing away
  perform public.apply_subscription(u,'sub_1','cus_1','pro','month','past_due',t0,t0+interval '1 month',false,40,false);
  perform pg_temp.eq('failed change keeps the paid month', (pg_temp.prof(u)).allowance_remaining, 24);
  perform pg_temp.eq('failed change keeps the plan on', public.plan_is_active(pg_temp.prof(u)), true);

  -- Renewal: fresh allowance, nothing carried over
  perform public.apply_subscription(u,'sub_1','cus_1','pro','month','active',t0+interval '1 minute',t0+interval '1 month 1 minute',false,40,true,'in_3',3900);
  perform pg_temp.eq('renewal does not carry over', (pg_temp.prof(u)).allowance_remaining, 40);

  -- Failed renewal: allowance stops, credits still work; payment restores it
  perform public.apply_subscription(u,'sub_1','cus_1','pro','month','past_due',t0+interval '2 minute',t0+interval '2 month',false,40,false);
  p := pg_temp.prof(u);
  perform pg_temp.eq('failed renewal: no allowance', p.allowance_remaining, 0);
  j := public.spend_analyses(u, array['A'], false);
  perform pg_temp.eq('failed renewal: credits still usable', (j->>'credits_remaining')::int, 4);
  perform pg_temp.eq('failed renewal: plan off', j->>'plan', null::text);
  perform public.apply_subscription(u,'sub_1','cus_1','pro','month','active',t0+interval '2 minute',t0+interval '2 month',false,40,true,'in_4',3900);
  perform pg_temp.eq('recovered payment restores 40', (pg_temp.prof(u)).allowance_remaining, 40);

  -- News about another subscription is ignored
  perform public.apply_subscription(u,'sub_other','cus_1','investor','month','canceled',t0,t0,false,15,false);
  perform pg_temp.eq('other subscription ignored', (pg_temp.prof(u)).plan_status, 'active');
  perform public.end_subscription(u, 'sub_other');
  perform pg_temp.eq('other subscription end ignored', (pg_temp.prof(u)).plan, 'pro');

  -- Cancel: usable until the paid-through date, then off, credits kept
  perform public.apply_subscription(u,'sub_1','cus_1','pro','month','active',t0+interval '2 minute',t0+interval '2 month',true,40,false);
  j := public.spend_analyses(u, array['A'], false);
  perform pg_temp.eq('cancelling plan still works', (j->>'allowance_remaining')::int, 39);
  update public.user_profiles set plan_period_end = now() - interval '1 second' where id = u;
  j := public.spend_analyses(u, array['A'], false);
  perform pg_temp.eq('after the end: allowance gone', (j->>'allowance_remaining')::int, 0);
  perform pg_temp.eq('after the end: credits kept', (j->>'credits_remaining')::int, 3);
  perform public.end_subscription(u, 'sub_1');
  perform pg_temp.eq('ended', (pg_temp.prof(u)).plan, null::text);

  -- Annual: same monthly allowance, reset monthly without any Stripe event
  u := pg_temp.newuser('annual@t', 0);
  perform public.apply_subscription(u,'sub_y','cus_y','investor','year','active',t0-interval '40 days',t0-interval '40 days'+interval '1 year',false,15,true,'in_y',19000);
  update public.user_profiles set allowance_remaining = 2, allowance_resets_at = now() - interval '1 day' where id = u;
  j := public.spend_analyses(u, array['A'], false);
  perform pg_temp.eq('annual resets to 15, no carry-over', (j->>'allowance_remaining')::int, 14);
  perform pg_temp.eq('next reset is in the future', (pg_temp.prof(u)).allowance_resets_at > now(), true);
  perform pg_temp.eq('next reset within a month', (pg_temp.prof(u)).allowance_resets_at <= now() + interval '31 days', true);
  perform pg_temp.eq('month ends clamp and recover', public.next_allowance_reset('2027-01-31','2028-01-31','2027-03-01'), '2027-03-31'::timestamptz);
  perform pg_temp.eq('february clamps', public.next_allowance_reset('2027-01-31','2028-01-31','2027-02-01'), '2027-02-28'::timestamptz);
  perform pg_temp.eq('exactly at a reset moves on', public.next_allowance_reset('2027-01-15','2028-01-15','2027-02-15'), '2027-03-15'::timestamptz);

  -- A monthly plan is NOT refilled by the calendar, only by a paid invoice
  u := pg_temp.newuser('monthly@t', 0);
  perform public.apply_subscription(u,'sub_m','cus_m','investor','month','active',t0-interval '1 month 1 hour',t0-interval '1 hour',false,15,true,'in_m',1900);
  update public.user_profiles set allowance_remaining = 0 where id = u;
  j := public.spend_analyses(u, array['A'], false);
  perform pg_temp.eq('no refill before renewal is paid', (j->>'ok')::boolean, false);

  -- Earlier buyer: compare works, spends earlier credits, stops when they are gone
  select id into u from public.user_profiles where email = 'buyer@old.test';
  j := public.spend_analyses(u, array['A','B'], true);
  perform pg_temp.eq('earlier credits include compare', (j->>'compare')::boolean, true);
  perform pg_temp.eq('compare spends earlier credits', (j->>'legacy_credits')::int, 38);
  j := public.settle_analyses((j->>'run_id')::uuid, array['A']);
  perform pg_temp.eq('refund restores earlier credit', (j->>'legacy_credits')::int, 39);
  perform public.grant_pack(u, 'cs_new', 5, 999, 'cus_b');
  p := pg_temp.prof(u);
  perform pg_temp.eq('new pack is not legacy', p.legacy_credits, 39);
  update public.user_profiles set credits_remaining = 5, legacy_credits = 1 where id = u;
  j := public.spend_analyses(u, array['A','B'], true);
  perform pg_temp.eq('compare off once earlier credits run out', (j->>'compare')::boolean, false);
end $t$;

-- The browser role can read its own balance and nothing else here
-- (auth.uid() as production defines it; the bare test image ships an older one)
create or replace function pg_temp.act_as(e text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', id::text, false), set_config('request.jwt.claims', json_build_object('sub', id)::text, false)
  from public.user_profiles where email = e $$;
select pg_temp.act_as('free@old.test');
set role authenticated;
do $t$ declare j jsonb := public.my_balance(); begin
  if (j->>'remaining')::int is distinct from 3 then raise exception 'FAIL my_balance returned %', j; end if;
  raise notice 'ok browser reads its own balance'; end $t$;
do $t$ begin
  begin perform public.spend_analyses(gen_random_uuid(), array['A'], false); exception when insufficient_privilege then raise notice 'ok browser cannot spend'; return; end;
  raise exception 'FAIL browser could call spend_analyses'; end $t$;
do $t$ begin
  begin perform public.grant_pack(gen_random_uuid(), 'x', 5, 0, null); exception when insufficient_privilege then raise notice 'ok browser cannot grant'; return; end;
  raise exception 'FAIL browser could call grant_pack'; end $t$;
do $t$ begin
  begin perform 1 from public.stripe_payments; exception when insufficient_privilege then raise notice 'ok browser cannot read payments'; return; end;
  raise exception 'FAIL browser could read stripe_payments'; end $t$;
reset role;
