import { useEffect, useMemo, useState } from 'react';
import { Search, SlidersHorizontal, Map as MapIcon, List, Sparkles, ChevronRight, CalendarClock, Clock, FileText, Info, ImagePlus, X } from 'lucide-react';
import type { ServiceId, PaymentMethod, AIEstimate } from '../../lib/types';
import { SERVICES, serviceById, localityCoords, cityById, PAYMENT_METHODS, APP } from '../../lib/constants';
import { useDB, useUI } from '../../lib/store';
import { useT } from '../../lib/i18n';
import { push, replace } from '../../lib/router';
import { pkr, estimate } from '../../lib/pricing';
import * as api from '../../services/api';
import { Avatar, Button, Card, Empty, Pill, Row, Segmented, SectionTitle, ServiceIcon, Sheet, SimTag, Skeleton, Toggle, VerifiedBadge, confirmDialog, cx, readImage, toastError, useAction, toast } from '../../components/ui';
import { HeaderIcons, Page, Announcement } from '../../components/layout';
import { LocationButton } from '../../components/LocationPicker';
import { WorkerCard } from '../../components/WorkerCard';
import { MapView } from '../../components/MapView';
import { BookingListItem } from '../shared/BookingScreens';

const DEFAULT_FILTERS: api.SearchFilters = { q: '', maxKm: 15, maxRate: 5000, minRating: 0, minExp: 0, availableOnly: false, verifiedOnly: true, sort: 'relevance' };

/* ============================ Work (home) ============================ */
export function CustomerHome() {
  const t = useT(); const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId)!);
  const loc = ui.location ?? { city: me.city, locality: me.locality };
  const enabled = useDB((d) => d.categories.filter((c) => c.enabled).map((c) => c.id));
  const aiOn = useDB((d) => d.settings.features.kaamAI);
  const db = useDB((d) => d);
  const nearby = useMemo(() => api.searchWorkers(db, loc, { ...DEFAULT_FILTERS, sort: 'nearest', availableOnly: true, maxKm: 20 }, me.id).slice(0, 8), [db, loc.city, loc.locality]);
  const top = useMemo(() => api.searchWorkers(db, loc, { ...DEFAULT_FILTERS, sort: 'highest', maxKm: 30 }, me.id).filter((r) => r.w.ratingCount >= 3).slice(0, 3), [db, loc.city, loc.locality]);
  const active = db.bookings.filter((b) => b.customerId === me.id && !['paid', 'cancelled', 'declined'].includes(b.status)).sort((a, b) => b.updatedAt - a.updatedAt);
  const [q, setQ] = useState('');
  const go = () => push({ name: 'search', q });

  return (
    <div className="pb-28">
      <div className="relative overflow-hidden bg-navy-950 px-4 pb-16 pt-[max(12px,env(safe-area-inset-top))] text-white">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="relative flex items-center justify-between gap-2"><LocationButton /><HeaderIcons light /></div>
        <h1 className="relative mt-5 text-[24px] font-extrabold leading-tight tracking-tight">Assalam o Alaikum, {me.name.split(' ')[0]} 👋<br /><span className="text-white/60 text-[17px] font-semibold">What needs fixing today?</span></h1>
      </div>
      <div className="relative -mt-10 px-4">
        <form onSubmit={(e) => { e.preventDefault(); go(); }} className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 shadow-card">
          <Search className="ms-2 h-5 w-5 shrink-0 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchPh')} className="min-w-0 flex-1 bg-transparent py-2.5 text-[15.5px] outline-none" aria-label="Search services" />
          <Button size="sm" type="submit">Search</Button>
        </form>
      </div>
      <Announcement />

      <section className="mt-6 px-4">
        <SectionTitle title={t('popular')} />
        <div className="grid grid-cols-4 gap-2.5">
          {SERVICES.filter((s) => enabled.includes(s.id)).slice(0, 12).map((s) => (
            <button key={s.id} onClick={() => push({ name: 'search', service: s.id })} className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface p-2.5 text-center shadow-card transition hover:-translate-y-0.5">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-400"><ServiceIcon id={s.id} className="h-5 w-5" /></span>
              <span className="text-[11.5px] font-semibold leading-tight">{ui.lang === 'ur' ? s.ur : s.name}</span>
            </button>
          ))}
        </div>
      </section>

      {aiOn && (
        <section className="mt-6 px-4">
          <button onClick={() => push({ name: 'ai' })} className="flex w-full items-center gap-4 rounded-3xl bg-gradient-to-br from-brand-600 to-emerald-800 p-4 text-left text-white shadow-lg shadow-brand-600/20">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15"><Sparkles className="h-6 w-6" /></div>
            <div className="flex-1"><div className="text-[16px] font-bold">{t('askAI')}</div><div className="text-[13px] text-white/80">Describe the problem in English, Urdu or Roman Urdu. Get an estimated range before you hire.</div></div>
            <ChevronRight className="h-5 w-5 rtl:rotate-180" />
          </button>
        </section>
      )}

      {active.length > 0 && (
        <section className="mt-6 px-4">
          <SectionTitle title={`${t('active')} (${active.length})`} action={<button className="text-[13.5px] font-semibold text-brand-600" onClick={() => push({ name: 'bookings' })}>{t('seeAll')}</button>} />
          <div className="space-y-2.5">{active.slice(0, 3).map((b) => <BookingListItem key={b.id} b={b} viewer="customer" />)}</div>
        </section>
      )}

      <section className="mt-6">
        <SectionTitle className="px-4" title={t('nearby')} action={<button className="text-[13.5px] font-semibold text-brand-600" onClick={() => push({ name: 'search' })}>{t('seeAll')}</button>} />
        {nearby.length ? <div className="no-scrollbar flex gap-3 overflow-x-auto px-4 pb-2">{nearby.map((r) => <WorkerCard key={r.u.id} {...r} compact />)}</div>
          : <Empty title="No available workers nearby" text={`Try another area in ${cityById(loc.city).name} or check back soon.`} />}
      </section>

      {top.length > 0 && (
        <section className="mt-5 px-4">
          <SectionTitle title={t('topRated')} />
          <div className="space-y-3">{top.map((r) => <WorkerCard key={r.u.id} {...r} />)}</div>
        </section>
      )}
    </div>
  );
}

