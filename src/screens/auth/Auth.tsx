import { useEffect, useState } from 'react';
import { Loader2, ArrowLeft, ArrowRight, Briefcase, Camera, HardHat, Languages, Lock, ShieldCheck, Smartphone, UserRound, BadgePercent, Sparkles } from 'lucide-react';
import type { CityId, ServiceId } from '../../lib/types';
import { APP, SERVICES, cityById, serviceById } from '../../lib/constants';
import { setUI, useUI, useDB } from '../../lib/store';
import { useT } from '../../lib/i18n';
import { LegalSheet } from '../shared/Legal';
import { LOCAL_DEMO } from '../../lib/mode';
import { DEMO } from '../../lib/seed';
import * as api from '../../services/api';
import { Avatar, Button, Card, Pill, SimTag, ServiceIcon, cx, readImage, toast, toastError } from '../../components/ui';
import { CityLocalityFields } from '../../components/LocationPicker';

export function Logo({ size = 40, light }: { size?: number; light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
        <rect width="40" height="40" rx="11" fill="#059669" />
        <path d="M12 10v20M12 20l9-10M12 20l9 10" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx="28" cy="20" r="4.2" fill="#0d1b2e" stroke="#fff" strokeWidth="2.4" />
      </svg>
      <div className="leading-tight">
        <div className={cx('text-[17px] font-extrabold tracking-tight', light ? 'text-white' : 'text-ink')}>KaamDastak</div>
        <div className={cx('text-[10.5px] font-semibold uppercase tracking-[0.14em]', light ? 'text-brand-400' : 'text-brand-600')}>Pakistan</div>
      </div>
    </div>
  );
}

type Intent = 'customer' | 'worker' | 'login';
type Step = 'welcome' | 'phone' | 'otp' | 'customer' | 'worker' | 'admin';

export function AuthFlow() {
  const t = useT(); const ui = useUI();
  const [step, setStep] = useState<Step>('welcome');
  const [intent, setIntent] = useState<Intent>('customer');
  const [phone, setPhone] = useState('');
  const go = (i: Intent) => { setIntent(i); setStep('phone'); };

  if (step === 'phone' || step === 'otp') return <PhoneOtp intent={intent} onBack={() => setStep('welcome')} onVerified={(p, existing) => {
    setPhone(p);
    if (existing) { toast('Welcome back!'); return; }
    if (intent === 'login') { toast('No account found for this number. Choose how you want to use KaamDastak.', 'info', 4500); setStep('welcome'); return; }
    setStep(intent);
  }} />;
  if (step === 'customer') return <CustomerSignup phone={phone} onBack={() => setStep('welcome')} />;
  if (step === 'worker') return <WorkerSignup phone={phone} onBack={() => setStep('welcome')} />;
  if (step === 'admin') return <AdminLogin onBack={() => setStep('welcome')} />;

  return (
    <div className="min-h-full bg-navy-950 text-white">
      <div className="relative mx-auto flex min-h-screen max-w-md flex-col px-5 pb-8 pt-[max(20px,env(safe-area-inset-top))]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-600/30 blur-3xl" />
          <div className="absolute -left-20 top-64 h-60 w-60 rounded-full bg-sky-500/10 blur-3xl" />
        </div>
        <div className="relative flex items-center justify-between">
          <Logo light />
          <button onClick={() => setUI({ lang: ui.lang === 'en' ? 'ur' : 'en' })} className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/10">
            <Languages className="h-4 w-4" />{ui.lang === 'en' ? 'اردو' : 'English'}
          </button>
        </div>

        <div className="relative mt-10 anim-rise">
          <h1 className="text-[32px] font-extrabold leading-[1.1] tracking-tight">Right Worker.<br /><span className="text-brand-400">Fair Price.</span><br />Verified Identity.</h1>
          <p className="mt-3 text-[15px] text-white/65">Skilled, CNIC-verified workers across Pakistan, with transparent prices checked by Kaam AI.</p>
        </div>

        <div className="relative mt-8 space-y-3">
          <ChoiceCard icon={<UserRound className="h-6 w-6" />} title={t('hire')} sub={t('hireSub')} onClick={() => go('customer')} primary />
          <ChoiceCard icon={<HardHat className="h-6 w-6" />} title={t('provide')} sub={t('provideSub')} onClick={() => go('worker')} />
        </div>

        <div className="relative mt-5 text-center text-[14px] text-white/70">
          {t('haveAccount')} <button onClick={() => go('login')} className="font-semibold text-brand-400 hover:underline">{t('login')}</button>
        </div>

        <div className="relative mt-8 grid grid-cols-3 gap-2 text-center text-[11.5px] text-white/60">
          <div className="rounded-2xl bg-white/5 p-3"><ShieldCheck className="mx-auto mb-1 h-5 w-5 text-sky-400" />CNIC-verified identity</div>
          <div className="rounded-2xl bg-white/5 p-3"><Sparkles className="mx-auto mb-1 h-5 w-5 text-brand-400" />AI fair-price check</div>
          <div className="rounded-2xl bg-white/5 p-3"><BadgePercent className="mx-auto mb-1 h-5 w-5 text-amber-300" />No platform fee for customers</div>
        </div>

        <DemoAccounts />

        <button onClick={() => setStep('admin')} className="relative mx-auto mt-6 flex items-center gap-1.5 text-[12.5px] text-white/45 hover:text-white/80"><Lock className="h-3.5 w-3.5" />{t('staff')}</button>
      </div>
    </div>
  );
}

