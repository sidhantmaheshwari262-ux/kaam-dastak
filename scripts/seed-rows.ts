// Builds the fictional demo dataset as rows for the kc_* tables (used by the one-time seed function).
import { buildSeed } from '../src/lib/seed';
export function seedRows() {
  const db = buildSeed();
  const R: Record<string, Record<string, unknown>[]> = {};
  const add = (t: string, r: Record<string, unknown>) => (R[t] ??= []).push(r);
  for (const u of db.users) { const { phone, serviceAddress, ...pub } = u; add('kc_users', { id: u.id, role: u.role, status: u.status, demo: true, data: { ...pub, demo: true } }); add('kc_user_private', { id: u.id, phone, service_address: serviceAddress ?? null }); }
  for (const w of db.workers) add('kc_workers', { id: w.userId, data: w });
  for (const v of db.verifications) add('kc_verifications', { id: v.id, worker_id: v.workerId, data: v });
  for (const b of db.bookings) { const { address, ...pub } = b; add('kc_bookings', { id: b.id, customer_id: b.customerId, worker_id: b.workerId, data: { ...pub, address: '' } }); add('kc_booking_private', { id: b.id, address: address ?? '' }); }
  for (const p of db.payments) add('kc_payments', { id: p.id, booking_id: p.bookingId, data: p });
  for (const r of db.reviews) add('kc_reviews', { id: r.id, booking_id: r.bookingId, worker_id: r.workerId, customer_id: r.customerId, data: r });
  for (const t of db.threads) add('kc_threads', { id: t.id, member_a: t.members[0], member_b: t.members[1], data: t });
  for (const m of db.messages) add('kc_messages', { id: m.id, thread_id: m.threadId, sender: m.from, data: m });
  for (const n of db.notifications) add('kc_notifications', { id: n.id, user_id: n.userId, data: n });
  for (const r of db.reports) add('kc_reports', { id: r.id, by_id: r.by, data: r });
  for (const d of db.disputes) add('kc_disputes', { id: d.id, booking_id: d.bookingId, by_id: d.by, data: d });
  for (const a of db.audit) add('kc_audit', { id: a.id, admin_id: a.adminId, data: a });
  for (const e of db.errors) add('kc_errors', { id: e.id, data: e });
  add('kc_config', { id: 'settings', data: db.settings }); add('kc_config', { id: 'categories', data: { list: db.categories } }); add('kc_config', { id: 'pricingOverrides', data: db.pricingOverrides });
  return R;
}
