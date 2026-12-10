// Business rules for every action in the app. Each write goes through mutate(), which updates the
// screen and saves the changed rows to Supabase, where Row Level Security and database triggers
// enforce the same rules server-side (see supabase/migrations/0002_live_backend.sql).
// Account actions (OTP, registration, deletion, sandbox tools) call the kc-auth edge function.
import type { AIEstimate, Booking, CityId, DB, ExtraCharge, PaymentMethod, QuoteLine, ReviewAspects, Role, ServiceId, User, WorkerProfile } from '../lib/types';
import { getDB, mutate, uid, getUI, setUI, flushWrites } from '../lib/store';
import { ApiError } from '../lib/errors';
import { LOCAL_DEMO } from '../lib/mode';
import { sb, callAccountService } from '../lib/backend';
import { startSession, endSession, refreshAll } from '../lib/session';
import { APP, localityCoords, serviceById, SERVICES, CITIES } from '../lib/constants';
import { assessQuote, bookingCharges, estimate, commissionBreakdown, REFERENCE_JOBS, pkr } from '../lib/pricing';
import { workerLedger, outstandingByWorker } from '../lib/earnings';

export { ApiError };
function fail(m: string): never { throw new ApiError(m); }
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function logError(level: 'error' | 'warn', message: string) {
  mutate((d) => { d.errors.unshift({ id: uid('er'), level, message, at: Date.now() }); d.errors = d.errors.slice(0, 200); });
}
/** Wrap an action so failures are recorded in the admin error log. */
export async function guarded<T>(fn: () => T | Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) {
    if (!(e instanceof ApiError)) logError('error', (e as Error).message ?? String(e));
    throw e;
  }
}

/* ============================ helpers ============================ */
export const userById = (d: DB, id: string) => d.users.find((u) => u.id === id);
export const workerById = (d: DB, id: string) => d.workers.find((w) => w.userId === id);
export function displayName(u?: User, viewer?: User) {
  if (!u) return 'Deleted user';
  if (!u.privacy.showLastName && viewer?.id !== u.id) return u.name.split(' ')[0] + ' ' + (u.name.split(' ')[1]?.[0] ?? '') + '.';
  return u.name;
}
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function notify(d: DB, userId: string, text: string, link?: string) { d.notifications.unshift({ id: uid('n'), userId, text, at: Date.now(), read: false, link }); }
function timeline(b: Booking, text: string) { b.timeline.push({ at: Date.now(), text }); b.updatedAt = Date.now(); }
function sysMsg(d: DB, b: Booking, text: string) {
  const t = ensureThread(d, b.customerId, b.workerId, b.id);
  d.messages.push({ id: uid('m'), threadId: t.id, from: 'system', kind: 'system', text, at: Date.now() }); t.updatedAt = Date.now();
}
function ensureThread(d: DB, a: string, b: string, bookingId?: string) {
  const tid = bookingId ? 't_' + bookingId : 't_' + [a, b].sort().join('_');
  let t = d.threads.find((x) => x.id === tid);
  if (!t) { t = { id: tid, members: [a, b], bookingId, updatedAt: Date.now(), lastRead: {} }; d.threads.push(t); }
  return t;
}
function mustBooking(d: DB, id: string) { return d.bookings.find((b) => b.id === id) ?? fail('Booking not found'); }
function mustActor(d: DB, id: string | undefined, role?: Role) {
  const u = id ? userById(d, id) : undefined;
  if (!u) fail('Please sign in again.');
  if (u!.status === 'suspended') fail('This account is suspended. Contact support.');
  if (role && u!.role !== role) fail('You do not have permission to do that.');
  return u!;
}
function assertAdmin(d: DB) {
  const ui = getUI();
  const u = mustActor(d, ui.userId);
  if (u.role !== 'admin' || !ui.adminSession) fail('Administrator authentication required.');
  return u;
}
function audit(d: DB, adminId: string, action: string, target?: string) { d.audit.unshift({ id: uid('au'), adminId, action, target, at: Date.now() }); }

/* ============================ auth (simulated OTP) ============================ */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (local.startsWith('92')) local = local.slice(2);
  if (local.startsWith('0')) local = local.slice(1);
  return /^3\d{9}$/.test(local) ? '+92' + local : null;
}
export const formatPhone = (p: string) => p.replace(/^\+92(\d{3})(\d{7})$/, '+92 $1 $2');
export const maskPhone = (p: string) => p.replace(/^\+92(\d{3})\d{4}(\d{3})$/, '+92 $1 ••••$2');

/** Sends a one-time code. The server generates and checks it; until an SMS provider is connected
 *  the code is returned as `demoCode` and shown in a clearly labelled demo SMS box. */
export async function requestOtp(phone: string) {
  return callAccountService<{ demoCode?: string; expiresInSec: number; sandbox: boolean }>('request_otp', { phone });
}
/** Verifies the code on the server and starts a persistent session (auto-login next time). */
export async function verifyOtp(phone: string, code: string, passcode?: string) {
  const r = await callAccountService<{ token_hash: string; existing: boolean; role: Role | null }>('verify_otp', { phone, code, passcode });
  if (!LOCAL_DEMO) {
    const { error } = await sb.auth.verifyOtp({ token_hash: r.token_hash, type: 'magiclink' });
    if (error) fail('Could not start your session. Please try again.');
  }
  if (r.existing) await startSession({ admin: !!passcode && r.role === 'admin' });
  return { existing: r.existing, role: r.role };
}
/** Sandbox shortcut used by the demo-account buttons: request + verify with the demo code. */
export async function demoSignIn(phone: string) {
  const r = await requestOtp(phone);
  if (!r.demoCode) fail('Demo sign-in is only available while OTP is in sandbox mode.');
  return verifyOtp(phone, r.demoCode!);
}
export async function signOut() { await flushWrites().catch(() => {}); await endSession(); }

export async function adminSignIn(phone: string, passcode: string, otp: string) {
  const n = normalizePhone(phone);
  if (!n) fail('Enter a valid mobile number.');
  if (passcode.length < 8) fail('Invalid administrator credentials.');
  const r = await verifyOtp(n!, otp, passcode);
  if (r.role !== 'admin') { await endSession(); fail('Invalid administrator credentials.'); }
  mutate((d) => audit(d, getUI().userId!, 'Administrator signed in'));
}

export async function registerCustomer(p: { name: string; phone: string; city: CityId; locality: string; address?: string; photo?: string }) {
  if (p.name.trim().length < 3) fail('Please enter your full name.');
  const r = await callAccountService<{ id: string }>('register', { role: 'customer', name: p.name.trim(), city: p.city, locality: p.locality, address: p.address, photo: p.photo });
  await startSession();
  return r.id;
}

