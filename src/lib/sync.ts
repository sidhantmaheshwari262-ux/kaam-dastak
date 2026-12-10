// Keeps the in-app data model (DB in types.ts) in sync with the Supabase backend.
//  • load(): reads every row the signed-in user may see (RLS decides) and builds the DB.
//  • push(prev, next): after each local change, writes only the rows that changed.
//  • realtime: changes made by other users/devices stream in and update the screen.
// Screens keep working against the same synchronous DB shape as the prototype.
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Booking, DB, User } from './types';
import { sb, friendlyError } from './backend';

type Row = Record<string, unknown> & { id: string; data?: Record<string, unknown>; updated_at?: string };
type Coll = 'users' | 'workers' | 'verifications' | 'bookings' | 'payments' | 'payouts' | 'settlements' | 'reviews' | 'threads' | 'messages' | 'notifications' | 'reports' | 'disputes' | 'audit' | 'errors';

interface Spec { table: string; key: (e: any) => string; toRow: (e: any) => Row }
const SPECS: Record<Coll, Spec> = {
  users: { table: 'kc_users', key: (u: User) => u.id, toRow: (u: User) => { const { phone: _p, serviceAddress: _s, ...pub } = u; return { id: u.id, role: u.role, status: u.status, demo: u.demo, data: { ...pub, phone: '' } }; } },
  workers: { table: 'kc_workers', key: (w) => w.userId, toRow: (w) => ({ id: w.userId, data: w }) },
  verifications: { table: 'kc_verifications', key: (v) => v.id, toRow: (v) => ({ id: v.id, worker_id: v.workerId, data: v }) },
  bookings: { table: 'kc_bookings', key: (b: Booking) => b.id, toRow: (b: Booking) => ({ id: b.id, customer_id: b.customerId, worker_id: b.workerId, data: { ...b, address: '' } }) },
  threads: { table: 'kc_threads', key: (t) => t.id, toRow: (t) => ({ id: t.id, member_a: t.members[0], member_b: t.members[1], data: t }) },
  messages: { table: 'kc_messages', key: (m) => m.id, toRow: (m) => ({ id: m.id, thread_id: m.threadId, sender: m.from, data: m }) },
  payments: { table: 'kc_payments', key: (p) => p.id, toRow: (p) => ({ id: p.id, booking_id: p.bookingId, data: p }) },
  payouts: { table: 'kc_payouts', key: (x) => x.id, toRow: (x) => ({ id: x.id, worker_id: x.workerId, data: x }) },
  settlements: { table: 'kc_settlements', key: (x) => x.id, toRow: (x) => ({ id: x.id, worker_id: x.workerId, data: x }) },
  reviews: { table: 'kc_reviews', key: (r) => r.id, toRow: (r) => ({ id: r.id, booking_id: r.bookingId, worker_id: r.workerId, customer_id: r.customerId, data: r }) },
  notifications: { table: 'kc_notifications', key: (n) => n.id, toRow: (n) => ({ id: n.id, user_id: n.userId, data: n }) },
  reports: { table: 'kc_reports', key: (r) => r.id, toRow: (r) => ({ id: r.id, by_id: r.by, data: r }) },
  disputes: { table: 'kc_disputes', key: (d) => d.id, toRow: (d) => ({ id: d.id, booking_id: d.bookingId, by_id: d.by, data: d }) },
  audit: { table: 'kc_audit', key: (a) => a.id, toRow: (a) => ({ id: a.id, admin_id: a.adminId, data: a }) },
  errors: { table: 'kc_errors', key: (e) => e.id, toRow: (e) => ({ id: e.id, data: e }) },
};
const ORDER: Coll[] = ['users', 'workers', 'verifications', 'bookings', 'threads', 'messages', 'payments', 'payouts', 'settlements', 'reviews', 'notifications', 'reports', 'disputes', 'audit', 'errors'];
const TABLE_TO_COLL = Object.fromEntries(Object.entries(SPECS).map(([c, s]) => [s.table, c as Coll]));

export function emptyDB(): DB {
  return {
    version: 100, users: [], workers: [], verifications: [], bookings: [], payments: [], payouts: [], settlements: [], reviews: [], threads: [], messages: [], notifications: [],
    reports: [], disputes: [], audit: [], errors: [], categories: [],
    settings: { commissionPct: 5, features: { kaamAI: true, mapView: true, cashPayments: true, messaging: true, urdu: true }, announcements: [] }, pricingOverrides: {},
  };
}

