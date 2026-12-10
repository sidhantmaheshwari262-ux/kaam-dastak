import { Component, useEffect, useState, type ReactNode } from 'react';
import { Briefcase, UserRound, Home, Wallet, MessageCircle, ClipboardList, WifiOff, CloudUpload } from 'lucide-react';
import { useDB, useUI, setUI, getUI, useSaving } from './lib/store';
import { useRouter, setTab, resetNav, handleHardwareBack, openLink, type Route } from './lib/router';
import { useT } from './lib/i18n';
import { Toaster, ConfirmHost, Button, toast, toastError, closeTopSheet } from './components/ui';
import { BottomNav } from './components/layout';
import { AuthFlow, Logo } from './screens/auth/Auth';
import { CustomerHome, SearchScreen, BookScreen, KaamAIScreen, BookingsScreen } from './screens/customer/CustomerScreens';
import { BookingDetail, ReceiptScreen } from './screens/shared/BookingScreens';
import { WorkerProfileView, MessagesScreen, ThreadScreen, NotificationsScreen, SettingsScreen, SafetyScreen, ReviewsScreen } from './screens/shared/SharedScreens';
import { ProfileTab } from './screens/shared/ProfileTab';
import { WorkerHome, WorkerJobs, WorkerEarnings, VerifyIdentity, EditProfileScreen, WorkerReviewsScreen } from './screens/worker/WorkerScreens';
import { AdminApp } from './screens/admin/AdminApp';
import { LegalScreen } from './screens/shared/Legal';
import { restoreSession, refreshAll, endSession, installSyncHandlers } from './lib/session';
import { initNative, installNativeFilePicker, hideNativeSplash, askNotificationPermission, setSystemBars } from './lib/native';

function RouteView({ r, role, me }: { r: Route; role: 'customer' | 'worker'; me: string }) {
  switch (r.name) {
    case 'worker': return <WorkerProfileView id={r.id} />;
    case 'book': return <BookScreen workerId={r.workerId} service={r.service} type={r.type} />;
    case 'booking': return <BookingDetail id={r.id} />;
    case 'bookings': return <BookingsScreen />;
    case 'thread': return <ThreadScreen id={r.id} />;
    case 'messages': return <MessagesScreen />;
    case 'notifications': return <NotificationsScreen />;
    case 'search': return <SearchScreen q={r.q} service={r.service} />;
    case 'ai': return <KaamAIScreen text={r.text} service={r.service} />;
    case 'verify': return <VerifyIdentity />;
    case 'editProfile': return <EditProfileScreen />;
    case 'receipt': return <ReceiptScreen paymentId={r.paymentId} />;
    case 'reviews': return role === 'worker' && r.workerId === me ? <WorkerReviewsScreen /> : <ReviewsScreen workerId={r.workerId} />;
    case 'settings': return <SettingsScreen />;
    case 'safety': return <SafetyScreen />;
    case 'legal': return <LegalScreen page={r.page} />;
  }
}

function RoleApp({ role }: { role: 'customer' | 'worker' }) {
  const t = useT();
  const me = useUI().userId!;
  const { stack, tab } = useRouter();
  const requests = useDB((d) => d.bookings.filter((b) => b.workerId === me && b.status === 'requested').length);
  const unread = useDB((d) => d.threads.filter((th) => th.members.includes(me) && d.messages.some((m) => m.threadId === th.id && m.from !== me && m.at > (th.lastRead[me] ?? 0))).length);
  const top = stack[stack.length - 1];
  const items = role === 'customer'
    ? [{ id: 'home', label: t('work'), icon: <Briefcase className="h-5 w-5" /> }, { id: 'profile', label: t('profile'), icon: <UserRound className="h-5 w-5" /> }]
    : [{ id: 'home', label: t('home'), icon: <Home className="h-5 w-5" />, badge: requests }, { id: 'jobs', label: 'Jobs', icon: <ClipboardList className="h-5 w-5" /> }, { id: 'earnings', label: t('earnings'), icon: <Wallet className="h-5 w-5" /> }, { id: 'inbox', label: t('inbox'), icon: <MessageCircle className="h-5 w-5" />, badge: unread }, { id: 'profile', label: t('profile'), icon: <UserRound className="h-5 w-5" /> }];
  const tabView = role === 'customer'
    ? (tab === 'profile' ? <ProfileTab /> : <CustomerHome />)
    : tab === 'jobs' ? <WorkerJobs /> : tab === 'earnings' ? <WorkerEarnings /> : tab === 'inbox' ? <div className="pb-24"><MessagesScreen /></div> : tab === 'profile' ? <ProfileTab /> : <WorkerHome />;
  return (
    <div className="mx-auto min-h-screen max-w-md bg-bg shadow-[0_0_0_1px_rgb(var(--line))] sm:my-0">
      {top ? <RouteView key={stack.length} r={top} role={role} me={me} /> : (<>{tabView}<BottomNav items={items} active={tab} onChange={setTab} /></>)}
    </div>
  );
}

