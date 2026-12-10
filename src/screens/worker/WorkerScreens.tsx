import { useMemo, useState } from 'react';
import { Inbox, Wallet, Clock, ShieldCheck, ShieldAlert, ScanLine, Camera, CheckCircle2, Lock, ChevronRight, TrendingUp, Star, FileText, ImagePlus, Loader2, BadgeCheck } from 'lucide-react';
import type { ServiceId } from '../../lib/types';
import { SERVICES, serviceById, APP, localityCoords } from '../../lib/constants';
import { useDB, useUI } from '../../lib/store';
import { push, back } from '../../lib/router';
import { pkr, bookingCharges } from '../../lib/pricing';
import { workerLedger, earningsSeries, methodName } from '../../lib/earnings';
import * as api from '../../services/api';
import { Avatar, Button, Card, Empty, Pill, Row, SectionTitle, Segmented, ServiceIcon, Sheet, SimTag, Toggle, VerifiedBadge, cx, readImage, toast, toastError, useAction, timeAgo, fmtDate } from '../../components/ui';
import { HeaderIcons, Page, Announcement } from '../../components/layout';
import { BookingListItem } from '../shared/BookingScreens';
import { ReviewItem, Portfolio } from '../shared/SharedScreens';
import { CityLocalityFields } from '../../components/LocationPicker';

