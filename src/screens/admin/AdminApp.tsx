import { useMemo, useState } from 'react';
import { LayoutDashboard, ShieldCheck, Users, CalendarCheck, Flag, Tags, Sparkles, Settings, Megaphone, FlaskConical, ScrollText, Bug, LogOut, Search, BadgePercent, AlertTriangle, Moon, Sun } from 'lucide-react';
import type { CityId, DB } from '../../lib/types';
import { APP, SERVICES, serviceById, CITIES, cityById, INTEGRATIONS } from '../../lib/constants';
import { useDB, useUI, setUI } from '../../lib/store';
import { REFERENCE_JOBS, pkr, commissionBreakdown, bookingCharges } from '../../lib/pricing';
import { platformRevenue, commissionStatuses, outstandingByWorker, methodName } from '../../lib/earnings';
import * as api from '../../services/api';
import { Avatar, Button, Card, Empty, Pill, Row, Sheet, SimTag, Toggle, confirmDialog, cx, fmtDate, timeAgo, toast, toastError, useAction } from '../../components/ui';
import { Logo } from '../auth/Auth';
import { STATUS, AIIndicator } from '../shared/BookingScreens';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'verify', label: 'Verifications', icon: ShieldCheck }, { id: 'users', label: 'Users', icon: Users },
  { id: 'revenue', label: 'Revenue & commissions', icon: BadgePercent }, { id: 'bookings', label: 'Bookings & disputes', icon: CalendarCheck }, { id: 'reports', label: 'Reports & fraud', icon: Flag }, { id: 'categories', label: 'Categories', icon: Tags },
  { id: 'pricing', label: 'AI pricing data', icon: Sparkles }, { id: 'settings', label: 'Commission & settings', icon: Settings }, { id: 'announce', label: 'Announcements', icon: Megaphone },
  { id: 'sandbox', label: 'Sandbox', icon: FlaskConical }, { id: 'audit', label: 'Audit log', icon: ScrollText }, { id: 'errors', label: 'Error log', icon: Bug },
] as const;
type Tab = typeof TABS[number]['id'];

