import React from 'react';
import { ArrowLeft, Bell, MessageCircle } from 'lucide-react';
import { back, push } from '../lib/router';
import { useDB, useUI } from '../lib/store';
import { cx } from './ui';

export function Page({ title, children, actions, footer, sub }: { title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; actions?: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col screen-enter">
      <div className="sticky top-0 z-20 flex items-center gap-1 border-b border-line bg-surface/90 px-2 py-2.5 backdrop-blur">
        <button onClick={back} aria-label="Back" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-sunken"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /></button>
        <div className="min-w-0 flex-1"><div className="truncate text-[16.5px] font-bold">{title}</div>{sub && <div className="truncate text-[12.5px] text-muted">{sub}</div>}</div>
        {actions}
      </div>
      <div className="flex-1">{children}</div>
      {footer && <div className="sticky bottom-0 z-20 border-t border-line bg-surface/95 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur">{footer}</div>}
    </div>
  );
}

export function HeaderIcons({ light }: { light?: boolean }) {
  const me = useUI().userId;
  const unreadN = useDB((d) => d.notifications.filter((n) => n.userId === me && !n.read).length);
  const unreadM = useDB((d) => d.threads.filter((t) => me && t.members.includes(me) && t.updatedAt > (t.lastRead[me] ?? 0) && d.messages.some((m) => m.threadId === t.id && m.from !== me && m.at > (t.lastRead[me] ?? 0))).length);
  const cls = cx('relative grid h-10 w-10 place-items-center rounded-full', light ? 'text-white hover:bg-white/10' : 'hover:bg-sunken');
  return (
    <div className="flex items-center">
      <button className={cls} aria-label="Messages" onClick={() => push({ name: 'messages' })}><MessageCircle className="h-5 w-5" />{unreadM > 0 && <Dot n={unreadM} />}</button>
      <button className={cls} aria-label="Notifications" onClick={() => push({ name: 'notifications' })}><Bell className="h-5 w-5" />{unreadN > 0 && <Dot n={unreadN} />}</button>
    </div>
  );
}
const Dot = ({ n }: { n: number }) => <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10.5px] font-bold text-white ring-2 ring-navy-950/0">{n > 9 ? '9+' : n}</span>;

export function BottomNav({ items, active, onChange }: { items: { id: string; label: string; icon: React.ReactNode; badge?: number }[]; active: string; onChange: (id: string) => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="flex">
        {items.map((it) => (
          <button key={it.id} onClick={() => onChange(it.id)} className={cx('relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11.5px] font-semibold transition', active === it.id ? 'text-brand-600' : 'text-muted hover:text-ink')}>
            <span className={cx('grid h-8 w-14 place-items-center rounded-full transition', active === it.id && 'bg-brand-50 dark:bg-brand-500/10')}>{it.icon}</span>
            {it.label}
            {!!it.badge && <span className="absolute left-1/2 top-1.5 ms-3 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{it.badge}</span>}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function Announcement() {
  const me = useUI().userId;
  const role = useDB((d) => d.users.find((u) => u.id === me)?.role);
  const a = useDB((d) => d.settings.announcements.find((x) => x.audience === 'all' || (x.audience === 'customers' ? role === 'customer' : role === 'worker')));
  const [hidden, setHidden] = React.useState<string | null>(null);
  if (!a || hidden === a.id) return null;
  return (
    <div className="mx-4 mt-3 flex items-start gap-2 rounded-2xl bg-sky-50 p-3 text-[13px] text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
      <span>📢</span><span className="flex-1">{a.text}</span><button className="text-sky-700/60" onClick={() => setHidden(a.id)} aria-label="Dismiss">✕</button>
    </div>
  );
}