export interface WorkerDraft { name: string; phone: string; city: CityId; locality: string; photo?: string; services: ServiceId[]; skills: string[]; experience: number; hourlyRate: number; inspectionFee: number; radiusKm: number; bio: string }
export async function registerWorker(p: WorkerDraft) {
  if (p.name.trim().length < 3) fail('Please enter your full legal name.');
  if (!p.services.length) fail('Select at least one service.');
  if (p.hourlyRate < 100 || p.hourlyRate > 20000) fail('Hourly rate should be between Rs. 100 and Rs. 20,000.');
  const c = localityCoords(p.city, p.locality);
  const r = await callAccountService<{ id: string }>('register', { role: 'worker', name: p.name.trim(), city: p.city, locality: p.locality, photo: p.photo,
    worker: { services: p.services, skills: p.skills, experience: p.experience, hourlyRate: p.hourlyRate, inspectionFee: p.inspectionFee, radiusKm: p.radiusKm, bio: p.bio,
      approx: { lat: c.lat + (Math.random() - 0.5) * 0.02, lng: c.lng + (Math.random() - 0.5) * 0.02 } } });
  await startSession();
  return r.id;
}

/* ============================ identity verification (simulated) ============================ */
export const CNIC_RE = /^\d{5}-\d{7}-\d$/;
export function formatCnic(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 13);
  return [d.slice(0, 5), d.slice(5, 12), d.slice(12)].filter(Boolean).join('-');
}
async function sha256(s: string) {
  try { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join(''); }
  catch { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return 'fallback-' + h; }
}
/** SIMULATED OCR. Returns a fictional specimen record. A real build sends the images to a server-side OCR + an authorised verification provider. */
export async function simulateCnicOcr(side: 'front' | 'back', name: string) {
  await delay(1400);
  const rand = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
  if (side === 'back') return { side, confidence: 0.93 };
  return { side, confidence: +(0.88 + Math.random() * 0.1).toFixed(2), name: name || 'Demo Worker', cnic: `${['35202', '42101', '61101', '37405', '17301'][Math.floor(Math.random() * 5)]}-${rand(7)}-${1 + Math.floor(Math.random() * 9)}`, dob: `19${80 + Math.floor(Math.random() * 18)}-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`, specimen: true };
}
export function ageFrom(dob: string) { const b = new Date(dob); const n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a; }

export async function submitVerification(p: { legalName: string; cnic: string; dob: string; front: boolean; back: boolean; confidence: number; ageConfirmed: boolean }) {
  const d0 = getDB(); const me = mustActor(d0, getUI().userId, 'worker');
  if (!CNIC_RE.test(p.cnic)) fail('CNIC must be in the format 12345-1234567-1.');
  if (!p.front || !p.back) fail('Please scan both the front and back of the CNIC.');
  if (!p.dob || isNaN(new Date(p.dob).getTime())) fail('Please enter a valid date of birth.');
  if (ageFrom(p.dob) < APP.minWorkerAge) fail(`Workers must be at least ${APP.minWorkerAge} years old to offer paid services.`);
  if (!p.ageConfirmed) fail('Please confirm your eligibility to work.');
  const hash = await sha256(p.cnic);
  mutate((d) => {
    const dup = d.verifications.find((v) => v.cnicHash === hash && v.workerId !== me.id);
    if (dup) { d.errors.unshift({ id: uid('er'), level: 'warn', message: `Duplicate CNIC submission blocked for worker ${me.id}`, at: Date.now() }); fail('This CNIC is already linked to another account. Contact support if this is a mistake.'); }
    d.verifications = d.verifications.filter((v) => v.workerId !== me.id || v.status === 'verified');
    d.verifications.push({ id: uid('ver'), workerId: me.id, legalName: p.legalName.trim(), cnicLast4: p.cnic.slice(-6).replace('-', ''), cnicHash: hash, dob: p.dob, frontScanned: true, backScanned: true, ocrConfidence: p.confidence, providerCheck: 'not_run', status: 'pending', submittedAt: Date.now() });
    workerById(d, me.id)!.verification = 'pending';
    notify(d, me.id, 'Identity documents submitted. Verification is pending review.');
  });
}
/** SANDBOX: asks the server to simulate the external provider's match. Strong matches are approved
 *  automatically; anything else waits for an administrator. Disabled in production (SANDBOX_VERIFICATION=false). */
export async function runSimulatedProviderCheck(_workerId: string) {
  await flushWrites();
  const r = await callAccountService<{ approved: boolean }>('sandbox_verify');
  await refreshAll();
  return r;
}

/* ============================ worker profile ============================ */
export function updateWorkerProfile(patch: Partial<Pick<WorkerProfile, 'services' | 'skills' | 'experience' | 'hourlyRate' | 'inspectionFee' | 'radiusKm' | 'bio' | 'portfolio'>>) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId, 'worker');
    if (patch.hourlyRate != null && (patch.hourlyRate < 100 || patch.hourlyRate > 20000)) fail('Hourly rate should be between Rs. 100 and Rs. 20,000.');
    if (patch.services && !patch.services.length) fail('Select at least one service.');
    Object.assign(workerById(d, me.id)!, patch);
  });
}
export function setAvailability(available: boolean) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId, 'worker');
    const w = workerById(d, me.id)!;
    if (available && w.verification !== 'verified') fail('Complete identity verification before going available.');
    w.available = available;
  });
}
export function updateMe(patch: Partial<Pick<User, 'name' | 'city' | 'locality' | 'photo' | 'serviceAddress' | 'privacy'>>) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId);
    Object.assign(me, patch);
    if (me.role === 'worker' && (patch.city || patch.locality)) {
      const c = localityCoords(me.city, me.locality);
      workerById(d, me.id)!.approx = { lat: c.lat + (Math.random() - 0.5) * 0.02, lng: c.lng + (Math.random() - 0.5) * 0.02 };
    }
  });
}
/** Permanently deletes the account on the server (identity data purged, reviews anonymised). */
export async function deleteAccount() {
  await flushWrites();
  await callAccountService('delete_account');
  await endSession();
}