class Boundary extends Component<{ children: ReactNode }, { err?: Error }> {
  state: { err?: Error } = {};
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) {
    try { import('./services/api').then((m) => m.guarded(() => { throw err; }).catch(() => {})); } catch { /* ignore */ }
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-8 text-center">
        <div className="text-[40px]">⚠️</div><div className="mt-2 text-lg font-bold">Something went wrong</div>
        <p className="mt-1 text-sm text-muted">{this.state.err.message}</p>
        <Button className="mt-5" onClick={() => { resetNav(); this.setState({ err: undefined }); }}>Back to home</Button>
        <button className="mt-3 text-[13px] text-muted underline" onClick={() => { endSession().finally(() => this.setState({ err: undefined })); }}>Sign out</button>
      </div>
    );
  }
}

/** In-app splash: logo, name and a loading animation while the saved session is restored. */
function Splash() {
  return (
    <div className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-navy-950 text-white anim-fade">
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand-600/25 blur-3xl" />
      <div className="splash-pop"><Logo light size={64} /></div>
      <p className="mt-4 text-[13.5px] text-white/60 splash-tag">Right Worker. Fair Price. Verified Identity.</p>
      <div className="mt-10 h-1 w-40 overflow-hidden rounded-full bg-white/10"><div className="splash-bar h-full w-1/3 rounded-full bg-brand-500" /></div>
      <p className="absolute bottom-8 text-[11.5px] text-white/35">Made for Pakistan 🇵🇰</p>
    </div>
  );
}

function StatusBanners() {
  const ui = useUI();
  const saving = useSaving();
  if (ui.online === false) return <div className="fixed inset-x-0 top-0 z-[60] mx-auto flex max-w-md items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-[12.5px] font-semibold text-navy-950"><WifiOff className="h-4 w-4" />You’re offline. Showing saved data; changes are paused.</div>;
  if (saving) return <div className="pointer-events-none fixed bottom-20 right-3 z-[60] flex items-center gap-1.5 rounded-full bg-navy-900/85 px-2.5 py-1 text-[11px] text-white"><CloudUpload className="h-3.5 w-3.5 animate-pulse" />Saving…</div>;
  return null;
}

export default function App() {
  const ui = useUI();
  const me = useDB((d) => d.users.find((u) => u.id === ui.userId));
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    hideNativeSplash();
    installSyncHandlers((m) => toast(m, 'err', 5000));
    installNativeFilePicker(toastError);
    initNative({
      onBack: () => closeTopSheet() || handleHardwareBack(),
      onOnlineChange: (online) => {
        const was = getUI().online !== false;
        setUI({ online });
        if (online && !was) { toast('Back online', 'info'); if (getUI().userId) refreshAll().catch(() => {}); }
      },
      onResume: () => { if (getUI().userId) refreshAll().catch(() => {}); },
      onOpenLink: (link) => openLink(link),
    });
    const onNotify = (e: Event) => { const d = (e as CustomEvent).detail as { title: string; body: string }; toast(`${d.title}: ${d.body}`, 'info', 4500); };
    window.addEventListener('kc-notify', onNotify);
    const t0 = Date.now();
    restoreSession().catch((e) => toast((e as Error).message, 'err', 5000)).finally(() => setTimeout(() => setBooting(false), Math.max(0, 1500 - (Date.now() - t0))));
    return () => window.removeEventListener('kc-notify', onNotify);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', ui.theme === 'dark');
    root.classList.toggle('datasaver', ui.dataSaver);
    root.lang = ui.lang === 'ur' ? 'ur' : 'en';
    root.dir = ui.lang === 'ur' ? 'rtl' : 'ltr';
    setSystemBars(true);
  }, [ui.theme, ui.lang, ui.dataSaver]);
  useEffect(() => { resetNav(); }, [ui.userId]);
  // Ask once for notification permission after the first sign-in (Android 13+).
  useEffect(() => { if (ui.userId && !ui.notificationsAsked) { setUI({ notificationsAsked: true }); askNotificationPermission(); } }, [ui.userId]);
  // A suspended account is signed out.
  useEffect(() => { if (ui.userId && me?.status === 'suspended') { toast('This account has been suspended. Contact support.', 'err', 6000); endSession(); } }, [me?.status]);

  let view: ReactNode;
  if (booting) view = <Splash />;
  else if (!ui.userId || !me) view = <AuthFlow />;
  else if (me.role === 'admin') view = ui.adminSession ? <AdminApp /> : <AuthFlow />;
  else view = <RoleApp role={me.role} />;
  return <Boundary><div className={ui.lang === 'ur' ? 'leading-urdu' : ''}>{view}</div><StatusBanners /><Toaster /><ConfirmHost /></Boundary>;
}