export function AdminApp() {
  const [tab, setTab] = useState<Tab>('overview');
  const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId));
  const pendingV = useDB((d) => d.verifications.filter((v) => v.status === 'pending').length);
  const openR = useDB((d) => d.reports.filter((r) => r.status === 'open').length + d.disputes.filter((x) => x.status === 'open').length);
  if (!me || me.role !== 'admin' || !ui.adminSession) return <div className="p-8 text-center">Administrator authentication required.</div>;
  const badge = (id: Tab) => id === 'verify' ? pendingV : id === 'reports' ? openR : 0;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-line bg-navy-950 text-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:overflow-y-auto">
        <div className="flex items-center justify-between p-4"><Logo light size={34} /><Pill className="!bg-amber-400/20 !text-amber-200">Developer</Pill></div>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={cx('flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-medium transition', tab === t.id ? 'bg-brand-600 text-white' : 'text-white/70 hover:bg-white/10')}>
              <t.icon className="h-4 w-4" />{t.label}{badge(t.id) > 0 && <span className="ms-auto rounded-full bg-red-500 px-1.5 text-[11px] font-bold">{badge(t.id)}</span>}
            </button>
          ))}
        </nav>
        <div className="hidden space-y-1 p-3 lg:block">
          <button onClick={() => setUI({ theme: ui.theme === 'dark' ? 'light' : 'dark' })} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] text-white/70 hover:bg-white/10">{ui.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}Toggle theme</button>
          <button onClick={async () => { await api.signOut(); toast('Signed out'); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-[13px] text-white/70 hover:bg-white/10"><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="flex items-center gap-3 border-b border-amber-300 bg-amber-50 px-5 py-2 text-[12.5px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <FlaskConical className="h-4 w-4 shrink-0" /><span className="flex-1"><b>PILOT ENVIRONMENT.</b> Changes here are live for every user of the app. Demo accounts, CNIC checks and payments are simulated.</span>
          <span className="hidden sm:inline">Signed in as {me.name}</span>
          <button className="lg:hidden" onClick={() => api.signOut()}><LogOut className="h-4 w-4" /></button>
        </div>
        <div className="mx-auto max-w-6xl p-5">
          <h1 className="mb-5 text-[24px] font-extrabold tracking-tight">{TABS.find((t) => t.id === tab)!.label}</h1>
          {tab === 'overview' && <Overview />}{tab === 'verify' && <Verifications />}{tab === 'users' && <UsersTab />}{tab === 'revenue' && <RevenueTab />}{tab === 'bookings' && <BookingsTab />}
          {tab === 'reports' && <ReportsTab />}{tab === 'categories' && <CategoriesTab />}{tab === 'pricing' && <PricingTab />}{tab === 'settings' && <SettingsTab />}
          {tab === 'announce' && <AnnounceTab />}{tab === 'sandbox' && <SandboxTab />}{tab === 'audit' && <AuditTab />}{tab === 'errors' && <ErrorsTab />}
        </div>
      </main>
    </div>
  );
}

/* ---------------- Overview ---------------- */
function monthsBack(n: number) {
  const out: { label: string; start: number; end: number }[] = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - i); const e = new Date(d); e.setMonth(e.getMonth() + 1); out.push({ label: d.toLocaleString('en-PK', { month: 'short' }), start: d.getTime(), end: e.getTime() }); }
  return out;
}
function Overview() {
  const d = useDB((x) => x);
  const s = useMemo(() => stats(d), [d]);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <Kpi label="Registered users" value={s.users} /><Kpi label="Registered workers" value={s.workers} /><Kpi label="Verified workers" value={s.verified} tone="blue" />
        <Kpi label="Pending verifications" value={s.pendingV} tone={s.pendingV ? 'yellow' : undefined} /><Kpi label="Active bookings" value={s.active} />
        <Kpi label="Completed bookings" value={s.completed} tone="green" /><Kpi label="Cancelled bookings" value={s.cancelled} /><Kpi label="Total transaction value" value={pkr(s.gmv)} />
        <Kpi label="Total platform revenue" value={pkr(s.rev.total)} tone="green" /><Kpi label="Revenue this month" value={pkr(s.rev.month)} tone="green" /><Kpi label="Outstanding commissions" value={pkr(s.rev.outstanding)} tone={s.rev.outstanding ? 'yellow' : undefined} />
        <Kpi label="Active categories" value={`${s.activeCats}/${SERVICES.length}`} /><Kpi label="Reported accounts" value={s.reports} tone={s.reports ? 'red' : undefined} /><Kpi label="Open complaints & disputes" value={s.complaints} tone={s.complaints ? 'red' : undefined} />
        <Kpi label="Commission rate" value={`${d.settings.commissionPct}% (from workers)`} /><Kpi label="Avg. job value" value={pkr(s.completed ? s.gmv / s.completed : 0)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5"><div className="mb-1 font-bold">Platform revenue by month</div><div className="mb-3 text-[12.5px] text-muted">{d.settings.commissionPct}% commission on completed, paid jobs (PKR)</div><Bars data={s.revByMonth.map((m) => ({ label: m.label, value: m.value, display: pkr(m.value) }))} /></Card>
        <Card className="p-5"><div className="mb-1 font-bold">User growth</div><div className="mb-3 text-[12.5px] text-muted">Cumulative registered users at month end</div><Bars data={s.growth.map((m) => ({ label: m.label, value: m.value, display: String(m.value) }))} color="#0d1b2e" darkColor="#38bdf8" /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 font-bold">Most popular services</div>
          <div className="space-y-2">{s.popular.map((p) => <div key={p.id} className="flex items-center gap-3 text-[13.5px]"><span className="w-36 shrink-0 truncate">{serviceById(p.id).name}</span><div className="h-2.5 flex-1 rounded-full bg-sunken"><div className="h-full rounded-full bg-brand-500" style={{ width: `${(p.n / s.popular[0].n) * 100}%` }} /></div><span className="w-10 text-end font-semibold tabular-nums">{p.n}</span></div>)}</div>
        </Card>
        <Card className="p-5">
          <div className="mb-3 font-bold">Bookings by city</div>
          <div className="space-y-2">{s.byCity.map((p) => <div key={p.id} className="flex items-center gap-3 text-[13.5px]"><span className="w-28 shrink-0">{cityById(p.id).name}</span><div className="h-2.5 flex-1 rounded-full bg-sunken"><div className="h-full rounded-full bg-navy-700 dark:bg-sky-400" style={{ width: `${(p.n / Math.max(1, s.byCity[0].n)) * 100}%` }} /></div><span className="w-10 text-end font-semibold tabular-nums">{p.n}</span></div>)}</div>
        </Card>
      </div>
      <Card className="p-5">
        <div className="mb-2 font-bold">Integrations status</div>
        <div className="grid gap-2 md:grid-cols-2">{INTEGRATIONS.map((i) => <div key={i.name} className="rounded-xl bg-sunken p-3 text-[13px]"><div className="flex items-center gap-2 font-semibold">{i.name}<SimTag /></div><div className="text-muted">Needs for production: {i.key}</div></div>)}</div>
      </Card>
    </div>
  );
}
function stats(d: DB) {
  const paid = d.bookings.filter((b) => b.status === 'paid');
  const pays = d.payments.filter((p) => p.status === 'succeeded');
  const months = monthsBack(6);
  const mStart = months[months.length - 1].start;
  const popMap = new Map<string, number>(); d.bookings.forEach((b) => popMap.set(b.service, (popMap.get(b.service) ?? 0) + 1));
  const cityMap = new Map<CityId, number>(); d.bookings.forEach((b) => { const c = d.users.find((u) => u.id === b.customerId)?.city; if (c) cityMap.set(c, (cityMap.get(c) ?? 0) + 1); });
  return {
    users: d.users.filter((u) => u.role !== 'admin').length, workers: d.workers.length, verified: d.workers.filter((w) => w.verification === 'verified').length,
    pendingV: d.verifications.filter((v) => v.status === 'pending').length,
    active: d.bookings.filter((b) => !['paid', 'cancelled', 'declined'].includes(b.status)).length, completed: paid.length,
    cancelled: d.bookings.filter((b) => ['cancelled', 'declined'].includes(b.status)).length,
    gmv: pays.reduce((s, p) => s + p.total, 0), rev: platformRevenue(d),
    activeCats: d.categories.filter((c) => c.enabled).length,
    reports: new Set(d.reports.filter((r) => r.status === 'open' && r.targetType === 'user' && r.target !== 'support').map((r) => r.target)).size,
    complaints: d.reports.filter((r) => r.status === 'open').length + d.disputes.filter((x) => x.status === 'open').length,
    revByMonth: months.map((m) => ({ label: m.label, value: pays.filter((p) => p.at >= m.start && p.at < m.end).reduce((s, p) => s + p.commission, 0) })),
    growth: months.map((m) => ({ label: m.label, value: d.users.filter((u) => u.role !== 'admin' && u.createdAt < m.end).length })),
    popular: [...popMap.entries()].map(([id, n]) => ({ id: id as import('../../lib/types').ServiceId, n })).sort((a, b) => b.n - a.n).slice(0, 8),
    byCity: CITIES.map((c) => ({ id: c.id, n: cityMap.get(c.id) ?? 0 })).sort((a, b) => b.n - a.n),
  };
}
const Kpi = ({ label, value, tone }: { label: string; value: string | number; tone?: 'green' | 'yellow' | 'red' | 'blue' }) => (
  <Card className="p-4"><div className="text-[12px] font-medium text-muted">{label}</div><div className={cx('mt-1 text-[21px] font-extrabold tabular-nums tracking-tight', tone === 'green' && 'text-brand-700 dark:text-brand-400', tone === 'yellow' && 'text-amber-600', tone === 'red' && 'text-red-600', tone === 'blue' && 'text-sky-600')}>{value}</div></Card>
);
function Bars({ data, color = '#059669', darkColor }: { data: { label: string; value: number; display: string }[]; color?: string; darkColor?: string }) {
  const max = Math.max(...data.map((x) => x.value), 1);
  return (
    <div className="flex h-44 items-end gap-3" role="img" aria-label="Bar chart">
      {data.map((x) => (
        <div key={x.label} className="flex flex-1 flex-col items-center gap-1" title={x.display}>
          <span className="text-[11px] font-semibold tabular-nums text-muted">{x.value >= 1000 ? (x.value / 1000).toFixed(1) + 'k' : x.value}</span>
          <div className={cx('w-full max-w-[44px] rounded-t-md', darkColor && 'dark:!bg-sky-400')} style={{ height: `${(x.value / max) * 120}px`, minHeight: x.value ? 3 : 0, background: color }} />
          <span className="text-[11.5px] text-muted">{x.label}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Verifications ---------------- */
function Verifications() {
  const list = useDB((d) => d.verifications.slice().sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || b.submittedAt - a.submittedAt));
  const users = useDB((d) => d.users); const workers = useDB((d) => d.workers);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [reject, setReject] = useState<string | null>(null); const [note, setNote] = useState('');
  const { busy, run } = useAction();
  const shown = list.filter((v) => filter === 'all' || v.status === 'pending');
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><select className="field !w-auto" value={filter} onChange={(e) => setFilter(e.target.value as 'pending' | 'all')}><option value="pending">Pending only</option><option value="all">All requests</option></select><p className="text-[12.5px] text-muted">CNIC numbers are masked. Full identity data is encrypted and needs break-glass access (audit-logged) in production.</p></div>
      {!shown.length ? <Card><Empty icon={<ShieldCheck className="h-6 w-6" />} title="No pending verifications" /></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((v) => { const u = users.find((x) => x.id === v.workerId); const w = workers.find((x) => x.userId === v.workerId); return (
            <Card key={v.id} className="p-4">
              <div className="flex items-center gap-3"><Avatar name={u?.name ?? '?'} src={u?.photo} size={42} /><div className="flex-1"><div className="font-bold">{v.legalName}</div><div className="text-[12.5px] text-muted">{w?.services.map((s) => serviceById(s).name).join(', ')} · {u ? cityById(u.city).name : '—'}</div></div><Pill tone={v.status === 'verified' ? 'blue' : v.status === 'pending' ? 'yellow' : 'red'}>{v.status}</Pill></div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 text-[13px]">
                <Row label="CNIC" value={`•••••-•••••${v.cnicLast4.slice(-3, -1)}-${v.cnicLast4.slice(-1)}`} /><Row label="Age" value={api.ageFrom(v.dob)} />
                <Row label="Front / back" value={`${v.frontScanned ? '✓' : '✗'} / ${v.backScanned ? '✓' : '✗'}`} /><Row label="OCR confidence" value={`${Math.round(v.ocrConfidence * 100)}%`} />
                <Row label="Provider check" value={v.providerCheck.replace('_', ' ')} /><Row label="Submitted" value={timeAgo(v.submittedAt)} />
              </div>
              {v.note && <p className="mt-1 text-[12.5px] text-muted">Note: {v.note}</p>}
              {v.status === 'pending' && <div className="mt-3 flex gap-2"><Button variant="outline" size="sm" block onClick={() => { setReject(v.id); setNote(''); }}>Reject</Button><Button size="sm" block loading={busy === v.id} onClick={() => run(v.id, () => api.adminReviewVerification(v.id, true), 'Worker verified')}>Approve identity</Button></div>}
            </Card>); })}
        </div>
      )}
      <Sheet open={!!reject} onClose={() => setReject(null)} title="Reject verification" footer={<Button variant="danger" block onClick={() => { try { api.adminReviewVerification(reject!, false, note); setReject(null); toast('Rejected'); } catch (e) { toastError(e); } }}>Reject</Button>}>
        <select className="field mb-2" value={note} onChange={(e) => setNote(e.target.value)}><option value="">Select reason…</option><option>Image unclear, please rescan</option><option>Name does not match CNIC</option><option>Provider could not confirm identity</option><option>Below minimum age</option></select>
        <textarea className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Message to worker" />
      </Sheet>
    </div>
  );
}

/* ---------------- Users ---------------- */
function UsersTab() {
  const users = useDB((d) => d.users.filter((u) => u.role !== 'admin'));
  const workers = useDB((d) => d.workers);
  const [q, setQ] = useState(''); const [role, setRole] = useState<'all' | 'customer' | 'worker'>('all'); const [status, setStatus] = useState<'all' | 'active' | 'suspended'>('all');
  const { run } = useAction();
  const list = users.filter((u) => (role === 'all' || u.role === role) && (status === 'all' || u.status === status) && (!q || u.name.toLowerCase().includes(q.toLowerCase()) || u.id.includes(q)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2"><div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3"><Search className="h-4 w-4 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or ID" className="w-full bg-transparent py-2.5 outline-none" /></div>
        <select className="field !w-auto" value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="all">All roles</option><option value="customer">Customers</option><option value="worker">Workers</option></select>
        <select className="field !w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="all">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></select></div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13.5px]">
          <thead className="border-b border-line text-start text-[12px] text-muted"><tr><th className="p-3 text-start">User</th><th className="p-3 text-start">Role</th><th className="p-3 text-start">City</th><th className="p-3 text-start">Phone</th><th className="p-3 text-start">Verification</th><th className="p-3 text-start">Joined</th><th className="p-3 text-end">Action</th></tr></thead>
          <tbody>{list.slice(0, 100).map((u) => { const w = workers.find((x) => x.userId === u.id); return (
            <tr key={u.id} className="border-b border-line last:border-0">
              <td className="p-3"><div className="flex items-center gap-2"><Avatar name={u.name} src={u.photo} size={30} /><div><div className="font-semibold">{u.name}</div><div className="text-[11.5px] text-muted">{u.id}</div></div></div></td>
              <td className="p-3 capitalize">{u.role}</td><td className="p-3">{cityById(u.city).name}</td><td className="p-3 font-mono text-[12px]">{api.maskPhone(u.phone)}</td>
              <td className="p-3">{w ? <Pill tone={w.verification === 'verified' ? 'blue' : w.verification === 'pending' ? 'yellow' : 'gray'}>{w.verification}</Pill> : '—'}</td>
              <td className="p-3 text-muted">{new Date(u.createdAt).toLocaleDateString('en-PK')}</td>
              <td className="p-3 text-end">{u.status === 'active'
                ? <Button size="sm" variant="outline" className="!text-red-600" onClick={async () => { if (await confirmDialog({ title: `Suspend ${u.name}?`, body: 'They will be unable to sign in, and workers are hidden from search.', danger: true, confirm: 'Suspend' })) run('s', () => api.adminSetUserStatus(u.id, 'suspended'), 'Account suspended'); }}>Suspend</Button>
                : <Button size="sm" variant="secondary" onClick={() => run('r', () => api.adminSetUserStatus(u.id, 'active'), 'Account reinstated')}>Reinstate</Button>}</td>
            </tr>); })}</tbody>
        </table>
        {list.length > 100 && <p className="p-3 text-[12.5px] text-muted">Showing first 100 of {list.length}. Refine your search.</p>}
        {!list.length && <Empty title="No users match" />}
      </Card>
    </div>
  );
}

/* ---------------- Revenue & commissions ---------------- */
function RevenueTab() {
  const d = useDB((x) => x);
  const rev = useMemo(() => platformRevenue(d), [d]);
  const statuses = useMemo(() => commissionStatuses(d), [d]);
  const owed = useMemo(() => outstandingByWorker(d), [d]);
  const [filter, setFilter] = useState<'all' | 'deducted' | 'outstanding' | 'settled' | 'reversed'>('all');
  const [q, setQ] = useState('');
  const name = (id?: string) => d.users.find((u) => u.id === id)?.name ?? 'Deleted user';
  const rows = d.payments.map((p) => ({ p, b: d.bookings.find((b) => b.id === p.bookingId), st: statuses.get(p.id) ?? p.commissionStatus }))
    .filter((r) => (filter === 'all' || r.st === filter) && (!q || [r.p.reference, r.b?.id, name(r.b?.workerId), name(r.b?.customerId)].join(' ').toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.p.at - a.p.at);
  const [limit, setLimit] = useState(50);
  const csv = () => {
    const head = 'date,reference,booking,worker,customer,method,total,commission,worker_receives,status';
    const lines = rows.map((r) => [new Date(r.p.at).toISOString(), r.p.reference, r.b?.id ?? '', name(r.b?.workerId), name(r.b?.customerId), r.p.method, r.p.total, r.p.commission, r.p.workerEarnings, r.st].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const text = [head, ...lines].join('\n');
    navigator.clipboard?.writeText(text).then(() => toast(`${rows.length} commission records copied as CSV`)).catch(() => toast('Copy is not available here', 'err'));
  };
  const tone = { deducted: 'green', settled: 'blue', outstanding: 'yellow', reversed: 'gray' } as const;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <Kpi label="Total platform revenue" value={pkr(rev.total)} tone="green" /><Kpi label="Today" value={pkr(rev.today)} /><Kpi label="This week" value={pkr(rev.week)} /><Kpi label="This month" value={pkr(rev.month)} /><Kpi label="This year" value={pkr(rev.year)} />
        <Kpi label="Commission collected" value={pkr(rev.collected)} tone="green" /><Kpi label="Outstanding commissions" value={pkr(rev.outstanding)} tone={rev.outstanding ? 'yellow' : undefined} /><Kpi label="Total transaction volume" value={pkr(rev.volume)} />
        <Kpi label="Worker share (95%)" value={pkr(rev.workerShare)} /><Kpi label="Total worker payouts" value={pkr(rev.payouts)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5"><div className="mb-1 font-bold">Revenue growth</div><div className="mb-3 text-[12.5px] text-muted">Commission per month, last 12 months (PKR)</div><Bars data={rev.monthly.map((m) => ({ label: m.label, value: m.value, display: pkr(m.value) }))} /></Card>
        <Card className="p-5"><div className="mb-1 font-bold">Daily revenue</div><div className="mb-3 text-[12.5px] text-muted">Commission per day, last 14 days (PKR)</div><Bars data={rev.daily.map((m) => ({ label: m.label.split(' ')[0], value: m.value, display: `${m.label}: ${pkr(m.value)}` }))} color="#0d1b2e" darkColor="#38bdf8" /></Card>
      </div>
      <Card className="p-5">
        <div className="mb-1 font-bold">Outstanding cash commissions by worker</div>
        <p className="mb-3 text-[12.5px] text-muted">Workers keep cash payments in full and settle the {d.settings.commissionPct}% separately.</p>
        {owed.length ? <div className="space-y-1.5">{owed.slice(0, 12).map(([w, v]) => <div key={w} className="flex items-center justify-between rounded-xl bg-sunken px-3 py-2 text-[13.5px]"><span>{name(w)}</span><b className="tabular-nums">{pkr(v)}</b></div>)}</div> : <p className="text-[14px] text-muted">Nothing outstanding.</p>}
      </Card>
      <Card className="overflow-x-auto">
        <div className="flex flex-wrap items-center gap-2 p-5 pb-3">
          <div className="me-auto font-bold">Commission records ({rows.length})</div>
          <div className="flex min-w-[200px] items-center gap-2 rounded-xl border border-line bg-surface px-3"><Search className="h-4 w-4 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Reference, booking or name" className="w-full bg-transparent py-2 outline-none" /></div>
          <select className="field !w-auto" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All statuses</option><option value="deducted">Deducted (online)</option><option value="outstanding">Outstanding (cash)</option><option value="settled">Settled (cash)</option><option value="reversed">Reversed (refund)</option></select>
          <Button size="sm" variant="outline" onClick={csv}>Copy CSV</Button>
        </div>
        <table className="w-full min-w-[860px] text-[13px]">
          <thead className="border-b border-line text-[12px] text-muted"><tr><th className="p-3 text-start">Date</th><th className="p-3 text-start">Reference</th><th className="p-3 text-start">Worker</th><th className="p-3 text-start">Method</th><th className="p-3 text-end">Job total</th><th className="p-3 text-end">Commission</th><th className="p-3 text-end">Worker receives</th><th className="p-3 text-start">Status</th></tr></thead>
          <tbody>{rows.slice(0, limit).map(({ p, b, st }) => (
            <tr key={p.id} className="border-b border-line last:border-0"><td className="p-3 text-muted">{new Date(p.at).toLocaleDateString('en-PK')}</td><td className="p-3 font-mono text-[12px]">{p.reference}<div className="font-sans text-[11.5px] text-muted">#{p.bookingId.slice(-6).toUpperCase()}</div></td><td className="p-3">{name(b?.workerId)}</td><td className="p-3 capitalize">{methodName(p.method)}</td>
              <td className="p-3 text-end tabular-nums">{pkr(p.total)}</td><td className="p-3 text-end font-semibold tabular-nums">{st === 'reversed' ? <s className="text-muted">{pkr(p.commission)}</s> : pkr(p.commission)}</td><td className="p-3 text-end tabular-nums">{pkr(p.workerEarnings)}</td><td className="p-3"><Pill tone={tone[st]}>{st}</Pill></td></tr>))}</tbody>
        </table>
        {rows.length > limit && <div className="p-3"><Button variant="ghost" size="sm" block onClick={() => setLimit(limit + 100)}>Show more</Button></div>}
        {!rows.length && <Empty title="No commission records" />}
      </Card>
      <Card className="p-5">
        <div className="mb-2 font-bold">Recent worker payouts</div>
        {d.payouts.slice().sort((a, b) => b.at - a.at).slice(0, 10).map((x) => <div key={x.id} className="flex items-center justify-between border-t border-line py-2 text-[13.5px] first:border-0"><span>{name(x.workerId)} · {methodName(x.method)} {x.account}<span className="block text-[12px] text-muted">{fmtDate(x.at)} · {x.reference}</span></span><b className="tabular-nums">{pkr(x.amount)}</b></div>)}
        {!d.payouts.length && <p className="text-[14px] text-muted">No payouts yet.</p>}
      </Card>
    </div>
  );
}

/* ---------------- Bookings & disputes ---------------- */
function BookingsTab() {
  const disputes = useDB((d) => d.disputes);
  const bookings = useDB((d) => d.bookings.slice().sort((a, b) => b.updatedAt - a.updatedAt));
  const users = useDB((d) => d.users);
  const [res, setRes] = useState<string | null>(null); const [text, setText] = useState(''); const [refund, setRefund] = useState(false);
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? 'Deleted user';
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-3 font-bold">Payment &amp; service disputes</div>
        {disputes.length ? <div className="space-y-2">{disputes.map((x) => { const b = bookings.find((y) => y.id === x.bookingId); return (
          <div key={x.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
            <AlertTriangle className={cx('h-5 w-5', x.status === 'open' ? 'text-amber-500' : 'text-muted')} />
            <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold capitalize">{x.kind} dispute · #{x.bookingId.slice(-6).toUpperCase()} <span className="font-normal text-muted">by {name(x.by)}</span></div><div className="text-[13px] text-muted">{x.detail}</div>{x.resolution && <div className="text-[12.5px] text-brand-700 dark:text-brand-400">Resolution: {x.resolution}</div>}{b && <div className="text-[12px] text-muted">{serviceById(b.service).name} · {name(b.customerId)} → {name(b.workerId)} · {pkr(bookingCharges(b).total)}</div>}</div>
            {x.status === 'open' ? <Button size="sm" onClick={() => { setRes(x.id); setText(''); setRefund(false); }}>Resolve</Button> : <Pill tone="green">Resolved</Pill>}
          </div>); })}</div> : <p className="text-[14px] text-muted">No disputes.</p>}
      </Card>
      <Card className="overflow-x-auto">
        <div className="p-5 pb-2 font-bold">Recent bookings</div>
        <table className="w-full min-w-[720px] text-[13px]">
          <thead className="border-b border-line text-[12px] text-muted"><tr><th className="p-3 text-start">Booking</th><th className="p-3 text-start">Service</th><th className="p-3 text-start">Customer → Worker</th><th className="p-3 text-start">Status</th><th className="p-3 text-end">Total</th><th className="p-3 text-end">Commission</th></tr></thead>
          <tbody>{bookings.slice(0, 40).map((b) => { const c = bookingCharges(b); return (
            <tr key={b.id} className="border-b border-line last:border-0"><td className="p-3 font-mono text-[12px]">#{b.id.slice(-6).toUpperCase()}<div className="font-sans text-[11.5px] text-muted">{timeAgo(b.updatedAt)}</div></td><td className="p-3">{serviceById(b.service).name}<div className="text-[11.5px] text-muted">{b.type}</div></td><td className="p-3">{name(b.customerId)} → {name(b.workerId)}</td><td className="p-3"><Pill tone={STATUS[b.status].tone}>{STATUS[b.status].label}</Pill></td><td className="p-3 text-end tabular-nums">{pkr(c.total)}</td><td className="p-3 text-end tabular-nums">{pkr(['paid'].includes(b.status) ? c.commission : 0)}</td></tr>); })}</tbody>
        </table>
      </Card>
      <Sheet open={!!res} onClose={() => setRes(null)} title="Resolve dispute" footer={<Button block onClick={() => { try { api.adminResolveDispute(res!, text, refund); setRes(null); toast('Dispute resolved'); } catch (e) { toastError(e); } }}>Save resolution</Button>}>
        <textarea className="field min-h-[100px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="Resolution shared with both parties" />
        <label className="mt-3 flex items-center gap-3 text-[14px]"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} className="h-4 w-4 accent-emerald-600" />Issue full refund to customer (simulated). The commission is reversed and the worker’s credit removed.</label>
      </Sheet>
    </div>
  );
}

/* ---------------- Reports & fraud ---------------- */
function ReportsTab() {
  const reports = useDB((d) => d.reports); const users = useDB((d) => d.users); const bookings = useDB((d) => d.bookings);
  const db = useDB((d) => d);
  const signals = useMemo(() => api.riskSignals(db), [db]);
  const { run } = useAction();
  const name = (id: string) => id === 'support' ? 'Support inbox' : users.find((u) => u.id === id)?.name ?? 'Deleted user';
  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-1 font-bold">Fraud &amp; risk signals</div><p className="mb-3 text-[12.5px] text-muted">Rule-based signals: repeated red-flag quotations, frequent cancellations, multiple open reports, duplicate CNIC attempts (see error log).</p>
        {signals.length ? <div className="space-y-2">{signals.map((s, i) => <div key={i} className="flex items-center gap-3 rounded-xl bg-sunken p-3 text-[13.5px]"><Pill tone={s.severity === 'high' ? 'red' : 'yellow'}>{s.severity}</Pill><b>{name(s.userId)}</b><span className="flex-1 text-muted">{s.reason}</span><Button size="sm" variant="outline" className="!text-red-600" onClick={async () => { if (await confirmDialog({ title: `Suspend ${name(s.userId)}?`, danger: true, confirm: 'Suspend' })) run('s', () => api.adminSetUserStatus(s.userId, 'suspended'), 'Suspended'); }}>Suspend</Button></div>)}</div> : <p className="text-[14px] text-muted">No active risk signals.</p>}
      </Card>
      <Card className="p-5">
        <div className="mb-3 font-bold">Reports, complaints &amp; reported quotations</div>
        <div className="space-y-2">{reports.map((r) => { const b = bookings.find((x) => x.id === r.bookingId); return (
          <div key={r.id} className="rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-2"><Pill tone={r.targetType === 'quotation' ? 'yellow' : r.target === 'support' ? 'blue' : 'red'}>{r.target === 'support' ? 'support' : r.targetType}</Pill><b className="text-[14px]">{r.reason}</b><span className="text-[12.5px] text-muted">{name(r.by)} → {name(r.target)} · {timeAgo(r.at)}</span><span className="ms-auto">{r.status === 'open' ? <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => run('d', () => api.adminResolveReport(r.id, 'dismissed'), 'Dismissed')}>Dismiss</Button><Button size="sm" onClick={() => run('r', () => api.adminResolveReport(r.id, 'resolved'), 'Resolved')}>Resolve</Button></span> : <Pill>{r.status}</Pill>}</span></div>
            {r.detail && <p className="mt-1 text-[13px] text-muted">{r.detail}</p>}
            {r.targetType === 'quotation' && b?.quotation?.ai && <div className="mt-2 max-w-lg"><AIIndicator ai={b.quotation.ai} /></div>}
          </div>); })}{!reports.length && <p className="text-[14px] text-muted">No reports.</p>}</div>
      </Card>
    </div>
  );
}

/* ---------------- Categories ---------------- */
function CategoriesTab() {
  const cats = useDB((d) => d.categories); const workers = useDB((d) => d.workers);
  return (
    <Card className="divide-y divide-line">{cats.map((c) => (
      <div key={c.id} className="flex items-center gap-3 p-4"><div className="flex-1"><div className="font-semibold">{serviceById(c.id).name} <span className="font-normal text-muted">· {serviceById(c.id).ur}</span></div><div className="text-[12.5px] text-muted">{workers.filter((w) => w.services.includes(c.id)).length} workers · {serviceById(c.id).skills.length} skills</div></div>
        <Toggle checked={c.enabled} onChange={(v) => { try { api.adminSetCategory(c.id, v); toast(`${serviceById(c.id).name} ${v ? 'enabled' : 'disabled'}`); } catch (e) { toastError(e); } }} /></div>
    ))}</Card>
  );
}

/* ---------------- AI pricing reference data ---------------- */
function PricingTab() {
  const overrides = useDB((d) => d.pricingOverrides);
  const [edit, setEdit] = useState<string | null>(null); const [lo, setLo] = useState(0); const [hi, setHi] = useState(0);
  return (
    <div className="space-y-3">
      <div className="flex gap-3 rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-4 text-[13px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"><Sparkles className="h-5 w-5 shrink-0" />These base labour ranges are <b>fictional demo reference data</b>, not surveyed market prices. Kaam AI adjusts them by city and complexity. In production, replace them with dated, sourced data. If no reliable reference exists, Kaam AI says so instead of guessing.</div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13px]">
          <thead className="border-b border-line text-[12px] text-muted"><tr><th className="p-3 text-start">Job</th><th className="p-3 text-start">Service</th><th className="p-3 text-end">Base labour (Rs.)</th><th className="p-3 text-end">Materials (Rs.)</th><th className="p-3 text-end">Hours</th><th className="p-3 text-end" /></tr></thead>
          <tbody>{REFERENCE_JOBS.map((j) => { const o = overrides[j.key]; return (
            <tr key={j.key} className="border-b border-line last:border-0"><td className="p-3">{j.label}</td><td className="p-3">{serviceById(j.service).name}</td>
              <td className="p-3 text-end tabular-nums">{o ? <span className="font-semibold text-brand-700 dark:text-brand-400">{o.low.toLocaleString()}–{o.high.toLocaleString()} <Pill tone="green">custom</Pill></span> : `${j.labour[0].toLocaleString()}–${j.labour[1].toLocaleString()}`}</td>
              <td className="p-3 text-end tabular-nums">{j.materials[0].toLocaleString()}–{j.materials[1].toLocaleString()}</td><td className="p-3 text-end">{j.hours[0]}–{j.hours[1]}</td>
              <td className="p-3 text-end"><Button size="sm" variant="ghost" onClick={() => { setEdit(j.key); setLo(o?.low ?? j.labour[0]); setHi(o?.high ?? j.labour[1]); }}>Edit</Button></td></tr>); })}</tbody>
        </table>
      </Card>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title="Edit reference labour range" footer={<div className="flex gap-2"><Button variant="outline" block onClick={() => { try { api.adminSetPricing(edit!, 0, null); setEdit(null); toast('Reset to default'); } catch (e) { toastError(e); } }}>Reset</Button><Button block onClick={() => { try { api.adminSetPricing(edit!, lo, hi); setEdit(null); toast('Reference updated'); } catch (e) { toastError(e); } }}>Save</Button></div>}>
        <div className="grid grid-cols-2 gap-3"><label><span className="label">Low (Rs.)</span><input type="number" className="field" value={lo} onChange={(e) => setLo(+e.target.value)} /></label><label><span className="label">High (Rs.)</span><input type="number" className="field" value={hi} onChange={(e) => setHi(+e.target.value)} /></label></div>
        <p className="mt-2 text-[12.5px] text-muted">Base range before the city factor. Changes are audit-logged.</p>
      </Sheet>
    </div>
  );
}

/* ---------------- Commission & settings ---------------- */
function SettingsTab() {
  const s = useDB((d) => d.settings);
  const ex = commissionBreakdown(2000, s.commissionPct);
  const features: [keyof DB['settings']['features'], string, string][] = [['kaamAI', 'Kaam AI assistant', 'Fair-price estimates and quotation checks'], ['mapView', 'Map view', 'Schematic map in search'], ['cashPayments', 'Cash on completion', 'Allow cash as a payment method'], ['messaging', 'In-app messaging', 'Chat between customers and workers'], ['urdu', 'Urdu interface', 'Language toggle']];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <div className="mb-1 flex items-center gap-2 font-bold"><BadgePercent className="h-5 w-5 text-brand-600" />Platform commission: {s.commissionPct}% (fixed)</div>
        <p className="mb-3 text-[13px] text-muted">Deducted from the worker’s payment on every completed, paid job (hourly and quotation). Customers pay only the agreed price with no platform fee. No commission on cancelled or refunded jobs; a full refund reverses the commission. The rate is locked on each booking when it is made.</p>
        <div className="rounded-xl bg-sunken p-3"><Row label="Total job payment (customer pays)" value={pkr(ex.total)} strong /><Row label={`Platform commission (${s.commissionPct}%)`} value={pkr(ex.commission)} /><Row label={`Worker receives (${100 - s.commissionPct}%)`} value={pkr(ex.workerEarnings)} /></div>
        <div className="mt-3 space-y-1 text-[12.5px] text-muted">
          <p><b className="text-ink">Online payments:</b> commission deducted automatically; the worker’s 95% goes to their balance for withdrawal.</p>
          <p><b className="text-ink">Cash payments:</b> the worker keeps the cash; the 5% is recorded as outstanding until the worker settles it (from balance or by wallet/bank). Unsettled commission blocks withdrawals.</p>
          <p className="flex items-center gap-1.5"><SimTag />Real collection and payouts stay disabled until an authorised marketplace payment provider is configured.</p>
        </div>
      </Card>
      <Card className="p-5">
        <div className="mb-3 font-bold">Feature flags</div>
        <div className="divide-y divide-line">{features.map(([k, l, sub]) => <div key={k} className="flex items-center gap-3 py-3"><div className="flex-1"><div className="font-medium">{l}</div><div className="text-[12.5px] text-muted">{sub}</div></div><Toggle checked={s.features[k]} onChange={(v) => { try { api.adminSetFeature(k, v); } catch (e) { toastError(e); } }} /></div>)}</div>
      </Card>
    </div>
  );
}

/* ---------------- Announcements ---------------- */
function AnnounceTab() {
  const list = useDB((d) => d.settings.announcements);
  const [text, setText] = useState(''); const [aud, setAud] = useState<'all' | 'customers' | 'workers'>('all');
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <div className="mb-3 font-bold">New announcement</div>
        <textarea className="field min-h-[100px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Eid holidays: response times may be slower." />
        <div className="mt-2 flex gap-2"><select className="field !w-auto" value={aud} onChange={(e) => setAud(e.target.value as typeof aud)}><option value="all">Everyone</option><option value="customers">Customers</option><option value="workers">Workers</option></select>
          <Button className="flex-1" onClick={async () => { if (await confirmDialog({ title: 'Send announcement?', body: `This sends a notification to ${aud === 'all' ? 'all users' : 'all ' + aud}.` })) { try { api.adminAnnounce(text, aud); setText(''); toast('Announcement sent'); } catch (e) { toastError(e); } } }}>Send</Button></div>
      </Card>
      <Card className="p-5"><div className="mb-3 font-bold">Sent</div><div className="space-y-2">{list.map((a) => <div key={a.id} className="rounded-xl bg-sunken p-3 text-[13.5px]"><div>{a.text}</div><div className="text-[12px] text-muted">{a.audience} · {fmtDate(a.at)}</div></div>)}</div></Card>
    </div>
  );
}

/* ---------------- Sandbox ---------------- */
function SandboxTab() {
  const [city, setCity] = useState<CityId>('lahore'); const [n, setN] = useState(10);
  const { busy, run } = useAction();
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-5"><div className="mb-1 font-bold">Create fictional test accounts</div><p className="mb-3 text-[13px] text-muted">Test workers are pre-verified and available.</p>
        <select className="field mb-2" value={city} onChange={(e) => setCity(e.target.value as CityId)}>{CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <div className="flex gap-2"><Button variant="outline" block onClick={() => run('c', () => api.adminCreateTestAccount('customer', city), 'Test customer created')}>+ Customer</Button><Button block onClick={() => run('w', () => api.adminCreateTestAccount('worker', city), 'Test worker created')}>+ Worker</Button></div></Card>
      <Card className="p-5"><div className="mb-1 font-bold">Simulate bookings &amp; payments</div><p className="mb-3 text-[13px] text-muted">Generates paid bookings over the last week to test revenue tracking.</p>
        <input type="number" min={1} max={200} className="field mb-2" value={n} onChange={(e) => setN(Math.min(200, Math.max(1, +e.target.value)))} />
        <Button block onClick={() => run('s', () => api.adminSimulateActivity(n), `${n} simulated transactions added`)}>Simulate {n} transactions</Button></Card>
      <Card className="border-red-200 p-5 dark:border-red-500/30"><div className="mb-1 font-bold text-red-600">Clean up sandbox data</div><p className="mb-3 text-[13px] text-muted">Removes simulated transactions and test accounts created here. Real users' accounts and bookings are never touched.</p>
        <Button variant="danger" block loading={busy === 'r'} onClick={async () => { if (await confirmDialog({ title: 'Remove sandbox data?', body: 'Simulated transactions and unused test accounts will be deleted from the server. This cannot be undone.', danger: true, confirm: 'Remove' })) run('r', () => api.adminResetDemo(), 'Sandbox data removed'); }}>Clean up sandbox</Button></Card>
    </div>
  );
}

/* ---------------- Logs ---------------- */
function AuditTab() {
  const log = useDB((d) => d.audit); const users = useDB((d) => d.users);
  return <Card className="divide-y divide-line">{log.map((a) => <div key={a.id} className="flex flex-wrap items-center gap-3 p-3 text-[13.5px]"><ScrollText className="h-4 w-4 text-muted" /><span className="flex-1">{a.action}{a.target && <span className="text-muted"> · target {users.find((u) => u.id === a.target)?.name ?? a.target}</span>}</span><span className="text-[12px] text-muted">{users.find((u) => u.id === a.adminId)?.name ?? a.adminId} · {fmtDate(a.at)}</span></div>)}{!log.length && <Empty title="No audit entries" />}</Card>;
}
function ErrorsTab() {
  const log = useDB((d) => d.errors);
  return <Card className="divide-y divide-line">{log.map((e) => <div key={e.id} className="flex items-start gap-3 p-3 text-[13.5px]"><Pill tone={e.level === 'error' ? 'red' : 'yellow'}>{e.level}</Pill><span className="flex-1 font-mono text-[12.5px]">{e.message}</span><span className="text-[12px] text-muted">{fmtDate(e.at)}</span></div>)}{!log.length && <Empty title="No errors logged" />}</Card>;
}
