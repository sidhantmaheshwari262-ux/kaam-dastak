// Worker earnings ledger and platform revenue, derived from payment records.
// Nothing is stored as a running balance, so the figures can always be re-checked:
//   online job  → worker is credited 95% (net); 5% commission is deducted automatically
//   cash job    → worker already holds 100% in cash; the 5% commission is owed (outstanding)
//   refund      → the commission is reversed and the worker's credit is removed
//   withdrawal  → debit from available balance
//   settlement  → worker pays outstanding cash commission (from balance or by wallet/bank)
import type { Booking, CommissionSettlement, DB, Payment, Payout } from './types';
import { bookingCharges } from './pricing';

const DAY = 86400000;
export function startOfDay(t = Date.now()) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function startOfWeek(t = Date.now()) { const d = new Date(startOfDay(t)); const dow = (d.getDay() + 6) % 7; return d.getTime() - dow * DAY; } // Monday
export function startOfMonth(t = Date.now()) { const d = new Date(t); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function startOfYear(t = Date.now()) { const d = new Date(t); d.setMonth(0, 1); d.setHours(0, 0, 0, 0); return d.getTime(); }

export const isCash = (p: Payment) => p.method === 'cash';
export const counts = (p: Payment) => p.status === 'succeeded';

/** Effective commission status per payment. Cash commissions are marked settled oldest-first as the
 *  worker's settlements cover them (FIFO), so payment records never need editing. */
export function commissionStatuses(d: DB) {
  const out = new Map<string, Payment['commissionStatus']>();
  const workerOf = new Map(d.bookings.map((b) => [b.id, b.workerId]));
  const settledBy = new Map<string, number>();
  for (const s of d.settlements) settledBy.set(s.workerId, (settledBy.get(s.workerId) ?? 0) + s.amount);
  const cash = d.payments.filter((p) => counts(p) && isCash(p)).sort((a, b) => a.at - b.at);
  for (const p of d.payments) out.set(p.id, p.status === 'refunded' ? 'reversed' : isCash(p) ? 'outstanding' : 'deducted');
  for (const p of cash) {
    const w = workerOf.get(p.bookingId) ?? ''; const left = settledBy.get(w) ?? 0;
    if (left >= p.commission) { out.set(p.id, 'settled'); settledBy.set(w, left - p.commission); }
  }
  return out;
}

export interface LedgerEntry { id: string; at: number; kind: 'job' | 'refund' | 'withdrawal' | 'settlement'; label: string; gross?: number; commission?: number; amount: number; detail: string; paymentId?: string; bookingId?: string }

export function workerLedger(d: DB, workerId: string) {
  const myBookings = d.bookings.filter((b) => b.workerId === workerId);
  const byId = new Map(myBookings.map((b) => [b.id, b]));
  const pays = d.payments.filter((p) => byId.has(p.bookingId));
  const ok = pays.filter(counts);
  const payouts: Payout[] = d.payouts.filter((x) => x.workerId === workerId && x.status === 'completed').sort((a, b) => b.at - a.at);
  const settlements: CommissionSettlement[] = d.settlements.filter((x) => x.workerId === workerId).sort((a, b) => b.at - a.at);

  const gross = ok.reduce((s, p) => s + p.total, 0);
  const commission = ok.reduce((s, p) => s + p.commission, 0);
  const net = gross - commission;
  const onlineNet = ok.filter((p) => !isCash(p)).reduce((s, p) => s + p.workerEarnings, 0);
  const cashCommission = ok.filter(isCash).reduce((s, p) => s + p.commission, 0);
  const settled = settlements.reduce((s, x) => s + x.amount, 0);
  const owedRaw = cashCommission - settled;
  const outstanding = Math.max(0, owedRaw);
  const overpaidCredit = Math.max(0, -owedRaw); // e.g. a settled cash job that was later refunded
  const withdrawn = payouts.reduce((s, x) => s + x.amount, 0);
  const fromBalance = settlements.filter((x) => x.method === 'balance').reduce((s, x) => s + x.amount, 0);
  const balance = onlineNet + overpaidCredit - withdrawn - fromBalance;
  const pendingBookings = myBookings.filter((b) => ['awaiting_confirmation', 'completed'].includes(b.status));
  const pending = pendingBookings.reduce((s, b) => s + bookingCharges(b).workerEarnings, 0);

  const statuses = commissionStatuses(d);
  const entries: LedgerEntry[] = [];
  for (const p of pays) {
    const b = byId.get(p.bookingId);
    entries.push({ id: p.id, at: p.at, kind: 'job', label: jobLabel(b), gross: p.total, commission: p.commission, paymentId: p.id, bookingId: p.bookingId,
      amount: isCash(p) ? 0 : p.workerEarnings,
      detail: isCash(p) ? `Cash received ${rs(p.total)} · commission ${rs(p.commission)} ${({ settled: 'settled', reversed: 'reversed', outstanding: 'owed', deducted: 'deducted' } as const)[statuses.get(p.id) ?? 'outstanding']}` : `Online payment ${rs(p.total)} − 5% commission ${rs(p.commission)}` });
    if (p.status === 'refunded') entries.push({ id: p.id + '_r', at: p.at + 1, kind: 'refund', label: 'Refund to customer', amount: isCash(p) ? 0 : -p.workerEarnings, paymentId: p.id, bookingId: p.bookingId, detail: 'Commission reversed; no commission is charged on refunded jobs' });
  }
  for (const x of payouts) entries.push({ id: x.id, at: x.at, kind: 'withdrawal', label: `Withdrawal to ${methodName(x.method)}`, amount: -x.amount, detail: `${x.account} · ref ${x.reference}` });
  for (const x of settlements) entries.push({ id: x.id, at: x.at, kind: 'settlement', label: 'Cash commission settled', amount: x.method === 'balance' ? -x.amount : 0, detail: `${rs(x.amount)} paid ${x.method === 'balance' ? 'from balance' : 'via ' + methodName(x.method)} · ref ${x.reference}` });
  entries.sort((a, b) => b.at - a.at);

  const period = (from: number) => { const ps = ok.filter((p) => p.at >= from); const g = ps.reduce((s, p) => s + p.total, 0); const c = ps.reduce((s, p) => s + p.commission, 0); return { gross: g, commission: c, net: g - c, jobs: ps.length }; };
  return { gross, commission, net, balance, outstanding, pending, pendingBookings, payouts, settlements, entries, withdrawn, paidJobs: ok.length,
    today: period(startOfDay()), week: period(startOfWeek()), month: period(startOfMonth()), payments: pays };
}

/** Net earnings per bucket for charts. */
export function earningsSeries(payments: Payment[], unit: 'day' | 'week' | 'month', n: number) {
  const out: { label: string; gross: number; net: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    let start: number, end: number, label: string;
    if (unit === 'day') { start = startOfDay() - i * DAY; end = start + DAY; label = new Date(start).toLocaleDateString('en-PK', { weekday: 'short' }); }
    else if (unit === 'week') { start = startOfWeek() - i * 7 * DAY; end = start + 7 * DAY; label = new Date(start).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }); }
    else { const d = new Date(startOfMonth()); d.setMonth(d.getMonth() - i); start = d.getTime(); const e = new Date(d); e.setMonth(e.getMonth() + 1); end = e.getTime(); label = d.toLocaleString('en-PK', { month: 'short' }); }
    const ps = payments.filter((p) => counts(p) && p.at >= start && p.at < end);
    const g = ps.reduce((s, p) => s + p.total, 0); const c = ps.reduce((s, p) => s + p.commission, 0);
    out.push({ label, gross: g, net: g - c });
  }
  return out;
}

