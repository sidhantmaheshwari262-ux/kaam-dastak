import { MapPin, Briefcase } from 'lucide-react';
import type { User, WorkerProfile } from '../lib/types';
import { serviceById } from '../lib/constants';
import { pkr } from '../lib/pricing';
import { push } from '../lib/router';
import { useT } from '../lib/i18n';
import { Avatar, Button, Card, Pill, Stars, VerifiedBadge, cx } from './ui';

export function WorkerCard({ w, u, km, compact }: { w: WorkerProfile; u: User; km: number; compact?: boolean }) {
  const t = useT();
  const s = serviceById(w.services[0]);
  if (compact) {
    return (
      <button onClick={() => push({ name: 'worker', id: u.id })} className="w-[168px] shrink-0 rounded-2xl border border-line bg-surface p-3 text-left shadow-card transition hover:-translate-y-0.5">
        <div className="relative w-fit"><Avatar name={u.name} src={u.photo} size={52} />{w.available && <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-surface bg-emerald-500" />}</div>
        <div className="mt-2 flex items-center gap-1"><span className="truncate text-[14.5px] font-bold">{u.name}</span>{w.verification === 'verified' && <VerifiedBadge />}</div>
        <div className="text-[12.5px] text-muted">{s.name} · {km} km</div>
        <div className="mt-1.5 flex items-center justify-between text-[12.5px]"><span className="flex items-center gap-1 font-semibold">★ {w.ratingAvg || 'New'}</span><span className="font-bold text-brand-700 dark:text-brand-400">{pkr(w.hourlyRate)}<span className="font-normal text-muted">/hr</span></span></div>
      </button>
    );
  }
  return (
    <Card className="p-4 anim-rise">
      <div className="flex gap-3.5">
        <div className="relative h-fit"><Avatar name={u.name} src={u.photo} size={60} />{w.available && <span className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface bg-emerald-500" />}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1"><span className="truncate text-[16px] font-bold">{u.name}</span>{w.verification === 'verified' && <VerifiedBadge />}</div>
          <div className="text-[13.5px] text-muted">{w.services.map((x) => serviceById(x).name).join(' · ')}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
            <span className="flex items-center gap-1"><Stars value={w.ratingAvg} size={12} /><b className="text-ink">{w.ratingAvg || 'New'}</b>({w.ratingCount})</span>
            <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{km} {t('km')}</span>
            <span className="flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" />{w.jobsDone} {t('jobs')}</span>
          </div>
        </div>
        <div className="text-end">
          <div className="text-[16px] font-extrabold text-brand-700 dark:text-brand-400">{pkr(w.hourlyRate)}</div>
          <div className="text-[11.5px] text-muted">{t('perHour')}</div>
          <Pill tone={w.available ? 'green' : 'gray'} className="mt-1.5">{w.available ? t('available') : t('unavailable')}</Pill>
        </div>
      </div>
      <div className="mt-3.5 grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={() => push({ name: 'worker', id: u.id })}>{t('viewProfile')}</Button>
        <Button size="sm" disabled={!w.available} className={cx(!w.available && 'opacity-60')} onClick={() => push({ name: 'book', workerId: u.id, service: w.services[0] })}>{w.available ? t('hireNow') : t('unavailable')}</Button>
      </div>
    </Card>
  );
}
