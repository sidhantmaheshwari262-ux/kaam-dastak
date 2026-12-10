// Reactive in-app data store backed by the live Supabase database.
// Screens read synchronously with useDB(); writes go through services/api.ts → mutate(),
// which updates the screen immediately and then saves the changed rows to the server.
// If the server rejects a change (permissions, validation, connection) the app shows the
// reason and reloads the authoritative data.
import { useSyncExternalStore } from 'react';
import type { CityId, DB } from './types';
import { ApiError } from './errors';
import { isOffline, OFFLINE_MSG } from './backend';
import { emptyDB, pushDiff } from './sync';
import { LOCAL_DEMO } from './mode';
import { buildSeed, DB_VERSION } from './seed';

const LOCAL_KEY = 'kaamconnect.sandbox.db';

function safeGet(k: string) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k: string, v: string) { try { localStorage.setItem(k, v); return true; } catch { return false; } }
function safeDel(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } }

function loadLocal(): DB {
  try { const raw = localStorage.getItem(LOCAL_KEY); if (raw) { const d = JSON.parse(raw) as DB; if (d.version === DB_VERSION) return d; } } catch { /* fall through */ }
  return buildSeed();
}
let db: DB = LOCAL_DEMO ? loadLocal() : emptyDB();
const dbListeners = new Set<() => void>();
const emitDB = () => dbListeners.forEach((l) => l());

/* ---------- offline cache (read-only fallback while there is no connection) ---------- */
const cacheKey = (uid: string) => 'kaamconnect.cache.v1:' + uid;
let cacheTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleCache() {
  if (LOCAL_DEMO) { safeSet(LOCAL_KEY, JSON.stringify(db)); return; }
  clearTimeout(cacheTimer);
  cacheTimer = setTimeout(() => { const u = ui.userId; if (u) safeSet(cacheKey(u), JSON.stringify(db)); }, 1500);
}
export function loadCache(uid: string): DB | null { try { const r = safeGet(cacheKey(uid)); return r ? (JSON.parse(r) as DB) : null; } catch { return null; } }
export function clearCache(uid?: string) { if (uid) safeDel(cacheKey(uid)); }

export const getDB = () => db;
export function replaceDB(next: DB) { db = next; emitDB(); scheduleCache(); }

/** Apply a change that came from the server (no write-back). */
export function applyRemote(fn: (d: DB) => void) {
  const next = structuredClone(db);
  fn(next);
  db = next; emitDB(); scheduleCache();
}

type SyncErrorHandler = (message: string) => void;
let onSyncError: SyncErrorHandler = () => {};
let onSyncFailedReload: () => void = () => {};
export function setSyncHandlers(err: SyncErrorHandler, reload: () => void) { onSyncError = err; onSyncFailedReload = reload; }

let queue: Promise<void> = Promise.resolve();
const savingListeners = new Set<() => void>();
let saving = 0;
const setSaving = (d: number) => { saving += d; savingListeners.forEach((l) => l()); };
export function useSaving() { return useSyncExternalStore((cb) => { savingListeners.add(cb); return () => savingListeners.delete(cb); }, () => saving > 0); }

/** Change data locally, then save the difference to the server in order. */
export function mutate(fn: (d: DB) => void) {
  if (LOCAL_DEMO) { const next = structuredClone(db); fn(next); db = next; emitDB(); scheduleCache(); return; }
  if (isOffline()) throw new ApiError(OFFLINE_MSG);
  const prev = db;
  const next = structuredClone(db);
  fn(next);
  db = next; emitDB(); scheduleCache();
  const me = ui.userId; if (!me) return;
  const isAdmin = !!ui.adminSession && next.users.find((u) => u.id === me)?.role === 'admin';
  setSaving(1);
  queue = queue.then(() => pushDiff(prev, next, me, isAdmin, applyRemote)).catch((e: Error) => {
    onSyncError(e.message || 'Could not save your change.');
    onSyncFailedReload();
  }).finally(() => setSaving(-1));
}
/** Resolves once every queued write has reached the server. */
export const flushWrites = () => queue;

export function useDB<T>(select: (d: DB) => T): T {
  const snap = useSyncExternalStore((cb) => { dbListeners.add(cb); return () => dbListeners.delete(cb); }, () => db);
  return select(snap);
}

/* ---------------- UI / session state ---------------- */
const UI_KEY = 'kaamconnect.ui';
export interface UIState {
  userId?: string;
  adminSession?: boolean;
  lang: 'en' | 'ur';
  theme: 'light' | 'dark';
  dataSaver: boolean;
  location?: { city: CityId; locality: string; source: 'manual' | 'gps' };
  locationConsent?: boolean;
  notificationsAsked?: boolean;
  online?: boolean;
}
let ui: UIState = (() => { try { return { lang: 'en', theme: 'light', dataSaver: false, ...JSON.parse(safeGet(UI_KEY) || '{}'), online: true }; } catch { return { lang: 'en', theme: 'light', dataSaver: false, online: true }; } })();
const uiListeners = new Set<() => void>();
export const getUI = () => ui;
export function setUI(patch: Partial<UIState>) {
  ui = { ...ui, ...patch };
  const { online: _o, ...persist } = ui;
  safeSet(UI_KEY, JSON.stringify(persist));
  uiListeners.forEach((l) => l());
}
export function useUI() { return useSyncExternalStore((cb) => { uiListeners.add(cb); return () => uiListeners.delete(cb); }, () => ui); }

export const uid = (p: string) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
