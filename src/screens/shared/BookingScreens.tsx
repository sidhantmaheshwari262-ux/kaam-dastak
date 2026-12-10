import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, Clock, Play, Pause, CheckCircle2, FileText, Flag, Ban, Plus, Trash2, Sparkles, MapPin, CalendarClock, Receipt as ReceiptIcon, Star, AlertTriangle, ChevronRight, CreditCard, Printer, FlaskConical, Lock, Home } from 'lucide-react';
import type { Booking, BookingStatus, PaymentMethod, QuoteLine, ReviewAspects, AIAssessment } from '../../lib/types';
import { serviceById, PAYMENT_METHODS } from '../../lib/constants';
import { useDB, useUI } from '../../lib/store';
import { push, replace } from '../../lib/router';
import { assessQuote, bookingCharges, billedHours, estimate, pkr, trackedMs, commissionBreakdown } from '../../lib/pricing';
import { commissionStatuses } from '../../lib/earnings';
import * as api from '../../services/api';
import { Avatar, Button, Card, Empty, Pill, Row, ServiceIcon, Sheet, SimTag, Stars, VerifiedBadge, confirmDialog, cx, fmtDate, timeAgo, toast, toastError, useAction } from '../../components/ui';
import { Page } from '../../components/layout';

export const STATUS: Record<BookingStatus, { label: string; tone: 'gray' | 'green' | 'yellow' | 'red' | 'blue' | 'navy' }> = {
  requested: { label: 'Awaiting worker', tone: 'yellow' }, accepted: { label: 'Accepted', tone: 'blue' }, declined: { label: 'Declined', tone: 'red' },
  visited: { label: 'Inspected', tone: 'blue' }, quoted: { label: 'Quotation sent', tone: 'yellow' }, approved: { label: 'Quote approved', tone: 'blue' },
  in_progress: { label: 'In progress', tone: 'blue' }, awaiting_confirmation: { label: 'Awaiting confirmation', tone: 'yellow' }, completed: { label: 'Payment due', tone: 'yellow' },
  paid: { label: 'Completed & paid', tone: 'green' }, cancelled: { label: 'Cancelled', tone: 'gray' },
};

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [active]);
  return now;
}
const hms = (ms: number) => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((x) => String(x).padStart(2, '0')).join(':'); };

export function BookingListItem({ b, viewer }: { b: Booking; viewer: 'customer' | 'worker' }) {
  const other = useDB((d) => d.users.find((u) => u.id === (viewer === 'customer' ? b.workerId : b.customerId)));
  const c = bookingCharges(b);
  return (
    <button onClick={() => push({ name: 'booking', id: b.id })} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 text-left shadow-card transition hover:border-brand-200">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-400"><ServiceIcon id={b.service} className="h-5 w-5" /></div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="truncate font-semibold">{serviceById(b.service).name}</span><Pill tone={STATUS[b.status].tone}>{STATUS[b.status].label}</Pill></div>
        <div className="truncate text-[13px] text-muted">{other?.name ?? 'Deleted user'} · {b.type === 'hourly' ? 'Hourly' : 'Quotation'} · {timeAgo(b.updatedAt)}</div>
      </div>
      <div className="text-end"><div className="text-[14px] font-bold tabular-nums">{pkr(viewer === 'worker' ? c.workerEarnings : c.total)}</div><ChevronRight className="ms-auto h-4 w-4 text-muted rtl:rotate-180" /></div>
    </button>
  );
}

function Stepper({ b }: { b: Booking }) {
  const steps = b.type === 'hourly'
    ? [['requested', 'Requested'], ['accepted', 'Accepted'], ['in_progress', 'Working'], ['awaiting_confirmation', 'Done'], ['paid', 'Paid']]
    : [['requested', 'Requested'], ['visited', 'Inspected'], ['quoted', 'Quoted'], ['in_progress', 'Working'], ['paid', 'Paid']];
  const order: BookingStatus[] = ['requested', 'accepted', 'visited', 'quoted', 'approved', 'in_progress', 'awaiting_confirmation', 'completed', 'paid'];
  const cur = order.indexOf(b.status);
  if (cur < 0) return null;
  return (
    <div className="flex items-center gap-1">
      {steps.map(([k, label], i) => { const done = cur >= order.indexOf(k as BookingStatus); return (
        <div key={k} className="flex flex-1 flex-col items-center gap-1">
          <div className={cx('h-1.5 w-full rounded-full', done ? 'bg-brand-500' : 'bg-line')} />
          <span className={cx('text-[10.5px] font-semibold', done ? 'text-brand-700 dark:text-brand-400' : 'text-muted')}>{label}</span>
        </div>); })}
    </div>
  );
}