/* ============================ Search ============================ */
export function SearchScreen({ q: q0 = '', service: s0 }: { q?: string; service?: ServiceId }) {
  const t = useT(); const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId)!);
  const loc = ui.location ?? { city: me.city, locality: me.locality };
  const db = useDB((d) => d);
  const mapOn = db.settings.features.mapView;
  const [f, setF] = useState<api.SearchFilters>({ ...DEFAULT_FILTERS, q: q0, service: s0 });
  const [view, setView] = useState<'list' | 'map'>('list');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => { setLoading(true); const t = setTimeout(() => setLoading(false), 350); return () => clearTimeout(t); }, [f, loc.city, loc.locality]);
  const rows = useMemo(() => api.searchWorkers(db, loc, f, me.id), [db, f, loc.city, loc.locality]);
  const set = (p: Partial<api.SearchFilters>) => setF({ ...f, ...p });
  const activeFilters = [f.maxKm !== 15, f.maxRate !== 5000, f.minRating > 0, f.minExp > 0, f.availableOnly, !f.verifiedOnly].filter(Boolean).length;

  return (
    <Page title={f.service ? serviceById(f.service).name + 's' : 'Find a worker'} sub={`Near ${loc.locality}, ${cityById(loc.city).name}`}>
      <div className="sticky top-[61px] z-10 space-y-2.5 border-b border-line bg-bg/95 px-4 pb-3 pt-3 backdrop-blur">
        <div className="flex gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3">
            <Search className="h-4 w-4 text-muted" />
            <input value={f.q} onChange={(e) => set({ q: e.target.value, service: undefined })} placeholder="Service, skill or name" className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none" />
            {f.q && <button onClick={() => set({ q: '' })} aria-label="Clear"><X className="h-4 w-4 text-muted" /></button>}
          </div>
          <button onClick={() => setOpen(true)} className="relative grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface" aria-label={t('filters')}><SlidersHorizontal className="h-5 w-5" />{activeFilters > 0 && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-brand-600 text-[11px] font-bold text-white">{activeFilters}</span>}</button>
        </div>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          <Chip on={!f.service} onClick={() => set({ service: undefined })}>All</Chip>
          {SERVICES.filter((s) => db.categories.find((c) => c.id === s.id)?.enabled).map((s) => <Chip key={s.id} on={f.service === s.id} onClick={() => set({ service: s.id, q: '' })}>{s.name}</Chip>)}
        </div>
        <div className="flex items-center gap-2">
          <select value={f.sort} onChange={(e) => set({ sort: e.target.value as api.SearchFilters['sort'] })} className="field !w-auto !py-1.5 text-[13.5px]" aria-label="Sort">
            <option value="relevance">Best match</option><option value="nearest">Nearest worker</option><option value="lowest">Lowest price</option><option value="highest">Highest rated</option>
          </select>
          <span className="flex-1 text-[13px] text-muted">{loading ? 'Searching…' : `${rows.length} worker${rows.length === 1 ? '' : 's'}`}</span>
          {mapOn && <Segmented className="!p-0.5" value={view} onChange={setView} options={[{ value: 'list', label: <List className="h-4 w-4" /> }, { value: 'map', label: <MapIcon className="h-4 w-4" /> }]} />}
        </div>
      </div>
      <div className="space-y-3 p-4 pb-10">
        {loading ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)
          : !rows.length ? <Empty icon={<Search className="h-6 w-6" />} title="No workers match" text="Try a wider distance, a higher price limit, or turn off “available now”." action={<Button variant="secondary" onClick={() => setF({ ...DEFAULT_FILTERS, q: f.q, service: f.service })}>Reset filters</Button>} />
          : view === 'map' ? <MapView origin={localityCoords(loc.city, loc.locality)} rows={rows} maxKm={f.maxKm} />
          : rows.map((r) => <WorkerCard key={r.u.id} {...r} />)}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('filters')} footer={<div className="flex gap-2"><Button variant="outline" block onClick={() => setF({ ...DEFAULT_FILTERS, q: f.q, service: f.service })}>Reset</Button><Button block onClick={() => setOpen(false)}>Show {rows.length} results</Button></div>}>
        <div className="space-y-5">
          <Range label={`Distance: within ${f.maxKm} km`} min={1} max={30} value={f.maxKm} onChange={(v) => set({ maxKm: v })} />
          <Range label={`Hourly charges: up to ${pkr(f.maxRate)}`} min={300} max={5000} step={100} value={f.maxRate} onChange={(v) => set({ maxRate: v })} />
          <div><span className="label">Minimum customer rating</span><Segmented value={String(f.minRating)} onChange={(v) => set({ minRating: +v })} options={[{ value: '0', label: 'Any' }, { value: '3.5', label: '3.5+' }, { value: '4', label: '4+' }, { value: '4.5', label: '4.5+' }]} /></div>
          <div><span className="label">Experience</span><Segmented value={String(f.minExp)} onChange={(v) => set({ minExp: +v })} options={[{ value: '0', label: 'Any' }, { value: '3', label: '3+ yrs' }, { value: '5', label: '5+ yrs' }, { value: '10', label: '10+ yrs' }]} /></div>
          <div className="flex items-center justify-between"><span className="font-medium">Available now only</span><Toggle checked={f.availableOnly} onChange={(v) => set({ availableOnly: v })} /></div>
          <div className="flex items-center justify-between"><span><span className="font-medium">ID-verified workers only</span><span className="block text-[12.5px] text-muted">Unverified workers can't be hired, but you can browse them</span></span><Toggle checked={f.verifiedOnly} onChange={(v) => set({ verifiedOnly: v })} /></div>
        </div>
      </Sheet>
    </Page>
  );
}
const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} className={cx('whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition', on ? 'border-navy-900 bg-navy-900 text-white dark:border-brand-500 dark:bg-brand-600' : 'border-line bg-surface')}>{children}</button>
);
const Range = ({ label, ...p }: { label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void }) => (
  <label className="block"><span className="label">{label}</span><input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={p.value} onChange={(e) => p.onChange(+e.target.value)} className="w-full accent-emerald-600" /></label>
);