/* ============================ search ============================ */
export interface SearchFilters { q: string; service?: ServiceId; maxKm: number; maxRate: number; minRating: number; minExp: number; availableOnly: boolean; verifiedOnly: boolean; sort: 'nearest' | 'lowest' | 'highest' | 'relevance' }
export function searchWorkers(d: DB, origin: { city: CityId; locality: string }, f: SearchFilters, viewerId?: string) {
  const o = localityCoords(origin.city, origin.locality);
  const q = f.q.trim().toLowerCase();
  const enabled = new Set(d.categories.filter((c) => c.enabled).map((c) => c.id));
  const viewer = viewerId ? userById(d, viewerId) : undefined;
  const qService = SERVICES.find((s) => q && (s.name.toLowerCase().includes(q) || s.id.includes(q) || s.ur.includes(q)));
  const rows = d.workers
    .map((w) => ({ w, u: userById(d, w.userId)! }))
    .filter(({ w, u }) => u && u.status === 'active' && u.city === origin.city && !viewer?.blocked.includes(u.id) && !u.blocked.includes(viewerId ?? ''))
    .filter(({ w }) => w.verification === 'verified' || !f.verifiedOnly)
    .filter(({ w }) => w.verification !== 'unverified')
    .filter(({ w }) => w.services.some((s) => enabled.has(s)))
    .filter(({ w }) => !f.service || w.services.includes(f.service))
    .filter(({ w, u }) => !q || qService ? (!qService || w.services.includes(qService.id)) : (u.name.toLowerCase().includes(q) || w.skills.some((s) => s.toLowerCase().includes(q)) || w.services.some((s) => serviceById(s).name.toLowerCase().includes(q))))
    .map((x) => ({ ...x, km: +distanceKm(o, x.w.approx).toFixed(1) }))
    .filter(({ km, w }) => km <= f.maxKm && w.hourlyRate <= f.maxRate && (w.ratingAvg >= f.minRating || (f.minRating === 0)) && w.experience >= f.minExp && (!f.availableOnly || w.available));
  const sorters: Record<SearchFilters['sort'], (a: typeof rows[0], b: typeof rows[0]) => number> = {
    nearest: (a, b) => a.km - b.km,
    lowest: (a, b) => a.w.hourlyRate - b.w.hourlyRate,
    highest: (a, b) => b.w.ratingAvg - a.w.ratingAvg || b.w.ratingCount - a.w.ratingCount,
    relevance: (a, b) => Number(b.w.available) - Number(a.w.available) || Number(b.w.verification === 'verified') - Number(a.w.verification === 'verified') || (b.w.ratingAvg - a.w.ratingAvg) || a.km - b.km,
  };
  return rows.sort(sorters[f.sort]);
}

/* ============================ Kaam AI (simulated, server-side in prod) ============================ */
export async function kaamEstimate(text: string, city: CityId, service?: ServiceId, experience?: number): Promise<AIEstimate> {
  await delay(900);
  if (!text.trim()) fail('Describe the problem first.');
  return estimate(getDB(), { text, city, service, experience });
}

/* ============================ bookings ============================ */
export interface BookingDraft { workerId: string; service: ServiceId; type: 'hourly' | 'quote'; description: string; photos: string[]; scheduledFor: string; estHours: number; estMaterials: number; address: string; addressConsent: boolean; paymentMethod: PaymentMethod }
export async function createBooking(p: BookingDraft) {

  let id = '';
  mutate((d) => {
    const me = mustActor(d, getUI().userId, 'customer');
    const w = workerById(d, p.workerId); const wu = userById(d, p.workerId);
    if (!w || !wu || wu.status !== 'active') fail('This worker is no longer available.');
    if (w!.verification !== 'verified') fail('Only identity-verified workers can be hired.');
    if (!w!.available) fail('This worker is currently unavailable. Try another worker or check back later.');
    if (me.blocked.includes(p.workerId) || wu!.blocked.includes(me.id)) fail('You cannot book this worker.');
    if (!d.categories.find((c) => c.id === p.service)?.enabled) fail('This service category is temporarily disabled.');
    if (p.description.trim().length < 10) fail('Please describe the job in a little more detail (at least 10 characters).');
    if (!p.address.trim()) fail('Please enter the service address. It is only shared after the worker accepts.');
    if (p.paymentMethod === 'cash' && !d.settings.features.cashPayments) fail('Cash payments are currently disabled.');
    if (p.type === 'hourly' && (p.estHours <= 0 || p.estHours > 24)) fail('Estimated hours should be between 0.5 and 24.');
    id = uid('bk');
    const b: Booking = { id, customerId: me.id, workerId: p.workerId, service: p.service, type: p.type, status: 'requested', description: p.description.trim(), photos: p.photos, scheduledFor: p.scheduledFor,
      estHours: p.estHours, estMaterials: p.estMaterials, hourlyRate: w!.hourlyRate, inspectionFee: p.type === 'quote' ? w!.inspectionFee : 0, commissionPct: d.settings.commissionPct,
      address: p.address.trim(), addressConsent: p.addressConsent, time: { logs: [] }, quoteHistory: [], extras: [], paymentMethod: p.paymentMethod, reviewed: false,
      createdAt: Date.now(), updatedAt: Date.now(), timeline: [{ at: Date.now(), text: p.type === 'hourly' ? 'Hourly booking requested' : 'Inspection requested' }] };
    d.bookings.push(b);
    sysMsg(d, b, p.type === 'hourly' ? 'New hourly booking request.' : `Inspection request. Inspection charge disclosed: Rs. ${b.inspectionFee}.`);
    notify(d, p.workerId, `New ${p.type === 'hourly' ? 'hourly booking' : 'inspection'} request from ${me.name.split(' ')[0]}.`, 'booking:' + id);
  });
  return id;
}

type Actor = 'customer' | 'worker';
function actorFor(d: DB, b: Booking, expected: Actor) {
  const me = mustActor(d, getUI().userId);
  if ((expected === 'customer' && b.customerId !== me.id) || (expected === 'worker' && b.workerId !== me.id)) fail('You do not have permission to update this booking.');
  return me;
}
function step(id: string, expected: Actor, fn: (d: DB, b: Booking) => void, asUserId?: string) {
  mutate((d) => {
    const b = mustBooking(d, id);
    if (asUserId) { if ((expected === 'customer' ? b.customerId : b.workerId) !== asUserId) fail('Wrong simulated actor'); }
    else actorFor(d, b, expected);
    fn(d, b);
  });
}

