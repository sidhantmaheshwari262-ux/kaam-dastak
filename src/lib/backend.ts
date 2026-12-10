// Connection to the live KaamDastak backend (Supabase). The publishable key is designed to be
// public: every table is protected by Row Level Security, and privileged actions run in the
// `kc-auth` edge function with server-side secrets. No secret keys ship in the app.
import { createClient } from '@supabase/supabase-js';
import { ApiError } from './errors';
import { LOCAL_DEMO } from './mode';

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? 'https://fjgcshxxajsvftkodaru.supabase.co';
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? 'sb_publishable_-M9pt-y5nOdYRhjegauQJw_YqNpisCQ';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'kaamconnect.auth' },
  realtime: { params: { eventsPerSecond: 20 } },
});

export function isOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
export const OFFLINE_MSG = 'No internet connection. Check your mobile data or Wi-Fi and try again.';

/** Call the kc-auth edge function (OTP, registration, deletion, sandbox tools). */
export async function callAccountService<T = Record<string, unknown>>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (LOCAL_DEMO) { const m = await import('./local-backend'); return (await m.localAccountService(action, payload)) as T; }
  if (isOffline()) throw new ApiError(OFFLINE_MSG);
  const { data: { session } } = await sb.auth.getSession();
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/kc-auth`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY, ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch { throw new ApiError('Could not reach KaamDastak. Check your internet connection.'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((j as { error?: string }).error ?? 'Something went wrong. Please try again.');
  return j as T;
}

/** Turn database / network errors into short, human messages. */
export function friendlyError(e: { message?: string; code?: string } | null | undefined): string {
  const m = e?.message ?? '';
  if (/kc_verifications_cnic/.test(m)) return 'This CNIC is already linked to another account. Contact support if this is a mistake.';
  if (/row-level security|permission denied/i.test(m)) return 'You don’t have permission to do that.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Connection problem. Your last change may not have been saved.';
  if (/duplicate key/i.test(m)) return 'This was already saved.';
  return m || 'Something went wrong. Please try again.';
}
