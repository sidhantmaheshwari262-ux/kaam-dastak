-- KaamConnect Pakistan: initial schema
-- Target: Supabase (PostgreSQL 15+). Auth via Supabase phone OTP (auth.users).
-- Sensitive identity data is isolated in `identity_verifications` with no client read access
-- and encrypted columns (pgsodium / Vault in production).

create extension if not exists "pgcrypto";
create extension if not exists "postgis";       -- approximate worker locations & distance search

-- ───────────────────────── enums ─────────────────────────
create type user_role           as enum ('customer', 'worker', 'admin');
create type account_status      as enum ('active', 'suspended');
create type verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type booking_type        as enum ('hourly', 'quote');
create type booking_status      as enum ('requested','accepted','declined','visited','quoted','approved','in_progress','awaiting_confirmation','completed','paid','cancelled');
create type quote_status        as enum ('pending','accepted','rejected','revision_requested');
create type payment_method      as enum ('jazzcash','easypaisa','raast','bank','card','cash');
create type payment_status      as enum ('pending','succeeded','failed','refunded','disputed');
create type ai_level            as enum ('green','yellow','red','unknown');
create type dispute_kind        as enum ('time','payment','quality','charge');
create type open_status         as enum ('open','resolved','dismissed');

-- ───────────────────────── reference data ─────────────────────────
create table cities (
  id text primary key, name text not null, name_ur text not null,
  centroid geography(point) not null
);
create table localities (
  id bigserial primary key, city_id text not null references cities(id),
  name text not null, centroid geography(point) not null, unique (city_id, name)
);
create table service_categories (
  id text primary key, name text not null, name_ur text not null, icon text not null,
  enabled boolean not null default true, sort int not null default 0
);
create table service_skills (
  id bigserial primary key, category_id text not null references service_categories(id), name text not null
);

-- ───────────────────────── users & profiles ─────────────────────────
create table users (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null,
  full_name text not null check (char_length(full_name) between 3 and 80),
  phone text not null unique check (phone ~ '^\+923[0-9]{9}$'),   -- private, never exposed via public views
  city_id text not null references cities(id),
  locality_id bigint references localities(id),
  photo_path text,
  status account_status not null default 'active',
  show_last_name boolean not null default true,
  share_location boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table customer_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  service_address_enc bytea,            -- encrypted; revealed per booking only
  preferred_locality_id bigint references localities(id)
);

create table worker_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  experience_years int not null check (experience_years between 0 and 60),
  hourly_rate_pkr int not null check (hourly_rate_pkr between 100 and 20000),
  inspection_fee_pkr int not null default 0 check (inspection_fee_pkr >= 0),
  radius_km int not null default 10 check (radius_km between 1 and 50),
  available boolean not null default false,
  bio text check (char_length(bio) <= 300),
  verification verification_status not null default 'unverified',
  qualification text not null default 'not_submitted' check (qualification in ('not_submitted','self_declared','certified')),
  approx_location geography(point),     -- locality centroid + jitter; NEVER a home address
  rating_avg numeric(2,1) not null default 0,
  rating_count int not null default 0,
  jobs_done int not null default 0,
  constraint must_be_verified_to_be_available check (not available or verification = 'verified')
);
create table worker_services (worker_id uuid references worker_profiles(user_id) on delete cascade, category_id text references service_categories(id), primary key (worker_id, category_id));
create table worker_skills   (worker_id uuid references worker_profiles(user_id) on delete cascade, skill text not null, primary key (worker_id, skill));
create table worker_portfolio (id uuid primary key default gen_random_uuid(), worker_id uuid not null references worker_profiles(user_id) on delete cascade, image_path text not null, caption text, created_at timestamptz default now());
create index worker_profiles_geo on worker_profiles using gist (approx_location);

