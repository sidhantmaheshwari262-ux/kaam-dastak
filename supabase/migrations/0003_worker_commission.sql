-- KaamConnect: replace the 2% customer platform fee with a fixed 5% commission deducted from the worker.
--   customer pays  = agreed job total (labour + materials + inspection), no platform fee
--   commission     = round(total × 5 / 100)          (platform revenue)
--   worker receives = total − commission              (95%)
-- Online payments: commission deducted automatically, worker's 95% goes to their balance.
-- Cash payments:   worker keeps the cash; the 5% is recorded as outstanding until settled.
-- Refunds:         payment marked refunded, commission reversed. Never charged twice (one succeeded payment per booking).
-- All money movement stays simulated until an authorised payment provider is connected.

-- ───────────── worker payouts & cash-commission settlements ─────────────
create table if not exists kc_payouts (id text primary key, worker_id text not null references kc_users(id) on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists kc_settlements (id text primary key, worker_id text not null references kc_users(id) on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create index if not exists kc_payouts_worker on kc_payouts(worker_id);
create index if not exists kc_settlements_worker on kc_settlements(worker_id);

-- Server-side ledger (same rules as src/lib/earnings.ts → workerLedger)
create or replace function kc_worker_ledger(wid text, out balance int, out outstanding int)
language plpgsql stable security definer set search_path = public as $$
declare online_net int; cash_comm int; settled int; withdrawn int; from_balance int; owed int;
begin
  select coalesce(sum(case when p.data->>'method' <> 'cash' then (p.data->>'workerEarnings')::int else 0 end), 0),
         coalesce(sum(case when p.data->>'method' = 'cash' then (p.data->>'commission')::int else 0 end), 0)
    into online_net, cash_comm
    from kc_payments p join kc_bookings b on b.id = p.booking_id
   where b.worker_id = wid and p.data->>'status' = 'succeeded';
  select coalesce(sum((data->>'amount')::int), 0), coalesce(sum(case when data->>'method' = 'balance' then (data->>'amount')::int else 0 end), 0)
    into settled, from_balance from kc_settlements where worker_id = wid;
  select coalesce(sum((data->>'amount')::int), 0) into withdrawn from kc_payouts where worker_id = wid and data->>'status' = 'completed';
  owed := cash_comm - settled;
  outstanding := greatest(0, owed);
  balance := online_net + greatest(0, -owed) - withdrawn - from_balance;
end $$;
revoke all on function kc_worker_ledger(text) from public, anon, authenticated;

create or replace function kc_payouts_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare l record; amt int; digits text;
begin
  new.worker_id := new.data->>'workerId';
  if kc_is_service() then return new; end if;
  if tg_op = 'UPDATE' then raise exception 'Payout records cannot be changed'; end if;
  if new.worker_id is distinct from kc_uid() then raise exception 'You can only withdraw your own balance'; end if;
  perform pg_advisory_xact_lock(hashtext('kc_ledger:' || new.worker_id));   -- serialise concurrent withdrawals
  amt := (new.data->>'amount')::int;
  if amt is null or amt < 500 then raise exception 'The minimum withdrawal is Rs. 500'; end if;
  if new.data->>'method' not in ('jazzcash','easypaisa','bank') then raise exception 'Choose JazzCash, Easypaisa or bank transfer'; end if;
  select * into l from kc_worker_ledger(new.worker_id);
  if l.outstanding > 0 then raise exception 'Settle your outstanding cash commission (Rs. %) before withdrawing', l.outstanding; end if;
  if amt > l.balance then raise exception 'You can withdraw up to Rs. %', greatest(0, l.balance); end if;
  digits := regexp_replace(coalesce(new.data->>'account', ''), '\D', '', 'g');
  new.data := new.data || jsonb_build_object('status', 'completed', 'simulated', true, 'at', (extract(epoch from now()) * 1000)::bigint, 'account', '•••• ' || right(digits, 4));
  return new;
end $$;
create trigger kc_payouts_guard before insert or update on kc_payouts for each row execute function kc_payouts_guard();

create or replace function kc_settlements_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare l record; amt int;
begin
  new.worker_id := new.data->>'workerId';
  if kc_is_service() then return new; end if;
  if tg_op = 'UPDATE' then raise exception 'Settlement records cannot be changed'; end if;
  if new.worker_id is distinct from kc_uid() then raise exception 'You can only settle your own commission'; end if;
  perform pg_advisory_xact_lock(hashtext('kc_ledger:' || new.worker_id));
  select * into l from kc_worker_ledger(new.worker_id);
  amt := (new.data->>'amount')::int;
  if l.outstanding <= 0 then raise exception 'You have no outstanding commission'; end if;
  if amt is distinct from l.outstanding then raise exception 'The amount due is Rs. %', l.outstanding; end if;
  if new.data->>'method' not in ('balance','jazzcash','easypaisa','bank') then raise exception 'Choose how to settle'; end if;
  if new.data->>'method' = 'balance' and l.balance < amt then raise exception 'Your balance is not enough. Choose JazzCash, Easypaisa or bank transfer.'; end if;
  new.data := new.data || jsonb_build_object('simulated', true, 'at', (extract(epoch from now()) * 1000)::bigint);
  return new;
end $$;
create trigger kc_settlements_guard before insert or update on kc_settlements for each row execute function kc_settlements_guard();

create trigger kc_payouts_touch before update on kc_payouts for each row execute function kc_touch();
create trigger kc_settlements_touch before update on kc_settlements for each row execute function kc_touch();

alter table kc_payouts enable row level security;
alter table kc_settlements enable row level security;
create policy payouts_read on kc_payouts for select to authenticated using (worker_id = kc_uid() or kc_is_admin());
create policy payouts_insert on kc_payouts for insert to authenticated with check (worker_id = kc_uid());
create policy settlements_read on kc_settlements for select to authenticated using (worker_id = kc_uid() or kc_is_admin());
create policy settlements_insert on kc_settlements for insert to authenticated with check (worker_id = kc_uid());

-- ───────────── bookings: lock the commission rate instead of the old fee ─────────────
create or replace function kc_bookings_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare me text := kc_uid(); os text; ns text; is_c boolean; is_w boolean; ok boolean := false;
begin
  new.customer_id := new.data->>'customerId'; new.worker_id := new.data->>'workerId';
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if new.customer_id is distinct from me then raise exception 'Only the customer can create a booking'; end if;
    if new.data->>'status' <> 'requested' then raise exception 'New bookings must start as requests'; end if;
    if not exists (select 1 from kc_workers w join kc_users u on u.id = w.id where w.id = new.worker_id and u.status = 'active'
                   and w.data->>'verification' = 'verified' and coalesce((w.data->>'available')::boolean, false)) then
      raise exception 'This worker is not available for hire right now';
    end if;
    if (new.data->>'commissionPct')::numeric is distinct from (select (data->>'commissionPct')::numeric from kc_config where id = 'settings') then
      raise exception 'Please update the app: KaamConnect now charges no customer fee (5%% worker commission).';
    end if;
    return new;
  end if;
  if new.customer_id <> old.customer_id or new.worker_id <> old.worker_id or new.data->'commissionPct' is distinct from old.data->'commissionPct'
     or new.data->'hourlyRate' <> old.data->'hourlyRate' or new.data->'inspectionFee' <> old.data->'inspectionFee' or new.data->>'type' <> old.data->>'type' then
    raise exception 'Locked booking details cannot be changed';
  end if;
  os := old.data->>'status'; ns := new.data->>'status';
  if os = ns then return new; end if;
  is_c := me = new.customer_id; is_w := me = new.worker_id;
  if (is_w or (is_c and kc_is_demo(new.worker_id))) and (os, ns) in (('requested','accepted'),('requested','declined'),('accepted','in_progress'),('accepted','visited'),('visited','quoted'),('quoted','quoted'),('approved','in_progress'),('in_progress','awaiting_confirmation')) then ok := true; end if;
  if (is_c or (is_w and kc_is_demo(new.customer_id))) and (os, ns) in (('quoted','approved'),('quoted','cancelled'),('quoted','visited'),('awaiting_confirmation','completed'),('completed','paid')) then ok := true; end if;
  if (is_c or is_w) and ns = 'cancelled' and os in ('requested','accepted','visited','quoted','approved') then ok := true; end if;
  if not ok then raise exception 'This booking cannot move from % to %', os, ns; end if;
  return new;
end $$;

-- ───────────── payments: customer pays the agreed total; 5% comes out of the worker's share ─────────────
create or replace function kc_payments_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare b kc_bookings; base int; comm int; pct numeric;
begin
  new.booking_id := new.data->>'bookingId';
  if kc_is_service() then return new; end if;
  if tg_op = 'UPDATE' then
    -- Only an administrator may change a payment, and only to refund it. Amounts are immutable.
    if not kc_is_admin() then raise exception 'Payments cannot be modified'; end if;
    if new.booking_id <> old.booking_id or (new.data - array['status','commissionStatus','refundedAt']) <> (old.data - array['status','commissionStatus','refundedAt']) then
      raise exception 'Payment amounts cannot be changed';
    end if;
    if new.data->>'status' <> old.data->>'status' then
      if not (old.data->>'status' = 'succeeded' and new.data->>'status' = 'refunded') then raise exception 'Payments can only be refunded'; end if;
      new.data := new.data || jsonb_build_object('commissionStatus', 'reversed', 'refundedAt', (extract(epoch from now()) * 1000)::bigint);
    elsif new.data->>'commissionStatus' is distinct from old.data->>'commissionStatus' then
      raise exception 'Commission status is set by the server';
    end if;
    return new;
  end if;
  select * into b from kc_bookings where id = new.booking_id;
  if b.id is null then raise exception 'Booking not found'; end if;
  if not kc_is_admin() and not (kc_uid() = b.customer_id or (kc_uid() = b.worker_id and kc_is_demo(b.customer_id))) then raise exception 'Only the customer can pay'; end if;
  pct := (b.data->>'commissionPct')::numeric;
  if pct is null then raise exception 'This booking has no commission rate'; end if;
  base := (new.data->>'labour')::int + (new.data->>'materials')::int + (new.data->>'inspection')::int;
  comm := round(base * pct / 100);
  if (new.data->>'total')::int <> base or (new.data->>'commission')::int <> comm or (new.data->>'workerEarnings')::int <> base - comm
     or (new.data->>'commissionPct')::numeric <> pct then
    raise exception 'Payment amounts do not match the booking (customer pays the agreed price; % %% commission is deducted from the worker)', pct;
  end if;
  -- one successful payment per booking: no duplicate charge, no duplicate commission
  perform pg_advisory_xact_lock(hashtext('kc_pay:' || new.booking_id));
  if exists (select 1 from kc_payments p where p.booking_id = new.booking_id and p.data->>'status' = 'succeeded') then raise exception 'This booking is already paid'; end if;
  new.data := new.data || jsonb_build_object('simulated', true, 'status', 'succeeded',
    'commissionStatus', case when new.data->>'method' = 'cash' then 'outstanding' else 'deducted' end);
  return new;
end $$;

-- ───────────── settings: commission is fixed at 5% ─────────────
create or replace function kc_config_guard() returns trigger language plpgsql as $$
begin
  if new.id = 'settings' and ((new.data->>'commissionPct')::numeric is distinct from 5 or new.data ? 'feePct') then
    raise exception 'The platform commission is fixed at 5%% (deducted from workers; no customer fee)';
  end if;
  return new;
end $$;

-- ───────────── convert existing records (runs as the service role, so guards are bypassed) ─────────────
update kc_config set data = (data - 'feePct') || '{"commissionPct": 5}' where id = 'settings';

update kc_bookings set data = (data - 'feePct') || '{"commissionPct": 5}' where data ? 'feePct' or not data ? 'commissionPct';

update kc_payments p set data = (p.data - array['fee','feePct']) || jsonb_build_object(
    'total', x.base, 'commission', x.comm, 'workerEarnings', x.base - x.comm, 'commissionPct', 5,
    'commissionStatus', case when p.data->>'status' = 'refunded' then 'reversed' when p.data->>'method' = 'cash' then 'outstanding' else 'deducted' end)
  from (select id, (data->>'labour')::int + (data->>'materials')::int + (data->>'inspection')::int as base,
               round(((data->>'labour')::int + (data->>'materials')::int + (data->>'inspection')::int) * 0.05)::int as comm
          from kc_payments) x
 where x.id = p.id and (p.data ? 'fee' or not p.data ? 'commission');

-- realtime
do $$ begin
  begin alter publication supabase_realtime add table kc_payouts; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table kc_settlements; exception when duplicate_object then null; end;
end $$;

-- trigger functions are not meant to be called over the API
revoke execute on function kc_payouts_guard() from public, anon, authenticated;
revoke execute on function kc_settlements_guard() from public, anon, authenticated;
alter function kc_config_guard() set search_path = public;
