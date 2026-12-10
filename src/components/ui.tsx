import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { BadgeCheck, Loader2, Star, X, FlaskConical, Info, Zap, Droplets, Hammer, PaintRoller, AirVent, WashingMachine, Wrench, Sparkles, Sprout, BrickWall, Flame, Scissors, Drill } from 'lucide-react';

// Explicit map keeps the bundle small (no wildcard icon import).
const SERVICE_ICONS: Record<ServiceId, React.ComponentType<{ className?: string }>> = {
  electrician: Zap, plumber: Droplets, carpenter: Hammer, painter: PaintRoller, ac: AirVent, appliance: WashingMachine,
  mechanic: Wrench, cleaner: Sparkles, gardener: Sprout, mason: BrickWall, welder: Flame, tailor: Scissors, handyman: Drill,
};
import type { ServiceId } from '../lib/types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ---------------- Button ---------------- */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'navy' | 'outline'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: React.ReactNode; block?: boolean };
export function Button({ variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, ...rest }: BtnProps) {
  const v = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 shadow-sm shadow-brand-600/20',
    navy: 'bg-navy-900 text-white hover:bg-navy-800 dark:bg-navy-700 dark:hover:bg-navy-800',
    secondary: 'bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-500/10 dark:text-brand-400',
    outline: 'border border-line bg-surface text-ink hover:bg-sunken',
    ghost: 'text-ink hover:bg-sunken',
    danger: 'bg-red-600 text-white hover:bg-red-700',
  }[variant];
  const s = { sm: 'h-9 px-3 text-[13px] rounded-lg gap-1.5', md: 'h-11 px-4 text-[15px] rounded-xl gap-2', lg: 'h-13 py-3.5 px-5 text-base rounded-2xl gap-2' }[size];
  return (
    <button {...rest} disabled={disabled || loading} className={cx('inline-flex items-center justify-center font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none', v, s, block && 'w-full', className)}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export const Card = ({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) => (
  <div {...rest} className={cx('rounded-2xl border border-line bg-surface shadow-card', className)}>{children}</div>
);

export function Pill({ children, tone = 'gray', className }: { children: React.ReactNode; tone?: 'gray' | 'green' | 'yellow' | 'red' | 'blue' | 'navy'; className?: string }) {
  const t = {
    gray: 'bg-sunken text-muted', green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
    yellow: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', red: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
    blue: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300', navy: 'bg-navy-900 text-white',
  }[tone];
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold', t, className)}>{children}</span>;
}

/** Blue identity badge. Identity ≠ qualification, so the tooltip says so. */
export function VerifiedBadge({ withText, className }: { withText?: boolean; className?: string }) {
  return (
    <span title="Identity verified (CNIC). This confirms who the worker is, not their professional qualifications." className={cx('inline-flex items-center gap-1 text-sky-600 dark:text-sky-400', className)}>
      <BadgeCheck className="h-[18px] w-[18px] fill-sky-500 text-white dark:text-navy-950" strokeWidth={2.2} />
      {withText && <span className="text-[12px] font-semibold">ID verified</span>}
    </span>
  );
}

export function SimTag({ children = 'Simulated', className }: { children?: React.ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md border border-dashed border-amber-400/70 bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-amber-700 dark:bg-amber-500/10 dark:text-amber-300', className)}><FlaskConical className="h-3 w-3" />{children}</span>;
}

export function Stars({ value, size = 14, onChange }: { value: number; size?: number; onChange?: (n: number) => void }) {
  return (
    <span className="inline-flex items-center gap-0.5" role={onChange ? 'radiogroup' : undefined}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(n)} aria-label={`${n} star`} className={cx(!onChange && 'cursor-default', onChange && 'p-0.5')}>
          <Star style={{ width: size, height: size }} className={n <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-line fill-line'} />
        </button>
      ))}
    </span>
  );
}

const AVATAR_COLORS = ['from-emerald-500 to-teal-600', 'from-sky-500 to-indigo-600', 'from-amber-500 to-orange-600', 'from-rose-500 to-pink-600', 'from-violet-500 to-purple-600', 'from-cyan-500 to-blue-600', 'from-lime-500 to-green-600'];
export function Avatar({ name, src, size = 48, className }: { name: string; src?: string; size?: number; className?: string }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const color = AVATAR_COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLORS.length];
  if (src) return <img src={src} alt={name} style={{ width: size, height: size }} className={cx('shrink-0 rounded-full object-cover', className)} />;
  return <div aria-label={name} style={{ width: size, height: size, fontSize: size * 0.36 }} className={cx('grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-white', color, className)}>{initials}</div>;
}

export function ServiceIcon({ id, className }: { id: ServiceId; className?: string }) {
  const Comp = SERVICE_ICONS[id] ?? Wrench;
  return <Comp className={className} />;
}

export function Spinner({ label }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-8 text-muted"><Loader2 className="h-5 w-5 animate-spin text-brand-600" />{label && <span className="text-sm">{label}</span>}</div>;
}
export const Skeleton = ({ className }: { className?: string }) => <div className={cx('animate-pulse rounded-xl bg-sunken', className)} />;