-- ───────────────────────── identity verification (sensitive) ─────────────────────────
create table identity_verifications (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references worker_profiles(user_id) on delete cascade,
  legal_name text not null,
  cnic_enc bytea not null,              -- full CNIC, encrypted with a Vault-managed key
  cnic_hash text not null,              -- HMAC for duplicate detection
  cnic_last4 text not null,
  dob date not null,
  front_image_path text not null,       -- private storage bucket, short-lived signed URLs only
  back_image_path text not null,
  ocr_confidence numeric(3,2),
  provider_reference text,              -- authorised verification provider's case ID
  provider_result text check (provider_result in ('not_run','match','mismatch','error')) default 'not_run',
  status verification_status not null default 'pending',
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz, reviewed_by uuid references users(id), note text,
  constraint adult check (dob <= (current_date - interval '18 years'))
);
create unique index identity_unique_cnic on identity_verifications (cnic_hash) where status in ('pending','verified');

-- ───────────────────────── bookings, quotations, payments ─────────────────────────
create table platform_settings (
  id boolean primary key default true check (id),           -- single row
  fee_pct numeric(4,2) not null default 2.00 check (fee_pct >= 0 and fee_pct <= 4.99),
  features jsonb not null default '{"kaamAI":true,"mapView":true,"cashPayments":true,"messaging":true,"urdu":true}',
  updated_at timestamptz not null default now(), updated_by uuid references users(id)
);
insert into platform_settings default values;

create table platform_fee_history (
  id bigserial primary key, fee_pct numeric(4,2) not null, changed_by uuid references users(id), changed_at timestamptz default now()
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references users(id),
  worker_id uuid not null references users(id),
  category_id text not null references service_categories(id),
  type booking_type not null,
  status booking_status not null default 'requested',
  description text not null check (char_length(description) >= 10),
  scheduled_for timestamptz not null,
  est_hours numeric(4,2), est_materials_pkr int default 0,
  hourly_rate_pkr int not null,          -- locked at booking time
  inspection_fee_pkr int not null default 0,
  fee_pct numeric(4,2) not null,         -- locked at booking time
  address_enc bytea,                     -- revealed to worker only via get_booking_address()
  address_consent boolean not null default false,
  payment_method payment_method not null,
  cancel_reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on bookings (customer_id, status); create index on bookings (worker_id, status);

create table booking_time_logs (id bigserial primary key, booking_id uuid not null references bookings(id) on delete cascade, started_at timestamptz not null, ended_at timestamptz, check (ended_at is null or ended_at > started_at));
create table booking_events   (id bigserial primary key, booking_id uuid not null references bookings(id) on delete cascade, actor_id uuid, text text not null, at timestamptz default now());
create table booking_photos   (id bigserial primary key, booking_id uuid not null references bookings(id) on delete cascade, image_path text not null);

create table quotations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  version int not null default 1,
  labour_pkr int not null check (labour_pkr >= 0),
  materials_pkr int not null check (materials_pkr >= 0),
  inspection_pkr int not null check (inspection_pkr >= 0),
  note text, justification text,
  status quote_status not null default 'pending',
  created_at timestamptz default now(),
  unique (booking_id, version)
);
create table quotation_lines (id bigserial primary key, quotation_id uuid not null references quotations(id) on delete cascade, kind text not null check (kind in ('labour','material')), label text not null, amount_pkr int not null check (amount_pkr >= 0));
create table extra_charges   (id uuid primary key default gen_random_uuid(), booking_id uuid not null references bookings(id) on delete cascade, label text not null, amount_pkr int not null check (amount_pkr > 0), status text not null default 'pending' check (status in ('pending','approved','rejected')), created_at timestamptz default now());