/* ============================ Dashboard ============================ */
export function WorkerHome() {
  const me = useUI().userId!;
  const u = useDB((d) => d.users.find((x) => x.id === me)!);
  const w = useDB((d) => d.workers.find((x) => x.userId === me)!);
  const bookings = useDB((d) => d.bookings.filter((b) => b.workerId === me));
  const payments = useDB((d) => d.payments);
  const { run } = useAction();
  const requests = bookings.filter((b) => b.status === 'requested').sort((a, b) => b.createdAt - a.createdAt);
  const active = bookings.filter((b) => ['accepted', 'visited', 'quoted', 'approved', 'in_progress', 'awaiting_confirmation', 'completed'].includes(b.status));
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const paid = bookings.filter((b) => b.status === 'paid').map((b) => payments.find((p) => p.id === b.paymentId)!).filter(Boolean);
  const monthEarn = paid.filter((p) => p.at >= month.getTime()).reduce((s, p) => s + p.workerEarnings, 0);
  const pending = active.filter((b) => ['awaiting_confirmation', 'completed'].includes(b.status)).reduce((s, b) => s + bookingCharges(b).workerEarnings, 0);

  return (
    <div className="pb-28">
      <div className="bg-navy-950 px-4 pb-5 pt-[max(12px,env(safe-area-inset-top))] text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3"><Avatar name={u.name} src={u.photo} size={44} /><div><div className="flex items-center gap-1 font-bold">{u.name}{w.verification === 'verified' && <VerifiedBadge />}</div><div className="text-[12.5px] text-white/60">{w.services.map((s) => serviceById(s).name).join(' · ')}</div></div></div>
          <HeaderIcons light />
        </div>
        <div className={cx('mt-4 flex items-center gap-3 rounded-2xl p-3.5', w.available ? 'bg-brand-600' : 'bg-white/10')}>
          <div className="flex-1"><div className="font-bold">{w.available ? 'You’re available' : 'You’re unavailable'}</div><div className="text-[12.5px] text-white/75">{w.available ? 'Customers nearby can hire you now' : 'You won’t receive new requests'}</div></div>
          <Toggle checked={w.available} onChange={(v) => run('av', () => api.setAvailability(v), v ? 'You’re now available' : 'You’re now unavailable')} label="Availability" />
        </div>
      </div>
      <Announcement />
      <div className="space-y-5 p-4">
        {w.verification !== 'verified' && (
          <button onClick={() => push({ name: 'verify' })} className={cx('flex w-full items-center gap-3 rounded-2xl p-4 text-left', w.verification === 'pending' ? 'bg-amber-50 dark:bg-amber-500/10' : 'bg-red-50 dark:bg-red-500/10')}>
            <ShieldAlert className={cx('h-7 w-7 shrink-0', w.verification === 'pending' ? 'text-amber-600' : 'text-red-600')} />
            <div className="flex-1"><div className="font-bold">{w.verification === 'pending' ? 'Verification under review' : w.verification === 'rejected' ? 'Verification not approved, please resubmit' : 'Verify your identity to start earning'}</div><div className="text-[13px] text-muted">{w.verification === 'pending' ? 'We’ll notify you once it’s approved.' : 'Scan your CNIC. It takes about 2 minutes.'}</div></div>
            <ChevronRight className="h-5 w-5 text-muted rtl:rotate-180" />
          </button>
        )}
        <div className="grid grid-cols-3 gap-2.5">
          <StatTile label="Net this month" value={pkr(monthEarn)} icon={<TrendingUp className="h-4 w-4" />} />
          <StatTile label="Pending" value={pkr(pending)} icon={<Clock className="h-4 w-4" />} />
          <StatTile label="Rating" value={w.ratingAvg ? `${w.ratingAvg} ★` : 'New'} icon={<Star className="h-4 w-4" />} />
        </div>
        <section>
          <SectionTitle title={`Incoming requests (${requests.length})`} />
          {requests.length ? <div className="space-y-2.5">{requests.map((b) => <RequestCard key={b.id} id={b.id} />)}</div>
            : <Card><Empty icon={<Inbox className="h-6 w-6" />} title="No new requests" text={w.available ? 'Requests from nearby customers will appear here.' : 'Turn on availability to receive requests.'} /></Card>}
        </section>
        <section>
          <SectionTitle title={`Active jobs (${active.length})`} action={<button className="text-[13.5px] font-semibold text-brand-600" onClick={() => push({ name: 'bookings' })}>All jobs</button>} />
          {active.length ? <div className="space-y-2.5">{active.map((b) => <BookingListItem key={b.id} b={b} viewer="worker" />)}</div> : <p className="text-[14px] text-muted">No active jobs.</p>}
        </section>
      </div>
    </div>
  );
}
const StatTile = ({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) => (
  <Card className="p-3"><div className="flex items-center gap-1 text-[11.5px] font-semibold text-muted">{icon}{label}</div><div className="mt-1 truncate text-[16px] font-extrabold tabular-nums">{value}</div></Card>
);

function RequestCard({ id }: { id: string }) {
  const b = useDB((d) => d.bookings.find((x) => x.id === id)!);
  const c = useDB((d) => d.users.find((u) => u.id === b.customerId));
  const km = useDB((d) => { const w = d.workers.find((x) => x.userId === b.workerId); const cu = d.users.find((u) => u.id === b.customerId); if (!w || !cu) return 0; return +api.distanceKm(w.approx, localityCoords(cu.city, cu.locality)).toFixed(1); });
  const { busy, run } = useAction();
  const est = bookingCharges(b);
  return (
    <Card className="p-4 anim-rise">
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-400"><ServiceIcon id={b.service} className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><b>{b.type === 'hourly' ? 'Hourly job' : 'Inspection & quote'}</b><Pill tone="yellow">{timeAgo(b.createdAt)}</Pill></div>
          <div className="text-[13px] text-muted">{c?.name.split(' ')[0]} · {c?.locality} · ~{km} km</div>
          <p className="mt-1 line-clamp-2 text-[14px]" dir="auto">{b.description}</p>
          <div className="mt-1 text-[13px] font-semibold">{b.type === 'hourly' ? `Est. ${b.estHours} h · ${pkr(est.total)} − ${b.commissionPct}% = ${pkr(est.workerEarnings)} for you` : `Inspection ${pkr(b.inspectionFee)} · ${b.commissionPct}% commission on the final payment`}</div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button size="sm" variant="ghost" onClick={() => push({ name: 'booking', id })}>Details</Button>
        <Button size="sm" variant="outline" onClick={() => push({ name: 'booking', id })}>Decline…</Button>
        <Button size="sm" loading={busy === 'a'} onClick={() => run('a', () => api.respondToRequest(id, true), 'Request accepted')}>Accept</Button>
      </div>
    </Card>
  );
}

/* ============================ Jobs tab ============================ */
export function WorkerJobs() {
  const me = useUI().userId!;
  const all = useDB((d) => d.bookings.filter((b) => b.workerId === me).sort((a, b) => b.updatedAt - a.updatedAt));
  const [tab, setTab] = useState<'requests' | 'active' | 'done'>('active');
  const list = all.filter((b) => tab === 'requests' ? b.status === 'requested' : tab === 'active' ? ['accepted', 'visited', 'quoted', 'approved', 'in_progress', 'awaiting_confirmation', 'completed'].includes(b.status) : ['paid', 'cancelled', 'declined'].includes(b.status));
  return (
    <div className="pb-28">
      <div className="sticky top-0 z-10 border-b border-line bg-surface/95 px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur"><div className="mb-3 flex items-center justify-between"><h1 className="text-[22px] font-extrabold">Jobs</h1><HeaderIcons /></div>
        <Segmented value={tab} onChange={setTab} options={[{ value: 'requests', label: `Requests (${all.filter((b) => b.status === 'requested').length})` }, { value: 'active', label: 'Active' }, { value: 'done', label: 'History' }]} /></div>
      <div className="space-y-2.5 p-4">{list.length ? list.map((b) => <BookingListItem key={b.id} b={b} viewer="worker" />) : <Empty icon={<FileText className="h-6 w-6" />} title="Nothing here yet" />}</div>
    </div>
  );
}

/* ============================ Earnings tab ============================ */
export function WorkerEarnings() {
  const me = useUI().userId!;
  const db = useDB((d) => d);
  const led = useMemo(() => workerLedger(db, me), [db, me]);
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('month');
  const [sheet, setSheet] = useState<null | 'withdraw' | 'settle'>(null);
  const [showAll, setShowAll] = useState(false);
  const series = useMemo(() => earningsSeries(led.payments, period, period === 'day' ? 7 : period === 'week' ? 8 : 6), [led.payments, period]);
  const max = Math.max(...series.map((m) => m.gross), 1);
  const pct = APP.commissionPct;
  const cur = period === 'day' ? led.today : period === 'week' ? led.week : led.month;
  return (
    <div className="pb-28">
      <div className="bg-navy-950 px-4 pb-6 pt-[max(12px,env(safe-area-inset-top))] text-white">
        <div className="flex items-center justify-between"><h1 className="text-[22px] font-extrabold">Earnings</h1><HeaderIcons light /></div>
        <div className="mt-3 text-[13px] text-white/60">Available balance</div>
        <div className={cx('text-[32px] font-extrabold tabular-nums', led.balance < 0 && 'text-amber-300')}>{pkr(led.balance)}</div>
        <div className="text-[12.5px] text-white/60">Online payments are credited after the {pct}% commission. Cash jobs: you already hold the cash.</div>
        <div className="mt-3 flex gap-2">
          <Button size="sm" className="flex-1" icon={<Wallet className="h-4 w-4" />} disabled={led.balance < APP.minPayout} onClick={() => setSheet('withdraw')}>Withdraw</Button>
          {led.outstanding > 0 && <Button size="sm" variant="outline" className="flex-1 !border-amber-300/40 !bg-amber-300/10 !text-amber-200" onClick={() => setSheet('settle')}>Settle {pkr(led.outstanding)}</Button>}
        </div>
      </div>
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-2 gap-2.5">
          <StatTile label="Gross earnings" value={pkr(led.gross)} icon={<TrendingUp className="h-4 w-4" />} />
          <StatTile label={`Commission (${pct}%)`} value={'− ' + pkr(led.commission)} icon={<FileText className="h-4 w-4" />} />
          <StatTile label="Net earnings" value={pkr(led.net)} icon={<Wallet className="h-4 w-4" />} />
          <StatTile label="Pending payments" value={pkr(led.pending)} icon={<Clock className="h-4 w-4" />} />
        </div>
        {led.outstanding > 0 && (
          <button onClick={() => setSheet('settle')} className="flex w-full items-center gap-3 rounded-2xl bg-amber-50 p-4 text-left dark:bg-amber-500/10">
            <ShieldAlert className="h-6 w-6 shrink-0 text-amber-600" />
            <div className="flex-1"><div className="font-bold">Cash commission due: {pkr(led.outstanding)}</div><div className="text-[13px] text-muted">{pct}% of cash jobs you were paid for directly. Settle from your balance or by JazzCash, Easypaisa or bank.</div></div>
            <ChevronRight className="h-5 w-5 text-muted rtl:rotate-180" />
          </button>
        )}

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between gap-2"><div className="font-bold">Earnings</div>
            <Segmented className="!p-0.5" value={period} onChange={setPeriod} options={[{ value: 'day', label: 'Daily' }, { value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} /></div>
          <div className="mb-3 grid grid-cols-3 gap-2 rounded-xl bg-sunken p-2.5 text-center text-[12px]">
            <div><div className="text-muted">{period === 'day' ? 'Today' : period === 'week' ? 'This week' : 'This month'} gross</div><b className="text-[14px] tabular-nums">{pkr(cur.gross)}</b></div>
            <div><div className="text-muted">Commission</div><b className="text-[14px] tabular-nums">− {pkr(cur.commission)}</b></div>
            <div><div className="text-muted">Net ({cur.jobs} jobs)</div><b className="text-[14px] tabular-nums text-brand-700 dark:text-brand-400">{pkr(cur.net)}</b></div>
          </div>
          <div className="flex h-36 items-end gap-2" role="img" aria-label={`${period} earnings bar chart, gross and net`}>
            {series.map((m) => (
              <div key={m.label} className="flex flex-1 flex-col items-center gap-1" title={`Gross ${pkr(m.gross)} · net ${pkr(m.net)}`}>
                <span className="text-[10px] font-semibold tabular-nums text-muted">{m.net ? (m.net / 1000).toFixed(1) + 'k' : ''}</span>
                <div className="relative w-full rounded-t-md bg-brand-200 dark:bg-brand-500/30" style={{ height: `${(m.gross / max) * 100}px`, minHeight: m.gross ? 4 : 0 }}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-md bg-brand-500" style={{ height: `${m.gross ? (m.net / m.gross) * 100 : 0}%` }} />
                </div>
                <span className="text-[10.5px] text-muted">{m.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-[11.5px] text-muted"><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-brand-500" />Net (yours)</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-brand-200 dark:bg-brand-500/30" />{pct}% commission</span></div>
        </Card>

        <Card className="p-4">
          <div className="mb-1 font-bold">How the {pct}% commission works</div>
          <p className="mb-2 text-[13px] text-muted">Customers pay only your price, with no platform fee added. KaamDastak keeps {pct}% of each completed, paid job. No commission is charged on cancelled or refunded jobs.</p>
          <Row label="Job payment" value={pkr(2000)} /><Row label={`Commission (${pct}%)`} value={'− ' + pkr(2000 * pct / 100)} muted /><Row label="You receive" value={pkr(2000 * (100 - pct) / 100)} strong />
        </Card>

        <Card className="p-4">
          <div className="mb-1 font-bold">Pending payments</div>
          {led.pendingBookings.length ? led.pendingBookings.map((b) => { const c = bookingCharges(b); return <button key={b.id} onClick={() => push({ name: 'booking', id: b.id })} className="flex w-full items-center justify-between border-t border-line py-2 text-left text-[14px] first:border-0"><span>{serviceById(b.service).name}<span className="block text-[12px] text-muted">{b.status === 'completed' ? 'Awaiting payment' : 'Awaiting confirmation'} · {pkr(c.total)} − {pct}%</span></span><b className="tabular-nums">{pkr(c.workerEarnings)}</b></button>; }) : <p className="text-[14px] text-muted">No pending payments.</p>}
        </Card>

        <Card className="p-4">
          <div className="mb-1 font-bold">Withdrawal history</div>
          {led.payouts.length ? led.payouts.map((x) => <div key={x.id} className="flex items-center justify-between border-t border-line py-2 text-[13.5px] first:border-0"><span>{methodName(x.method)} {x.account}<span className="block text-[12px] text-muted">{fmtDate(x.at)} · {x.reference}</span></span><b className="tabular-nums">{pkr(x.amount)}</b></div>) : <p className="text-[14px] text-muted">No withdrawals yet.</p>}
        </Card>

        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between"><div className="font-bold">Transaction history</div><span className="text-[12px] text-muted">{led.entries.length} entries</span></div>
          {(showAll ? led.entries : led.entries.slice(0, 12)).map((e) => (
            <button key={e.id} disabled={!e.paymentId} onClick={() => e.paymentId && push({ name: 'receipt', paymentId: e.paymentId })} className="flex w-full items-start justify-between gap-3 border-t border-line py-2 text-left text-[13.5px] first:border-0">
              <span className="min-w-0"><span className="block font-medium">{e.label}</span><span className="block text-[12px] text-muted">{new Date(e.at).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })} · {e.detail}</span></span>
              <b className={cx('shrink-0 tabular-nums', e.amount > 0 ? 'text-brand-700 dark:text-brand-400' : e.amount < 0 ? 'text-red-600' : 'text-muted')}>{e.amount > 0 ? '+' : ''}{e.amount ? pkr(e.amount) : 'cash'}</b>
            </button>
          ))}
          {!led.entries.length && <p className="text-[14px] text-muted">No transactions yet.</p>}
          {led.entries.length > 12 && <Button variant="ghost" size="sm" block onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : `Show all ${led.entries.length}`}</Button>}
        </Card>
        <div className="flex items-center gap-2 text-[12px] text-muted"><Wallet className="h-4 w-4" />Withdrawals and settlements are simulated until an authorised payout provider is connected. <SimTag /></div>
      </div>
      <WithdrawSheet open={sheet === 'withdraw'} onClose={() => setSheet(null)} balance={led.balance} outstanding={led.outstanding} />
      <SettleSheet open={sheet === 'settle'} onClose={() => setSheet(null)} balance={led.balance} outstanding={led.outstanding} />
    </div>
  );
}

function WithdrawSheet({ open, onClose, balance, outstanding }: { open: boolean; onClose: () => void; balance: number; outstanding: number }) {
  const [amount, setAmount] = useState(0); const [method, setMethod] = useState<'jazzcash' | 'easypaisa' | 'bank'>('jazzcash'); const [account, setAccount] = useState('');
  const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title="Withdraw earnings" footer={<Button block loading={busy === 'w'} onClick={() => run('w', async () => { await api.requestPayout(amount, method, account); onClose(); setAmount(0); }, 'Withdrawal sent (simulated)')}>Withdraw {amount ? pkr(amount) : ''}</Button>}>
      <div className="space-y-3">
        <div className="rounded-xl bg-sunken p-3 text-[13.5px]">Available: <b>{pkr(Math.max(0, balance))}</b>{outstanding > 0 && <span className="block text-amber-700 dark:text-amber-300">Settle {pkr(outstanding)} cash commission first.</span>}</div>
        <label className="block"><span className="label">Amount (minimum {pkr(APP.minPayout)})</span><div className="flex gap-2"><input type="number" min={APP.minPayout} step={100} className="field" value={amount || ''} onChange={(e) => setAmount(+e.target.value)} /><Button variant="secondary" onClick={() => setAmount(Math.max(0, Math.floor(balance)))}>Max</Button></div></label>
        <Segmented value={method} onChange={setMethod} options={[{ value: 'jazzcash', label: 'JazzCash' }, { value: 'easypaisa', label: 'Easypaisa' }, { value: 'bank', label: 'Bank' }]} />
        <label className="block"><span className="label">{method === 'bank' ? 'IBAN / account number' : 'Wallet mobile number'}</span><input className="field" inputMode={method === 'bank' ? 'text' : 'tel'} value={account} onChange={(e) => setAccount(e.target.value)} placeholder={method === 'bank' ? 'PK36SCBL0000001123456702' : '03XX XXXXXXX'} /></label>
        <p className="text-[12px] text-muted">Real payouts need an authorised marketplace payment provider. Until it is connected, withdrawals are recorded but no money is sent. <SimTag /></p>
      </div>
    </Sheet>
  );
}
function SettleSheet({ open, onClose, balance, outstanding }: { open: boolean; onClose: () => void; balance: number; outstanding: number }) {
  const [method, setMethod] = useState<'balance' | 'jazzcash' | 'easypaisa' | 'bank'>(balance >= outstanding ? 'balance' : 'jazzcash');
  const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title="Settle cash commission" footer={<Button block loading={busy === 's'} onClick={() => run('s', async () => { await api.settleCommission(method); onClose(); }, 'Commission settled (simulated)')}>Pay {pkr(outstanding)}</Button>}>
      <div className="space-y-3">
        <p className="text-[14px] text-muted">When a customer pays you in cash you keep the full amount, so the {APP.commissionPct}% KaamDastak commission is owed separately. You owe <b className="text-ink">{pkr(outstanding)}</b>.</p>
        <div className="grid grid-cols-2 gap-2">
          {(['balance', 'jazzcash', 'easypaisa', 'bank'] as const).map((m) => <button key={m} disabled={m === 'balance' && balance < outstanding} onClick={() => setMethod(m)} className={cx('rounded-xl border p-2.5 text-left disabled:opacity-40', method === m ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-line')}><div className="text-[13.5px] font-semibold">{m === 'balance' ? 'From balance' : methodName(m).replace(/^./, (c) => c.toUpperCase())}</div><div className="text-[11.5px] text-muted">{m === 'balance' ? `Available ${pkr(Math.max(0, balance))}` : 'Simulated payment'}</div></button>)}
        </div>
        <p className="text-[12px] text-muted">Unsettled commission blocks withdrawals. Large unpaid amounts are reviewed by KaamDastak.</p>
      </div>
    </Sheet>
  );
}

/* ============================ Edit profile (worker + customer) ============================ */
export function EditProfileScreen() {
  const me = useUI().userId!;
  const u = useDB((d) => d.users.find((x) => x.id === me)!);
  const w = useDB((d) => d.workers.find((x) => x.userId === me));
  const [name, setName] = useState(u.name); const [city, setCity] = useState(u.city); const [loc, setLoc] = useState(u.locality);
  const [address, setAddress] = useState(u.serviceAddress ?? ''); const [photo, setPhoto] = useState(u.photo);
  const [services, setServices] = useState<ServiceId[]>(w?.services ?? []); const [skills, setSkills] = useState<string[]>(w?.skills ?? []);
  const [rate, setRate] = useState(w?.hourlyRate ?? 0); const [insp, setInsp] = useState(w?.inspectionFee ?? 0); const [exp, setExp] = useState(w?.experience ?? 0);
  const [radius, setRadius] = useState(w?.radiusKm ?? 10); const [bio, setBio] = useState(w?.bio ?? ''); const [portfolio, setPortfolio] = useState(w?.portfolio ?? []);
  const [caption, setCaption] = useState('');
  const save = () => {
    try {
      api.updateMe({ name: name.trim(), city, locality: loc, serviceAddress: address, photo });
      if (w) api.updateWorkerProfile({ services, skills, hourlyRate: rate, inspectionFee: insp, experience: exp, radiusKm: radius, bio, portfolio });
      toast('Profile saved'); back();
    } catch (e) { toastError(e); }
  };
  const allSkills = [...new Set(services.flatMap((s) => serviceById(s).skills))];
  return (
    <Page title="Edit profile" footer={<Button block onClick={save}>Save changes</Button>}>
      <div className="space-y-5 p-4 pb-10">
        <label className="flex cursor-pointer items-center gap-4"><Avatar name={name} src={photo} size={72} /><span className="font-semibold text-brand-600">Change photo</span><input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setPhoto(await readImage(f, 400)); } catch (er) { toastError(er); } }} /></label>
        <label className="block"><span className="label">Full name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <CityLocalityFields city={city} locality={loc} onChange={(c, l) => { setCity(c); setLoc(l); }} />
        {!w && <label className="block"><span className="label">Default service address (private)</span><textarea className="field" value={address} onChange={(e) => setAddress(e.target.value)} /></label>}
        {w && (<>
          <div><span className="label">Services</span><div className="flex flex-wrap gap-2">{SERVICES.map((s) => <button key={s.id} onClick={() => setServices(services.includes(s.id) ? services.filter((x) => x !== s.id) : [...services, s.id])} className={cx('rounded-full border px-3 py-1.5 text-[13px] font-medium', services.includes(s.id) ? 'border-brand-500 bg-brand-600 text-white' : 'border-line')}>{s.name}</button>)}</div></div>
          <div><span className="label">Skills</span><div className="flex flex-wrap gap-2">{allSkills.map((s) => <button key={s} onClick={() => setSkills(skills.includes(s) ? skills.filter((x) => x !== s) : [...skills, s])} className={cx('rounded-full border px-3 py-1.5 text-[13px]', skills.includes(s) ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-300' : 'border-line')}>{s}</button>)}</div></div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block"><span className="label">Rate/hr (Rs.)</span><input type="number" className="field" value={rate} onChange={(e) => setRate(+e.target.value)} /></label>
            <label className="block"><span className="label">Inspection (Rs.)</span><input type="number" className="field" value={insp} onChange={(e) => setInsp(Math.max(0, +e.target.value))} /></label>
            <label className="block"><span className="label">Experience</span><input type="number" className="field" value={exp} onChange={(e) => setExp(Math.max(0, +e.target.value))} /></label>
          </div>
          <label className="block"><span className="label">Coverage area: {radius} km</span><input type="range" min={2} max={30} value={radius} onChange={(e) => setRadius(+e.target.value)} className="w-full accent-emerald-600" /></label>
          <label className="block"><span className="label">Professional description</span><textarea className="field min-h-[90px]" maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
          <div>
            <span className="label">Previous work photos</span>
            {portfolio.length > 0 && <Portfolio items={portfolio} onRemove={(id) => setPortfolio(portfolio.filter((p) => p.id !== id))} />}
            <div className="mt-2 flex gap-2"><input className="field flex-1" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption, e.g. Kitchen rewiring" />
              <label className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-brand-50 px-3 text-[14px] font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-400"><ImagePlus className="h-4 w-4" />Add<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setPortfolio([...portfolio, { id: 'pf_' + Date.now(), caption: caption || 'Work sample', image: await readImage(f, 640), hue: 160 }]); setCaption(''); } catch (er) { toastError(er); } }} /></label></div>
          </div>
        </>)}
      </div>
    </Page>
  );
}

/* ============================ Identity verification ============================ */
function specimen(side: 'front' | 'back') {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='340' height='214' viewBox='0 0 340 214'><rect width='340' height='214' rx='14' fill='#d9efe3'/><rect x='0' y='0' width='340' height='36' rx='14' fill='#0b6b45'/><text x='14' y='24' font-family='Arial' font-size='13' font-weight='bold' fill='#fff'>SPECIMEN IDENTITY CARD · ${side.toUpperCase()}</text>${side === 'front' ? "<rect x='18' y='54' width='78' height='96' rx='6' fill='#9fbfae'/><circle cx='57' cy='88' r='18' fill='#7fa592'/><rect x='34' y='112' width='46' height='26' rx='13' fill='#7fa592'/><rect x='112' y='60' width='150' height='9' rx='4' fill='#8fb3a1'/><rect x='112' y='80' width='120' height='9' rx='4' fill='#8fb3a1'/><rect x='112' y='100' width='170' height='9' rx='4' fill='#8fb3a1'/><rect x='112' y='120' width='90' height='9' rx='4' fill='#8fb3a1'/>" : "<rect x='18' y='54' width='300' height='9' rx='4' fill='#8fb3a1'/><rect x='18' y='74' width='260' height='9' rx='4' fill='#8fb3a1'/><rect x='240' y='110' width='80' height='80' fill='#8fb3a1'/><rect x='18' y='160' width='200' height='22' fill='#8fb3a1'/>"}<text x='170' y='200' text-anchor='middle' font-family='Arial' font-size='11' font-weight='bold' fill='#b91c1c'>DEMO ONLY · NOT A REAL CNIC</text></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

export function VerifyIdentity() {
  const me = useUI().userId!;
  const u = useDB((d) => d.users.find((x) => x.id === me)!);
  const w = useDB((d) => d.workers.find((x) => x.userId === me)!);
  const v = useDB((d) => d.verifications.filter((x) => x.workerId === me).slice(-1)[0]);
  const [step, setStep] = useState<'intro' | 'front' | 'back' | 'review'>('intro');
  const [front, setFront] = useState<string>(); const [back_, setBack] = useState<string>();
  const [scanning, setScanning] = useState(false);
  const [legalName, setLegalName] = useState(u.name); const [cnic, setCnic] = useState(''); const [dob, setDob] = useState(''); const [conf, setConf] = useState(0);
  const [eligible, setEligible] = useState(false); const [consent, setConsent] = useState(false);
  const { busy, run } = useAction();

  if (w.verification === 'verified' || (w.verification === 'pending' && step === 'intro')) {
    return (
      <Page title="Identity verification">
        <div className="space-y-4 p-4">
          <Card className="p-5 text-center">
            {w.verification === 'verified' ? <BadgeCheck className="mx-auto h-14 w-14 fill-sky-500 text-white" /> : <Loader2 className="mx-auto h-12 w-12 animate-spin text-amber-500" />}
            <div className="mt-2 text-[19px] font-extrabold">{w.verification === 'verified' ? 'Identity verified' : 'Verification pending'}</div>
            <p className="mt-1 text-[14px] text-muted">{w.verification === 'verified' ? 'Your blue badge is visible to customers. It confirms your identity, not your trade qualifications.' : 'Your CNIC was submitted and is waiting for the verification provider and an administrator.'}</p>
            {v && <div className="mt-4 space-y-1 rounded-2xl bg-sunken p-3 text-start text-[13px]"><Row label="Legal name" value={v.legalName} /><Row label="CNIC" value={`•••••-•••••${v.cnicLast4.slice(-3, -1)}-${v.cnicLast4.slice(-1)}`} /><Row label="OCR confidence" value={`${Math.round(v.ocrConfidence * 100)}%`} /><Row label="Provider check" value={v.providerCheck.replace('_', ' ')} /></div>}
            {w.verification === 'pending' && (
              <div className="mt-4 rounded-2xl border border-dashed border-amber-400 p-3 text-start">
                <div className="mb-1 flex items-center gap-2"><SimTag>Sandbox</SimTag><span className="text-[13px] font-semibold">No real provider is connected</span></div>
                <p className="mb-2 text-[12.5px] text-muted">Run a simulated provider match. High-confidence matches are auto-approved; anything else waits for an admin in the developer dashboard.</p>
                <Button block variant="navy" loading={busy === 'p'} onClick={() => run('p', () => api.runSimulatedProviderCheck(me), 'Provider check complete')}>Run simulated provider check</Button>
              </div>
            )}
          </Card>
          <PrivacyNote />
        </div>
      </Page>
    );
  }

  const scan = async (side: 'front' | 'back', img: string) => {
    side === 'front' ? setFront(img) : setBack(img);
    setScanning(true);
    try {
      const r = await api.simulateCnicOcr(side, legalName);
      if (side === 'front' && 'cnic' in r) { setCnic(r.cnic!); setDob(r.dob!); setConf(r.confidence); setLegalName(r.name || legalName); }
      toast(`${side === 'front' ? 'Front' : 'Back'} scanned`); setStep(side === 'front' ? 'back' : 'review');
    } catch (e) { toastError(e); } finally { setScanning(false); }
  };
  const ScanBox = ({ side, img }: { side: 'front' | 'back'; img?: string }) => (
    <div className="space-y-3">
      <div className="relative grid aspect-[1.586] place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-brand-400 bg-sunken">
        {img ? <img src={img} alt={`CNIC ${side}`} className="h-full w-full object-cover" /> : <div className="text-center text-muted"><ScanLine className="mx-auto h-10 w-10" /><div className="mt-1 text-[13px]">Place the {side} of the CNIC inside the frame</div></div>}
        {scanning && <div className="absolute inset-0 grid place-items-center bg-navy-950/60 text-white"><div className="text-center"><Loader2 className="mx-auto h-8 w-8 animate-spin" /><div className="mt-2 text-[13px] font-semibold">Reading card (simulated OCR)…</div></div><div className="absolute inset-x-6 top-1/2 h-0.5 animate-pulse bg-brand-400" /></div>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={cx('inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-600 font-semibold text-white', scanning && 'pointer-events-none opacity-50')}><Camera className="h-4 w-4" />Scan / upload<input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { scan(side, await readImage(f, 900)); } catch (er) { toastError(er); } }} /></label>
        <Button variant="outline" disabled={scanning} onClick={() => scan(side, specimen(side))}>Use demo specimen</Button>
      </div>
      <p className="text-[12px] text-muted">Prototype rule: use fictional data only. Uploaded images are processed only in your browser and are not stored.</p>
    </div>
  );

  return (
    <Page title="Verify your identity" sub={`Step ${{ intro: 1, front: 2, back: 3, review: 4 }[step]} of 4`}
      footer={step === 'intro' ? <Button block size="lg" onClick={() => setStep('front')}>Start</Button> : step === 'review' ? <Button block size="lg" loading={busy === 's'} onClick={() => run('s', async () => { if (!consent) throw new Error('Please consent to the verification check.'); await api.submitVerification({ legalName, cnic, dob, front: !!front, back: !!back_, confidence: conf, ageConfirmed: eligible }); setStep('intro'); }, 'Submitted for verification')}>Submit for verification</Button> : undefined}>
      <div className="space-y-4 p-4 pb-10">
        {step === 'intro' && (<>
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-500/10"><ShieldCheck className="h-8 w-8" /></div>
          <h2 className="text-[22px] font-extrabold">Get your blue verified badge</h2>
          <p className="text-[14.5px] text-muted">Customers trust verified workers more. You’ll need your CNIC and about 2 minutes.</p>
          <ol className="space-y-2 text-[14px]">{['Scan the front of your CNIC', 'Scan the back of your CNIC', 'Confirm your details and eligibility', 'An authorised provider checks your identity'].map((s, i) => <li key={s} className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-[13px] font-bold text-white">{i + 1}</span>{s}</li>)}</ol>
          {w.verification === 'rejected' && v?.note && <div className="rounded-2xl bg-red-50 p-3 text-[13.5px] text-red-800 dark:bg-red-500/10 dark:text-red-200">Previous attempt not approved: {v.note}</div>}
          <PrivacyNote />
        </>)}
        {step === 'front' && <ScanBox side="front" img={front} />}
        {step === 'back' && <ScanBox side="back" img={back_} />}
        {step === 'review' && (<>
          <div className="flex items-center gap-2 rounded-2xl bg-brand-50 p-3 text-[13px] text-brand-900 dark:bg-brand-500/10 dark:text-brand-200"><CheckCircle2 className="h-5 w-5 shrink-0" />Both sides scanned · OCR confidence {Math.round(conf * 100)}%. Check and correct the details below.</div>
          <label className="block"><span className="label">Full legal name</span><input className="field" value={legalName} onChange={(e) => setLegalName(e.target.value)} /></label>
          <label className="block"><span className="label">CNIC number</span><input className="field font-mono" inputMode="numeric" value={cnic} onChange={(e) => setCnic(api.formatCnic(e.target.value))} placeholder="12345-1234567-1" /></label>
          <label className="block"><span className="label">Date of birth</span><input type="date" className="field" value={dob} onChange={(e) => setDob(e.target.value)} />{dob && <span className={cx('mt-1 block text-[12.5px]', api.ageFrom(dob) >= APP.minWorkerAge ? 'text-muted' : 'font-semibold text-red-600')}>Age: {api.ageFrom(dob)}{api.ageFrom(dob) < APP.minWorkerAge && ` (must be ${APP.minWorkerAge}+ to offer paid services)`}</span>}</label>
          <label className="flex items-start gap-3 text-[13.5px]"><input type="checkbox" checked={eligible} onChange={(e) => setEligible(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />I am {APP.minWorkerAge} or older and legally eligible to offer paid services in Pakistan.</label>
          <label className="flex items-start gap-3 text-[13.5px]"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />I consent to KaamDastak checking these details with an authorised identity verification provider.</label>
          <p className="text-[12px] text-muted">Scanning and OCR alone don’t prove identity. Approval depends on the provider check and/or a manual review.</p>
        </>)}
      </div>
    </Page>
  );
}
function PrivacyNote() {
  return (
    <Card className="flex gap-3 p-4 text-[13px]">
      <Lock className="h-5 w-5 shrink-0 text-brand-600" />
      <div className="text-muted"><b className="text-ink">Your CNIC stays private.</b> It is never shown on your profile or to customers. Only a hash and the last digits are stored, encrypted at rest, and only authorised verification staff can access it. You can delete it with your account.</div>
    </Card>
  );
}

/* ============================ My reviews (worker) ============================ */
export function WorkerReviewsScreen() {
  const me = useUI().userId!;
  const reviews = useDB((d) => d.reviews.filter((r) => r.workerId === me));
  const users = useDB((d) => d.users);
  const [replyTo, setReplyTo] = useState<string | null>(null); const [text, setText] = useState('');
  const { busy, run } = useAction();
  return (
    <Page title="My reviews">
      <div className="space-y-2.5 p-4">{reviews.length ? reviews.map((r) => <ReviewItem key={r.id} r={r} name={users.find((x) => x.id === r.customerId)?.name.split(' ')[0] ?? 'Former user'} onReply={() => { setReplyTo(r.id); setText(''); }} />) : <Empty icon={<Star className="h-6 w-6" />} title="No reviews yet" text="Complete jobs to get your first review." />}</div>
      <Sheet open={!!replyTo} onClose={() => setReplyTo(null)} title="Respond to review" footer={<Button block loading={busy === 'r'} onClick={() => run('r', () => { api.replyToReview(replyTo!, text); setReplyTo(null); }, 'Reply posted')}>Post reply</Button>}>
        <textarea className="field min-h-[100px]" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder="Thank the customer, or explain politely. Your reply is public." />
        <p className="mt-2 text-[12px] text-muted">Inappropriate customer behaviour? Report it from the booking instead.</p>
      </Sheet>
    </Page>
  );
}