async function selectAll(table: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').range(from, from + 999);
    if (error) throw new Error(friendlyError(error));
    out.push(...(data as Row[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Last server version seen per row, so older realtime echoes never overwrite newer local state. */
const seen = new Map<string, string>();
const pending = new Map<string, number>();
const mine = new Set<string>(); // rows this device inserted (no self-notifications)
const k = (table: string, id: string) => table + ':' + id;
const markSeen = (table: string, r: Row) => { if (r.updated_at) seen.set(k(table, r.id), r.updated_at); };

export async function loadAll(): Promise<DB> {
  const db = emptyDB();
  const tables = [...ORDER.map((c) => SPECS[c].table), 'kc_user_private', 'kc_booking_private', 'kc_config'];
  const results = await Promise.all(tables.map((t) => selectAll(t)));
  const byTable = Object.fromEntries(tables.map((t, i) => [t, results[i]]));
  const priv = new Map(byTable.kc_user_private.map((r) => [r.id, r]));
  const addr = new Map(byTable.kc_booking_private.map((r) => [r.id, r.address as string]));
  for (const c of ORDER) {
    const rows = byTable[SPECS[c].table];
    rows.forEach((r) => markSeen(SPECS[c].table, r));
    (db[c] as unknown[]) = rows.map((r) => {
      if (c === 'users') { const p = priv.get(r.id); return { ...r.data, phone: (p?.phone as string) ?? '', serviceAddress: (p?.service_address as string) ?? undefined }; }
      if (c === 'bookings') return { ...r.data, address: addr.get(r.id) ?? '' };
      return r.data;
    });
  }
  for (const r of byTable.kc_config) {
    if (r.id === 'settings') db.settings = r.data as unknown as DB['settings'];
    if (r.id === 'categories') db.categories = (r.data as { list: DB['categories'] }).list;
    if (r.id === 'pricingOverrides') db.pricingOverrides = r.data as unknown as DB['pricingOverrides'];
  }
  db.messages.sort((a, b) => a.at - b.at);
  db.notifications.sort((a, b) => b.at - a.at);
  return db;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Push rows that changed between two DB snapshots. Throws a friendly error on the first failure. */
export async function pushDiff(prev: DB, next: DB, me: string, isAdmin: boolean, apply: (fn: (d: DB) => void) => void) {
  const allowed = (c: Coll, kind: 'insert' | 'update' | 'delete', e: any): boolean => {
    if (isAdmin) return true;
    switch (c) {
      case 'users': return kind === 'update' && e.id === me;
      case 'workers': return kind === 'update' && e.userId === me;
      case 'verifications': return kind !== 'update' && e.workerId === me;
      case 'payments': return kind === 'insert';
      case 'payouts': case 'settlements': return kind === 'insert' && e.workerId === me;
      case 'reviews': return kind === 'insert' || e.workerId === me;
      case 'notifications': return kind === 'insert' || e.userId === me;
      case 'audit': return false;
      case 'errors': return kind === 'insert';
      default: return kind !== 'delete';
    }
  };
  for (const c of ORDER) {
    const spec = SPECS[c];
    const before = new Map((prev[c] as any[]).map((e) => [spec.key(e), e]));
    const after = new Map((next[c] as any[]).map((e) => [spec.key(e), e]));
    for (const [id, e] of after) {
      const old = before.get(id);
      if (old && same(old, e)) continue;
      const kind = old ? 'update' : 'insert';
      if (!allowed(c, kind, e)) continue;
      const row = spec.toRow(e);
      pending.set(k(spec.table, id), (pending.get(k(spec.table, id)) ?? 0) + 1);
      try {
        if (kind === 'insert') mine.add(k(spec.table, id));
        // Rows the writer may not read back (e.g. a notification for the other person) are inserted without RETURNING.
        const readable = !(c === 'notifications' && e.userId !== me) && !(c === 'errors' && !isAdmin);
        const q = kind === 'insert'
          ? (readable ? sb.from(spec.table).insert(row).select().single() : sb.from(spec.table).insert(row))
          : sb.from(spec.table).update(row).eq('id', id).select().maybeSingle();
        const { data, error } = await q;
        if (error) throw new Error(friendlyError(error));
        if (data) { markSeen(spec.table, data as Row); applyRow(apply, spec.table, data as Row, true); }
        // private side tables
        if (c === 'users' && (kind === 'insert' || old.serviceAddress !== e.serviceAddress)) {
          const r = kind === 'insert' ? await sb.from('kc_user_private').insert({ id, phone: e.phone, service_address: e.serviceAddress ?? null }) : await sb.from('kc_user_private').update({ service_address: e.serviceAddress ?? null }).eq('id', id);
          if (r.error) throw new Error(friendlyError(r.error));
        }
        if (c === 'bookings' && (e.customerId === me || isAdmin) && (kind === 'insert' || old.address !== e.address)) {
          const r = kind === 'insert' ? await sb.from('kc_booking_private').insert({ id, address: e.address ?? '' }) : await sb.from('kc_booking_private').update({ address: e.address ?? '' }).eq('id', id);
          if (r.error) throw new Error(friendlyError(r.error));
        }
      } finally {
        const n = (pending.get(k(spec.table, id)) ?? 1) - 1;
        n ? pending.set(k(spec.table, id), n) : pending.delete(k(spec.table, id));
      }
    }
    for (const [id, e] of before) {
      if (after.has(id) || !allowed(c, 'delete', e)) continue;
      const { error } = await sb.from(spec.table).delete().eq('id', id);
      if (error) throw new Error(friendlyError(error));
    }
  }
  if (isAdmin) {
    const cfg: [string, unknown, unknown][] = [['settings', prev.settings, next.settings], ['categories', { list: prev.categories }, { list: next.categories }], ['pricingOverrides', prev.pricingOverrides, next.pricingOverrides]];
    for (const [id, a, b] of cfg) {
      if (same(a, b)) continue;
      const { error } = await sb.from('kc_config').update({ data: b }).eq('id', id);
      if (error) throw new Error(friendlyError(error));
    }
  }
}

/** Apply one server row (from a write result or realtime) to the local DB. */
function applyRow(apply: (fn: (d: DB) => void) => void, table: string, row: Row, fromWrite = false) {
  if (!fromWrite) {
    const key = k(table, row.id);
    if (pending.has(key)) return;
    const last = seen.get(key);
    if (last && row.updated_at && row.updated_at < last) return;
    markSeen(table, row);
  }
  apply((d) => {
    if (table === 'kc_user_private') { const u = d.users.find((x) => x.id === row.id); if (u) { u.phone = row.phone as string; u.serviceAddress = (row.service_address as string) ?? undefined; } return; }
    if (table === 'kc_booking_private') { const b = d.bookings.find((x) => x.id === row.id); if (b) b.address = (row.address as string) ?? ''; return; }
    if (table === 'kc_config') {
      if (row.id === 'settings') d.settings = row.data as unknown as DB['settings'];
      if (row.id === 'categories') d.categories = (row.data as { list: DB['categories'] }).list;
      if (row.id === 'pricingOverrides') d.pricingOverrides = row.data as unknown as DB['pricingOverrides'];
      return;
    }
    const c = TABLE_TO_COLL[table]; if (!c) return;
    const list = d[c] as any[]; const spec = SPECS[c];
    const i = list.findIndex((e) => spec.key(e) === row.id);
    let entity: any = row.data;
    if (c === 'users') entity = { ...row.data, phone: i >= 0 ? list[i].phone : '', serviceAddress: i >= 0 ? list[i].serviceAddress : undefined };
    if (c === 'bookings') entity = { ...row.data, address: i >= 0 ? list[i].address : '' };
    if (i >= 0) list[i] = entity; else if (c === 'notifications') list.unshift(entity); else list.push(entity);
  });
}
function removeRow(apply: (fn: (d: DB) => void) => void, table: string, id: string) {
  const c = TABLE_TO_COLL[table]; if (!c) return;
  apply((d) => { (d[c] as any[]) = (d[c] as any[]).filter((e) => SPECS[c].key(e) !== id); });
}

/** Fetch profiles of people who just became visible (e.g. a new customer booked this worker). */
async function ensureUsers(apply: (fn: (d: DB) => void) => void, have: (id: string) => boolean, ids: string[]) {
  const missing = [...new Set(ids)].filter((id) => id && id !== 'system' && !have(id));
  if (!missing.length) return;
  const { data } = await sb.from('kc_users').select('*').in('id', missing);
  (data as Row[] | null)?.forEach((r) => applyRow(apply, 'kc_users', r));
}

let channel: RealtimeChannel | null = null;
export function subscribe(apply: (fn: (d: DB) => void) => void, onInsert: (table: string, row: Row) => void, onReconnect: () => void, have: (id: string) => boolean = () => true) {
  unsubscribe();
  channel = sb.channel('kc-live');
  for (const table of [...Object.keys(TABLE_TO_COLL), 'kc_user_private', 'kc_booking_private', 'kc_config']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, (p) => {
      if (p.eventType === 'DELETE') { removeRow(apply, table, (p.old as Row).id); return; }
      applyRow(apply, table, p.new as Row);
      const n = p.new as Row;
      if (table === 'kc_bookings') ensureUsers(apply, have, [n.customer_id as string, n.worker_id as string]).catch(() => {});
      if (table === 'kc_threads') ensureUsers(apply, have, [n.member_a as string, n.member_b as string]).catch(() => {});
      if (p.eventType === 'INSERT' && !mine.has(k(table, (p.new as Row).id))) onInsert(table, p.new as Row);
    });
  }
  let first = true;
  channel.subscribe((status) => { if (status === 'SUBSCRIBED') { if (!first) onReconnect(); first = false; } });
}
export function unsubscribe() { if (channel) { sb.removeChannel(channel); channel = null; } }