create table ai_reference_prices (
  job_key text primary key, category_id text not null references service_categories(id), label text not null,
  keywords text[] not null, labour_low int not null, labour_high int not null, materials_low int not null, materials_high int not null,
  hours_low numeric(4,2), hours_high numeric(4,2), source text not null, valid_from date not null default current_date,
  updated_by uuid references users(id), check (labour_high >= labour_low and materials_high >= materials_low)
);
create table ai_price_estimates (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references users(id), booking_id uuid references bookings(id), quotation_id uuid references quotations(id),
  input_text text not null, detected_language text, city_id text references cities(id), job_key text references ai_reference_prices(job_key),
  matched boolean not null, total_low int, total_high int, confidence text, level ai_level, explanation jsonb, model text,
  created_at timestamptz default now()
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id),
  method payment_method not null,
  labour_pkr int not null, materials_pkr int not null, inspection_pkr int not null,
  fee_pct numeric(4,2) not null, fee_pkr int not null, total_pkr int not null, worker_earnings_pkr int not null,
  provider_reference text unique, status payment_status not null default 'pending',
  created_at timestamptz default now(), settled_at timestamptz,
  check (total_pkr = labour_pkr + materials_pkr + inspection_pkr + fee_pkr),
  check (worker_earnings_pkr = labour_pkr + materials_pkr + inspection_pkr)
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references bookings(id),
  worker_id uuid not null references users(id), customer_id uuid references users(id) on delete set null,
  stars int not null check (stars between 1 and 5),
  quality int check (quality between 1 and 5), behaviour int check (behaviour between 1 and 5), punctuality int check (punctuality between 1 and 5),
  pricing int check (pricing between 1 and 5), communication int check (communication between 1 and 5),
  body text, worker_reply text, created_at timestamptz default now()
);

create table message_threads (id uuid primary key default gen_random_uuid(), member_a uuid not null references users(id), member_b uuid not null references users(id), booking_id uuid references bookings(id), updated_at timestamptz default now());
create table messages (id uuid primary key default gen_random_uuid(), thread_id uuid not null references message_threads(id) on delete cascade, sender_id uuid references users(id), kind text not null check (kind in ('text','image','quote','system')), body text, image_path text, created_at timestamptz default now());
create table blocks (blocker_id uuid references users(id) on delete cascade, blocked_id uuid references users(id) on delete cascade, primary key (blocker_id, blocked_id));
create table notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade, body text not null, link text, read boolean default false, created_at timestamptz default now());

create table reports  (id uuid primary key default gen_random_uuid(), reporter_id uuid references users(id), target_user_id uuid references users(id), target_type text not null, booking_id uuid references bookings(id), reason text not null, detail text, status open_status default 'open', created_at timestamptz default now());
create table disputes (id uuid primary key default gen_random_uuid(), booking_id uuid not null references bookings(id), raised_by uuid references users(id), kind dispute_kind not null, detail text not null, status open_status default 'open', resolution text, resolved_by uuid references users(id), created_at timestamptz default now(), resolved_at timestamptz);
create table announcements (id uuid primary key default gen_random_uuid(), body text not null, audience text not null check (audience in ('all','customers','workers')), created_by uuid references users(id), created_at timestamptz default now());
create table admin_audit_logs (id bigserial primary key, admin_id uuid not null references users(id), action text not null, target text, details jsonb, at timestamptz default now());
create table app_error_logs  (id bigserial primary key, level text not null, message text not null, context jsonb, at timestamptz default now());

-- ───────────────────────── helpers ─────────────────────────
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where id = auth.uid() and role = 'admin' and status = 'active');
$$;
create or replace function is_party(b bookings) returns boolean language sql stable as $$
  select auth.uid() in (b.customer_id, b.worker_id);
$$;

-- Public worker directory: excludes phone, exact location and identity data.
create or replace view public_workers with (security_invoker = true) as
  select u.id, case when u.show_last_name then u.full_name else split_part(u.full_name, ' ', 1) end as display_name,
         u.photo_path, u.city_id, l.name as locality, w.experience_years, w.hourly_rate_pkr, w.inspection_fee_pkr, w.radius_km,
         w.available, w.bio, w.verification, w.qualification, w.rating_avg, w.rating_count, w.jobs_done, w.approx_location
  from users u join worker_profiles w on w.user_id = u.id left join localities l on l.id = u.locality_id
  where u.status = 'active' and u.deleted_at is null and w.verification <> 'unverified';

