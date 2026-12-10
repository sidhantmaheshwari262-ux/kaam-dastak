import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Briefcase, MapPin, Clock, ShieldCheck, Award, ImagePlus, Send, Bell, Phone, LifeBuoy, Ban, Flag, Trash2, Moon, Languages, Gauge, LogOut, ChevronRight, Lock, FileText, Info } from 'lucide-react';
import { serviceById, cityById, EMERGENCY, INTEGRATIONS } from '../../lib/constants';
import { useDB, useUI, setUI } from '../../lib/store';
import { push, openLink } from '../../lib/router';
import { pkr } from '../../lib/pricing';
import { useT } from '../../lib/i18n';
import * as api from '../../services/api';
import { Avatar, Button, Card, Empty, Pill, SectionTitle, Sheet, SimTag, Stars, Toggle, VerifiedBadge, confirmDialog, cx, readImage, timeAgo, toast, toastError, useAction } from '../../components/ui';
import { Page } from '../../components/layout';
import { ReportSheet } from './BookingScreens';

/* ============================ Worker public profile ============================ */
export function WorkerProfileView({ id }: { id: string }) {
  const me = useUI().userId!;
  const u = useDB((d) => d.users.find((x) => x.id === id));
  const w = useDB((d) => d.workers.find((x) => x.userId === id));
  const reviews = useDB((d) => d.reviews.filter((r) => r.workerId === id).slice(0, 5));
  const reviewers = useDB((d) => d.users);
  const viewer = useDB((d) => d.users.find((x) => x.id === me));
  const [report, setReport] = useState(false);
  if (!u || !w) return <Page title="Worker"><Empty title="This profile is no longer available" /></Page>;
  const blocked = viewer?.blocked.includes(id);
  const aspects = reviews.length ? (['quality', 'behaviour', 'punctuality', 'pricing', 'communication'] as const).map((k) => [k, reviews.reduce((s, r) => s + r.aspects[k], 0) / reviews.length] as const) : [];
  const isCustomer = viewer?.role === 'customer';
  return (
    <Page title={u.name} sub={w.services.map((s) => serviceById(s).name).join(' · ')}
      footer={isCustomer && <div className="flex gap-2"><Button variant="outline" icon={<MessageCircle className="h-4 w-4" />} onClick={() => { try { push({ name: 'thread', id: api.openThread(id) }); } catch (e) { toastError(e); } }} disabled={blocked}>Message</Button><Button block disabled={!w.available || w.verification !== 'verified' || blocked} onClick={() => push({ name: 'book', workerId: id, service: w.services[0] })}>{w.available ? 'Hire now' : 'Currently unavailable'}</Button></div>}>
      <div className="pb-8">
        <div className="bg-gradient-to-b from-brand-50 to-bg px-4 pb-4 pt-5 dark:from-brand-500/10">
          <div className="flex items-center gap-4">
            <div className="relative"><Avatar name={u.name} src={u.photo} size={84} />{w.available && <span className="absolute bottom-1 right-1 h-4 w-4 rounded-full border-[3px] border-bg bg-emerald-500" />}</div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[20px] font-extrabold">{u.name}{w.verification === 'verified' && <VerifiedBadge />}</div>
              <div className="flex items-center gap-1 text-[13.5px] text-muted"><MapPin className="h-3.5 w-3.5" />{u.locality}, {cityById(u.city).name} · covers {w.radiusKm} km</div>
              <div className="mt-1 flex items-center gap-1.5 text-[13.5px]"><Stars value={w.ratingAvg} /><b>{w.ratingAvg || 'New'}</b><span className="text-muted">({w.ratingCount} reviews)</span></div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <Stat label="Hourly rate" value={pkr(w.hourlyRate)} /><Stat label="Experience" value={`${w.experience} yrs`} /><Stat label="Jobs done" value={String(w.jobsDone)} />
          </div>
        </div>
        <div className="space-y-4 px-4">
          <Card className="space-y-2.5 p-4 text-[13.5px]">
            <div className="flex items-start gap-2.5"><ShieldCheck className={cx('mt-0.5 h-5 w-5 shrink-0', w.verification === 'verified' ? 'text-sky-500' : 'text-muted')} /><div><b>{w.verification === 'verified' ? 'Identity verified' : w.verification === 'pending' ? 'Identity verification pending' : 'Identity not verified'}</b><div className="text-muted">CNIC checked against the verification provider. This confirms identity only, not trade skills.</div></div></div>
            <div className="flex items-start gap-2.5"><Award className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" /><div><b>Professional qualification: {w.qualification === 'certified' ? 'certificate on file' : w.qualification === 'self_declared' ? 'self-declared' : 'not submitted'}</b><div className="text-muted">Qualifications are checked separately from identity.</div></div></div>
            <div className="flex items-start gap-2.5"><Clock className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" /><div><b>{w.available ? 'Available now' : 'Not taking jobs right now'}</b><div className="text-muted">Inspection charge for quotations: {w.inspectionFee ? pkr(w.inspectionFee) : 'free'}</div></div></div>
          </Card>
          <div><SectionTitle title="About" /><p className="text-[14.5px] leading-relaxed text-muted" dir="auto">{w.bio || 'No description yet.'}</p></div>
          <div><SectionTitle title="Skills" /><div className="flex flex-wrap gap-2">{w.skills.map((s) => <Pill key={s} tone="green">{s}</Pill>)}</div></div>
          {w.portfolio.length > 0 && <div><SectionTitle title="Previous work" /><Portfolio items={w.portfolio} /></div>}
          <div>
            <SectionTitle title={`Reviews (${w.ratingCount})`} action={w.ratingCount > 5 && <button className="text-[13.5px] font-semibold text-brand-600" onClick={() => push({ name: 'reviews', workerId: id })}>See all</button>} />
            {aspects.length > 0 && <Card className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1.5 p-4 text-[13px]">{aspects.map(([k, v]) => <div key={k} className="flex items-center justify-between capitalize"><span className="text-muted">{k === 'pricing' ? 'Pricing transparency' : k}</span><b>{v.toFixed(1)}</b></div>)}</Card>}
            {reviews.length ? <div className="space-y-2.5">{reviews.map((r) => <ReviewItem key={r.id} r={r} name={reviewers.find((x) => x.id === r.customerId)?.name.split(' ')[0] ?? r.reviewerName ?? 'Customer'} />)}</div> : <p className="text-[14px] text-muted">No reviews yet.</p>}
          </div>
          {isCustomer && <div className="flex gap-2 pt-2"><Button variant="ghost" size="sm" icon={<Flag className="h-4 w-4" />} onClick={() => setReport(true)}>Report</Button><Button variant="ghost" size="sm" icon={<Ban className="h-4 w-4" />} onClick={async () => { if (blocked || await confirmDialog({ title: `Block ${u.name.split(' ')[0]}?`, body: 'They will not appear in your search and cannot message you.', danger: true, confirm: 'Block' })) { api.setBlocked(id, !blocked); toast(blocked ? 'Unblocked' : 'Blocked'); } }}>{blocked ? 'Unblock' : 'Block'}</Button></div>}
        </div>
      </div>
      <ReportSheet open={report} onClose={() => setReport(false)} targetId={id} />
    </Page>
  );
}
const Stat = ({ label, value }: { label: string; value: string }) => <div className="rounded-2xl bg-surface p-2.5 shadow-card"><div className="text-[15.5px] font-extrabold">{value}</div><div className="text-[11.5px] text-muted">{label}</div></div>;
export function Portfolio({ items, onRemove }: { items: { id: string; caption: string; image?: string; hue: number }[]; onRemove?: (id: string) => void }) {
  const ds = useUI().dataSaver;
  return (
    <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4">
      {items.map((p) => (
        <div key={p.id} className="relative w-40 shrink-0">
          {p.image && !ds ? <img src={p.image} alt={p.caption} className="h-28 w-40 rounded-2xl object-cover" />
            : <div className="grid h-28 w-40 place-items-center rounded-2xl text-[11px] font-semibold text-white/90" style={{ background: `linear-gradient(135deg, hsl(${p.hue} 55% 45%), hsl(${(p.hue + 40) % 360} 60% 30%))` }}>{ds && p.image ? 'Image hidden (data saver)' : 'Work sample (demo)'}</div>}
          <div className="mt-1 truncate text-[12.5px] text-muted">{p.caption}</div>
          {onRemove && <button onClick={() => onRemove(p.id)} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/50 text-white" aria-label="Remove"><Trash2 className="h-3.5 w-3.5" /></button>}
        </div>
      ))}
    </div>
  );
}
export function ReviewItem({ r, name, onReply }: { r: import('../../lib/types').Review; name: string; onReply?: () => void }) {
  return (
    <Card className="p-3.5">
      <div className="flex items-center justify-between"><div className="flex items-center gap-2"><Avatar name={name} size={30} /><b className="text-[14px]">{name}</b></div><span className="text-[12px] text-muted">{timeAgo(r.at)}</span></div>
      <div className="mt-1.5"><Stars value={r.stars} size={13} /></div>
      {r.text && <p className="mt-1 text-[14px]" dir="auto">{r.text}</p>}
      {r.reply ? <p className="mt-2 rounded-xl bg-sunken p-2.5 text-[13px]"><b>Worker’s response:</b> {r.reply}</p> : onReply && <button onClick={onReply} className="mt-2 text-[13px] font-semibold text-brand-600">Respond professionally</button>}
    </Card>
  );
}
export function ReviewsScreen({ workerId }: { workerId: string }) {
  const reviews = useDB((d) => d.reviews.filter((r) => r.workerId === workerId));
  const users = useDB((d) => d.users);
  return <Page title="All reviews"><div className="space-y-2.5 p-4">{reviews.map((r) => <ReviewItem key={r.id} r={r} name={users.find((x) => x.id === r.customerId)?.name.split(' ')[0] ?? r.reviewerName ?? 'Customer'} />)}</div></Page>;
}

/* ============================ Messages ============================ */
export function MessagesScreen() {
  const me = useUI().userId!;
  const threads = useDB((d) => d.threads.filter((t) => t.members.includes(me)).sort((a, b) => b.updatedAt - a.updatedAt));
  const users = useDB((d) => d.users); const msgs = useDB((d) => d.messages);
  const bookings = useDB((d) => d.bookings);
  return (
    <Page title="Messages" sub="Phone numbers stay private">
      <div className="divide-y divide-line">
        {threads.length ? threads.map((t) => {
          const other = users.find((u) => u.id === t.members.find((m) => m !== me));
          const last = msgs.filter((m) => m.threadId === t.id).slice(-1)[0];
          const unread = msgs.some((m) => m.threadId === t.id && m.from !== me && m.at > (t.lastRead[me] ?? 0));
          const b = bookings.find((x) => x.id === t.bookingId);
          return (
            <button key={t.id} onClick={() => push({ name: 'thread', id: t.id })} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-sunken">
              <Avatar name={other?.name ?? 'User'} src={other?.photo} size={48} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2"><span className={cx('truncate', unread ? 'font-bold' : 'font-semibold')}>{other?.name ?? 'Deleted user'}</span><span className="shrink-0 text-[11.5px] text-muted">{last ? timeAgo(last.at) : ''}</span></div>
                <div className="truncate text-[12px] text-brand-700 dark:text-brand-400">{b ? serviceById(b.service).name + ' booking' : 'Enquiry'}</div>
                <div className={cx('truncate text-[13.5px]', unread ? 'text-ink' : 'text-muted')}>{last ? (last.kind === 'image' ? '📷 Photo' : last.text) : 'No messages yet'}</div>
              </div>
              {unread && <span className="h-2.5 w-2.5 rounded-full bg-brand-500" />}
            </button>
          );
        }) : <Empty icon={<MessageCircle className="h-6 w-6" />} title="No conversations yet" text="Chats with workers and customers appear here." />}
      </div>
    </Page>
  );
}

export function ThreadScreen({ id }: { id: string }) {
  const me = useUI().userId!;
  const t = useDB((d) => d.threads.find((x) => x.id === id));
  const msgs = useDB((d) => d.messages.filter((m) => m.threadId === id));
  const other = useDB((d) => d.users.find((u) => u.id === t?.members.find((m) => m !== me)));
  const meU = useDB((d) => d.users.find((u) => u.id === me));
  const booking = useDB((d) => d.bookings.find((b) => b.id === t?.bookingId));
  const [text, setText] = useState('');
  const [menu, setMenu] = useState(false); const [report, setReport] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); api.markThreadRead(id); }, [msgs.length, id]);
  if (!t || !t.members.includes(me)) return <Page title="Chat"><Empty icon={<Lock className="h-6 w-6" />} title="Conversation not found" /></Page>;
  const blocked = meU?.blocked.includes(other?.id ?? '');
  const send = (img?: string) => { try { api.sendMessage(id, text, img); setText(''); } catch (e) { toastError(e); } };
  return (
    <Page title={other?.name ?? 'Deleted user'} sub={booking ? `${serviceById(booking.service).name} · #${booking.id.slice(-6).toUpperCase()}` : 'Enquiry'}
      actions={<button onClick={() => setMenu(true)} className="me-1 rounded-full px-3 py-2 text-[13px] font-semibold hover:bg-sunken">More</button>}
      footer={blocked ? <div className="text-center text-[13.5px] text-muted">You blocked this user. <button className="font-semibold text-brand-600" onClick={() => api.setBlocked(other!.id, false)}>Unblock</button></div> : (
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-sunken" aria-label="Send photo"><ImagePlus className="h-5 w-5 text-muted" /><input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) try { send(await readImage(f, 640)); } catch (er) { toastError(er); } e.target.value = ''; }} /></label>
          <input dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" className="field flex-1 !rounded-full" />
          <button type="submit" disabled={!text.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-600 text-white disabled:opacity-40" aria-label="Send"><Send className="h-5 w-5 rtl:rotate-180" /></button>
        </form>)}>
      <div className="space-y-2 px-3 py-4">
        {booking && <button onClick={() => push({ name: 'booking', id: booking.id })} className="mx-auto mb-2 flex items-center gap-2 rounded-full bg-sunken px-3 py-1.5 text-[12.5px] font-semibold"><FileText className="h-3.5 w-3.5" />View booking<ChevronRight className="h-3.5 w-3.5" /></button>}
        <p className="mx-auto max-w-xs text-center text-[11.5px] text-muted"><Lock className="me-1 inline h-3 w-3" />Personal phone numbers are hidden. Keep payments inside KaamDastak for dispute protection.</p>
        {msgs.map((m) => m.kind === 'system' ? <div key={m.id} className="mx-auto w-fit max-w-[85%] rounded-full bg-sunken px-3 py-1 text-center text-[12px] text-muted">{m.text}</div> : (
          <div key={m.id} className={cx('flex', m.from === me ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[78%] rounded-2xl px-3.5 py-2 text-[14.5px]', m.from === me ? 'rounded-ee-md bg-brand-600 text-white' : 'rounded-es-md bg-surface shadow-card', m.kind === 'quote' && 'border-2 border-brand-300')}>
              {m.kind === 'quote' && <div className="mb-0.5 flex items-center gap-1 text-[11.5px] font-bold uppercase opacity-80"><FileText className="h-3.5 w-3.5" />Quotation</div>}
              {m.image && <img src={m.image} alt="Shared" className="mb-1 max-h-60 rounded-xl" />}
              {m.text && <div dir="auto" className="whitespace-pre-wrap">{m.text}</div>}
              <div className={cx('mt-0.5 text-end text-[10.5px]', m.from === me ? 'text-white/70' : 'text-muted')}>{new Date(m.at).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</div>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <Sheet open={menu} onClose={() => setMenu(false)} title="Options">
        <div className="space-y-2">
          <Button variant="outline" block icon={<Phone className="h-4 w-4" />} onClick={() => toast('Masked calling needs a telephony provider. Not available in this demo.', 'info', 4500)}>Call (masked number)</Button>
          <Button variant="outline" block icon={<Flag className="h-4 w-4" />} onClick={() => { setMenu(false); setReport(true); }}>Report user</Button>
          <Button variant="outline" block icon={<Ban className="h-4 w-4" />} onClick={async () => { setMenu(false); if (blocked || await confirmDialog({ title: 'Block this user?', danger: true, confirm: 'Block', body: 'They won’t be able to message you.' })) { api.setBlocked(other!.id, !blocked); toast(blocked ? 'Unblocked' : 'User blocked'); } }}>{blocked ? 'Unblock' : 'Block'} user</Button>
          <Button variant="outline" block icon={<LifeBuoy className="h-4 w-4" />} onClick={() => { setMenu(false); push({ name: 'safety' }); }}>Contact support</Button>
        </div>
      </Sheet>
      <ReportSheet open={report} onClose={() => setReport(false)} targetId={other?.id ?? ''} bookingId={booking?.id} />
    </Page>
  );
}

/* ============================ Notifications ============================ */
export function NotificationsScreen() {
  const me = useUI().userId!;
  const list = useDB((d) => d.notifications.filter((n) => n.userId === me));
  useEffect(() => () => api.markNotificationsRead(), []);
  return (
    <Page title="Notifications" actions={list.some((n) => !n.read) && <button onClick={api.markNotificationsRead} className="me-2 text-[13px] font-semibold text-brand-600">Mark all read</button>}>
      <div className="divide-y divide-line">
        {list.length ? list.map((n) => (
          <button key={n.id} onClick={() => openLink(n.link)} className={cx('flex w-full gap-3 px-4 py-3.5 text-left', !n.read && 'bg-brand-50/60 dark:bg-brand-500/5')}>
            <div className={cx('mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full', n.read ? 'bg-sunken text-muted' : 'bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400')}><Bell className="h-4 w-4" /></div>
            <div className="flex-1"><div className="text-[14px]">{n.text}</div><div className="text-[12px] text-muted">{timeAgo(n.at)}</div></div>
          </button>
        )) : <Empty icon={<Bell className="h-6 w-6" />} title="You’re all caught up" />}
      </div>
    </Page>
  );
}

/* ============================ Settings / privacy / safety ============================ */
export function SettingsScreen() {
  const t = useT(); const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId)!);
  const [del, setDel] = useState(false); const [confirmText, setConfirmText] = useState(''); const [deleting, setDeleting] = useState(false);
  return (
    <Page title={t('settings')}>
      <div className="space-y-4 p-4 pb-10">
        <Card className="divide-y divide-line">
          <SettingRow icon={<Languages className="h-5 w-5" />} label={t('language')} sub="English / اردو"><select className="field !w-auto !py-1.5" value={ui.lang} onChange={(e) => setUI({ lang: e.target.value as 'en' | 'ur' })}><option value="en">English</option><option value="ur">اردو</option></select></SettingRow>
          <SettingRow icon={<Moon className="h-5 w-5" />} label={t('darkMode')}><Toggle checked={ui.theme === 'dark'} onChange={(v) => setUI({ theme: v ? 'dark' : 'light' })} /></SettingRow>
          <SettingRow icon={<Gauge className="h-5 w-5" />} label={t('dataSaver')} sub="Hides work photos and animations on slow connections"><Toggle checked={ui.dataSaver} onChange={(v) => setUI({ dataSaver: v })} /></SettingRow>
        </Card>
        <SectionTitle title={t('privacy')} />
        <Card className="divide-y divide-line">
          <SettingRow icon={<MapPin className="h-5 w-5" />} label="Location access" sub="Used only to find nearby workers"><Toggle checked={!!ui.locationConsent} onChange={(v) => setUI({ locationConsent: v })} /></SettingRow>
          <SettingRow icon={<ShieldCheck className="h-5 w-5" />} label="Show my full last name" sub="Otherwise shown as an initial"><Toggle checked={me.privacy.showLastName} onChange={(v) => api.updateMe({ privacy: { ...me.privacy, showLastName: v } })} /></SettingRow>
          <SettingRow icon={<Phone className="h-5 w-5" />} label="Phone number" sub={`${api.maskPhone(me.phone)}, never shown to other users`}><Pill tone="green">Private</Pill></SettingRow>
          <BlockedList />
        </Card>
        <SectionTitle title="Legal" />
        <Card className="divide-y divide-line">
          <SettingRow icon={<FileText className="h-5 w-5" />} label="Privacy Policy" onClick={() => push({ name: 'legal', page: 'privacy' })} />
          <SettingRow icon={<FileText className="h-5 w-5" />} label="Terms of Service" onClick={() => push({ name: 'legal', page: 'terms' })} />
          <SettingRow icon={<Info className="h-5 w-5" />} label="App version" sub={`KaamDastak ${__APP_VERSION__}`} />
        </Card>
        <SectionTitle title="About this pilot" />
        <Card className="p-4 text-[13px]">
          <p className="mb-2 text-muted">Accounts, bookings, messages and reviews are saved on the KaamDastak server and shared across devices. These integrations are still simulated:</p>
          <div className="space-y-2">{INTEGRATIONS.map((i) => <div key={i.name}><div className="flex items-center gap-2 font-semibold">{i.name}<SimTag /></div><div className="text-muted">Demo: {i.demo}. Production: {i.prod}. Needs: {i.key}.</div></div>)}</div>
        </Card>
        <Button variant="outline" block className="!text-red-600" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDel(true)}>{t('deleteAccount')}</Button>
      </div>
      <Sheet open={del} onClose={() => setDel(false)} title="Delete your account?" footer={<Button variant="danger" block disabled={confirmText !== 'DELETE'} loading={deleting} onClick={async () => { setDeleting(true); try { await api.deleteAccount(); toast('Your account has been deleted'); } catch (e) { toastError(e); } finally { setDeleting(false); } }}>Permanently delete</Button>}>
        <p className="text-[14px] text-muted">This removes your profile, identity verification data and notifications. Reviews you wrote stay, but anonymised. Receipts are kept as required for financial records. Active bookings must be finished first.</p>
        <label className="mt-4 block"><span className="label">Type DELETE to confirm</span><input className="field" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} /></label>
      </Sheet>
    </Page>
  );
}
function BlockedList() {
  const me = useUI().userId!;
  const blocked = useDB((d) => (d.users.find((u) => u.id === me)?.blocked ?? []).map((id) => d.users.find((u) => u.id === id)).filter(Boolean));
  if (!blocked.length) return <SettingRow icon={<Ban className="h-5 w-5" />} label="Blocked users" sub="None" />;
  return <div className="p-4"><div className="mb-2 flex items-center gap-3 font-medium"><Ban className="h-5 w-5 text-muted" />Blocked users</div>{blocked.map((u) => <div key={u!.id} className="flex items-center justify-between py-1 text-[14px]">{u!.name}<button className="font-semibold text-brand-600" onClick={() => api.setBlocked(u!.id, false)}>Unblock</button></div>)}</div>;
}
export function SettingRow({ icon, label, sub, children, onClick }: { icon: React.ReactNode; label: string; sub?: string; children?: React.ReactNode; onClick?: () => void }) {
  const C = onClick ? 'button' : 'div';
  return (
    <C onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
      <span className="text-muted">{icon}</span><span className="min-w-0 flex-1"><span className="block text-[14.5px] font-medium">{label}</span>{sub && <span className="block text-[12.5px] text-muted">{sub}</span>}</span>
      {children ?? (onClick && <ChevronRight className="h-4 w-4 text-muted rtl:rotate-180" />)}
    </C>
  );
}

export function SafetyScreen() {
  const [msg, setMsg] = useState(''); const { busy, run } = useAction();
  return (
    <Page title="Safety & support">
      <div className="space-y-4 p-4 pb-10">
        <Card className="border-red-200 p-4 dark:border-red-500/30">
          <div className="mb-2 flex items-center gap-2 font-bold text-red-600"><Phone className="h-5 w-5" />Emergency numbers (Pakistan)</div>
          <div className="grid grid-cols-2 gap-2">{EMERGENCY.map((e) => <a key={e.number} href={`tel:${e.number}`} className="rounded-xl bg-red-50 p-3 dark:bg-red-500/10"><div className="text-[20px] font-extrabold text-red-600">{e.number}</div><div className="text-[12.5px]">{e.name}</div></a>)}</div>
          <p className="mt-2 text-[12px] text-muted">If you feel unsafe, leave the situation and call for help first. Then report the user in the app.</p>
        </Card>
        <Card className="space-y-2 p-4 text-[13.5px]">
          <div className="font-bold">Staying safe on KaamDastak</div>
          <ul className="list-disc space-y-1 ps-5 text-muted">
            <li>Hire workers with the blue <VerifiedBadge className="inline-flex align-middle" /> badge. It confirms identity, not qualifications.</li>
            <li>Agree on price in the app. Extra charges must be approved by you.</li>
            <li>Keep chat and payments in the app for dispute protection.</li>
            <li>Your address is shared only after you confirm a booking.</li>
          </ul>
        </Card>
        <Card className="p-4">
          <div className="mb-2 flex items-center gap-2 font-bold"><LifeBuoy className="h-5 w-5 text-brand-600" />Contact support</div>
          <textarea className="field min-h-[90px]" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Describe your issue. Include the booking number if you have one." />
          <Button block className="mt-2" loading={busy === 's'} onClick={() => run('s', () => { api.contactSupport(msg); setMsg(''); }, 'Support request sent')}>Send to support</Button>
        </Card>
      </div>
    </Page>
  );
}