/** Platform owner revenue (commission only; customers pay no platform fee). */
export function platformRevenue(d: DB) {
  const ok = d.payments.filter(counts);
  const sum = (ps: Payment[]) => ps.reduce((s, p) => s + p.commission, 0);
  const since = (t: number) => sum(ok.filter((p) => p.at >= t));
  const settledCash = d.settlements.reduce((s, x) => s + x.amount, 0);
  const cashCommission = sum(ok.filter(isCash));
  const outstanding = Math.max(0, cashCommission - settledCash);
  const total = sum(ok);
  return {
    total, collected: total - outstanding, outstanding,
    today: since(startOfDay()), week: since(startOfWeek()), month: since(startOfMonth()), year: since(startOfYear()),
    volume: ok.reduce((s, p) => s + p.total, 0), workerShare: ok.reduce((s, p) => s + p.workerEarnings, 0),
    payouts: d.payouts.filter((x) => x.status === 'completed').reduce((s, x) => s + x.amount, 0),
    refunded: d.payments.filter((p) => p.status === 'refunded').length,
    monthly: Array.from({ length: 12 }, (_, i) => { const s0 = new Date(startOfMonth()); s0.setMonth(s0.getMonth() - (11 - i)); const e = new Date(s0); e.setMonth(e.getMonth() + 1); return { label: s0.toLocaleString('en-PK', { month: 'short' }), value: sum(ok.filter((p) => p.at >= s0.getTime() && p.at < e.getTime())) }; }),
    daily: Array.from({ length: 14 }, (_, i) => { const s0 = startOfDay() - (13 - i) * DAY; return { label: new Date(s0).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }), value: sum(ok.filter((p) => p.at >= s0 && p.at < s0 + DAY)) }; }),
  };
}

export function outstandingByWorker(d: DB) {
  const m = new Map<string, number>();
  for (const p of d.payments.filter((x) => counts(x) && isCash(x))) { const w = d.bookings.find((b) => b.id === p.bookingId)?.workerId; if (w) m.set(w, (m.get(w) ?? 0) + p.commission); }
  for (const s of d.settlements) m.set(s.workerId, (m.get(s.workerId) ?? 0) - s.amount);
  return [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

const rs = (n: number) => 'Rs. ' + Math.round(n).toLocaleString('en-PK');
export const methodName = (m: string) => ({ jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'bank account', balance: 'balance', raast: 'Raast', card: 'card', cash: 'cash' } as Record<string, string>)[m] ?? m;
function jobLabel(b?: Booking) { return b ? `${b.type === 'hourly' ? 'Hourly job' : 'Quoted job'} #${b.id.slice(-6).toUpperCase()}` : 'Job'; }