export function respondToRequest(id: string, accept: boolean, reason = '', as?: string) {
  step(id, 'worker', (d, b) => {
    if (b.status !== 'requested') fail('This request has already been handled.');
    b.status = accept ? 'accepted' : 'declined';
    if (!accept) b.cancelReason = reason || 'Worker unavailable';
    timeline(b, accept ? (b.type === 'quote' ? 'Worker accepted the inspection' : 'Worker accepted') : `Worker declined${reason ? `: ${reason}` : ''}`);
    sysMsg(d, b, accept ? 'Request accepted.' + (b.addressConsent ? ' Service address is now visible to the worker.' : '') : 'Request declined.');
    notify(d, b.customerId, accept ? `${userById(d, b.workerId)?.name} accepted your request.` : `${userById(d, b.workerId)?.name} declined your request. Try another worker.`, 'booking:' + b.id);
  }, as);
}
export function startTimer(id: string, as?: string) {
  step(id, 'worker', (d, b) => {
    if (b.type !== 'hourly') fail('The timer is only used for hourly bookings.');
    if (!['accepted', 'in_progress'].includes(b.status)) fail('Job cannot be started in its current state.');
    if (b.time.logs.some((l) => !l.end)) fail('Timer is already running.');
    b.time.logs.push({ start: Date.now() });
    if (b.status === 'accepted') { b.status = 'in_progress'; sysMsg(d, b, 'Work started. Job timer running.'); }
    timeline(b, 'Job timer started');
    notify(d, b.customerId, 'Your worker has started the job timer.', 'booking:' + b.id);
  }, as);
}
export function pauseTimer(id: string, as?: string) {
  step(id, 'worker', (_d, b) => {
    const open = b.time.logs.find((l) => !l.end); if (!open) fail('Timer is not running.');
    open!.end = Date.now(); timeline(b, 'Job timer paused');
  }, as);
}
export function markVisited(id: string, as?: string) {
  step(id, 'worker', (d, b) => {
    if (b.type !== 'quote' || b.status !== 'accepted') fail('Visit can only be recorded for an accepted inspection.');
    b.status = 'visited'; timeline(b, 'Worker visited the site'); sysMsg(d, b, 'Worker has inspected the job. A quotation will follow.');
  }, as);
}
export async function submitQuotation(id: string, p: { lines: QuoteLine[]; note: string; justification?: string }, as?: string) {

  step(id, 'worker', (d, b) => {
    if (b.type !== 'quote' || !['visited', 'quoted'].includes(b.status)) fail('A quotation can be sent after the site visit.');
    const lines = p.lines.filter((l) => l.label.trim() && l.amount > 0);
    if (!lines.some((l) => l.kind === 'labour')) fail('Add at least one labour line.');
    if (lines.some((l) => l.amount > 1_000_000)) fail('Line amount looks too large. Please check.');
    const labour = lines.filter((l) => l.kind === 'labour').reduce((s, l) => s + l.amount, 0);
    const materials = lines.filter((l) => l.kind === 'material').reduce((s, l) => s + l.amount, 0);
    const w = workerById(d, b.workerId)!;
    const est = estimate(d, { text: b.description, city: userById(d, b.customerId)!.city, service: b.service, experience: w.experience });
    const ai = assessQuote(est, labour + materials);
    if (b.quotation) b.quoteHistory.push(b.quotation);
    b.quotation = { id: uid('q'), lines, labour, materials, inspection: b.inspectionFee, note: p.note, justification: p.justification, ai, status: 'pending', createdAt: Date.now() };
    b.status = 'quoted';
    timeline(b, b.quoteHistory.length ? 'Revised quotation sent' : 'Quotation sent');
    const t = ensureThread(d, b.customerId, b.workerId, b.id);
    d.messages.push({ id: uid('m'), threadId: t.id, from: b.workerId, kind: 'quote', text: `Quotation: Rs. ${(labour + materials + b.inspectionFee).toLocaleString('en-PK')} (customer pays this; 5% commission is deducted from the worker)`, at: Date.now() });
    notify(d, b.customerId, `New quotation received: Rs. ${(labour + materials).toLocaleString('en-PK')} + inspection. Kaam AI: ${ai.level === 'unknown' ? 'no rating' : ai.level}.`, 'booking:' + b.id);
  }, as);
}
export function decideQuotation(id: string, decision: 'accept' | 'reject' | 'revision', note = '', as?: string) {
  step(id, 'customer', (d, b) => {
    if (b.status !== 'quoted' || !b.quotation) fail('There is no quotation awaiting your decision.');
    if (decision === 'accept') { b.quotation.status = 'accepted'; b.status = 'approved'; timeline(b, 'Quotation approved by customer'); }
    else if (decision === 'reject') { b.quotation.status = 'rejected'; b.status = 'cancelled'; b.cancelReason = 'Quotation rejected' + (note ? `: ${note}` : ''); timeline(b, 'Quotation rejected'); }
    else { b.quotation.status = 'revision_requested'; b.status = 'visited'; timeline(b, 'Customer requested a revised quotation' + (note ? `: ${note}` : '')); }
    sysMsg(d, b, decision === 'accept' ? 'Quotation approved. Work can begin.' : decision === 'reject' ? 'Quotation rejected. Only the disclosed inspection charge applies.' : `Revision requested${note ? `: “${note}”` : ''}.`);
    notify(d, b.workerId, decision === 'accept' ? 'Your quotation was approved. You can start work.' : decision === 'reject' ? 'Your quotation was rejected.' : 'The customer asked for a revised quotation.', 'booking:' + b.id);
  }, as);
}
export function startQuotedWork(id: string, as?: string) {
  step(id, 'worker', (d, b) => {
    if (b.status !== 'approved') fail('Work can begin only after the customer approves the quotation.');
    b.status = 'in_progress'; timeline(b, 'Work started'); sysMsg(d, b, 'Work started.');
    notify(d, b.customerId, 'Work has started on your job.', 'booking:' + b.id);
  }, as);
}
export function addExtraCharge(id: string, label: string, amount: number, as?: string) {
  step(id, 'worker', (d, b) => {
    if (!['in_progress', 'approved', 'accepted'].includes(b.status)) fail('Extra charges can only be proposed during an active job.');
    if (!label.trim() || !(amount > 0)) fail('Enter a description and amount.');
    const e: ExtraCharge = { id: uid('ex'), label: label.trim(), amount: Math.round(amount), status: 'pending' };
    b.extras.push(e); timeline(b, `Extra charge proposed: ${e.label} (Rs. ${e.amount})`);
    sysMsg(d, b, `Additional charge proposed: ${e.label}, Rs. ${e.amount.toLocaleString('en-PK')}. Not added unless the customer approves.`);
    notify(d, b.customerId, `Approval needed: additional charge Rs. ${e.amount.toLocaleString('en-PK')}.`, 'booking:' + b.id);
  }, as);
}
export function decideExtraCharge(id: string, extraId: string, approve: boolean, as?: string) {
  step(id, 'customer', (d, b) => {
    const e = b.extras.find((x) => x.id === extraId); if (!e || e.status !== 'pending') fail('This charge was already handled.');
    e!.status = approve ? 'approved' : 'rejected'; timeline(b, `Extra charge ${approve ? 'approved' : 'rejected'}: ${e!.label}`);
    notify(d, b.workerId, `Extra charge “${e!.label}” was ${approve ? 'approved' : 'rejected'}.`, 'booking:' + b.id);
  }, as);
}
export function markComplete(id: string, as?: string) {
  step(id, 'worker', (d, b) => {
    if (b.status !== 'in_progress') fail('Only a job in progress can be marked complete.');
    const open = b.time.logs.find((l) => !l.end); if (open) open.end = Date.now();
    if (b.type === 'hourly' && !b.time.logs.length) fail('Start the job timer before completing an hourly job.');
    if (b.extras.some((e) => e.status === 'pending')) fail('Some extra charges are still awaiting customer approval.');
    b.status = 'awaiting_confirmation'; timeline(b, 'Worker marked the job complete'); sysMsg(d, b, 'Worker marked the job complete. Waiting for customer confirmation.');
    notify(d, b.customerId, 'Your worker marked the job complete. Please confirm and pay.', 'booking:' + b.id);
  }, as);
}
export function confirmCompletion(id: string, as?: string) {
  step(id, 'customer', (d, b) => {
    if (b.status !== 'awaiting_confirmation') fail('This job is not awaiting confirmation.');
    b.status = 'completed'; timeline(b, 'Customer confirmed completion');
    notify(d, b.workerId, 'The customer confirmed completion.', 'booking:' + b.id);
  }, as);
}
export function cancelBooking(id: string, reason: string) {
  mutate((d) => {
    const b = mustBooking(d, id); const me = mustActor(d, getUI().userId);
    if (me.id !== b.customerId && me.id !== b.workerId) fail('You do not have permission to cancel this booking.');
    if (!['requested', 'accepted', 'visited', 'quoted', 'approved'].includes(b.status)) fail('This booking can no longer be cancelled. Raise a dispute instead.');
    b.status = 'cancelled'; b.cancelReason = reason || 'No reason given'; timeline(b, `Cancelled by ${me.role}: ${b.cancelReason}`);
    sysMsg(d, b, `Booking cancelled by the ${me.role}.`);
    notify(d, me.id === b.customerId ? b.workerId : b.customerId, `Booking cancelled: ${b.cancelReason}`, 'booking:' + b.id);
  });
}
export function raiseDispute(bookingId: string, kind: 'time' | 'payment' | 'quality' | 'charge', detail: string) {
  mutate((d) => {
    const b = mustBooking(d, bookingId); const me = mustActor(d, getUI().userId);
    if (me.id !== b.customerId && me.id !== b.workerId) fail('You do not have permission.');
    if (detail.trim().length < 5) fail('Please describe the issue.');
    d.disputes.unshift({ id: uid('dp'), bookingId, by: me.id, kind, detail: detail.trim(), at: Date.now(), status: 'open' });
    if (kind === 'time') b.time.disputed = true;
    timeline(b, `${kind === 'time' ? 'Time entry' : 'Issue'} disputed by ${me.role}`);
    sysMsg(d, b, `A ${kind} dispute was raised. KaamDastak support will review it.`);
  });
}