function ChoiceCard({ icon, title, sub, onClick, primary }: { icon: React.ReactNode; title: string; sub: string; onClick: () => void; primary?: boolean }) {
  return (
    <button onClick={onClick} className={cx('group flex w-full items-center gap-4 rounded-3xl p-4 text-left transition active:scale-[.99]', primary ? 'bg-brand-600 hover:bg-brand-500' : 'border border-white/12 bg-white/[0.06] hover:bg-white/10')}>
      <div className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-2xl', primary ? 'bg-white/20' : 'bg-brand-600/20 text-brand-400')}>{icon}</div>
      <div className="min-w-0 flex-1"><div className="text-[16.5px] font-bold">{title}</div><div className={cx('mt-0.5 text-[13px]', primary ? 'text-white/85' : 'text-white/60')}>{sub}</div></div>
      <ArrowRight className="h-5 w-5 shrink-0 opacity-70 transition group-hover:translate-x-0.5 rtl:rotate-180" />
    </button>
  );
}

const DEMO_ACCOUNTS = [
  { phone: '+923001234567', name: 'Ayesha Khan', label: 'Customer · Lahore', note: 'Quotation to review, live job, payment due' },
  { phone: '+923211234567', name: 'Bilal Ahmed', label: 'Electrician · Lahore', note: 'Verified, with incoming requests' },
  { phone: '+923331234567', name: 'Kashif Memon', label: 'Plumber · Karachi', note: 'Verification pending' },
];
export async function demoLogin(phone: string, name: string) {
  await api.demoSignIn(phone);
  toast(`Signed in as ${name} (demo account)`);
}
function DemoAccounts() {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div className="relative mt-8 rounded-3xl border border-dashed border-amber-300/40 bg-amber-300/[0.06] p-4">
      <div className="mb-1 flex items-center justify-between"><div className="text-[13px] font-bold text-amber-200">Try a demo account</div><SimTag className="!bg-transparent !text-amber-200">Fictional data</SimTag></div>
      <p className="mb-3 text-[12px] text-white/50">Shared sandbox accounts. Anyone with the app can use them, so don't enter personal details.</p>
      <div className="space-y-2">
        {DEMO_ACCOUNTS.map((x) => (
          <button key={x.phone} disabled={!!busy} onClick={async () => { setBusy(x.phone); try { await demoLogin(x.phone, x.name); } catch (e) { toastError(e); } finally { setBusy(null); } }} className="flex w-full items-center gap-3 rounded-2xl bg-white/5 p-2.5 text-left hover:bg-white/10 disabled:opacity-60">
            <Avatar name={x.name} size={36} />
            <div className="min-w-0 flex-1"><div className="text-[14px] font-semibold">{x.name} <span className="font-normal text-white/50">· {x.label}</span></div><div className="truncate text-[12px] text-white/50">{x.note}</div></div>
            {busy === x.phone ? <Loader2 className="h-4 w-4 animate-spin text-white/60" /> : <ArrowRight className="h-4 w-4 text-white/40 rtl:rotate-180" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Shell({ title, onBack, children, footer }: { title: string; onBack: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-bg">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface/90 px-3 py-3 backdrop-blur">
        <button onClick={onBack} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full hover:bg-sunken"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></button>
        <div className="text-[17px] font-bold">{title}</div>
      </div>
      <div className="flex-1 px-5 py-5">{children}</div>
      {footer && <div className="sticky bottom-0 border-t border-line bg-surface px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
    </div>
  );
}

/* ---------------- Phone + OTP ---------------- */
function PhoneOtp({ intent, onBack, onVerified }: { intent: Intent; onBack: () => void; onVerified: (phone: string, existing: boolean) => void }) {
  const [raw, setRaw] = useState('');
  const [phone, setPhone] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [cool, setCool] = useState(0);
  useEffect(() => { if (!cool) return; const t = setTimeout(() => setCool(cool - 1), 1000); return () => clearTimeout(t); }, [cool]);

  const send = async () => {
    const n = api.normalizePhone(raw);
    if (!n) { setErr('Enter a valid Pakistani mobile number, e.g. 0300 1234567'); return; }
    setErr(''); setBusy(true);
    try { const r = await api.requestOtp(n); setPhone(n); setDemoCode(r.demoCode ?? ''); setCool(30); setCode(''); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const verify = async () => {
    if (!phone) return;
    if (!/^\d{6}$/.test(code)) { setErr('Enter the 6-digit code.'); return; }
    setErr(''); setBusy(true);
    try { const r = await api.verifyOtp(phone, code); onVerified(phone, r.existing); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const title = intent === 'login' ? 'Log in' : intent === 'customer' ? 'Hire a worker' : 'Become a service provider';

  return (
    <Shell title={title} onBack={phone ? () => setPhone(null) : onBack}
      footer={!phone ? <Button block size="lg" loading={busy} onClick={send}>Send verification code</Button> : <Button block size="lg" loading={busy} onClick={verify}>Verify &amp; continue</Button>}>
      {!phone ? (
        <div className="anim-rise">
          <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10"><Smartphone className="h-7 w-7" /></div>
          <h2 className="text-2xl font-extrabold tracking-tight">Your mobile number</h2>
          <p className="mt-1 text-[14.5px] text-muted">We’ll send a 6-digit code by SMS. Your number is never shown to other users.</p>
          <label className="mt-6 block"><span className="label">Mobile number</span>
            <div className={cx('flex items-center overflow-hidden rounded-xl border bg-surface focus-within:ring-4 focus-within:ring-brand-500/15', err ? 'border-red-500' : 'border-line focus-within:border-brand-500')}>
              <span className="flex items-center gap-1.5 border-e border-line px-3 py-2.5 text-[15px] font-semibold">🇵🇰 +92</span>
              <input inputMode="tel" autoFocus value={raw} onChange={(e) => setRaw(e.target.value.replace(/[^\d+\s-]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="300 1234567" className="w-full bg-transparent px-3 py-2.5 text-[16px] outline-none" />
            </div>
          </label>
          {err && <p className="mt-2 text-[13px] text-red-600">{err}</p>}
          <p className="mt-4 text-[12.5px] text-muted">Tip: try <button className="font-semibold text-brand-600" onClick={() => setRaw('0300 1234567')}>0300 1234567</button> to log in as the demo customer.</p>
        </div>
      ) : (
        <div className="anim-rise">
          <h2 className="text-2xl font-extrabold tracking-tight">Enter the code</h2>
          <p className="mt-1 text-[14.5px] text-muted">Sent to {api.formatPhone(phone)}</p>
          {demoCode && <div className="mt-4 rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-3 text-[13.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="mb-1 flex items-center gap-2"><SimTag>Demo SMS</SimTag></div>
            No SMS gateway is connected in this prototype. Your code is <button className="font-mono text-[16px] font-bold tracking-widest underline" onClick={() => setCode(demoCode)}>{demoCode}</button> (tap to fill).
          </div>}
          <input inputMode="numeric" autoFocus maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && verify()}
            className="field mt-5 text-center font-mono text-2xl tracking-[0.5em]" placeholder="••••••" aria-label="6-digit code" />
          {err && <p className="mt-2 text-[13px] text-red-600">{err}</p>}
          <button disabled={cool > 0 || busy} onClick={send} className="mt-4 text-[14px] font-semibold text-brand-600 disabled:text-muted">{cool ? `Resend code in ${cool}s` : 'Resend code'}</button>
        </div>
      )}
    </Shell>
  );
}

function PhotoPicker({ value, onChange, name }: { value?: string; onChange: (v?: string) => void; name: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-4">
      <div className="relative">
        <Avatar name={name || 'You'} src={value} size={72} />
        <span className="absolute -bottom-1 -right-1 grid h-7 w-7 place-items-center rounded-full border-2 border-surface bg-brand-600 text-white"><Camera className="h-3.5 w-3.5" /></span>
      </div>
      <div><div className="font-semibold">{value ? 'Change photo' : 'Add profile photo'}</div><div className="text-[13px] text-muted">A clear face photo builds trust</div></div>
      <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { onChange(await readImage(f, 400)); } catch (er) { toastError(er); } } }} />
    </label>
  );
}

/* ---------------- Customer sign-up ---------------- */
function CustomerSignup({ phone, onBack }: { phone: string; onBack: () => void }) {
  const ui = useUI();
  const [name, setName] = useState('');
  const [city, setCity] = useState<CityId>(ui.location?.city ?? 'lahore');
  const [loc, setLoc] = useState(ui.location?.locality ?? cityById(city).localities[0].name);
  const [address, setAddress] = useState('');
  const [photo, setPhoto] = useState<string>();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [legal, setLegal] = useState<null | 'privacy' | 'terms'>(null);
  const submit = async () => {
    if (!agree) { toast('Please accept the terms and privacy policy.', 'err'); return; }
    setBusy(true);
    try { await api.registerCustomer({ name, phone, city, locality: loc, address, photo }); toast('Account created. Welcome!'); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <Shell title="Create your account" onBack={onBack} footer={<Button block size="lg" loading={busy} onClick={submit}>Create account</Button>}>
      <div className="space-y-5 anim-rise">
        <PhotoPicker value={photo} onChange={setPhoto} name={name} />
        <label className="block"><span className="label">Full name</span><input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sana Malik" autoComplete="name" /></label>
        <div><span className="label">Mobile number</span><div className="field flex items-center justify-between bg-sunken"><span>{api.formatPhone(phone)}</span><Pill tone="green">Verified</Pill></div></div>
        <CityLocalityFields city={city} locality={loc} onChange={(c, l) => { setCity(c); setLoc(l); }} />
        <label className="block"><span className="label">Preferred service address <span className="font-normal">(optional, private)</span></span>
          <textarea className="field min-h-[72px]" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="House / street. Only shared with a worker after you confirm a booking." /></label>
        <label className="flex items-start gap-3 text-[13.5px] text-muted"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>I agree to the <button type="button" className="font-semibold text-brand-600 underline" onClick={() => setLegal('terms')}>Terms of Service</button> and <button type="button" className="font-semibold text-brand-600 underline" onClick={() => setLegal('privacy')}>Privacy Policy</button>. My phone number and address stay private.</span></label>
      </div>
      <LegalSheet page={legal} onClose={() => setLegal(null)} />
    </Shell>
  );
}

/* ---------------- Worker sign-up ---------------- */
function WorkerSignup({ phone, onBack }: { phone: string; onBack: () => void }) {
  const ui = useUI();
  const [step, setStep] = useState(1);
  const [d, setD] = useState<api.WorkerDraft>({ name: '', phone, city: ui.location?.city ?? 'lahore', locality: ui.location?.locality ?? 'Gulberg', services: [], skills: [], experience: 2, hourlyRate: 800, inspectionFee: 300, radiusKm: 10, bio: '' });
  const set = (p: Partial<api.WorkerDraft>) => setD({ ...d, ...p });
  const toggleService = (s: ServiceId) => set({ services: d.services.includes(s) ? d.services.filter((x) => x !== s) : [...d.services, s] });
  const skills = [...new Set(d.services.flatMap((s) => serviceById(s).skills))];
  const ref = d.services[0] ? serviceById(d.services[0]).baseRate : null;
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const [legal, setLegal] = useState<null | 'privacy' | 'terms'>(null);
  const next = async () => {
    if (step === 1) { if (d.name.trim().split(' ').length < 2) { toast('Enter your full legal name as on your CNIC.', 'err'); return; } setStep(2); return; }
    if (step === 2) { if (!d.services.length) { toast('Select at least one service.', 'err'); return; } setStep(3); return; }
    if (!agree) { toast('Please accept the terms and privacy policy.', 'err'); return; }
    setBusy(true);
    try { await api.registerWorker(d); toast('Profile created. Next: verify your identity.'); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  return (
    <Shell title={`Worker registration · ${step}/3`} onBack={step > 1 ? () => setStep(step - 1) : onBack}
      footer={<Button block size="lg" loading={busy} onClick={next}>{step < 3 ? 'Continue' : 'Create profile & verify identity'}</Button>}>
      <div className="mb-5 flex gap-1.5">{[1, 2, 3].map((i) => <div key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand-600' : 'bg-line')} />)}</div>
      {step === 1 && (
        <div className="space-y-5 anim-rise">
          <PhotoPicker value={d.photo} onChange={(photo) => set({ photo })} name={d.name} />
          <label className="block"><span className="label">Full legal name (as on CNIC)</span><input className="field" value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Muhammad Imran Khan" /></label>
          <div><span className="label">Mobile number</span><div className="field flex items-center justify-between bg-sunken"><span>{api.formatPhone(phone)}</span><Pill tone="green">OTP verified</Pill></div></div>
          <CityLocalityFields city={d.city} locality={d.locality} onChange={(city, locality) => set({ city, locality })} />
          <label className="block"><span className="label">Service coverage: {d.radiusKm} km around {d.locality}</span><input type="range" min={2} max={30} value={d.radiusKm} onChange={(e) => set({ radiusKm: +e.target.value })} className="w-full accent-emerald-600" /></label>
        </div>
      )}
      {step === 2 && (
        <div className="anim-rise">
          <div className="label">Services you offer (select all that apply)</div>
          <div className="grid grid-cols-3 gap-2">
            {SERVICES.map((s) => (
              <button key={s.id} onClick={() => toggleService(s.id)} className={cx('flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-center text-[12px] font-semibold transition', d.services.includes(s.id) ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-300' : 'border-line bg-surface')}>
                <ServiceIcon id={s.id} className="h-5 w-5" />{s.name}
              </button>
            ))}
          </div>
          {!!skills.length && (<>
            <div className="label mt-5">Skills &amp; specialisations</div>
            <div className="flex flex-wrap gap-2">{skills.map((s) => <button key={s} onClick={() => set({ skills: d.skills.includes(s) ? d.skills.filter((x) => x !== s) : [...d.skills, s] })} className={cx('rounded-full border px-3 py-1.5 text-[13px] font-medium', d.skills.includes(s) ? 'border-brand-500 bg-brand-600 text-white' : 'border-line')}>{s}</button>)}</div>
          </>)}
        </div>
      )}
      {step === 3 && (
        <div className="space-y-5 anim-rise">
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="label">Years of experience</span><input type="number" min={0} max={50} className="field" value={d.experience} onChange={(e) => set({ experience: Math.max(0, +e.target.value) })} /></label>
            <label className="block"><span className="label">Hourly rate (Rs.)</span><input type="number" min={100} step={50} className="field" value={d.hourlyRate} onChange={(e) => set({ hourlyRate: +e.target.value })} /></label>
          </div>
          {ref && <p className="-mt-3 text-[12.5px] text-muted">Typical {serviceById(d.services[0]).name.toLowerCase()} rates on the platform: Rs. {ref[0]}–{ref[1]}/hr (demo reference). You set your own rate.</p>}
          <label className="block"><span className="label">Inspection / visiting charge for quotation jobs (Rs.)</span><input type="number" min={0} step={50} className="field" value={d.inspectionFee} onChange={(e) => set({ inspectionFee: Math.max(0, +e.target.value) })} /><span className="mt-1 block text-[12px] text-muted">Shown to customers before they confirm. Use 0 for free inspection.</span></label>
          <label className="block"><span className="label">Short professional description</span><textarea className="field min-h-[96px]" maxLength={300} value={d.bio} onChange={(e) => set({ bio: e.target.value })} placeholder="What you’re best at, how you work, areas you cover…" /></label>
          <Card className="flex gap-3 p-4"><Briefcase className="h-5 w-5 shrink-0 text-brand-600" /><p className="text-[13px] text-muted">Next you’ll verify your identity with your CNIC. You can receive jobs only after verification.</p></Card>
          <label className="flex items-start gap-3 text-[13.5px] text-muted"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" /><span>I agree to the <button type="button" className="font-semibold text-brand-600 underline" onClick={() => setLegal('terms')}>Terms of Service</button> and <button type="button" className="font-semibold text-brand-600 underline" onClick={() => setLegal('privacy')}>Privacy Policy</button>, and confirm I am 18 or older.</span></label>
          <LegalSheet page={legal} onClose={() => setLegal(null)} />
        </div>
      )}
    </Shell>
  );
}

/* ---------------- Admin login ---------------- */
function AdminLogin({ onBack }: { onBack: () => void }) {
  const [phone, setPhone] = useState(''); const [pass, setPass] = useState(''); const [otp, setOtp] = useState('');
  const [sent, setSent] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async () => {
    setErr(''); setBusy(true);
    try {
      if (!sent) {
        const n = api.normalizePhone(phone); if (!n) throw new Error('Enter a valid mobile number.');
        if (pass.length < 8) throw new Error('Enter the administrator passcode.');
        const r = await api.requestOtp(n); setSent(r.demoCode ?? 'sms');
      } else await api.adminSignIn(phone, pass, otp);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Staff sign-in" onBack={onBack} footer={<Button variant="navy" block size="lg" loading={busy} onClick={go}>{sent ? 'Sign in' : 'Continue'}</Button>}>
      <div className="space-y-4 anim-rise">
        <div className="flex items-start gap-3 rounded-2xl bg-navy-900 p-4 text-white"><Lock className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" /><p className="text-[13.5px] text-white/80">Developer &amp; admin access requires an administrator account, passcode and a one-time code. Regular users cannot enable developer mode.</p></div>
        <label className="block"><span className="label">Admin mobile number</span><input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 300 0000000" disabled={!!sent} /></label>
        <label className="block"><span className="label">Passcode</span><input type="password" className="field" value={pass} onChange={(e) => setPass(e.target.value)} disabled={!!sent} /></label>
        {sent && <label className="block"><span className="label">One-time code {sent !== 'sms' && <SimTag className="ms-1">Demo SMS: {sent}</SimTag>}</span><input inputMode="numeric" className="field font-mono tracking-widest" value={otp} onChange={(e) => setOtp(e.target.value)} /></label>}
        {err && <p className="text-[13px] text-red-600">{err}</p>}
        {LOCAL_DEMO ? <div className="rounded-xl border border-dashed border-amber-400 p-3 text-[12.5px] text-muted"><b>Web demo credentials:</b> 0300 0000000 · passcode <code className="font-mono">{DEMO.adminPasscode}</code>. <button className="font-semibold text-brand-600" onClick={() => { setPhone('03000000000'); setPass(DEMO.adminPasscode); }}>Fill</button><span className="mt-1 block">This browser-only demo has its own sample data. The Android app uses a separate, secret passcode checked on the server.</span></div>
          : <p className="text-[12px] text-muted">The passcode is checked on the server and never stored in the app. Repeated wrong attempts lock the code.</p>}
      </div>
    </Shell>
  );
}