export function AIIndicator({ ai, compact }: { ai: AIAssessment; compact?: boolean }) {
  const s = { green: ['bg-emerald-500', 'Within estimated fair range', 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'],
    yellow: ['bg-amber-400', 'Above estimated range', 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'],
    red: ['bg-red-500', 'Significantly above range', 'border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200'],
    unknown: ['bg-slate-400', 'No reliable reference data', 'border-line bg-sunken text-ink'] }[ai.level];
  return (
    <div className={cx('rounded-2xl border p-3', s[2])}>
      <div className="flex items-center gap-2 text-[13.5px] font-bold"><span className={cx('h-3 w-3 rounded-full', s[0])} /><Sparkles className="h-4 w-4" />Kaam AI: {s[1]}</div>
      {!compact && <>
        {ai.range && <div className="mt-1.5 grid grid-cols-2 gap-2 text-[13px]"><div>Quoted (labour + materials)<div className="font-bold">{pkr(ai.quoted)}</div></div><div>Estimated fair range<div className="font-bold">{pkr(ai.range[0])}–{pkr(ai.range[1])}</div></div></div>}
        <p className="mt-1.5 text-[13px]">{ai.message}</p>
        <p className="mt-1 text-[11.5px] opacity-70">AI prices are estimates, not guaranteed market prices. Workers may justify higher costs.</p>
      </>}
    </div>
  );
}

/* ============================ Booking detail ============================ */
export function BookingDetail({ id }: { id: string }) {
  const meId = useUI().userId!;
  const b = useDB((d) => d.bookings.find((x) => x.id === id));
  const customer = useDB((d) => d.users.find((u) => u.id === b?.customerId));
  const worker = useDB((d) => d.users.find((u) => u.id === b?.workerId));
  const wp = useDB((d) => d.workers.find((w) => w.userId === b?.workerId));
  const payment = useDB((d) => d.payments.find((p) => p.id === b?.paymentId));
  const review = useDB((d) => d.reviews.find((r) => r.bookingId === id));
  const running = !!b?.time.logs.some((l) => !l.end);
  const now = useNow(running);
  const { busy, run } = useAction();
  const [sheet, setSheet] = useState<null | 'quote' | 'pay' | 'review' | 'extra' | 'dispute' | 'decline' | 'report' | 'revise'>(null);
  if (!b) return <Page title="Booking"><Empty title="Booking not found" text="It may have been removed." /></Page>;
  const isC = meId === b.customerId, isW = meId === b.workerId;
  if (!isC && !isW) return <Page title="Booking"><Empty icon={<Lock className="h-6 w-6" />} title="You don't have access to this booking" /></Page>;
  const other = isC ? worker : customer;
  const c = bookingCharges(b);
  const ms = trackedMs(b, now);
  const addressVisible = isC || (b.addressConsent && !['requested', 'declined', 'cancelled'].includes(b.status));
  const canSim = api.counterpartyCanAct(b, meId);
  const cancelable = ['requested', 'accepted', 'visited', 'quoted', 'approved'].includes(b.status);
  const inspectionDue = isC && b.status === 'cancelled' && b.type === 'quote' && b.inspectionFee > 0 && !b.paymentId && b.timeline.some((t) => t.text.includes('visited'));

  const chat = () => { const tid = api.openThread(other!.id, b.id); push({ name: 'thread', id: tid }); };
  const cancel = async () => { if (await confirmDialog({ title: 'Cancel this booking?', body: b.type === 'quote' && b.status !== 'requested' && b.inspectionFee ? `The disclosed inspection charge (${pkr(b.inspectionFee)}) may still apply if the worker has visited.` : 'The other party will be notified.', confirm: 'Cancel booking', danger: true })) run('cancel', () => api.cancelBooking(b.id, isC ? 'Cancelled by customer' : 'Cancelled by worker'), 'Booking cancelled'); };

  return (
    <Page title={serviceById(b.service).name} sub={`${b.type === 'hourly' ? 'Hourly booking' : 'On-site quotation'} · #${b.id.slice(-6).toUpperCase()}`} actions={<Pill tone={STATUS[b.status].tone} className="me-2">{STATUS[b.status].label}</Pill>}>
      <div className="space-y-4 p-4 pb-10">
        {canSim && (
          <div className="flex items-center gap-3 rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-3 dark:bg-amber-500/10">
            <FlaskConical className="h-5 w-5 shrink-0 text-amber-600" />
            <div className="flex-1 text-[12.5px] text-amber-900 dark:text-amber-200"><b>Sandbox:</b> {other?.name.split(' ')[0]} is a demo account. Play their next step to continue the journey.</div>
            <Button size="sm" variant="navy" loading={busy === 'sim'} onClick={() => run('sim', () => api.simulateCounterparty(b.id))}>Simulate</Button>
          </div>
        )}

        {!['cancelled', 'declined'].includes(b.status) && <Stepper b={b} />}

        {other && (
          <Card className="flex items-center gap-3 p-3.5">
            <button onClick={() => isC && push({ name: 'worker', id: other.id })}><Avatar name={other.name} src={other.photo} size={48} /></button>
            <div className="min-w-0 flex-1"><div className="flex items-center gap-1 font-bold">{api.displayName(other)}{isC && wp?.verification === 'verified' && <VerifiedBadge />}</div><div className="text-[12.5px] text-muted">{isC ? `${wp?.experience} yrs · ★ ${wp?.ratingAvg || 'New'}` : `Customer · ${customer?.locality}`} · number private</div></div>
            <Button size="sm" variant="secondary" icon={<MessageCircle className="h-4 w-4" />} onClick={chat}>Chat</Button>
          </Card>
        )}

        {/* ---------- primary action panel ---------- */}
        <ActionPanel b={b} isC={isC} busy={busy} run={run} setSheet={setSheet} />

        {b.type === 'hourly' && (b.time.logs.length > 0 || ['accepted', 'in_progress'].includes(b.status)) && (
          <Card className="p-4">
            <div className="flex items-center justify-between"><div className="flex items-center gap-2 font-bold"><Clock className="h-5 w-5 text-brand-600" />Job timer</div>{running ? <Pill tone="green"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />Running</Pill> : b.time.logs.length ? <Pill>Stopped</Pill> : <Pill>Not started</Pill>}</div>
            <div className="mt-2 font-mono text-[34px] font-bold tabular-nums tracking-tight">{hms(ms)}</div>
            <div className="text-[13px] text-muted">Billed: {billedHours({ ...b, time: { logs: b.time.logs.map((l) => ({ ...l, end: l.end ?? now })) } }) || 0} h × {pkr(b.hourlyRate)} (15-min steps, 1 h minimum) · estimate was {b.estHours} h</div>
            {b.time.logs.length > 0 && <div className="mt-3 space-y-1 border-t border-line pt-2 text-[12.5px] text-muted">{b.time.logs.map((l, i) => <div key={i} className="flex justify-between"><span>Session {i + 1}: {new Date(l.start).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })} – {l.end ? new Date(l.end).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' }) : 'now'}</span><span className="tabular-nums">{hms((l.end ?? now) - l.start)}</span></div>)}</div>}
            {isW && ['accepted', 'in_progress'].includes(b.status) && (
              <div className="mt-3 flex gap-2">
                {running ? <Button variant="outline" block icon={<Pause className="h-4 w-4" />} loading={busy === 'pause'} onClick={() => run('pause', () => api.pauseTimer(b.id))}>Pause</Button>
                  : <Button block icon={<Play className="h-4 w-4" />} loading={busy === 'start'} onClick={() => run('start', () => api.startTimer(b.id), 'Timer started')}>{b.time.logs.length ? 'Resume' : 'Start job timer'}</Button>}
              </div>
            )}
            {b.time.logs.length > 0 && !b.time.disputed && b.status !== 'paid' && <button onClick={() => setSheet('dispute')} className="mt-3 text-[13px] font-semibold text-red-600">Dispute recorded time</button>}
            {b.time.disputed && <p className="mt-3 flex items-center gap-1.5 text-[13px] font-semibold text-amber-600"><AlertTriangle className="h-4 w-4" />Time entry under review by support</p>}
          </Card>
        )}

        {b.quotation && <QuotationCard b={b} isC={isC} onReport={() => setSheet('report')} />}

        {b.extras.length > 0 && (
          <Card className="p-4">
            <div className="mb-2 font-bold">Additional charges</div>
            {b.extras.map((e) => (
              <div key={e.id} className="flex items-center gap-2 border-t border-line py-2 first:border-0">
                <div className="flex-1 text-[14px]">{e.label}<div className="text-[12px] text-muted">{e.status === 'pending' ? 'Needs customer approval. Not charged yet.' : e.status}</div></div>
                <span className="font-semibold tabular-nums">{pkr(e.amount)}</span>
                {isC && e.status === 'pending' && <><Button size="sm" variant="outline" onClick={() => run('x' + e.id, () => api.decideExtraCharge(b.id, e.id, false), 'Charge rejected')}>Reject</Button><Button size="sm" onClick={() => run('x' + e.id, () => api.decideExtraCharge(b.id, e.id, true), 'Charge approved')}>Approve</Button></>}
              </div>
            ))}
          </Card>
        )}

        <Card className="p-4">
          <div className="mb-2 font-bold">Job details</div>
          <p className="whitespace-pre-wrap text-[14.5px]" dir="auto">{b.description}</p>
          {b.photos.length > 0 && <div className="mt-2 flex gap-2">{b.photos.map((p, i) => <img key={i} src={p} alt="Job" className="h-20 w-20 rounded-xl object-cover" />)}</div>}
          <div className="mt-3 space-y-2 text-[13.5px]">
            <div className="flex items-start gap-2"><CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted" />{fmtDate(b.scheduledFor)}</div>
            <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" />{addressVisible ? (b.address || 'No address provided') : <span className="text-muted">{customer?.locality}, address hidden until you accept{!b.addressConsent && ' (customer will share it in chat)'}</span>}</div>
            {isC && <div className="flex items-start gap-2 text-[12.5px] text-muted"><Lock className="mt-0.5 h-4 w-4 shrink-0" />{b.addressConsent ? 'Address is shared with the worker only after acceptance.' : 'You chose not to share your address automatically.'}</div>}
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-1 font-bold">{b.status === 'paid' ? 'Final charges' : 'Current charges'}</div>
          {b.type === 'hourly' && <Row label={`Labour (${billedHours(b) || b.estHours} h${billedHours(b) ? '' : ', est.'})`} value={pkr(c.labour)} />}
          {b.type === 'quote' && c.labour > 0 && <Row label="Labour" value={pkr(c.labour)} />}
          {(b.type === 'hourly' || c.materials > 0) && <Row label="Materials" value={pkr(c.materials)} />}
          {b.type === 'quote' && <Row label="Inspection charge" value={pkr(c.inspection)} />}
          <Row label={isW ? 'Customer pays (job total)' : 'Total you pay'} value={pkr(c.total)} strong />
          {isW ? (<>
            <Row label={`Platform commission (${b.commissionPct}%)`} value={'− ' + pkr(c.commission)} muted />
            <Row label={`You receive (${100 - b.commissionPct}%)`} value={pkr(c.workerEarnings)} strong />
            {b.paymentMethod === 'cash' && <p className="mt-1 text-[12px] text-muted">Cash job: you collect the full amount and settle the {b.commissionPct}% commission from Earnings.</p>}
          </>) : <p className="mt-1 text-[12px] text-muted">No platform fee is added to your bill.</p>}
          {payment && <Button variant="outline" block className="mt-3" icon={<ReceiptIcon className="h-4 w-4" />} onClick={() => push({ name: 'receipt', paymentId: payment.id })}>View receipt</Button>}
        </Card>

        {review && <Card className="p-4"><div className="flex items-center justify-between"><div className="font-bold">Review</div><Stars value={review.stars} /></div><p className="mt-1 text-[14px]" dir="auto">{review.text}</p>{review.reply && <p className="mt-2 rounded-xl bg-sunken p-2 text-[13px]"><b>Worker reply:</b> {review.reply}</p>}</Card>}

        <Card className="p-4">
          <div className="mb-2 font-bold">Timeline</div>
          <ol className="space-y-2 border-s-2 border-line ps-4">{[...b.timeline].reverse().map((t, i) => <li key={i} className="relative text-[13.5px]"><span className="absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500" />{t.text}<div className="text-[11.5px] text-muted">{fmtDate(t.at)}</div></li>)}</ol>
        </Card>

        <div className="grid grid-cols-2 gap-2">
          {cancelable && <Button variant="outline" icon={<Ban className="h-4 w-4" />} loading={busy === 'cancel'} onClick={cancel}>Cancel booking</Button>}
          {['in_progress', 'awaiting_confirmation', 'completed', 'paid'].includes(b.status) && <Button variant="outline" icon={<AlertTriangle className="h-4 w-4" />} onClick={() => setSheet('dispute')}>Report a problem</Button>}
          <Button variant="ghost" icon={<Flag className="h-4 w-4" />} onClick={() => setSheet('report')}>Report {isC ? 'worker' : 'customer'}</Button>
        </div>
        {inspectionDue && <Button block variant="secondary" onClick={() => run('insp', () => api.payInspectionOnly(b.id), 'Inspection charge paid (simulated)')}>Pay inspection charge {pkr(b.inspectionFee)}</Button>}
      </div>

      <QuoteBuilder open={sheet === 'quote'} onClose={() => setSheet(null)} b={b} />
      <PaySheet open={sheet === 'pay'} onClose={() => setSheet(null)} b={b} />
      <ReviewSheet open={sheet === 'review'} onClose={() => setSheet(null)} b={b} />
      <ExtraSheet open={sheet === 'extra'} onClose={() => setSheet(null)} b={b} />
      <DisputeSheet open={sheet === 'dispute'} onClose={() => setSheet(null)} b={b} />
      <DeclineSheet open={sheet === 'decline'} onClose={() => setSheet(null)} b={b} />
      <ReviseSheet open={sheet === 'revise'} onClose={() => setSheet(null)} b={b} />
      <ReportSheet open={sheet === 'report'} onClose={() => setSheet(null)} targetId={other?.id ?? ''} bookingId={b.id} isQuote={!!b.quotation && isC} />
    </Page>
  );
}

function ActionPanel({ b, isC, busy, run, setSheet }: { b: Booking; isC: boolean; busy: string | null; run: ReturnType<typeof useAction>['run']; setSheet: (s: 'quote' | 'pay' | 'review' | 'extra' | 'dispute' | 'decline' | 'revise') => void }) {
  const box = (title: string, text: string, actions: React.ReactNode, tone: 'brand' | 'amber' = 'brand') => (
    <div className={cx('rounded-2xl p-4', tone === 'brand' ? 'bg-navy-950 text-white' : 'bg-amber-50 text-amber-950 dark:bg-amber-500/10 dark:text-amber-100')}>
      <div className="font-bold">{title}</div><p className={cx('mt-0.5 text-[13px]', tone === 'brand' ? 'text-white/70' : 'opacity-80')}>{text}</p>
      <div className="mt-3 flex gap-2">{actions}</div>
    </div>
  );
  const c = bookingCharges(b);
  if (isC) {
    switch (b.status) {
      case 'requested': return box('Waiting for the worker', 'You’ll be notified when they accept. You can cancel for free until then.', null);
      case 'accepted': return box(b.type === 'quote' ? 'Inspection confirmed' : 'Booking confirmed', b.type === 'quote' ? 'The worker will visit, inspect and send an itemised quotation for your approval.' : 'The worker will start the job timer when work begins. You can watch it here.', null);
      case 'visited': return box('Inspection done', 'Waiting for the worker’s quotation.', null);
      case 'quoted': return box('Review the quotation', 'Work starts only after you approve. Check Kaam AI’s assessment below.', <>
        <Button size="sm" variant="outline" className="!border-white/20 !bg-white/10 !text-white" onClick={() => setSheet('revise')}>Ask for revision</Button>
        <Button size="sm" variant="danger" loading={busy === 'rej'} onClick={async () => { if (await confirmDialog({ title: 'Reject quotation?', body: `This ends the booking. Only the disclosed inspection charge (${pkr(b.inspectionFee)}) applies.`, confirm: 'Reject', danger: true })) run('rej', () => api.decideQuotation(b.id, 'reject'), 'Quotation rejected'); }}>Reject</Button>
        <Button size="sm" loading={busy === 'acc'} onClick={async () => { if (await confirmDialog({ title: 'Approve quotation?', body: <>You agree to pay <b className="text-ink">{pkr(b.quotation!.labour + b.quotation!.materials + b.quotation!.inspection)}</b> after completion, with no platform fee added. Any additional charges will need your approval.</>, confirm: 'Approve & start' })) run('acc', () => api.decideQuotation(b.id, 'accept'), 'Quotation approved'); }}>Approve</Button>
      </>);
      case 'approved': return box('Quotation approved', 'The worker can now begin work.', null);
      case 'in_progress': return box('Work in progress', b.type === 'hourly' ? 'Time is being recorded. You’ll confirm once the job is done.' : 'You’ll confirm once the job is done.', null);
      case 'awaiting_confirmation': return box('Is the job done?', 'Check the work, then confirm completion. If something is wrong, report a problem instead.', <>
        <Button size="sm" variant="outline" className="!border-white/20 !bg-white/10 !text-white" onClick={() => setSheet('dispute')}>Not done</Button>
        <Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} loading={busy === 'conf'} onClick={() => run('conf', () => { api.confirmCompletion(b.id); setTimeout(() => setSheet('pay'), 200); }, 'Completion confirmed')}>Confirm completion</Button>
      </>);
      case 'completed': return box(`Payment due: ${pkr(c.total)}`, 'Pay the worker using your preferred method.', <Button size="sm" icon={<CreditCard className="h-4 w-4" />} onClick={() => setSheet('pay')}>Pay now</Button>);
      case 'paid': return b.reviewed ? null : box('How did it go?', 'Your review helps other customers and rewards good workers.', <Button size="sm" icon={<Star className="h-4 w-4" />} onClick={() => setSheet('review')}>Rate &amp; review</Button>);
      case 'declined': return box('Worker declined', b.cancelReason ?? 'Try another verified worker nearby.', <Button size="sm" onClick={() => push({ name: 'search', service: b.service })}>Find another worker</Button>, 'amber');
      default: return null;
    }
  }
  switch (b.status) {
    case 'requested': return box(b.type === 'quote' ? 'New inspection request' : 'New booking request', `${b.type === 'hourly' ? `Est. ${b.estHours} h at your rate of ${pkr(b.hourlyRate)}/hr.` : `Your inspection charge of ${pkr(b.inspectionFee)} was disclosed to the customer.`} ${b.type === 'hourly' ? `Estimated job value ${pkr(bookingCharges(b).total)}: after the ${b.commissionPct}% KaamDastak commission (${pkr(bookingCharges(b).commission)}) you receive about ${pkr(bookingCharges(b).workerEarnings)}.` : `A ${b.commissionPct}% commission is deducted from the final payment (you keep ${100 - b.commissionPct}%).`}`, <>
      <Button size="sm" variant="outline" className="!border-white/20 !bg-white/10 !text-white" onClick={() => setSheet('decline')}>Decline</Button>
      <Button size="sm" loading={busy === 'acc'} onClick={() => run('acc', () => api.respondToRequest(b.id, true), 'Request accepted')}>Accept</Button></>);
    case 'accepted': return b.type === 'quote'
      ? box('Visit the customer', 'After inspecting, record the visit and prepare an itemised quotation.', <Button size="sm" icon={<Home className="h-4 w-4" />} loading={busy === 'vis'} onClick={() => run('vis', () => api.markVisited(b.id), 'Visit recorded')}>I’ve inspected the job</Button>)
      : box('Ready to start?', 'Start the job timer when you begin working. The customer can see it.', null);
    case 'visited': return box(b.quotation?.status === 'revision_requested' ? 'Revision requested' : 'Create quotation', 'List labour and materials separately. Kaam AI will check it against the estimated fair range.', <Button size="sm" icon={<FileText className="h-4 w-4" />} onClick={() => setSheet('quote')}>{b.quotation ? 'Revise quotation' : 'Create quotation'}</Button>);
    case 'quoted': return box('Quotation sent', 'Waiting for the customer to approve.', null);
    case 'approved': return box('Quotation approved', 'You can start work now.', <Button size="sm" icon={<Play className="h-4 w-4" />} loading={busy === 'sw'} onClick={() => run('sw', () => api.startQuotedWork(b.id), 'Work started')}>Start work</Button>);
    case 'in_progress': return box('Job in progress', 'Need more materials? Propose an extra charge; the customer must approve it first.', <>
      <Button size="sm" variant="outline" className="!border-white/20 !bg-white/10 !text-white" icon={<Plus className="h-4 w-4" />} onClick={() => setSheet('extra')}>Extra charge</Button>
      <Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} loading={busy === 'done'} onClick={async () => { if (await confirmDialog({ title: 'Mark job complete?', body: 'The timer stops and the customer is asked to confirm.' })) run('done', () => api.markComplete(b.id), 'Marked complete'); }}>Mark complete</Button></>);
    case 'awaiting_confirmation': return box('Waiting for customer confirmation', 'Payment is requested once the customer confirms.', null);
    case 'completed': return box('Customer confirmed', `Waiting for payment of ${pkr(c.total)}.`, null);
    case 'paid': return box('Paid', `You earned ${pkr(c.workerEarnings)} for this job.`, null);
    default: return null;
  }
}

function QuotationCard({ b, isC, onReport }: { b: Booking; isC: boolean; onReport: () => void }) {
  const q = b.quotation!;
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between"><div className="flex items-center gap-2 font-bold"><FileText className="h-5 w-5 text-brand-600" />Quotation{b.quoteHistory.length > 0 && <Pill>v{b.quoteHistory.length + 1}</Pill>}</div><Pill tone={q.status === 'accepted' ? 'green' : q.status === 'pending' ? 'yellow' : q.status === 'rejected' ? 'red' : 'blue'}>{q.status.replace('_', ' ')}</Pill></div>
      {q.lines.map((l, i) => <Row key={i} label={<span>{l.label} <span className="text-[11.5px] text-muted">({l.kind})</span></span>} value={pkr(l.amount)} />)}
      <div className="mt-1 border-t border-line pt-1">
        <Row label="Labour" value={pkr(q.labour)} muted /><Row label="Materials" value={pkr(q.materials)} muted /><Row label="Inspection charge" value={pkr(q.inspection)} muted />
        <Row label="Total (customer pays)" value={pkr(q.labour + q.materials + q.inspection)} strong />
        {!isC && <Row label={`After ${b.commissionPct}% commission you receive`} value={pkr(commissionBreakdown(q.labour + q.materials + q.inspection, b.commissionPct).workerEarnings)} muted />}
      </div>
      {q.note && <p className="mt-2 text-[13.5px]" dir="auto"><b>Worker note:</b> {q.note}</p>}
      {q.justification && <p className="mt-1 rounded-xl bg-sunken p-2 text-[13px]" dir="auto"><b>Why this price:</b> {q.justification}</p>}
      {q.ai && <div className="mt-3"><AIIndicator ai={q.ai} /></div>}
      {isC && q.status === 'pending' && <button onClick={onReport} className="mt-2 text-[12.5px] font-semibold text-muted underline">Report this quotation</button>}
    </Card>
  );
}

/* ---------------- Sheets ---------------- */
function QuoteBuilder({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const db = useDB((d) => d);
  const [lines, setLines] = useState<QuoteLine[]>(b.quotation?.lines ?? [{ label: 'Labour', amount: 0, kind: 'labour' }, { label: '', amount: 0, kind: 'material' }]);
  const [note, setNote] = useState(b.quotation?.note ?? '');
  const [just, setJust] = useState(b.quotation?.justification ?? '');
  const { busy, run } = useAction();
  const labour = lines.filter((l) => l.kind === 'labour').reduce((s, l) => s + (l.amount || 0), 0);
  const materials = lines.filter((l) => l.kind === 'material').reduce((s, l) => s + (l.amount || 0), 0);
  const est = useMemo(() => estimate(db, { text: b.description, city: db.users.find((u) => u.id === b.customerId)?.city ?? 'lahore', service: b.service, experience: db.workers.find((w) => w.userId === b.workerId)?.experience }), [db, b]);
  const ai = labour + materials > 0 ? assessQuote(est, labour + materials) : null;
  const upd = (i: number, p: Partial<QuoteLine>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <Sheet open={open} onClose={onClose} title="Itemised quotation" wide footer={<Button block loading={busy === 'send'} onClick={() => run('send', async () => { await api.submitQuotation(b.id, { lines, note, justification: just || undefined }); onClose(); }, 'Quotation sent')}>Send quotation · {pkr(labour + materials + b.inspectionFee)}</Button>}>
      <div className="space-y-3">
        <p className="rounded-xl bg-sunken p-3 text-[13px]" dir="auto"><b>Job:</b> {b.description}</p>
        {lines.map((l, i) => (
          <div key={i} className="flex gap-2">
            <select value={l.kind} onChange={(e) => upd(i, { kind: e.target.value as QuoteLine['kind'] })} className="field !w-[112px] !px-2"><option value="labour">Labour</option><option value="material">Material</option></select>
            <input className="field flex-1" placeholder={l.kind === 'labour' ? 'e.g. Pipe replacement' : 'e.g. PPRC pipe 2 ft'} value={l.label} onChange={(e) => upd(i, { label: e.target.value })} />
            <input type="number" min={0} step={50} className="field !w-[100px]" value={l.amount || ''} placeholder="Rs." onChange={(e) => upd(i, { amount: Math.max(0, +e.target.value) })} />
            <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="grid w-9 place-items-center text-muted hover:text-red-600" aria-label="Remove line"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <Button variant="ghost" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setLines([...lines, { label: '', amount: 0, kind: 'material' }])}>Add line</Button>
        <Card className="p-3"><Row label="Labour" value={pkr(labour)} /><Row label="Materials" value={pkr(materials)} /><Row label="Inspection charge (already disclosed)" value={pkr(b.inspectionFee)} /><Row label="Customer pays (no platform fee added)" value={pkr(labour + materials + b.inspectionFee)} /><Row label={`KaamDastak commission (${b.commissionPct}%)`} value={'− ' + pkr(commissionBreakdown(labour + materials + b.inspectionFee, b.commissionPct).commission)} muted /><Row label={`You receive (${100 - b.commissionPct}%)`} value={pkr(commissionBreakdown(labour + materials + b.inspectionFee, b.commissionPct).workerEarnings)} strong /></Card>
        {ai && <AIIndicator ai={ai} />}
        <label className="block"><span className="label">Note to customer</span><textarea className="field min-h-[60px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you found and what you will do" /></label>
        {ai && (ai.level === 'yellow' || ai.level === 'red') && <label className="block"><span className="label">Justify the higher price (recommended)</span><textarea className="field min-h-[60px]" value={just} onChange={(e) => setJust(e.target.value)} placeholder="e.g. Premium brand fittings, hidden damage behind the tiles, urgent night visit" /></label>}
      </div>
    </Sheet>
  );
}

function PaySheet({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const cashOn = useDB((d) => d.settings.features.cashPayments);
  const [m, setM] = useState<PaymentMethod>(b.paymentMethod);
  const [acct, setAcct] = useState('');
  const { busy, run } = useAction();
  const c = bookingCharges(b);
  const info = PAYMENT_METHODS.find((p) => p.id === m)!;
  const pay = () => run('pay', async () => {
    if ((m === 'jazzcash' || m === 'easypaisa') && !api.normalizePhone(acct)) throw new Error(`Enter your ${info.name} mobile account number.`);
    if (m === 'card' && acct.replace(/\s/g, '') !== '4242424242424242') throw new Error('Use the sandbox test card 4242 4242 4242 4242.');
    const pid = await api.payBooking(b.id, m); onClose(); toast('Payment successful (simulated)'); replace({ name: 'booking', id: b.id }); push({ name: 'receipt', paymentId: pid });
  });
  return (
    <Sheet open={open} onClose={onClose} title="Pay for this job" footer={<Button block size="lg" loading={busy === 'pay'} onClick={pay}>{m === 'cash' ? `Confirm cash payment · ${pkr(c.total)}` : `Pay ${pkr(c.total)}`}</Button>}>
      <div className="space-y-4">
        <Card className="p-3"><Row label="Labour" value={pkr(c.labour)} />{c.materials > 0 && <Row label="Materials" value={pkr(c.materials)} />}{c.inspection > 0 && <Row label="Inspection" value={pkr(c.inspection)} />}<Row label="Platform fee" value="Rs. 0" muted /><Row label="Final agreed price you pay" value={pkr(c.total)} strong /></Card>
        <div className="grid grid-cols-2 gap-2">{PAYMENT_METHODS.filter((p) => p.id !== 'cash' || cashOn).map((p) => <button key={p.id} onClick={() => { setM(p.id); setAcct(''); }} className={cx('rounded-xl border p-2.5 text-left', m === p.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-line')}><div className="text-[13.5px] font-semibold">{p.name}</div><div className="text-[11.5px] text-muted">{p.hint}</div></button>)}</div>
        {(m === 'jazzcash' || m === 'easypaisa') && <label className="block"><span className="label">{info.name} account (mobile number)</span><input className="field" inputMode="tel" value={acct} onChange={(e) => setAcct(e.target.value)} placeholder="03XX XXXXXXX" /><span className="mt-1 block text-[12px] text-muted">In production you approve this in the {info.name} app with your MPIN.</span></label>}
        {m === 'card' && <label className="block"><span className="label">Card number</span><input className="field font-mono" inputMode="numeric" value={acct} onChange={(e) => setAcct(e.target.value)} placeholder="4242 4242 4242 4242" /><span className="mt-1 block text-[12px] text-muted">Sandbox test card only. Real cards are handled by a PCI-DSS-compliant gateway and never touch our servers.</span></label>}
        {(m === 'raast' || m === 'bank') && <p className="rounded-xl bg-sunken p-3 text-[13px]">You’ll get a {m === 'raast' ? 'Raast ID / QR' : 'collection IBAN'} with reference <b>KC-{b.id.slice(-6).toUpperCase()}</b>. Payment is confirmed automatically when it is received.</p>}
        {m === 'cash' && <p className="rounded-xl bg-sunken p-3 text-[13px]">Pay the worker {pkr(c.total)} in cash. That’s all you pay; KaamDastak’s commission is settled by the worker separately.</p>}
        <div className="flex items-center gap-2 text-[12px] text-muted"><SimTag /> No money moves in this prototype. {info.needsCredentials && info.needsCredentials !== '—' ? <>Production needs: {info.needsCredentials}.</> : 'Record it here so the commission is tracked.'}</div>
      </div>
    </Sheet>
  );
}

function ReviewSheet({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const [stars, setStars] = useState(0);
  const [a, setA] = useState<ReviewAspects>({ quality: 0, behaviour: 0, punctuality: 0, pricing: 0, communication: 0 });
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  const labels: [keyof ReviewAspects, string][] = [['quality', 'Quality of work'], ['behaviour', 'Professional behaviour'], ['punctuality', 'Punctuality'], ['pricing', 'Pricing transparency'], ['communication', 'Communication']];
  return (
    <Sheet open={open} onClose={onClose} title="Rate your worker" footer={<Button block loading={busy === 'rv'} disabled={!stars} onClick={() => run('rv', () => { const fill = Object.fromEntries(labels.map(([k]) => [k, a[k] || stars])) as unknown as ReviewAspects; api.submitReview(b.id, stars, fill, text); onClose(); }, 'Thanks for your review!')}>Submit review</Button>}>
      <div className="space-y-4">
        <div className="text-center"><div className="text-[13px] text-muted">Overall</div><Stars value={stars} size={34} onChange={setStars} /></div>
        {labels.map(([k, l]) => <div key={k} className="flex items-center justify-between"><span className="text-[14px]">{l}</span><Stars value={a[k]} size={20} onChange={(n) => setA({ ...a, [k]: n })} /></div>)}
        <textarea className="field min-h-[80px]" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder="Share details about your experience (optional)" />
        <p className="text-[12px] text-muted">Only customers with completed bookings can review. Reviews are public and show your first name only.</p>
      </div>
    </Sheet>
  );
}

function ExtraSheet({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const [label, setLabel] = useState(''); const [amount, setAmount] = useState(0); const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title="Propose an additional charge" footer={<Button block loading={busy === 'ex'} onClick={() => run('ex', () => { api.addExtraCharge(b.id, label, amount); onClose(); setLabel(''); setAmount(0); }, 'Sent for customer approval')}>Send for approval</Button>}>
      <div className="space-y-3"><input className="field" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. New capacitor" /><input type="number" min={0} step={50} className="field" value={amount || ''} onChange={(e) => setAmount(+e.target.value)} placeholder="Amount (Rs.)" /><p className="text-[12.5px] text-muted">It isn’t added to the bill unless the customer approves it.</p></div>
    </Sheet>
  );
}
function DisputeSheet({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const [kind, setKind] = useState<'time' | 'payment' | 'quality' | 'charge'>(b.type === 'hourly' ? 'time' : 'quality'); const [detail, setDetail] = useState(''); const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title="Report a problem" footer={<Button variant="danger" block loading={busy === 'dp'} onClick={() => run('dp', () => { api.raiseDispute(b.id, kind, detail); onClose(); }, 'Dispute submitted. Support will contact you.')}>Submit dispute</Button>}>
      <div className="space-y-3">
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>{b.type === 'hourly' && <option value="time">Recorded time is wrong</option>}<option value="quality">Work quality / not completed</option><option value="charge">Unexpected charge</option><option value="payment">Payment problem</option></select>
        <textarea className="field min-h-[100px]" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="What happened? Include times and amounts if relevant." />
      </div>
    </Sheet>
  );
}
function DeclineSheet({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const [reason, setReason] = useState('Not available at that time'); const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title="Decline request" footer={<Button variant="danger" block loading={busy === 'dc'} onClick={() => run('dc', () => { api.respondToRequest(b.id, false, reason); onClose(); }, 'Request declined')}>Decline</Button>}>
      <div className="space-y-2">{['Not available at that time', 'Outside my service area', 'Not my type of work', 'Fully booked'].map((r) => <label key={r} className="flex items-center gap-3 rounded-xl border border-line p-3"><input type="radio" checked={reason === r} onChange={() => setReason(r)} className="accent-emerald-600" />{r}</label>)}</div>
    </Sheet>
  );
}
function ReviseSheet({ open, onClose, b }: { open: boolean; onClose: () => void; b: Booking }) {
  const [note, setNote] = useState(''); const { busy, run } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title="Request a revised quotation" footer={<Button block loading={busy === 'rv'} onClick={() => run('rv', () => { api.decideQuotation(b.id, 'revision', note); onClose(); }, 'Revision requested')}>Send request</Button>}>
      <textarea className="field min-h-[100px]" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please itemise the materials, or quote with a local brand." />
    </Sheet>
  );
}
export function ReportSheet({ open, onClose, targetId, bookingId, isQuote }: { open: boolean; onClose: () => void; targetId: string; bookingId?: string; isQuote?: boolean }) {
  const [reason, setReason] = useState(''); const [detail, setDetail] = useState(''); const [block, setBlock] = useState(false); const { busy, run } = useAction();
  const reasons = isQuote ? ['Quotation seems too high', 'Hidden or unclear charges', 'Abusive or threatening behaviour', 'Fraud or scam', 'Other'] : ['Abusive or threatening behaviour', 'No-show / unreliable', 'Fraud or scam', 'Asked to pay outside the app', 'Inappropriate content', 'Other'];
  return (
    <Sheet open={open} onClose={onClose} title="Report" footer={<Button variant="danger" block loading={busy === 'rp'} onClick={() => run('rp', () => { api.report(targetId, isQuote && reason.includes('uotation') ? 'quotation' : 'user', reason, detail, bookingId); if (block) api.setBlocked(targetId, true); onClose(); }, 'Report sent to KaamDastak support')}>Submit report</Button>}>
      <div className="space-y-2">
        {reasons.map((r) => <label key={r} className="flex items-center gap-3 rounded-xl border border-line p-3 text-[14px]"><input type="radio" checked={reason === r} onChange={() => setReason(r)} className="accent-emerald-600" />{r}</label>)}
        <textarea className="field min-h-[80px]" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Details (optional)" />
        <label className="flex items-center gap-3 text-[14px]"><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} className="h-4 w-4 accent-red-600" />Also block this user</label>
        <p className="text-[12px] text-muted">In an emergency, call Police 15 or Rescue 1122.</p>
      </div>
    </Sheet>
  );
}

/* ============================ Receipt ============================ */
export function ReceiptScreen({ paymentId }: { paymentId: string }) {
  const p = useDB((d) => d.payments.find((x) => x.id === paymentId));
  const b = useDB((d) => d.bookings.find((x) => x.id === p?.bookingId));
  const w = useDB((d) => d.users.find((u) => u.id === b?.workerId));
  const c = useDB((d) => d.users.find((u) => u.id === b?.customerId));
  const wp = useDB((d) => d.workers.find((x) => x.userId === b?.workerId));
  const commissionStatus = useDB((d) => (p ? commissionStatuses(d).get(p.id) : undefined));
  if (!p || !b) return <Page title="Receipt"><Empty title="Receipt not found" /></Page>;
  return (
    <Page title="Receipt" actions={<div className="flex"><Button size="sm" variant="ghost" onClick={async () => { const txt = `KaamDastak receipt ${p.reference}\n${fmtDate(p.at)}\nWorker: ${w?.name ?? '-'}\nService: ${serviceById(b.service).name}\nLabour: ${pkr(p.labour)}\nMaterials: ${pkr(p.materials)}${p.inspection ? `\nInspection: ${pkr(p.inspection)}` : ''}\nTotal paid by customer: ${pkr(p.total)}\nPlatform commission (${p.commissionPct}%, paid by worker): ${pkr(p.commission)}\nWorker receives: ${pkr(p.workerEarnings)}\n(Simulated transaction)`; try { await navigator.clipboard.writeText(txt); toast('Receipt copied'); } catch { toast('Copy is not available here', 'err'); } }}>Copy</Button><Button size="sm" variant="ghost" icon={<Printer className="h-4 w-4" />} onClick={() => { try { window.print(); } catch { toast('Printing is not available here. Use Copy instead.', 'err'); } }}>Print</Button></div>}>
      <div className="p-4">
        <Card id="print-area" className="overflow-hidden">
          <div className="bg-navy-950 p-5 text-white">
            <div className="flex items-center justify-between"><div className="text-[17px] font-extrabold">KaamDastak Pakistan</div><SimTag className="!text-amber-200 !bg-transparent">Sandbox receipt</SimTag></div>
            <div className="mt-3 text-[12.5px] text-white/60">Total paid</div><div className="text-[30px] font-extrabold">{pkr(p.total)}</div>
            <div className="text-[12.5px] text-white/60">{p.status === 'refunded' ? 'Refunded' : 'Payment successful'} · {PAYMENT_METHODS.find((m) => m.id === p.method)?.name}</div>
          </div>
          <div className="space-y-4 p-5 text-[14px]">
            <div><div className="label !mb-0.5">Transaction reference</div><div className="font-mono font-bold">{p.reference}</div></div>
            <div className="grid grid-cols-2 gap-3"><div><div className="label !mb-0.5">Date &amp; time</div>{fmtDate(p.at)}</div><div><div className="label !mb-0.5">Booking</div>#{b.id.slice(-6).toUpperCase()}</div></div>
            <div className="grid grid-cols-2 gap-3"><div><div className="label !mb-0.5">Worker</div><span className="flex items-center gap-1">{w?.name ?? '—'}{wp?.verification === 'verified' && <VerifiedBadge />}</span><span className="text-[12.5px] text-muted">ID: KC-W-{b.workerId.slice(-5).toUpperCase()}</span></div><div><div className="label !mb-0.5">Customer</div>{c?.name ?? '—'}</div></div>
            <div><div className="label !mb-0.5">Service</div>{serviceById(b.service).name} · {b.type === 'hourly' ? `Hourly (${billedHours(b) || b.estHours} h @ ${pkr(b.hourlyRate)})` : 'Fixed quotation'}<div className="text-[12.5px] text-muted" dir="auto">{b.description}</div></div>
            <div className="border-t border-dashed border-line pt-2">
              <Row label="Labour charges" value={pkr(p.labour)} /><Row label="Material charges" value={pkr(p.materials)} />{p.inspection > 0 && <Row label="Inspection charge" value={pkr(p.inspection)} />}
              <Row label="Total payment (customer)" value={pkr(p.total)} strong />
              <Row label={`Platform commission (${p.commissionPct}%, deducted from worker)`} value={pkr(p.commission)} muted />
              <Row label={`Worker receives (${100 - p.commissionPct}%)`} value={pkr(p.workerEarnings)} muted />
              <Row label="Commission status" value={{ deducted: 'Deducted automatically', outstanding: 'Owed by worker (cash job)', settled: 'Settled by worker', reversed: 'Reversed (refunded)' }[commissionStatus ?? p.commissionStatus]} muted />
            </div>
            <p className="text-[11.5px] text-muted">This is a simulated transaction for demonstration. No funds were transferred.</p>
          </div>
        </Card>
      </div>
    </Page>
  );
}