/* ============================ payments (simulated) ============================ */
export async function payBooking(id: string, method: PaymentMethod, as?: string) {
  await delay(1500);
  let payId = '';
  step(id, 'customer', (d, b) => {
    if (b.status !== 'completed') fail('Confirm completion before paying.');
    if (method === 'cash' && !d.settings.features.cashPayments) fail('Cash payments are disabled.');
    const c = bookingCharges(b);
    payId = uid('pay');
    if (d.payments.some((p) => p.bookingId === b.id && p.status === 'succeeded')) fail('This booking is already paid.');
    // Customer pays only the agreed price. The 5% commission comes out of the worker's share.
    d.payments.push({ id: payId, bookingId: b.id, method, labour: c.labour, materials: c.materials, inspection: c.inspection, total: c.total,
      commission: c.commission, commissionPct: b.commissionPct, commissionStatus: method === 'cash' ? 'outstanding' : 'deducted', workerEarnings: c.workerEarnings,
      reference: 'KC-SIM-' + Date.now().toString().slice(-8), at: Date.now(), status: 'succeeded', simulated: true });
    b.status = 'paid'; b.paymentId = payId; b.paymentMethod = method; timeline(b, `Payment ${method === 'cash' ? 'recorded (cash)' : 'completed (simulated)'}`);
    const w = workerById(d, b.workerId); if (w) w.jobsDone++;
    sysMsg(d, b, `Payment of Rs. ${c.total.toLocaleString('en-PK')} recorded. Receipt available.`);
    notify(d, b.workerId, method === 'cash'
      ? `Cash payment of ${pkr(c.total)} recorded. Commission of ${pkr(c.commission)} (5%) is now due; settle it in Earnings.`
      : `Payment received: ${pkr(c.total)} − 5% commission ${pkr(c.commission)} = ${pkr(c.workerEarnings)} added to your balance.`, 'booking:' + b.id);
  }, as);
  return payId;
}
/** Settle cash bookings that were never closed (used for the inspection-only charge on a rejected quotation). */
export function payInspectionOnly(id: string) {
  mutate((d) => {
    const b = mustBooking(d, id); actorFor(d, b, 'customer');
    if (b.status !== 'cancelled' || b.type !== 'quote' || !b.inspectionFee || b.paymentId || !b.timeline.some((t) => t.text.includes('visited'))) fail('No inspection charge is due.');
    const cb = commissionBreakdown(b.inspectionFee, b.commissionPct);
    const pid = uid('pay');
    d.payments.push({ id: pid, bookingId: b.id, method: b.paymentMethod, labour: 0, materials: 0, inspection: b.inspectionFee, total: cb.total, commission: cb.commission, commissionPct: b.commissionPct, commissionStatus: b.paymentMethod === 'cash' ? 'outstanding' : 'deducted', workerEarnings: cb.workerEarnings, reference: 'KC-SIM-' + Date.now().toString().slice(-8), at: Date.now(), status: 'succeeded', simulated: true });
    b.paymentId = pid; timeline(b, 'Inspection charge paid (simulated)');
  });
}

