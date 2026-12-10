import { CalendarClock, MessageCircle, Bell, Settings, LifeBuoy, LogOut, Users, MapPin, Pencil, ShieldCheck, Star } from 'lucide-react';
import { cityById } from '../../lib/constants';
import { useDB, useUI } from '../../lib/store';
import { push, resetNav } from '../../lib/router';
import { useT } from '../../lib/i18n';
import * as api from '../../services/api';
import { DEMO } from '../../lib/seed';
import { Avatar, Card, Pill, SimTag, VerifiedBadge, confirmDialog, toast, toastError, cx } from '../../components/ui';
import { useState } from 'react';
import { demoLogin } from '../auth/Auth';
import { HeaderIcons } from '../../components/layout';
import { SettingRow } from './SharedScreens';

/** Profile tab for customers and workers. */
export function ProfileTab() {
  const t = useT(); const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId)!);
  const w = useDB((d) => d.workers.find((x) => x.userId === ui.userId));
  const counts = useDB((d) => ({
    active: d.bookings.filter((b) => (b.customerId === me.id || b.workerId === me.id) && !['paid', 'cancelled', 'declined'].includes(b.status)).length,
    unread: d.notifications.filter((n) => n.userId === me.id && !n.read).length,
  }));
  const demoUsers = me.demo ? [{ id: DEMO.customerId, name: 'Ayesha Khan', role: 'customer', phone: '+923001234567' }, { id: DEMO.workerId, name: 'Bilal Ahmed', role: 'worker', phone: '+923211234567' }, { id: DEMO.pendingWorkerId, name: 'Kashif Memon', role: 'worker', phone: '+923331234567' }].filter((u) => u.id !== me.id) : [];
  const [switching, setSwitching] = useState<string | null>(null);
  const logout = async () => { if (await confirmDialog({ title: 'Log out?', confirm: t('logout') })) { await api.signOut(); resetNav(); toast('Logged out'); } };
  return (
    <div className="pb-28">
      <div className="bg-navy-950 px-4 pb-6 pt-[max(12px,env(safe-area-inset-top))] text-white">
        <div className="flex justify-end"><HeaderIcons light /></div>
        <div className="flex items-center gap-4">
          <Avatar name={me.name} src={me.photo} size={72} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[20px] font-extrabold">{me.name}{w?.verification === 'verified' && <VerifiedBadge />}</div>
            <div className="text-[13px] text-white/60">{api.maskPhone(me.phone)} · private</div>
            <div className="mt-0.5 flex items-center gap-1 text-[13px] text-white/60"><MapPin className="h-3.5 w-3.5" />{me.locality}, {cityById(me.city).name}</div>
          </div>
        </div>
        {me.demo && <div className="mt-3"><SimTag className="!bg-transparent !text-amber-200">Demo account · fictional data</SimTag></div>}
      </div>
      <div className="space-y-4 p-4">
        <Card className="divide-y divide-line">
          <SettingRow icon={<Pencil className="h-5 w-5" />} label={me.role === 'worker' ? 'Edit professional profile' : 'Edit profile'} onClick={() => push({ name: 'editProfile' })} />
          {me.role === 'worker' && <SettingRow icon={<ShieldCheck className="h-5 w-5" />} label="Identity verification" sub={w?.verification === 'verified' ? 'Verified' : w?.verification === 'pending' ? 'Pending review' : 'Not verified'} onClick={() => push({ name: 'verify' })}><Pill tone={w?.verification === 'verified' ? 'blue' : w?.verification === 'pending' ? 'yellow' : 'red'}>{w?.verification}</Pill></SettingRow>}
          {me.role === 'worker' && <SettingRow icon={<Star className="h-5 w-5" />} label="My reviews" sub={`${w?.ratingAvg || '–'} ★ from ${w?.ratingCount} reviews`} onClick={() => push({ name: 'reviews', workerId: me.id })} />}
          <SettingRow icon={<CalendarClock className="h-5 w-5" />} label={t('bookings')} sub={counts.active ? `${counts.active} active` : undefined} onClick={() => push({ name: 'bookings' })} />
          <SettingRow icon={<MessageCircle className="h-5 w-5" />} label={t('messages')} onClick={() => push({ name: 'messages' })} />
          <SettingRow icon={<Bell className="h-5 w-5" />} label={t('notifications')} sub={counts.unread ? `${counts.unread} unread` : undefined} onClick={() => push({ name: 'notifications' })} />
        </Card>
        <Card className="divide-y divide-line">
          <SettingRow icon={<Settings className="h-5 w-5" />} label={`${t('settings')} & ${t('privacy').toLowerCase()}`} sub="Language, dark mode, data saver, account" onClick={() => push({ name: 'settings' })} />
          <SettingRow icon={<LifeBuoy className="h-5 w-5" />} label={t('safety')} sub="Emergency numbers, report, support" onClick={() => push({ name: 'safety' })} />
        </Card>
        {demoUsers.length > 0 && (
          <Card className="border-dashed !border-amber-400 p-4">
            <div className="mb-2 flex items-center gap-2 text-[13.5px] font-bold"><Users className="h-4 w-4" />Switch demo account <SimTag>Sandbox</SimTag></div>
            <div className="space-y-1.5">{demoUsers.map((u) => <button key={u.id} disabled={!!switching} onClick={async () => { setSwitching(u.id); try { await api.signOut(); await demoLogin(u.phone, u.name); resetNav(); } catch (e) { toastError(e); } finally { setSwitching(null); } }} className={cx('flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-sunken disabled:opacity-60')}><Avatar name={u.name} size={32} /><span className="flex-1 text-[14px] font-medium">{u.name}</span>{switching === u.id ? <span className="text-[12px] text-muted">Switching…</span> : <Pill>{u.role}</Pill>}</button>)}</div>
          </Card>
        )}
        <button onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3 font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"><LogOut className="h-5 w-5" />{t('logout')}</button>
      </div>
    </div>
  );
}
