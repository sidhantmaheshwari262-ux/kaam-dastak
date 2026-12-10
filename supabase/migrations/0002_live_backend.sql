-- KaamConnect live backend used by the app (v2).
-- Document-style tables mirror src/lib/types.ts. Each row keeps the entity in `data`
-- plus indexed columns used by Row Level Security. Columns are always re-derived from
-- `data` by triggers, so RLS cannot be bypassed by sending mismatched columns.
-- Private fields (phone, addresses) live in separate tables with stricter policies.

create extension if not exists pgcrypto;

-- ───────────── tables ─────────────
create table kc_users (
  id text primary key,
  auth_uid uuid unique references auth.users(id) on delete set null,
  role text not null check (role in ('customer','worker','admin')),
  status text not null default 'active' check (status in ('active','suspended')),
  demo boolean not null default false,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create table kc_user_private (
  id text primary key references kc_users(id) on delete cascade,
  phone text not null unique check (phone ~ '^\+923[0-9]{9}$'),
  service_address text
);
create table kc_workers (id text primary key references kc_users(id) on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create table kc_verifications (id text primary key, worker_id text not null references kc_users(id) on delete cascade, data jsonb not null, updated_at timestamptz not null default now());
create unique index kc_verifications_cnic on kc_verifications ((data->>'cnicHash')) where (data->>'status') in ('pending','verified');
create table kc_bookings (id text primary key, customer_id text not null, worker_id text not null, data jsonb not null, updated_at timestamptz not null default now());
create index on kc_bookings (customer_id); create index on kc_bookings (worker_id);
create table kc_booking_private (id text primary key references kc_bookings(id) on delete cascade, address text not null default '');
create table kc_payments (id text primary key, booking_id text not null references kc_bookings(id), data jsonb not null, updated_at timestamptz not null default now());
create index on kc_payments (booking_id);
create table kc_reviews (id text primary key, booking_id text not null unique, worker_id text not null, customer_id text, data jsonb not null, updated_at timestamptz not null default now());
create index on kc_reviews (worker_id);
create table kc_threads (id text primary key, member_a text not null, member_b text not null, data jsonb not null, updated_at timestamptz not null default now());
create index on kc_threads (member_a); create index on kc_threads (member_b);
create table kc_messages (id text primary key, thread_id text not null references kc_threads(id) on delete cascade, sender text not null, data jsonb not null, updated_at timestamptz not null default now());
create index on kc_messages (thread_id);
create table kc_notifications (id text primary key, user_id text not null, data jsonb not null, updated_at timestamptz not null default now());
create index on kc_notifications (user_id);
create table kc_reports (id text primary key, by_id text, data jsonb not null, updated_at timestamptz not null default now());
create table kc_disputes (id text primary key, booking_id text not null, by_id text, data jsonb not null, updated_at timestamptz not null default now());
create table kc_audit (id text primary key, admin_id text, data jsonb not null, updated_at timestamptz not null default now());
create table kc_errors (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
create table kc_config (id text primary key check (id in ('settings','categories','pricingOverrides')), data jsonb not null, updated_at timestamptz not null default now());
-- server-only tables (RLS on, no policies → no client access)
create table kc_otps (phone text primary key, code_hash text not null, expires_at timestamptz not null, attempts int not null default 0, sent_count int not null default 0, window_start timestamptz not null default now());
create table kc_admin_secrets (user_id text primary key references kc_users(id) on delete cascade, passcode_hash text not null);

-- ───────────── helpers ─────────────
create or replace function kc_is_service() returns boolean language sql stable as $$
  select coalesce(auth.role(), 'none') in ('service_role', 'none') or coalesce(current_setting('kc.bypass', true), '') = 'on';
$$;
create or replace function kc_uid() returns text language sql stable security definer set search_path = public as $$
  select id from kc_users where auth_uid = auth.uid() and status = 'active';
$$;
create or replace function kc_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from kc_users where auth_uid = auth.uid() and role = 'admin' and status = 'active');
$$;
create or replace function kc_is_demo(uid text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select demo from kc_users where id = uid), false);
$$;
create or replace function kc_is_party(bid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from kc_bookings b where b.id = bid and kc_uid() in (b.customer_id, b.worker_id));
$$;
create or replace function kc_can_see_user(uid text) returns boolean language sql stable security definer set search_path = public as $$
  with me as (select kc_uid() as id)
  select uid = (select id from me) or kc_is_admin()
    or exists (select 1 from kc_users u where u.id = uid and u.role = 'worker')
    or exists (select 1 from kc_bookings b, me where (b.customer_id = uid and b.worker_id = me.id) or (b.worker_id = uid and b.customer_id = me.id))
    or exists (select 1 from kc_threads t, me where (t.member_a = uid and t.member_b = me.id) or (t.member_b = uid and t.member_a = me.id));
$$;
create or replace function kc_can_see_address(bid text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from kc_bookings b where b.id = bid and (
    b.customer_id = kc_uid() or kc_is_admin()
    or (b.worker_id = kc_uid() and coalesce((b.data->>'addressConsent')::boolean, false) and b.data->>'status' not in ('requested','declined','cancelled'))));
$$;

-- ───────────── column sync + guards ─────────────
create or replace function kc_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create or replace function kc_users_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.role := coalesce(new.data->>'role', new.role);
  new.status := coalesce(new.data->>'status', new.status);
  new.demo := coalesce((new.data->>'demo')::boolean, new.demo);
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'INSERT' then raise exception 'Accounts are created through registration'; end if;
  if new.role <> old.role or new.status <> old.status or new.demo <> old.demo or new.auth_uid is distinct from old.auth_uid then
    raise exception 'You cannot change account role, status or type';
  end if;
  return new;
end $$;
create trigger kc_users_guard before insert or update on kc_users for each row execute function kc_users_guard();

create or replace function kc_private_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'INSERT' or new.phone <> old.phone then raise exception 'Phone number changes require re-verification'; end if;
  return new;
end $$;
create trigger kc_private_guard before insert or update on kc_user_private for each row execute function kc_private_guard();

create or replace function kc_workers_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := coalesce(new.data->>'userId', new.id);
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'INSERT' then raise exception 'Worker profiles are created through registration'; end if;
  -- derived fields are maintained by the server
  new.data := new.data || jsonb_build_object('ratingAvg', old.data->'ratingAvg', 'ratingCount', old.data->'ratingCount', 'jobsDone', old.data->'jobsDone');
  if new.data->>'verification' <> old.data->>'verification'
     and not (old.data->>'verification' in ('unverified','rejected') and new.data->>'verification' = 'pending') then
    raise exception 'Verification status can only be changed by the verification service or an administrator';
  end if;
  if coalesce((new.data->>'available')::boolean, false) and new.data->>'verification' <> 'verified' then
    raise exception 'Complete identity verification before going available';
  end if;
  return new;
end $$;
create trigger kc_workers_guard before insert or update on kc_workers for each row execute function kc_workers_guard();

create or replace function kc_verifications_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.worker_id := new.data->>'workerId';
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'UPDATE' then raise exception 'Only administrators can review verifications'; end if;
  if new.worker_id <> kc_uid() or new.data->>'status' <> 'pending' or new.data->>'providerCheck' <> 'not_run' then
    raise exception 'Invalid verification submission';
  end if;
  return new;
end $$;
create trigger kc_verifications_guard before insert or update on kc_verifications for each row execute function kc_verifications_guard();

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
    if (new.data->>'feePct')::numeric <> (select (data->>'feePct')::numeric from kc_config where id = 'settings') then
      raise exception 'The platform fee has changed. Please review your booking again.';
    end if;
    return new;
  end if;
  if new.customer_id <> old.customer_id or new.worker_id <> old.worker_id or new.data->'feePct' <> old.data->'feePct'
     or new.data->'hourlyRate' <> old.data->'hourlyRate' or new.data->'inspectionFee' <> old.data->'inspectionFee' or new.data->>'type' <> old.data->>'type' then
    raise exception 'Locked booking details cannot be changed';
  end if;
  os := old.data->>'status'; ns := new.data->>'status';
  if os = ns then return new; end if;
  is_c := me = new.customer_id; is_w := me = new.worker_id;
  -- worker-side steps (or simulated by the customer when the worker is a demo account)
  if (is_w or (is_c and kc_is_demo(new.worker_id))) and (os, ns) in (('requested','accepted'),('requested','declined'),('accepted','in_progress'),('accepted','visited'),('visited','quoted'),('quoted','quoted'),('approved','in_progress'),('in_progress','awaiting_confirmation')) then ok := true; end if;
  -- customer-side steps (or simulated by the worker when the customer is a demo account)
  if (is_c or (is_w and kc_is_demo(new.customer_id))) and (os, ns) in (('quoted','approved'),('quoted','cancelled'),('quoted','visited'),('awaiting_confirmation','completed'),('completed','paid')) then ok := true; end if;
  if (is_c or is_w) and ns = 'cancelled' and os in ('requested','accepted','visited','quoted','approved') then ok := true; end if;
  if not ok then raise exception 'This booking cannot move from % to %', os, ns; end if;
  return new;
end $$;
create trigger kc_bookings_guard before insert or update on kc_bookings for each row execute function kc_bookings_guard();

create or replace function kc_payments_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare b kc_bookings; base int; fee int;
begin
  new.booking_id := new.data->>'bookingId';
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'UPDATE' then raise exception 'Payments cannot be modified'; end if;
  select * into b from kc_bookings where id = new.booking_id;
  if b.id is null then raise exception 'Booking not found'; end if;
  if not (kc_uid() = b.customer_id or (kc_uid() = b.worker_id and kc_is_demo(b.customer_id))) then raise exception 'Only the customer can pay'; end if;
  base := (new.data->>'labour')::int + (new.data->>'materials')::int + (new.data->>'inspection')::int;
  fee := round(base * (b.data->>'feePct')::numeric / 100);
  if (new.data->>'fee')::int <> fee or (new.data->>'total')::int <> base + fee or (new.data->>'workerEarnings')::int <> base
     or (new.data->>'feePct')::numeric <> (b.data->>'feePct')::numeric then
    raise exception 'Payment amounts do not match the booking (fee must be % %%)', b.data->>'feePct';
  end if;
  if exists (select 1 from kc_payments p where p.booking_id = new.booking_id and p.data->>'status' = 'succeeded') then raise exception 'This booking is already paid'; end if;
  new.data := new.data || '{"simulated": true}';
  return new;
end $$;
create trigger kc_payments_guard before insert or update on kc_payments for each row execute function kc_payments_guard();

create or replace function kc_reviews_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare b kc_bookings;
begin
  new.booking_id := new.data->>'bookingId'; new.worker_id := new.data->>'workerId'; new.customer_id := new.data->>'customerId';
  if kc_is_service() or kc_is_admin() then return new; end if;
  if tg_op = 'UPDATE' then
    if kc_uid() <> old.worker_id then raise exception 'Only the worker can reply to a review'; end if;
    new.data := old.data || jsonb_build_object('reply', new.data->'reply'); new.booking_id := old.booking_id; new.worker_id := old.worker_id; new.customer_id := old.customer_id;
    return new;
  end if;
  select * into b from kc_bookings where id = new.booking_id;
  if b.id is null or b.data->>'status' not in ('completed','paid') then raise exception 'Only customers with completed bookings can leave a review'; end if;
  if new.customer_id <> b.customer_id or new.worker_id <> b.worker_id then raise exception 'Review does not match the booking'; end if;
  if not (kc_uid() = b.customer_id or (kc_uid() = b.worker_id and kc_is_demo(b.customer_id))) then raise exception 'Only the customer can review'; end if;
  if (new.data->>'stars')::int not between 1 and 5 then raise exception 'Rating must be 1–5 stars'; end if;
  return new;
end $$;
create trigger kc_reviews_guard before insert or update on kc_reviews for each row execute function kc_reviews_guard();

create or replace function kc_simple_cols() returns trigger language plpgsql as $$
begin
  case tg_table_name
    when 'kc_threads' then
      new.member_a := new.data->'members'->>0; new.member_b := new.data->'members'->>1;
      if tg_op = 'UPDATE' and not kc_is_service() then
        if new.member_a <> old.member_a or new.member_b <> old.member_b then raise exception 'Conversation members cannot change'; end if;
      end if;
    when 'kc_messages' then new.thread_id := new.data->>'threadId'; new.sender := new.data->>'from';
    when 'kc_notifications' then new.user_id := new.data->>'userId';
    when 'kc_reports' then new.by_id := new.data->>'by';
    when 'kc_disputes' then new.booking_id := new.data->>'bookingId'; new.by_id := new.data->>'by';
    when 'kc_audit' then new.admin_id := new.data->>'adminId';
    else null;
  end case;
  return new;
end $$;
create trigger kc_threads_cols before insert or update on kc_threads for each row execute function kc_simple_cols();
create trigger kc_messages_cols before insert or update on kc_messages for each row execute function kc_simple_cols();
create trigger kc_notifications_cols before insert or update on kc_notifications for each row execute function kc_simple_cols();
create trigger kc_reports_cols before insert or update on kc_reports for each row execute function kc_simple_cols();
create trigger kc_disputes_cols before insert or update on kc_disputes for each row execute function kc_simple_cols();
create trigger kc_audit_cols before insert or update on kc_audit for each row execute function kc_simple_cols();

create or replace function kc_config_guard() returns trigger language plpgsql as $$
begin
  if new.id = 'settings' and ((new.data->>'feePct')::numeric < 0 or (new.data->>'feePct')::numeric > 4.99) then
    raise exception 'Platform fee must be between 0%% and 4.99%%';
  end if;
  return new;
end $$;
create trigger kc_config_guard before insert or update on kc_config for each row execute function kc_config_guard();

-- derived worker stats, maintained server-side
create or replace function kc_refresh_worker_stats() returns trigger language plpgsql security definer set search_path = public as $$
declare wid text;
begin
  if tg_table_name = 'kc_reviews' then wid := new.worker_id; else select worker_id into wid from kc_bookings where id = new.booking_id; end if;
  perform set_config('kc.bypass', 'on', true);
  update kc_workers set data = data || jsonb_build_object(
    'ratingAvg', coalesce((select round(avg((r.data->>'stars')::numeric), 1) from kc_reviews r where r.worker_id = wid), 0),
    'ratingCount', (select count(*) from kc_reviews r where r.worker_id = wid),
    'jobsDone', case when tg_table_name = 'kc_payments' and tg_op = 'INSERT' and (new.data->>'labour')::int > 0 then coalesce((data->>'jobsDone')::int, 0) + 1 else coalesce((data->>'jobsDone')::int, 0) end)
  where id = wid;
  perform set_config('kc.bypass', 'off', true);
  return new;
end $$;
create trigger kc_reviews_stats after insert on kc_reviews for each row execute function kc_refresh_worker_stats();
create trigger kc_payments_stats after insert on kc_payments for each row execute function kc_refresh_worker_stats();

do $$ declare t text; begin
  foreach t in array array['kc_users','kc_workers','kc_verifications','kc_bookings','kc_payments','kc_reviews','kc_threads','kc_messages','kc_notifications','kc_reports','kc_disputes','kc_audit','kc_errors','kc_config'] loop
    execute format('create trigger %I before update on %I for each row execute function kc_touch()', t || '_touch', t);
  end loop;
end $$;

-- ───────────── row level security ─────────────
do $$ declare t text; begin
  foreach t in array array['kc_users','kc_user_private','kc_workers','kc_verifications','kc_bookings','kc_booking_private','kc_payments','kc_reviews','kc_threads','kc_messages','kc_notifications','kc_reports','kc_disputes','kc_audit','kc_errors','kc_config','kc_otps','kc_admin_secrets'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

create policy users_read on kc_users for select to authenticated using (kc_can_see_user(id));
create policy users_admin_insert on kc_users for insert to authenticated with check (kc_is_admin());
create policy users_update on kc_users for update to authenticated using (id = kc_uid() or kc_is_admin()) with check (id = kc_uid() or kc_is_admin());

create policy private_read on kc_user_private for select to authenticated using (id = kc_uid() or kc_is_admin());
create policy private_admin_insert on kc_user_private for insert to authenticated with check (kc_is_admin());
create policy private_update on kc_user_private for update to authenticated using (id = kc_uid() or kc_is_admin()) with check (id = kc_uid() or kc_is_admin());

create policy workers_read on kc_workers for select to authenticated using (true);
create policy workers_admin_insert on kc_workers for insert to authenticated with check (kc_is_admin());
create policy workers_update on kc_workers for update to authenticated using (id = kc_uid() or kc_is_admin()) with check (id = kc_uid() or kc_is_admin());

create policy ver_read on kc_verifications for select to authenticated using (worker_id = kc_uid() or kc_is_admin());
create policy ver_insert on kc_verifications for insert to authenticated with check (worker_id = kc_uid() or kc_is_admin());
create policy ver_update on kc_verifications for update to authenticated using (kc_is_admin());
create policy ver_delete on kc_verifications for delete to authenticated using ((worker_id = kc_uid() and data->>'status' <> 'verified') or kc_is_admin());

create policy bookings_read on kc_bookings for select to authenticated using (kc_uid() in (customer_id, worker_id) or kc_is_admin());
create policy bookings_insert on kc_bookings for insert to authenticated with check (customer_id = kc_uid() or kc_is_admin());
create policy bookings_update on kc_bookings for update to authenticated using (kc_uid() in (customer_id, worker_id) or kc_is_admin());

create policy addr_read on kc_booking_private for select to authenticated using (kc_can_see_address(id));
create policy addr_insert on kc_booking_private for insert to authenticated with check (exists (select 1 from kc_bookings b where b.id = kc_booking_private.id and b.customer_id = kc_uid()));
create policy addr_update on kc_booking_private for update to authenticated using (exists (select 1 from kc_bookings b where b.id = kc_booking_private.id and b.customer_id = kc_uid()));

create policy pay_read on kc_payments for select to authenticated using (kc_is_party(booking_id) or kc_is_admin());
create policy pay_insert on kc_payments for insert to authenticated with check (kc_is_party(booking_id) or kc_is_admin());
create policy pay_update on kc_payments for update to authenticated using (kc_is_admin());

create policy reviews_read on kc_reviews for select to authenticated using (true);
create policy reviews_insert on kc_reviews for insert to authenticated with check (kc_is_party(booking_id) or kc_is_admin());
create policy reviews_update on kc_reviews for update to authenticated using (worker_id = kc_uid() or kc_is_admin());

create policy threads_read on kc_threads for select to authenticated using (kc_uid() in (member_a, member_b) or kc_is_admin());
create policy threads_insert on kc_threads for insert to authenticated with check (kc_uid() in (member_a, member_b));
create policy threads_update on kc_threads for update to authenticated using (kc_uid() in (member_a, member_b));

create policy msg_read on kc_messages for select to authenticated using (exists (select 1 from kc_threads t where t.id = thread_id and kc_uid() in (t.member_a, t.member_b)) or kc_is_admin());
create policy msg_insert on kc_messages for insert to authenticated with check (
  exists (select 1 from kc_threads t where t.id = thread_id and kc_uid() in (t.member_a, t.member_b)
    and (sender = kc_uid() or sender = 'system' or (sender in (t.member_a, t.member_b) and kc_is_demo(sender)))
    and not exists (select 1 from kc_users u where u.id in (t.member_a, t.member_b) and u.data->'blocked' ?| array[t.member_a, t.member_b])));

create policy notif_read on kc_notifications for select to authenticated using (user_id = kc_uid());
create policy notif_insert on kc_notifications for insert to authenticated with check (kc_uid() is not null);
create policy notif_update on kc_notifications for update to authenticated using (user_id = kc_uid());
create policy notif_delete on kc_notifications for delete to authenticated using (user_id = kc_uid());

create policy reports_insert on kc_reports for insert to authenticated with check (by_id = kc_uid());
create policy reports_read on kc_reports for select to authenticated using (by_id = kc_uid() or kc_is_admin());
create policy reports_update on kc_reports for update to authenticated using (kc_is_admin());

create policy disputes_insert on kc_disputes for insert to authenticated with check (by_id = kc_uid() and kc_is_party(booking_id));
create policy disputes_read on kc_disputes for select to authenticated using (kc_is_party(booking_id) or kc_is_admin());
create policy disputes_update on kc_disputes for update to authenticated using (kc_is_admin());

create policy audit_admin on kc_audit for all to authenticated using (kc_is_admin()) with check (kc_is_admin());
create policy errors_insert on kc_errors for insert to authenticated with check (true);
create policy errors_read on kc_errors for select to authenticated using (kc_is_admin());

create policy config_read on kc_config for select to anon, authenticated using (true);
create policy config_update on kc_config for update to authenticated using (kc_is_admin()) with check (kc_is_admin());

-- server-only: admin passcode check
create or replace function kc_check_admin_passcode(p_user text, p_pass text) returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from kc_admin_secrets where user_id = p_user and passcode_hash = crypt(p_pass, passcode_hash));
$$;
revoke all on function kc_check_admin_passcode(text, text) from public, anon, authenticated;

-- realtime
do $$ declare t text; begin
  foreach t in array array['kc_users','kc_user_private','kc_workers','kc_verifications','kc_bookings','kc_booking_private','kc_payments','kc_reviews','kc_threads','kc_messages','kc_notifications','kc_reports','kc_disputes','kc_audit','kc_errors','kc_config'] loop
    execute format('alter publication supabase_realtime add table %I', t);
  end loop;
end $$;

-- Admin passcode (run once with your own passcode; never commit it):
--   insert into kc_admin_secrets (user_id, passcode_hash) values ('u_admin', extensions.crypt('<passcode>', extensions.gen_salt('bf', 10)));