/* ============================ worker balance (simulated payouts) ============================ */
/** Withdraw from the available balance. Real payouts need a marketplace payment provider; until then this is simulated. */
export async function requestPayout(amount: number, method: 'jazzcash' | 'easypaisa' | 'bank', account: string) {
  await delay(1200);
  mutate((d) => {
    const me = mustActor(d, getUI().userId, 'worker');
    const led = workerLedger(d, me.id);
    const amt = Math.round(amount);
    if (!(amt >= APP.minPayout)) fail(`The minimum withdrawal is ${pkr(APP.minPayout)}.`);
    if (amt > led.balance) fail(`You can withdraw up to ${pkr(Math.max(0, led.balance))}.`);
    if (led.outstanding > 0) fail(`Settle your outstanding cash commission (${pkr(led.outstanding)}) before withdrawing.`);
    const digits = account.replace(/\D/g, '');
    if (method === 'bank' ? digits.length < 10 : !normalizePhone(account)) fail(method === 'bank' ? 'Enter your IBAN or account number.' : 'Enter the mobile number of your wallet account.');
    d.payouts.unshift({ id: uid('po'), workerId: me.id, amount: amt, method, account: '•••• ' + digits.slice(-4), reference: 'KC-PO-' + Date.now().toString().slice(-8), status: 'completed', at: Date.now(), simulated: true });
    notify(d, me.id, `Withdrawal of ${pkr(amt)} sent to your ${method === 'bank' ? 'bank account' : method === 'jazzcash' ? 'JazzCash' : 'Easypaisa'} account (simulated).`);
  });
}
/** Pay the 5% commission owed on cash jobs, from the balance or by wallet/bank (simulated). */
export async function settleCommission(method: 'balance' | 'jazzcash' | 'easypaisa' | 'bank') {
  await delay(1200);
  mutate((d) => {
    const me = mustActor(d, getUI().userId, 'worker');
    const led = workerLedger(d, me.id);
    if (led.outstanding <= 0) fail('You have no outstanding commission.');
    if (method === 'balance' && led.balance < led.outstanding) fail(`Your balance (${pkr(Math.max(0, led.balance))}) is not enough. Choose JazzCash, Easypaisa or bank transfer.`);
    d.settlements.unshift({ id: uid('st'), workerId: me.id, amount: led.outstanding, method, reference: 'KC-SET-' + Date.now().toString().slice(-8), at: Date.now(), simulated: true });
    notify(d, me.id, `Commission of ${pkr(led.outstanding)} settled. Thank you!`);
  });
}

/* ============================ reviews ============================ */
export function submitReview(bookingId: string, stars: number, aspects: ReviewAspects, text: string, as?: string) {
  step(bookingId, 'customer', (d, b) => {
    if (!['paid', 'completed'].includes(b.status)) fail('Only customers with completed bookings can leave a review.');
    if (b.reviewed) fail('You have already reviewed this booking.');
    if (stars < 1 || stars > 5) fail('Choose a rating from 1 to 5 stars.');
    d.reviews.unshift({ id: uid('rv'), bookingId, workerId: b.workerId, customerId: b.customerId, reviewerName: userById(d, b.customerId)?.name.split(' ')[0], stars, aspects, text: text.trim(), at: Date.now() });
    b.reviewed = true;
    const w = workerById(d, b.workerId)!;
    const all = d.reviews.filter((r) => r.workerId === w.userId);
    w.ratingCount = all.length; w.ratingAvg = +(all.reduce((s, r) => s + r.stars, 0) / all.length).toFixed(1);
    notify(d, b.workerId, `New ${stars}★ review received.`);
  }, as);
}
export function replyToReview(reviewId: string, reply: string) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId, 'worker');
    const r = d.reviews.find((x) => x.id === reviewId); if (!r || r.workerId !== me.id) fail('Review not found.');
    if (!reply.trim()) fail('Write a reply first.');
    r!.reply = reply.trim();
  });
}

/* ============================ messaging ============================ */
export function openThread(otherId: string, bookingId?: string) {
  let id = '';
  mutate((d) => { const me = mustActor(d, getUI().userId); id = ensureThread(d, me.id, otherId, bookingId).id; });
  return id;
}
export function sendMessage(threadId: string, text: string, image?: string) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId);
    if (!d.settings.features.messaging) fail('Messaging is temporarily disabled.');
    const t = d.threads.find((x) => x.id === threadId); if (!t || !t.members.includes(me.id)) fail('Conversation not found.');
    const other = t!.members.find((m) => m !== me.id)!;
    if (me.blocked.includes(other)) fail('You have blocked this user. Unblock to send messages.');
    if (userById(d, other)?.blocked.includes(me.id)) fail('This user is not accepting messages from you.');
    if (!text.trim() && !image) fail('Type a message.');
    // Keep phone numbers private: mask anything that looks like a Pakistani mobile number.
    const safe = text.replace(/(\+?92|0)?\s?3\d{2}[\s-]?\d{7}/g, '[number hidden]');
    d.messages.push({ id: uid('m'), threadId: t!.id, from: me.id, kind: image ? 'image' : 'text', text: safe.trim(), image, at: Date.now() });
    t!.updatedAt = Date.now(); t!.lastRead[me.id] = Date.now();
  });
}
export function markThreadRead(threadId: string) {
  const me = getUI().userId; if (!me) return;
  const t = getDB().threads.find((x) => x.id === threadId);
  if (!t || (t.lastRead[me] ?? 0) >= t.updatedAt) return;
  mutate((d) => { const tt = d.threads.find((x) => x.id === threadId); if (tt) tt.lastRead[me] = Date.now(); });
}
export function setBlocked(otherId: string, blocked: boolean) {
  mutate((d) => { const me = mustActor(d, getUI().userId); me.blocked = blocked ? [...new Set([...me.blocked, otherId])] : me.blocked.filter((x) => x !== otherId); });
}
export function report(target: string, targetType: 'user' | 'quotation' | 'review', reason: string, detail: string, bookingId?: string) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId);
    if (!reason) fail('Choose a reason.');
    d.reports.unshift({ id: uid('rp'), by: me.id, target, targetType, reason, detail: detail.trim(), at: Date.now(), status: 'open', bookingId });
  });
}
export function markNotificationsRead() {
  const me = getUI().userId; if (!me) return;
  mutate((d) => d.notifications.forEach((n) => { if (n.userId === me) n.read = true; }));
}
export function contactSupport(text: string) {
  mutate((d) => {
    const me = mustActor(d, getUI().userId);
    if (text.trim().length < 5) fail('Please describe your issue.');
    d.reports.unshift({ id: uid('rp'), by: me.id, target: 'support', targetType: 'user', reason: 'Support request', detail: text.trim(), at: Date.now(), status: 'open' });
    notify(d, me.id, 'Support request received. We usually reply within 24 hours (sandbox: simulated).');
  });
}