-- Address is only revealed to the assigned worker after acceptance and with consent.
create or replace function get_booking_address(p_booking uuid) returns text language plpgsql security definer set search_path = public as $$
declare b bookings;
begin
  select * into b from bookings where id = p_booking;
  if b.customer_id = auth.uid() then return pgp_sym_decrypt(b.address_enc, current_setting('app.address_key')); end if;
  if b.worker_id = auth.uid() and b.address_consent and b.status not in ('requested','declined','cancelled') then
    return pgp_sym_decrypt(b.address_enc, current_setting('app.address_key'));
  end if;
  raise exception 'Address not available';
end $$;

-- Fee is always computed server-side from the fee locked on the booking.
create or replace function compute_payment(p_booking uuid) returns table (labour int, materials int, inspection int, fee int, total int) language plpgsql stable as $$
declare b bookings; q quotations; extras int; secs numeric; hrs numeric;
begin
  select * into b from bookings where id = p_booking;
  select coalesce(sum(amount_pkr),0) into extras from extra_charges where booking_id = p_booking and status = 'approved';
  if b.type = 'quote' then
    select * into q from quotations where booking_id = p_booking and status = 'accepted' order by version desc limit 1;
    labour := q.labour_pkr; materials := q.materials_pkr + extras; inspection := q.inspection_pkr;
  else
    select coalesce(sum(extract(epoch from (coalesce(ended_at, now()) - started_at))),0) into secs from booking_time_logs where booking_id = p_booking;
    hrs := greatest(1, ceil(secs / 900.0) / 4.0);
    labour := round(hrs * b.hourly_rate_pkr); materials := coalesce(b.est_materials_pkr,0) + extras; inspection := 0;
  end if;
  fee := round((labour + materials + inspection) * b.fee_pct / 100.0);
  total := labour + materials + inspection + fee;
  return next;
end $$;

-- Recompute rating after each review.
create or replace function refresh_worker_rating() returns trigger language plpgsql security definer as $$
begin
  update worker_profiles set rating_avg = sub.avg, rating_count = sub.n
  from (select round(avg(stars)::numeric,1) avg, count(*) n from reviews where worker_id = new.worker_id) sub where user_id = new.worker_id;
  return new;
end $$;
create trigger reviews_rating after insert on reviews for each row execute function refresh_worker_rating();

-- Only customers with a completed booking may review, once.
create or replace function check_review_allowed() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from bookings where id = new.booking_id and customer_id = auth.uid() and status in ('completed','paid')) then
    raise exception 'Only customers with completed bookings can review';
  end if;
  return new;
end $$;
create trigger reviews_guard before insert on reviews for each row execute function check_review_allowed();

-- Fee changes are capped by the CHECK constraint and audit-logged.
create or replace function log_fee_change() returns trigger language plpgsql security definer as $$
begin
  if new.fee_pct is distinct from old.fee_pct then
    insert into platform_fee_history (fee_pct, changed_by) values (new.fee_pct, auth.uid());
    insert into admin_audit_logs (admin_id, action, details) values (auth.uid(), 'platform_fee_changed', jsonb_build_object('from', old.fee_pct, 'to', new.fee_pct));
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
create trigger settings_fee_audit before update on platform_settings for each row execute function log_fee_change();

-- ───────────────────────── row level security ─────────────────────────
alter table users enable row level security;
alter table customer_profiles enable row level security;
alter table worker_profiles enable row level security;
alter table worker_services enable row level security;
alter table worker_skills enable row level security;
alter table worker_portfolio enable row level security;
alter table identity_verifications enable row level security;
alter table platform_settings enable row level security;
alter table platform_fee_history enable row level security;
alter table bookings enable row level security;
alter table booking_time_logs enable row level security;
alter table booking_events enable row level security;
alter table booking_photos enable row level security;
alter table quotations enable row level security;
alter table quotation_lines enable row level security;
alter table extra_charges enable row level security;
alter table ai_reference_prices enable row level security;
alter table ai_price_estimates enable row level security;
alter table payments enable row level security;
alter table reviews enable row level security;
alter table message_threads enable row level security;
alter table messages enable row level security;
alter table blocks enable row level security;
alter table notifications enable row level security;
alter table reports enable row level security;
alter table disputes enable row level security;
alter table announcements enable row level security;
alter table admin_audit_logs enable row level security;
alter table app_error_logs enable row level security;
alter table service_categories enable row level security;
alter table cities enable row level security;
alter table localities enable row level security;

