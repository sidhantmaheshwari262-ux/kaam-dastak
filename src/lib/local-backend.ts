// Browser-only stand-in for the kc-auth edge function, used in LOCAL_DEMO mode.
import type { CityId, ServiceId, User } from './types';
import { ApiError } from './errors';
import { getDB, mutate, replaceDB, getUI, uid } from './store';
import { buildSeed, DEMO } from './seed';

const otps = new Map<string, string>();
let lastUid: string | null = null;
export const localSessionUid = () => lastUid;
const fail = (m: string): never => { throw new ApiError(m); };
function normalizePhone(input: unknown) {
  const d = String(input ?? '').replace(/\D/g, '');
  let l = d.startsWith('92') ? d.slice(2) : d;
  if (l.startsWith('0')) l = l.slice(1);
  return /^3\d{9}$/.test(l) ? '+92' + l : null;
}

export async function localAccountService(action: string, p: Record<string, unknown>): Promise<Record<string, unknown>> {
  await new Promise((r) => setTimeout(r, 450));
  switch (action) {
    case 'request_otp': {
      const phone = normalizePhone(p.phone) ?? fail('Enter a valid Pakistani mobile number, e.g. 0300 1234567');
      const code = String(100000 + Math.floor(Math.random() * 900000));
      otps.set(phone, code);
      return { ok: true, expiresInSec: 300, sandbox: true, demoCode: code };
    }
    case 'verify_otp': {
      const phone = normalizePhone(p.phone) ?? fail('Enter a valid mobile number.');
      if (otps.get(phone) !== String(p.code ?? '').trim()) fail('Incorrect code. Please check and try again.');
      otps.delete(phone);
      const u = getDB().users.find((x) => x.phone === phone);
      if (u?.status === 'suspended') fail('This account is suspended. Contact support.');
      if (u?.role === 'admin') { if (!p.passcode) fail('Administrators must use Staff sign-in.'); if (p.passcode !== DEMO.adminPasscode) fail('Invalid administrator credentials.'); }
      else if (p.passcode) fail('Invalid administrator credentials.');
      lastUid = u?.id ?? null;
      pendingPhone = phone;
      return { token_hash: 'local', existing: !!u, role: u?.role ?? null };
    }
    case 'register': {
      const phone = pendingPhone ?? fail('Please verify your phone number again.');
      const role = p.role === 'worker' ? 'worker' : 'customer';
      const id = uid(role === 'worker' ? 'u_wrk' : 'u_cust');
      const user: User = { id, role, name: String(p.name).trim(), phone, city: p.city as CityId, locality: String(p.locality), photo: p.photo as string | undefined, createdAt: Date.now(), status: 'active', demo: false, blocked: [], serviceAddress: (p.address as string) || undefined, privacy: { shareLocation: true, showLastName: true } };
      const w = (p.worker ?? {}) as Record<string, unknown>;
      lastUid = id;
      mutate((d) => {
        if (d.users.some((x) => x.phone === phone)) fail('An account with this number already exists. Please log in.');
        d.users.push(user);
        if (role === 'worker') d.workers.push({ userId: id, services: w.services as ServiceId[], skills: (w.skills as string[]) ?? [], experience: Number(w.experience) || 0, hourlyRate: Number(w.hourlyRate), inspectionFee: Number(w.inspectionFee) || 0, radiusKm: Number(w.radiusKm) || 10, available: false, bio: String(w.bio ?? ''), ratingAvg: 0, ratingCount: 0, jobsDone: 0, portfolio: [], verification: 'unverified', qualification: 'self_declared', approx: (w.approx as { lat: number; lng: number }) ?? { lat: 0, lng: 0 } });
        d.notifications.unshift({ id: uid('n'), userId: id, text: role === 'worker' ? 'Welcome! Verify your identity to start receiving jobs.' : 'Welcome to KaamDastak! Search for a service to get started.', at: Date.now(), read: false });
      });
      return { id };
    }
    case 'delete_account': {
      const me = getUI().userId ?? fail('Please sign in again.');
      mutate((d) => {
        const active = d.bookings.some((b) => (b.customerId === me || b.workerId === me) && ['accepted', 'visited', 'quoted', 'approved', 'in_progress', 'awaiting_confirmation', 'completed'].includes(b.status));
        if (active) fail('Finish or cancel your active bookings before deleting your account.');
        d.users = d.users.filter((u) => u.id !== me); d.workers = d.workers.filter((w) => w.userId !== me);
        d.verifications = d.verifications.filter((v) => v.workerId !== me); d.notifications = d.notifications.filter((n) => n.userId !== me);
        d.reviews.forEach((r) => { if (r.customerId === me) { r.customerId = 'deleted'; r.reviewerName = 'Former customer'; } });
      });
      return { ok: true };
    }
    case 'sandbox_verify': {
      const me = getUI().userId ?? fail('Please sign in again.');
      let approved = false;
      mutate((d) => {
        const v = d.verifications.filter((x) => x.workerId === me && x.status === 'pending').slice(-1)[0] ?? fail('No pending verification found.');
        v.providerCheck = 'simulated_match';
        if (v.ocrConfidence >= 0.85) { approved = true; v.status = 'verified'; v.reviewedAt = Date.now(); v.reviewedBy = 'simulated-provider'; d.workers.find((w) => w.userId === me)!.verification = 'verified';
          d.notifications.unshift({ id: uid('n'), userId: me, text: 'Your identity is verified (simulated provider). Your blue badge is now live.', at: Date.now(), read: false }); }
      });
      return { approved };
    }
    case 'sandbox_reset': {
      replaceDB(buildSeed());
      return { bookings: 0, accounts: 0 };
    }
  }
  return fail('Unknown action');
}
let pendingPhone: string | null = null;