/* ============================ sandbox: simulate the other party ============================ */
/** Advances a booking one step on behalf of the counterparty so a single tester can walk the full journey. */
export async function simulateCounterparty(bookingId: string) {
  const d = getDB(); const b = d.bookings.find((x) => x.id === bookingId); const me = getUI().userId;
  if (!b || !me) return;
  if (me === b.customerId) {
    const wid = b.workerId;
    if (b.status === 'requested') return respondToRequest(b.id, true, '', wid);
    if (b.status === 'accepted' && b.type === 'quote') return markVisited(b.id, wid);
    if (b.status === 'visited') {
      const est = estimate(d, { text: b.description, city: userById(d, b.customerId)!.city, service: b.service, experience: workerById(d, wid)?.experience });
      const factor = b.quoteHistory.length || b.quotation ? 0.95 : 0.9 + Math.random() * 0.55;
      const lab = Math.round(((est.matched ? (est.labour[0] + est.labour[1]) / 2 : workerById(d, wid)!.hourlyRate * 2) * factor) / 50) * 50;
      const mat = Math.round(((est.matched ? (est.materials[0] + est.materials[1]) / 2 : 500) * factor) / 50) * 50;
      return submitQuotation(b.id, { lines: [{ label: 'Labour', amount: lab, kind: 'labour' }, ...(mat ? [{ label: 'Materials', amount: mat, kind: 'material' as const }] : [])], note: 'Prepared after on-site inspection (simulated worker).' }, wid);
    }
    if (b.status === 'approved') return startQuotedWork(b.id, wid);
    if (b.status === 'accepted' && b.type === 'hourly') return startTimer(b.id, wid);
    if (b.status === 'in_progress') {
      if (b.type === 'hourly') {
        // compress time for the demo: record a realistic duration
        mutate((dd) => { const bb = mustBooking(dd, b.id); const open = bb.time.logs.find((l) => !l.end); const dur = Math.round(bb.estHours * 3600000 * (0.8 + Math.random() * 0.4)); if (open) { open.start = Date.now() - dur; open.end = Date.now(); } else if (!bb.time.logs.length) bb.time.logs.push({ start: Date.now() - dur, end: Date.now() }); });
      }
      return markComplete(b.id, wid);
    }
  } else if (me === b.workerId) {
    const cid = b.customerId;
    if (b.status === 'quoted') return decideQuotation(b.id, 'accept', '', cid);
    if (b.extras.some((e) => e.status === 'pending')) return decideExtraCharge(b.id, b.extras.find((e) => e.status === 'pending')!.id, true, cid);
    if (b.status === 'awaiting_confirmation') return confirmCompletion(b.id, cid);
    if (b.status === 'completed') { await payBooking(b.id, b.paymentMethod, cid); return submitReview(b.id, 5, { quality: 5, behaviour: 5, punctuality: 4, pricing: 5, communication: 5 }, 'Great work, very professional (simulated customer).', cid); }
  }
}
export function counterpartyCanAct(b: Booking, viewerId: string) {
  const other = getDB().users.find((u) => u.id === (viewerId === b.customerId ? b.workerId : b.customerId));
  if (!other?.demo) return false; // real people act for themselves
  if (viewerId === b.customerId) return ['requested', 'accepted', 'visited', 'approved', 'in_progress'].includes(b.status);
  if (viewerId === b.workerId) return ['quoted', 'awaiting_confirmation', 'completed'].includes(b.status) || b.extras.some((e) => e.status === 'pending');
  return false;
}