/* ============================ Booking ============================ */
export function BookScreen({ workerId, service: s0, type: t0 }: { workerId: string; service?: ServiceId; type?: 'hourly' | 'quote' }) {
  const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId)!);
  const w = useDB((d) => d.workers.find((x) => x.userId === workerId));
  const wu = useDB((d) => d.users.find((x) => x.id === workerId));
  const cashOn = useDB((d) => d.settings.features.cashPayments);
  const [type, setType] = useState<'hourly' | 'quote'>(t0 ?? 'hourly');
  const [service, setService] = useState<ServiceId>(s0 && w?.services.includes(s0) ? s0 : w?.services[0] ?? 'handyman');
  const [desc, setDesc] = useState('');
  const [hours, setHours] = useState(2);
  const [materials, setMaterials] = useState(0);
  const [when, setWhen] = useState(() => { const d = new Date(Date.now() + 3 * 3600000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); });
  const [address, setAddress] = useState(me.serviceAddress ?? '');
  const [consent, setConsent] = useState(true);
  const [method, setMethod] = useState<PaymentMethod>('jazzcash');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!w || !wu) return <Page title="Book"><Empty title="Worker not found" /></Page>;

  const labour = Math.round(hours * w.hourlyRate);
  const charge = type === 'hourly' ? labour + materials : w.inspectionFee;
  const total = Math.round(charge);

  const submit = async () => {
    const ok = await confirmDialog({
      title: type === 'hourly' ? 'Confirm hourly booking?' : 'Request an inspection?',
      body: type === 'hourly'
        ? <>Estimated total <b className="text-ink">{pkr(total)}</b>: the worker's price, with no platform fee added. You pay for actual time recorded by the job timer, which you can see and dispute. Nothing is charged until you confirm the job is complete.</>
        : <>Inspection charge: <b className="text-ink">{w.inspectionFee ? pkr(w.inspectionFee) : 'Free'}</b>{w.inspectionFee ? ' (no platform fee added)' : ''}. Work only begins after you approve a written quotation.</>,
      confirm: type === 'hourly' ? 'Confirm booking' : 'Request inspection',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const id = await api.createBooking({ workerId, service, type, description: desc, photos, scheduledFor: when, estHours: hours, estMaterials: materials, address, addressConsent: consent, paymentMethod: method });
      toast('Request sent! You’ll be notified when the worker responds.');
      replace({ name: 'booking', id });
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  return (
    <Page title={`Hire ${wu.name.split(' ')[0]}`} sub={serviceById(service).name}
      footer={<div className="flex items-center gap-3"><div className="flex-1"><div className="text-[12px] text-muted">{type === 'hourly' ? 'Estimated total' : 'Due for inspection'}</div><div className="text-[19px] font-extrabold">{pkr(total)}</div></div><Button size="lg" loading={busy} onClick={submit} className="min-w-[170px]">{type === 'hourly' ? 'Book now' : 'Request visit'}</Button></div>}>
      <div className="space-y-4 p-4 pb-8">
        <Card className="flex items-center gap-3 p-3.5">
          <Avatar name={wu.name} src={wu.photo} size={48} />
          <div className="flex-1"><div className="flex items-center gap-1 font-bold">{wu.name}{w.verification === 'verified' && <VerifiedBadge />}</div><div className="text-[13px] text-muted">★ {w.ratingAvg || 'New'} · {w.experience} yrs · {pkr(w.hourlyRate)}/hr</div></div>
        </Card>

        <div>
          <span className="label">How do you want to hire?</span>
          <div className="grid grid-cols-2 gap-2.5">
            <TypeCard on={type === 'hourly'} onClick={() => setType('hourly')} icon={<Clock className="h-5 w-5" />} title="Hourly" sub={`${pkr(w.hourlyRate)}/hr · pay for time recorded`} />
            <TypeCard on={type === 'quote'} onClick={() => setType('quote')} icon={<FileText className="h-5 w-5" />} title="On-site quotation" sub={`Inspect first · ${w.inspectionFee ? pkr(w.inspectionFee) + ' visit' : 'free visit'}`} />
          </div>
        </div>

        {w.services.length > 1 && <label className="block"><span className="label">Service</span><select className="field" value={service} onChange={(e) => setService(e.target.value as ServiceId)}>{w.services.map((s) => <option key={s} value={s}>{serviceById(s).name}</option>)}</select></label>}

        <label className="block"><span className="label">Describe the job</span><textarea className="field min-h-[96px]" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. Bedroom fan makes noise and runs slowly. Hook is fine." /></label>
        <div className="flex flex-wrap gap-2">
          {photos.map((p, i) => <div key={i} className="relative"><img src={p} className="h-16 w-16 rounded-xl object-cover" alt="" /><button onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-navy-900 text-white" aria-label="Remove"><X className="h-3 w-3" /></button></div>)}
          {photos.length < 3 && <label className="grid h-16 w-16 cursor-pointer place-items-center rounded-xl border border-dashed border-line text-muted hover:bg-sunken"><ImagePlus className="h-5 w-5" /><input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setPhotos([...photos, await readImage(f)]); } catch (er) { toastError(er); } }} /></label>}
        </div>

        {desc.trim().length > 10 && <AIInline text={desc} service={service} city={me.city} experience={w.experience} />}

        {type === 'hourly' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Estimated hours</span>
              <div className="flex items-center rounded-xl border border-line bg-surface"><button className="px-3.5 py-2.5 text-lg" onClick={() => setHours(Math.max(0.5, hours - 0.5))}>−</button><span className="flex-1 text-center font-bold tabular-nums">{hours}</span><button className="px-3.5 py-2.5 text-lg" onClick={() => setHours(Math.min(24, hours + 0.5))}>+</button></div></label>
            <label className="block"><span className="label">Materials (est., Rs.)</span><input type="number" min={0} step={100} className="field" value={materials} onChange={(e) => setMaterials(Math.max(0, +e.target.value))} /></label>
          </div>
        )}
        <label className="block"><span className="label">When</span><div className="relative"><CalendarClock className="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted" /><input type="datetime-local" className="field ps-10" value={when} onChange={(e) => setWhen(e.target.value)} /></div></label>
        <label className="block"><span className="label">Service address (private)</span><textarea className="field min-h-[64px]" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House, street, area" /></label>
        <label className="flex items-start gap-3 rounded-2xl bg-sunken p-3 text-[13px]"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span><b>Share my address once the worker accepts.</b> <span className="text-muted">Until then they only see your area ({me.locality}). Untick to share it yourself in chat.</span></span></label>

        <div>
          <span className="label">Payment method (pay after completion)</span>
          <div className="grid grid-cols-2 gap-2">
            {PAYMENT_METHODS.filter((p) => p.id !== 'cash' || cashOn).map((p) => <button key={p.id} onClick={() => setMethod(p.id)} className={cx('rounded-xl border p-2.5 text-left', method === p.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-line bg-surface')}><div className="text-[13.5px] font-semibold">{p.name}</div><div className="text-[11.5px] text-muted">{p.hint}</div></button>)}
          </div>
        </div>

        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between"><div className="font-bold">Price breakdown</div><Pill tone="green">No hidden charges</Pill></div>
          {type === 'hourly' ? (<>
            <Row label="Hourly rate" value={pkr(w.hourlyRate)} muted />
            <Row label={`Estimated labour (${hours} h)`} value={pkr(labour)} />
            <Row label="Materials (estimate)" value={pkr(materials)} />
            <Row label="Platform fee" value="Rs. 0" muted />
            <Row label="Estimated total you pay" value={pkr(total)} strong />
            <p className="mt-2 text-[12px] text-muted">Final labour = time recorded by the job timer (15-min steps, 1 h minimum). Extra charges need your approval.</p>
          </>) : (<>
            <Row label="Inspection / visiting charge" value={w.inspectionFee ? pkr(w.inspectionFee) : 'Free'} />
            <Row label="Platform fee" value="Rs. 0" muted />
            <Row label="Due if you reject the quotation" value={pkr(total)} strong />
            <p className="mt-2 text-[12px] text-muted">The worker sends an itemised quotation (labour, materials, inspection) that Kaam AI checks. Work starts only after you approve it.</p>
          </>)}
          <p className="mt-2 text-[12px] text-muted">You pay only the agreed job price. KaamDastak’s {APP.commissionPct}% commission is deducted from the worker’s earnings, never added to your bill.</p>
        </Card>
      </div>
    </Page>
  );
}
const TypeCard = ({ on, onClick, icon, title, sub }: { on: boolean; onClick: () => void; icon: React.ReactNode; title: string; sub: string }) => (
  <button onClick={onClick} className={cx('rounded-2xl border-2 p-3 text-left transition', on ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-line bg-surface')}>
    <div className={cx('mb-1.5', on ? 'text-brand-600' : 'text-muted')}>{icon}</div><div className="font-bold">{title}</div><div className="text-[12px] text-muted">{sub}</div>
  </button>
);

function AIInline({ text, service, city, experience }: { text: string; service: ServiceId; city: import('../../lib/types').CityId; experience: number }) {
  const db = useDB((d) => d);
  const est = useMemo(() => estimate(db, { text, city, service, experience }), [text, service, city, experience, db]);
  if (!db.settings.features.kaamAI) return null;
  if (!est.matched) return <div className="flex gap-2 rounded-2xl bg-sunken p-3 text-[12.5px] text-muted"><Sparkles className="h-4 w-4 shrink-0 text-brand-600" />Kaam AI has no reliable reference data for this description. An on-site quotation is a good choice.</div>;
  return (
    <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-3 dark:border-brand-500/30 dark:bg-brand-500/10">
      <div className="flex items-center gap-2 text-[13px] font-bold text-brand-800 dark:text-brand-300"><Sparkles className="h-4 w-4" />Kaam AI estimate · {est.jobLabel}</div>
      <div className="mt-1 text-[13px]"><b>{pkr(est.total[0])} – {pkr(est.total[1])}</b> total · about {est.hours[0]}–{est.hours[1]} h <span className="text-muted">(estimate, not a guaranteed price)</span></div>
    </div>
  );
}

/* ============================ Kaam AI ============================ */
const EXAMPLES = ['Mera pankha awaz kar raha hai aur slow chalta hai', 'Kitchen sink pipe is leaking under the cabinet', 'اے سی ٹھنڈا نہیں کر رہا، گیس چیک کرنی ہے', '2 rooms ki wiring purani hai, bar bar trip hoti hai'];
export function KaamAIScreen({ text: t0 = '', service: s0 }: { text?: string; service?: ServiceId }) {
  const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId)!);
  const city = ui.location?.city ?? me.city;
  const enabled = useDB((d) => d.settings.features.kaamAI);
  const [text, setText] = useState(t0);
  const [service, setService] = useState<ServiceId | ''>(s0 ?? '');
  const [photo, setPhoto] = useState<string>();
  const [est, setEst] = useState<AIEstimate | null>(null);
  const { busy, run } = useAction();
  const ask = () => run('ask', async () => setEst(await api.kaamEstimate(text, city, service || undefined)));
  if (!enabled) return <Page title="Kaam AI"><Empty icon={<Sparkles className="h-6 w-6" />} title="Kaam AI is temporarily unavailable" text="Request an on-site quotation from a verified worker instead." /></Page>;
  return (
    <Page title={<span className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-brand-600" />Kaam AI</span>} sub="Fair price assistant">
      <div className="space-y-4 p-4 pb-10">
        <div className="rounded-3xl bg-navy-950 p-4 text-white">
          <div className="text-[15px] font-semibold">Describe your problem</div>
          <div className="text-[12.5px] text-white/60">English, اردو or Roman Urdu. Estimates are for {cityById(city).name}.</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} dir="auto" className="mt-3 min-h-[110px] w-full rounded-2xl border-0 !bg-white/10 p-3 text-[15px] !text-white outline-none placeholder:text-white/40 focus:ring-2 focus:ring-brand-500" placeholder="e.g. Geyser se garam paani nahi aa raha" />
          <div className="mt-2 flex flex-wrap gap-2">
            <select value={service} onChange={(e) => setService(e.target.value as ServiceId | '')} className="rounded-xl border-0 !bg-white/10 px-3 py-2 text-[13px] !text-white"><option value="">Any service</option>{SERVICES.map((s) => <option key={s.id} value={s.id} className="text-black">{s.name}</option>)}</select>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-[13px]"><ImagePlus className="h-4 w-4" />{photo ? 'Photo added' : 'Add photo'}<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { setPhoto(await readImage(f)); } catch (er) { toastError(er); } }} /></label>
          </div>
          {photo && <div className="mt-2 flex items-center gap-2 text-[12px] text-white/60"><img src={photo} className="h-10 w-10 rounded-lg object-cover" alt="" />Photo analysis needs the server-side vision model, which isn't connected in this demo. The estimate uses your text only.</div>}
          <Button block className="mt-3" loading={busy === 'ask'} onClick={ask} icon={<Sparkles className="h-4 w-4" />}>Estimate fair price</Button>
        </div>
        {!est && <div><div className="label">Try an example</div><div className="flex flex-wrap gap-2">{EXAMPLES.map((e) => <button key={e} dir="auto" onClick={() => setText(e)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[13px]">{e}</button>)}</div></div>}
        {busy === 'ask' && <Card className="space-y-2 p-4"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-10" /><Skeleton className="h-4" /><Skeleton className="h-4 w-1/2" /></Card>}
        {est && busy !== 'ask' && <EstimateCard est={est} />}
        <p className="flex gap-2 text-[12px] text-muted"><Info className="h-4 w-4 shrink-0" />Kaam AI prices are estimates, not guaranteed market prices. In this prototype they come from fictional demo reference data plus completed platform jobs. <SimTag>Demo data</SimTag></p>
      </div>
    </Page>
  );
}
export function EstimateCard({ est }: { est: AIEstimate }) {
  const lang = { english: 'English', urdu: 'Urdu', roman_urdu: 'Roman Urdu' }[est.detectedLanguage];
  if (!est.matched) return (
    <Card className="p-4 anim-rise">
      <div className="flex items-center gap-2 font-bold"><Info className="h-5 w-5 text-amber-500" />Not enough reliable data</div>
      <ul className="mt-2 list-disc space-y-1 ps-5 text-[14px] text-muted">{est.explanation.map((e) => <li key={e}>{e}</li>)}</ul>
      <div className="mt-3 text-[13px] font-semibold">Questions to ask the worker</div>
      <ul className="mt-1 list-disc ps-5 text-[13.5px]">{est.questions.map((q) => <li key={q}>{q}</li>)}</ul>
    </Card>
  );
  return (
    <Card className="overflow-hidden anim-rise">
      <div className="bg-gradient-to-br from-brand-600 to-emerald-800 p-4 text-white">
        <div className="flex items-center justify-between text-[12.5px] text-white/80"><span>{est.jobLabel}</span><span>Language: {lang}</span></div>
        <div className="mt-1 text-[13px] text-white/80">Estimated fair price range</div>
        <div className="text-[28px] font-extrabold tracking-tight">{pkr(est.total[0])} – {pkr(est.total[1])}</div>
        <div className="mt-1 flex flex-wrap gap-1.5"><Pill className="!bg-white/20 !text-white">Confidence: {est.confidence}</Pill><Pill className="!bg-white/20 !text-white">{est.complexity} job</Pill></div>
      </div>
      <div className="p-4">
        <Row label="Estimated labour" value={`${pkr(est.labour[0])} – ${pkr(est.labour[1])}`} />
        <Row label="Estimated materials" value={`${pkr(est.materials[0])} – ${pkr(est.materials[1])}`} />
        <Row label="Estimated time" value={`${est.hours[0]} – ${est.hours[1]} h`} />
        <Row label="Platform fee for customers" value="None" muted />
        <div className="mt-3 text-[13px] font-bold">How this was estimated</div>
        <ul className="mt-1 list-disc space-y-0.5 ps-5 text-[13px] text-muted">{est.explanation.map((e) => <li key={e}>{e}</li>)}</ul>
        <div className="mt-3 text-[13px] font-bold">Questions to ask the worker</div>
        <ul className="mt-1 list-disc space-y-0.5 ps-5 text-[13px]">{est.questions.map((q) => <li key={q}>{q}</li>)}</ul>
        {est.service && <Button block variant="secondary" className="mt-4" onClick={() => push({ name: 'search', service: est.service })}>Find {serviceById(est.service).name}s near you</Button>}
      </div>
    </Card>
  );
}

/* ============================ Bookings list ============================ */
export function BookingsScreen() {
  const me = useUI().userId!;
  const role = useDB((d) => d.users.find((u) => u.id === me)?.role);
  const all = useDB((d) => d.bookings.filter((b) => b.customerId === me || b.workerId === me).sort((a, b) => b.updatedAt - a.updatedAt));
  const [tab, setTab] = useState<'active' | 'done' | 'cancelled'>('active');
  const list = all.filter((b) => tab === 'active' ? !['paid', 'cancelled', 'declined'].includes(b.status) : tab === 'done' ? b.status === 'paid' : ['cancelled', 'declined'].includes(b.status));
  return (
    <Page title="My bookings">
      <div className="p-4">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'active', label: 'Active' }, { value: 'done', label: 'Completed' }, { value: 'cancelled', label: 'Cancelled' }]} />
        <div className="mt-4 space-y-2.5">
          {list.length ? list.map((b) => <BookingListItem key={b.id} b={b} viewer={role === 'worker' ? 'worker' : 'customer'} />)
            : <Empty icon={<CalendarClock className="h-6 w-6" />} title={tab === 'active' ? 'No active bookings' : tab === 'done' ? 'No completed jobs yet' : 'Nothing cancelled'} text={tab === 'active' && role === 'customer' ? 'Find a verified worker and book in a minute.' : undefined} action={tab === 'active' && role === 'customer' ? <Button onClick={() => push({ name: 'search' })}>Find a worker</Button> : undefined} />}
        </div>
      </div>
    </Page>
  );
}