export function Empty({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center anim-rise">
      <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-sunken text-muted">{icon ?? <Info className="h-6 w-6" />}</div>
      <div className="font-semibold">{title}</div>
      {text && <p className="mt-1 max-w-xs text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50', checked ? 'bg-brand-600' : 'bg-line')}>
      <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string }) {
  return (
    <div className={cx('flex rounded-xl bg-sunken p-1', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} className={cx('flex-1 rounded-lg px-3 py-2 text-[13.5px] font-semibold transition', value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>{o.label}</button>
      ))}
    </div>
  );
}

export function SectionTitle({ title, action, className }: { title: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return <div className={cx('mb-3 flex items-center justify-between gap-3', className)}><h2 className="text-[17px] font-bold tracking-tight">{title}</h2>{action}</div>;
}

export function Row({ label, value, strong, muted }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return <div className={cx('flex items-center justify-between gap-3 py-1.5 text-[14px]', strong && 'border-t border-line pt-2.5 text-[15.5px] font-bold', muted && 'text-muted')}><span>{label}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{value}</span></div>;
}

/* ---------------- Sheet / modal ---------------- */
const openSheets: (() => void)[] = [];
/** Close the top-most open sheet (used by the Android back button). */
export function closeTopSheet() { const f = openSheets[openSheets.length - 1]; if (f) { f(); return true; } return false; }
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    openSheets.push(onClose);
    return () => { window.removeEventListener('keydown', k); const i = openSheets.lastIndexOf(onClose); if (i >= 0) openSheets.splice(i, 1); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-navy-950/50 backdrop-blur-[2px] anim-fade" onClick={onClose} />
      <div className={cx('relative flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-surface shadow-2xl anim-sheet sm:rounded-3xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="text-[17px] font-bold">{title}</div>
          <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full hover:bg-sunken"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3.5 pb-[max(14px,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- Toasts ---------------- */
type Toast = { id: number; text: string; tone: 'ok' | 'err' | 'info'; sticky?: boolean };
let toasts: Toast[] = []; const tl = new Set<() => void>();
const emit = () => tl.forEach((l) => l());
export function toast(text: string, tone: Toast['tone'] = 'ok', ms = 3200) {
  if (toasts.some((t) => t.text === text)) return;
  const id = Date.now() + Math.random();
  toasts = [...toasts, { id, text, tone }]; emit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, ms);
}
export const toastError = (e: unknown) => toast((e as Error)?.message ?? 'Something went wrong. Please try again.', 'err', 4500);
export function Toaster() {
  const list = useSyncExternalStore((cb) => { tl.add(cb); return () => tl.delete(cb); }, () => toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={cx('pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-[14px] font-medium shadow-xl anim-rise', t.tone === 'err' ? 'bg-red-600 text-white' : t.tone === 'info' ? 'bg-navy-900 text-white' : 'bg-brand-700 text-white')}>{t.text}</div>
      ))}
    </div>
  );
}

/* ---------------- Confirm dialog (promise based) ---------------- */
type ConfirmReq = { title: string; body?: React.ReactNode; confirm?: string; danger?: boolean; resolve: (v: boolean) => void };
let confirmReq: ConfirmReq | null = null; const cl = new Set<() => void>();
export function confirmDialog(p: Omit<ConfirmReq, 'resolve'>) {
  return new Promise<boolean>((resolve) => { confirmReq = { ...p, resolve }; cl.forEach((l) => l()); });
}
export function ConfirmHost() {
  const req = useSyncExternalStore((cb) => { cl.add(cb); return () => cl.delete(cb); }, () => confirmReq);
  const close = (v: boolean) => { req?.resolve(v); confirmReq = null; cl.forEach((l) => l()); };
  return (
    <Sheet open={!!req} onClose={() => close(false)} title={req?.title}
      footer={<div className="flex gap-2"><Button variant="outline" block onClick={() => close(false)}>Cancel</Button><Button variant={req?.danger ? 'danger' : 'primary'} block onClick={() => close(true)}>{req?.confirm ?? 'Confirm'}</Button></div>}>
      <div className="text-[14.5px] text-muted">{req?.body}</div>
    </Sheet>
  );
}

/** Runs an async action with loading state and error toast. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => unknown, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok); return true; } catch (e) { toastError(e); return false; } finally { setBusy(null); }
  };
  return { busy, run };
}

export const timeAgo = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
};
export const fmtDate = (t: number | string) => new Date(t).toLocaleString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Read a picked image, downscale it (low-bandwidth) and return a JPEG data URL. */
export function readImage(file: File, max = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Please choose an image file.'));
    if (file.size > 12 * 1024 * 1024) return reject(new Error('Image is larger than 12 MB.'));
    const r = new FileReader();
    r.onerror = () => reject(new Error('Could not read the image.'));
    r.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not open the image.'));
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.72));
      };
      img.src = r.result as string;
    };
    r.readAsDataURL(file);
  });
}