/* ============================ admin ============================ */
export function adminReviewVerification(verId: string, approve: boolean, note = '') {
  mutate((d) => {
    const a = assertAdmin(d);
    const v = d.verifications.find((x) => x.id === verId); if (!v) fail('Request not found.');
    v!.status = approve ? 'verified' : 'rejected'; v!.reviewedAt = Date.now(); v!.reviewedBy = a.id; v!.note = note;
    const w = workerById(d, v!.workerId); if (w) { w.verification = v!.status; if (!approve) w.available = false; }
    notify(d, v!.workerId, approve ? 'Your identity is verified. Your blue badge is now live.' : `Identity verification was not approved${note ? `: ${note}` : ''}. Please resubmit.`);
    audit(d, a.id, `${approve ? 'Approved' : 'Rejected'} identity verification`, v!.workerId);
  });
}
export function adminSetUserStatus(userId: string, status: 'active' | 'suspended') {
  mutate((d) => {
    const a = assertAdmin(d); const u = userById(d, userId); if (!u) fail('User not found.');
    if (u!.role === 'admin') fail('Administrators cannot be suspended here.');
    u!.status = status; if (status === 'suspended') { const w = workerById(d, userId); if (w) w.available = false; }
    audit(d, a.id, `${status === 'suspended' ? 'Suspended' : 'Reinstated'} account`, userId);
  });
}
export function adminSetCategory(id: ServiceId, enabled: boolean) { mutate((d) => { const a = assertAdmin(d); d.categories.find((c) => c.id === id)!.enabled = enabled; audit(d, a.id, `${enabled ? 'Enabled' : 'Disabled'} category ${serviceById(id).name}`); }); }
export function adminSetFeature(key: keyof DB['settings']['features'], value: boolean) { mutate((d) => { const a = assertAdmin(d); d.settings.features[key] = value; audit(d, a.id, `Feature “${key}” ${value ? 'enabled' : 'disabled'}`); }); }
export function adminResolveReport(id: string, status: 'resolved' | 'dismissed') { mutate((d) => { const a = assertAdmin(d); const r = d.reports.find((x) => x.id === id)!; r.status = status; audit(d, a.id, `Report ${status}`, r.target); }); }
export function adminResolveDispute(id: string, resolution: string, refund: boolean) {
  mutate((d) => {
    const a = assertAdmin(d); const x = d.disputes.find((y) => y.id === id); if (!x) fail('Dispute not found.');
    if (!resolution.trim()) fail('Enter a resolution note.');
    x!.status = 'resolved'; x!.resolution = resolution.trim() + (refund ? ' (refund issued, simulated)' : '');
    const b = d.bookings.find((y) => y.id === x!.bookingId);
    if (refund && b?.paymentId) {
      // Full refund: the payment no longer counts, so its 5% commission is reversed (never charged twice or kept).
      const p = d.payments.find((y) => y.id === b.paymentId);
      if (p && p.status !== 'refunded') { p.status = 'refunded'; p.commissionStatus = 'reversed'; }
    }
    if (b) { notify(d, b.customerId, `Dispute resolved: ${x!.resolution}`); notify(d, b.workerId, `Dispute resolved: ${x!.resolution}`); }
    audit(d, a.id, `Resolved ${x!.kind} dispute${refund ? ' with refund' : ''}`, x!.bookingId);
  });
}
export function adminSetPricing(key: string, low: number, high: number | null) {
  mutate((d) => {
    const a = assertAdmin(d);
    if (high === null) { delete d.pricingOverrides[key]; audit(d, a.id, `Reset AI reference price for ${key}`); return; }
    if (!(low > 0) || !(high >= low)) fail('Enter a valid range (low ≤ high).');
    d.pricingOverrides[key] = { low: Math.round(low), high: Math.round(high) };
    audit(d, a.id, `Updated AI reference labour range for ${key}: Rs. ${low}–${high}`);
  });
}
export function adminAnnounce(text: string, audience: 'all' | 'customers' | 'workers') {
  mutate((d) => {
    const a = assertAdmin(d); if (text.trim().length < 5) fail('Announcement is too short.');
    d.settings.announcements.unshift({ id: uid('an'), text: text.trim(), at: Date.now(), audience });
    d.users.filter((u) => u.role !== 'admin' && (audience === 'all' || (audience === 'customers' ? u.role === 'customer' : u.role === 'worker'))).forEach((u) => notify(d, u.id, '📢 ' + text.trim()));
    audit(d, a.id, `Sent announcement to ${audience}`);
  });
}
export function adminCreateTestAccount(role: 'customer' | 'worker', city: CityId) {
  let id = '';
  mutate((d) => {
    const a = assertAdmin(d);
    const c = CITIES.find((x) => x.id === city)!; const loc = c.localities[0];
    id = uid(role === 'worker' ? 'u_wrk' : 'u_cust');
    const n = d.users.filter((u) => u.name.startsWith('Test ')).length + 1;
    d.users.push({ id, role, name: `Test ${role === 'worker' ? 'Worker' : 'Customer'} ${n}`, phone: '+92399' + String(1000000 + n).slice(-7), city, locality: loc.name, createdAt: Date.now(), status: 'active', demo: true, blocked: [], privacy: { shareLocation: true, showLastName: true }, serviceAddress: 'Test address (fictional)' });
    if (role === 'worker') {
      const ll = localityCoords(city, loc.name);
      d.workers.push({ userId: id, services: ['handyman'], skills: ['Minor repairs'], experience: 3, hourlyRate: 800, inspectionFee: 0, radiusKm: 10, available: true, bio: 'Sandbox test worker.', ratingAvg: 0, ratingCount: 0, jobsDone: 0, portfolio: [], verification: 'verified', qualification: 'not_submitted', approx: ll });
    }
    audit(d, a.id, `Created test ${role} account`, id);
  });
  return id;
}
export function adminSimulateActivity(n: number) {
  mutate((d) => {
    const a = assertAdmin(d);
    const ws = d.workers.filter((w) => w.verification === 'verified');
    const cs = d.users.filter((u) => u.role === 'customer');
    for (let i = 0; i < n; i++) {
      const w = ws[Math.floor(Math.random() * ws.length)]; const c = cs[Math.floor(Math.random() * cs.length)];
      const job = REFERENCE_JOBS.find((j) => j.service === w.services[0]);
      const labour = Math.round(((job?.labour[0] ?? 1000) + Math.random() * ((job?.labour[1] ?? 3000) - (job?.labour[0] ?? 1000))) / 50) * 50;
      const materials = Math.round(Math.random() * (job?.materials[1] ?? 800) / 50) * 50;
      const cb = commissionBreakdown(labour + materials, d.settings.commissionPct);
      const bid = uid('bk'), pid = uid('pay'); const at = Date.now() - Math.floor(Math.random() * 7) * 86400000;
      d.payments.push({ id: pid, bookingId: bid, method: 'jazzcash', labour, materials, inspection: 0, total: cb.total, commission: cb.commission, commissionPct: d.settings.commissionPct, commissionStatus: 'deducted', workerEarnings: cb.workerEarnings, reference: 'KC-SIM-' + Math.floor(Math.random() * 1e8), at, status: 'succeeded', simulated: true });
      d.bookings.push({ id: bid, customerId: c.id, workerId: w.userId, service: w.services[0], type: 'quote', status: 'paid', description: '[Simulated] ' + (job?.label ?? 'Job'), photos: [], scheduledFor: new Date(at).toISOString().slice(0, 16), estHours: 1, estMaterials: materials, hourlyRate: w.hourlyRate, inspectionFee: 0, commissionPct: d.settings.commissionPct, address: '', addressConsent: false, time: { logs: [] }, quoteHistory: [], extras: [], paymentMethod: 'jazzcash', paymentId: pid, reviewed: true, createdAt: at, updatedAt: at, timeline: [{ at, text: 'Simulated by admin sandbox' }] });
    }
    audit(d, a.id, `Simulated ${n} bookings + payments in sandbox`);
  });
}
/** Removes sandbox-only activity (simulated transactions and test accounts). Real users' data is never touched. */
export async function adminResetDemo() {
  assertAdmin(getDB());
  await flushWrites();
  const r = await callAccountService<{ bookings: number; accounts: number }>('sandbox_reset');
  await refreshAll();
  return r;
}

/** Simple rule-based fraud signals for the admin dashboard. */
export function riskSignals(d: DB) {
  const out: { userId: string; reason: string; severity: 'medium' | 'high' }[] = [];
  const month = Date.now() - 30 * 86400000;
  for (const w of d.workers) {
    const reds = d.bookings.filter((b) => b.workerId === w.userId && [b.quotation, ...b.quoteHistory].some((q) => q?.ai?.level === 'red')).length;
    if (reds >= 2) out.push({ userId: w.userId, reason: `${reds} quotations flagged red by Kaam AI`, severity: 'medium' });
  }
  for (const [wid, owed] of outstandingByWorker(d)) if (owed >= 1000) out.push({ userId: wid, reason: `${pkr(owed)} cash commission outstanding`, severity: owed >= 3000 ? 'high' : 'medium' });
  for (const u of d.users) {
    const cancels = d.bookings.filter((b) => b.status === 'cancelled' && b.updatedAt > month && b.timeline.some((t) => t.text.includes(`by ${u.role}`)) && (b.customerId === u.id || b.workerId === u.id)).length;
    if (cancels >= 3) out.push({ userId: u.id, reason: `${cancels} cancellations in 30 days`, severity: 'medium' });
    const reps = d.reports.filter((r) => r.target === u.id && r.status === 'open').length;
    if (reps >= 2) out.push({ userId: u.id, reason: `${reps} open reports`, severity: 'high' });
  }
  return out;
}
