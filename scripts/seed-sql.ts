// Generates SQL that loads the fictional demo dataset into the live Supabase project.
// Usage: npx tsx scripts/seed-sql.ts <outDir>
import { writeFileSync, mkdirSync } from 'fs';
import { buildSeed } from '../src/lib/seed';

const out = process.argv[2] ?? 'seed-out';
mkdirSync(out, { recursive: true });
const db = buildSeed();
const j = (o: unknown) => `$j$${JSON.stringify(o)}$j$::jsonb`;
const s = (v: string | null | undefined) => (v == null ? 'null' : `$t$${v}$t$`);
const stmts: string[] = [];

for (const u of db.users) {
  const { phone, serviceAddress, ...pub } = u;
  stmts.push(`insert into kc_users (id, role, status, demo, data) values (${s(u.id)}, ${s(u.role)}, ${s(u.status)}, true, ${j({ ...pub, demo: true })});`);
  stmts.push(`insert into kc_user_private (id, phone, service_address) values (${s(u.id)}, ${s(phone)}, ${s(serviceAddress ?? null)});`);
}
for (const w of db.workers) stmts.push(`insert into kc_workers (id, data) values (${s(w.userId)}, ${j(w)});`);
for (const v of db.verifications) stmts.push(`insert into kc_verifications (id, worker_id, data) values (${s(v.id)}, ${s(v.workerId)}, ${j(v)});`);
for (const b of db.bookings) {
  const { address, ...pub } = b;
  stmts.push(`insert into kc_bookings (id, customer_id, worker_id, data) values (${s(b.id)}, ${s(b.customerId)}, ${s(b.workerId)}, ${j({ ...pub, address: '' })});`);
  stmts.push(`insert into kc_booking_private (id, address) values (${s(b.id)}, ${s(address ?? '')});`);
}
for (const p of db.payments) stmts.push(`insert into kc_payments (id, booking_id, data) values (${s(p.id)}, ${s(p.bookingId)}, ${j(p)});`);
for (const r of db.reviews) stmts.push(`insert into kc_reviews (id, booking_id, worker_id, customer_id, data) values (${s(r.id)}, ${s(r.bookingId)}, ${s(r.workerId)}, ${s(r.customerId)}, ${j(r)});`);
for (const t of db.threads) stmts.push(`insert into kc_threads (id, member_a, member_b, data) values (${s(t.id)}, ${s(t.members[0])}, ${s(t.members[1])}, ${j(t)});`);
for (const m of db.messages) stmts.push(`insert into kc_messages (id, thread_id, sender, data) values (${s(m.id)}, ${s(m.threadId)}, ${s(m.from)}, ${j(m)});`);
for (const n of db.notifications) stmts.push(`insert into kc_notifications (id, user_id, data) values (${s(n.id)}, ${s(n.userId)}, ${j(n)});`);
for (const r of db.reports) stmts.push(`insert into kc_reports (id, by_id, data) values (${s(r.id)}, ${s(r.by)}, ${j(r)});`);
for (const d of db.disputes) stmts.push(`insert into kc_disputes (id, booking_id, by_id, data) values (${s(d.id)}, ${s(d.bookingId)}, ${s(d.by)}, ${j(d)});`);
for (const a of db.audit) stmts.push(`insert into kc_audit (id, admin_id, data) values (${s(a.id)}, ${s(a.adminId)}, ${j(a)});`);
for (const e of db.errors) stmts.push(`insert into kc_errors (id, data) values (${s(e.id)}, ${j(e)});`);
stmts.push(`insert into kc_config (id, data) values ('settings', ${j(db.settings)}), ('categories', ${j({ list: db.categories })}), ('pricingOverrides', ${j(db.pricingOverrides)});`);

// chunk into files under ~400 KB
let chunk: string[] = [], size = 0, n = 0;
const flush = () => { if (!chunk.length) return; writeFileSync(`${out}/seed_${String(n++).padStart(2, '0')}.sql`, chunk.join('\n')); chunk = []; size = 0; };
for (const st of stmts) { if (size + st.length > 400_000) flush(); chunk.push(st); size += st.length; }
flush();
console.log(`${stmts.length} statements in ${n} files`);
