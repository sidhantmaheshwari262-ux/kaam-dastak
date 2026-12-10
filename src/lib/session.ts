// Session lifecycle: restore on app start, start after login, end on logout.
import { sb } from './backend';
import { loadAll, subscribe, unsubscribe, emptyDB } from './sync';
import { applyRemote, clearCache, getDB, getUI, loadCache, replaceDB, setSyncHandlers, setUI } from './store';
import { notifyNative } from './native';
import { LOCAL_DEMO } from './mode';

let refreshing: Promise<void> | null = null;

/** Reload everything the signed-in user may see from the server. */
export function refreshAll(): Promise<void> {
  if (LOCAL_DEMO) return Promise.resolve();
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const d = await loadAll();
    replaceDB(d);
  })().finally(() => { refreshing = null; });
  return refreshing;
}

function startRealtime(me: string) {
  subscribe(applyRemote, (table, row) => {
    const data = (row.data ?? {}) as Record<string, unknown>;
    if (table === 'kc_notifications' && row.user_id === me) notifyNative('KaamDastak', String(data.text ?? 'You have a new update'), data.link as string | undefined);
    if (table === 'kc_messages' && row.sender !== me && row.sender !== 'system') {
      const t = getDB().threads.find((x) => x.id === row.thread_id);
      if (t?.members.includes(me)) {
        const from = getDB().users.find((u) => u.id === row.sender)?.name.split(' ')[0] ?? 'New message';
        notifyNative(from, data.kind === 'image' ? '📷 Photo' : String(data.text ?? ''), undefined);
      }
    }
  }, () => { refreshAll().catch(() => {}); }, (id) => getDB().users.some((u) => u.id === id));
}

/** Called after a successful OTP / registration. Loads data and identifies the app user. */
export async function startSession(opts: { admin?: boolean } = {}) {
  if (LOCAL_DEMO) {
    const { localSessionUid } = await import('./local-backend');
    const id = localSessionUid(); const me = getDB().users.find((u) => u.id === id);
    if (!id || !me) throw new Error('No KaamDastak account is linked to this number yet.');
    setUI({ userId: id, adminSession: me.role === 'admin' && !!opts.admin, location: { city: me.city, locality: me.locality, source: 'manual' } });
    return;
  }
  const { data: appId, error } = await sb.rpc('kc_uid');
  if (error || !appId) throw new Error('No KaamDastak account is linked to this number yet.');
  await refreshAll();
  const me = getDB().users.find((u) => u.id === appId);
  if (!me) throw new Error('Your account could not be loaded.');
  if (me.role === 'admin' && !opts.admin) { await endSession(); throw new Error('Administrators must use Staff sign-in.'); }
  setUI({ userId: appId as string, adminSession: me.role === 'admin', location: getUI().userId === appId && getUI().location ? getUI().location : { city: me.city, locality: me.locality, source: 'manual' } });
  startRealtime(appId as string);
}

/** On app launch: returns true if a saved session was restored (auto-login). */
export async function restoreSession(): Promise<boolean> {
  if (LOCAL_DEMO) { const id = getUI().userId; const ok = !!id && getDB().users.some((u) => u.id === id && u.status === 'active'); if (!ok) setUI({ userId: undefined, adminSession: false }); return ok; }
  const { data: { session } } = await sb.auth.getSession();
  const known = getUI().userId;
  if (!session || !known) { if (session && !known) await sb.auth.signOut().catch(() => {}); setUI({ userId: undefined, adminSession: false }); return false; }
  const cached = loadCache(known);
  if (cached) replaceDB(cached);
  try {
    await startSession({ admin: getUI().adminSession });
    return true;
  } catch (e) {
    // Offline with a cached copy: keep the user signed in, read-only until the connection returns.
    if (cached && typeof navigator !== 'undefined' && !navigator.onLine) return true;
    await endSession();
    throw e;
  }
}

export async function endSession() {
  if (LOCAL_DEMO) { setUI({ userId: undefined, adminSession: false }); return; }
  const me = getUI().userId;
  unsubscribe();
  await sb.auth.signOut().catch(() => {});
  clearCache(me);
  replaceDB(emptyDB());
  setUI({ userId: undefined, adminSession: false });
}

export function installSyncHandlers(onError: (m: string) => void) {
  setSyncHandlers(onError, () => { refreshAll().catch(() => {}); });
}