-- reference data: readable by everyone, writable by admins
create policy "read categories" on service_categories for select using (true);
create policy "admin categories" on service_categories for all using (is_admin()) with check (is_admin());
create policy "read cities" on cities for select using (true);
create policy "read localities" on localities for select using (true);
create policy "read settings" on platform_settings for select using (true);
create policy "admin settings" on platform_settings for update using (is_admin()) with check (is_admin());
create policy "admin fee history" on platform_fee_history for select using (is_admin());

-- users: own row only (phone never exposed to others); admins see all
create policy "self read" on users for select using (id = auth.uid() or is_admin());
create policy "self insert" on users for insert with check (id = auth.uid() and role <> 'admin');
create policy "self update" on users for update using (id = auth.uid()) with check (id = auth.uid() and role = (select role from users where id = auth.uid()));
create policy "admin users" on users for update using (is_admin());

create policy "own customer profile" on customer_profiles for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- worker profiles: public via the view; workers edit their own non-trust fields
create policy "public worker read" on worker_profiles for select using (true);
create policy "worker self update" on worker_profiles for update using (user_id = auth.uid())
  with check (user_id = auth.uid() and verification = (select verification from worker_profiles where user_id = auth.uid()));
create policy "worker self insert" on worker_profiles for insert with check (user_id = auth.uid() and verification = 'unverified');
create policy "admin worker" on worker_profiles for update using (is_admin());
create policy "public worker services" on worker_services for select using (true);
create policy "own worker services" on worker_services for all using (worker_id = auth.uid()) with check (worker_id = auth.uid());
create policy "public worker skills" on worker_skills for select using (true);
create policy "own worker skills" on worker_skills for all using (worker_id = auth.uid()) with check (worker_id = auth.uid());
create policy "public portfolio" on worker_portfolio for select using (true);
create policy "own portfolio" on worker_portfolio for all using (worker_id = auth.uid()) with check (worker_id = auth.uid());

