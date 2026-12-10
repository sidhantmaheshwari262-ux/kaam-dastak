// Tiny stack router with browser back-button support. Screens push routes; tabs are the base layer.
import { useSyncExternalStore } from 'react';
import type { ServiceId } from './types';

export type Route =
  | { name: 'worker'; id: string }
  | { name: 'book'; workerId: string; service?: ServiceId; type?: 'hourly' | 'quote' }
  | { name: 'booking'; id: string }
  | { name: 'bookings' }
  | { name: 'thread'; id: string }
  | { name: 'messages' }
  | { name: 'notifications' }
  | { name: 'search'; q?: string; service?: ServiceId }
  | { name: 'ai'; text?: string; service?: ServiceId }
  | { name: 'verify' }
  | { name: 'editProfile' }
  | { name: 'receipt'; paymentId: string }
  | { name: 'reviews'; workerId: string }
  | { name: 'settings' }
  | { name: 'safety' }
  | { name: 'legal'; page: 'privacy' | 'terms' };

let stack: Route[] = [];
let tab = 'home';
let state = { stack, tab };
const ls = new Set<() => void>();
const emit = () => { state = { stack, tab }; ls.forEach((l) => l()); };

export function push(r: Route) {
  stack = [...stack, r];
  try { history.pushState({ depth: stack.length }, ''); } catch { /* sandboxed iframe */ }
  window.scrollTo(0, 0); emit();
}
export function back() { if (stack.length) { try { history.back(); } catch { pop(); } } }
/** Android back button: pop a screen, else return to the first tab. Returns false when there is nothing to go back to. */
export function handleHardwareBack(): boolean {
  if (stack.length) { pop(); try { history.replaceState(null, ''); } catch { /* ignore */ } return true; }
  if (tab !== 'home') { setTab('home'); return true; }
  return false;
}
export const currentTab = () => tab;
function pop() { stack = stack.slice(0, -1); emit(); }
export function replace(r: Route) { stack = [...stack.slice(0, -1), r]; emit(); }
export function setTab(t: string) { stack = []; tab = t; window.scrollTo(0, 0); emit(); }
export function resetNav(t = 'home') { stack = []; tab = t; emit(); }
export function useRouter() { return useSyncExternalStore((cb) => { ls.add(cb); return () => ls.delete(cb); }, () => state); }

if (typeof window !== 'undefined') window.addEventListener('popstate', () => { if (stack.length) pop(); });

/** Turn a notification link like "booking:bk_1" into a route. */
export function openLink(link?: string) {
  if (!link) return;
  const [kind, id] = link.split(':');
  if (kind === 'booking') push({ name: 'booking', id });
}