-- identity: NO client select of identity rows. Workers submit via the verify-identity edge function
-- (service role). Admins read through a security-definer RPC that returns masked fields and audit-logs access.
create policy "admin identity review" on identity_verifications for update using (is_admin());
create or replace function admin_list_verifications() returns table (id uuid, worker_id uuid, legal_name text, cnic_masked text, age int, ocr_confidence numeric, provider_result text, status verification_status, submitted_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'forbidden'; end if;
  insert into admin_audit_logs (admin_id, action) values (auth.uid(), 'viewed_verification_queue');
  return query select v.id, v.worker_id, v.legal_name, '•••••-•••••' || left(v.cnic_last4, 2) || '-' || right(v.cnic_last4, 1), extract(year from age(v.dob))::int, v.ocr_confidence, v.provider_result, v.status, v.submitted_at from identity_verifications v order by v.submitted_at desc;
end $$;

-- bookings and children: only the two parties (and admins)
create policy "party bookings" on bookings for select using (auth.uid() in (customer_id, worker_id) or is_admin());
create policy "customer creates booking" on bookings for insert with check (
  customer_id = auth.uid()
  and exists (select 1 from worker_profiles w join users u on u.id = w.user_id where w.user_id = worker_id and w.verification = 'verified' and w.available and u.status = 'active')
  and fee_pct = (select fee_pct from platform_settings)
  and not exists (select 1 from blocks where (blocker_id = worker_id and blocked_id = auth.uid()) or (blocker_id = auth.uid() and blocked_id = worker_id))
);
-- status transitions go through the booking-transition edge function / RPCs, which validate the state machine
create policy "party booking children" on booking_time_logs for select using (exists (select 1 from bookings b where b.id = booking_id and (auth.uid() in (b.customer_id, b.worker_id) or is_admin())));
create policy "party events" on booking_events for select using (exists (select 1 from bookings b where b.id = booking_id and (auth.uid() in (b.customer_id, b.worker_id) or is_admin())));
create policy "party photos" on booking_photos for select using (exists (select 1 from bookings b where b.id = booking_id and auth.uid() in (b.customer_id, b.worker_id)));
create policy "party quotations" on quotations for select using (exists (select 1 from bookings b where b.id = booking_id and (auth.uid() in (b.customer_id, b.worker_id) or is_admin())));
create policy "worker writes quotation" on quotations for insert with check (exists (select 1 from bookings b where b.id = booking_id and b.worker_id = auth.uid() and b.status in ('visited','quoted')));
create policy "party quotation lines" on quotation_lines for select using (exists (select 1 from quotations q join bookings b on b.id = q.booking_id where q.id = quotation_id and auth.uid() in (b.customer_id, b.worker_id)));
create policy "party extras" on extra_charges for select using (exists (select 1 from bookings b where b.id = booking_id and auth.uid() in (b.customer_id, b.worker_id)));
create policy "party payments" on payments for select using (exists (select 1 from bookings b where b.id = booking_id and (auth.uid() in (b.customer_id, b.worker_id) or is_admin())));
-- payments are only inserted/updated by the payments-webhook edge function (service role)

create policy "public reviews" on reviews for select using (true);
create policy "customer review" on reviews for insert with check (customer_id = auth.uid());
create policy "worker reply" on reviews for update using (worker_id = auth.uid()) with check (worker_id = auth.uid());

create policy "own estimates" on ai_price_estimates for select using (requested_by = auth.uid() or is_admin());
create policy "read ai reference" on ai_reference_prices for select using (true);
create policy "admin ai reference" on ai_reference_prices for all using (is_admin()) with check (is_admin());

create policy "thread members" on message_threads for select using (auth.uid() in (member_a, member_b));
create policy "thread create" on message_threads for insert with check (auth.uid() in (member_a, member_b));
create policy "read messages" on messages for select using (exists (select 1 from message_threads t where t.id = thread_id and auth.uid() in (t.member_a, t.member_b)));
create policy "send messages" on messages for insert with check (
  sender_id = auth.uid() and kind in ('text','image')
  and exists (select 1 from message_threads t where t.id = thread_id and auth.uid() in (t.member_a, t.member_b)
              and not exists (select 1 from blocks bl where bl.blocker_id in (t.member_a, t.member_b) and bl.blocked_id in (t.member_a, t.member_b))));
create policy "own blocks" on blocks for all using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());
create policy "own notifications" on notifications for select using (user_id = auth.uid());
create policy "read own notifications" on notifications for update using (user_id = auth.uid());

create policy "file report" on reports for insert with check (reporter_id = auth.uid());
create policy "own or admin reports" on reports for select using (reporter_id = auth.uid() or is_admin());
create policy "admin reports" on reports for update using (is_admin());
create policy "raise dispute" on disputes for insert with check (raised_by = auth.uid() and exists (select 1 from bookings b where b.id = booking_id and auth.uid() in (b.customer_id, b.worker_id)));
create policy "see dispute" on disputes for select using (raised_by = auth.uid() or is_admin() or exists (select 1 from bookings b where b.id = booking_id and auth.uid() in (b.customer_id, b.worker_id)));
create policy "admin dispute" on disputes for update using (is_admin());
create policy "read announcements" on announcements for select using (true);
create policy "admin announcements" on announcements for insert with check (is_admin());
create policy "admin audit read" on admin_audit_logs for select using (is_admin());
create policy "admin error read" on app_error_logs for select using (is_admin());

-- Storage buckets (create in dashboard or via API):
--   avatars, portfolio  → public read, owner write
--   booking-photos, chat-images → private; signed URLs for booking parties
--   identity-documents → private; service role only; lifecycle rule deletes images after verification + retention period

-- Server-only encryption helper (key from a DB setting populated from Vault).
create or replace function encrypt_text(plain text) returns bytea language sql security definer set search_path = public as $$
  select pgp_sym_encrypt(plain, current_setting('app.cnic_key'));
$$;
revoke all on function encrypt_text(text) from public, anon, authenticated;
