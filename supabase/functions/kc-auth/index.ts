// KaamDastak account service (Supabase Edge Function, deployed as `kc-auth`).
// - Phone OTP: codes are generated, hashed and checked on the server. Until an SMS provider is
//   connected (OTP_SANDBOX != "false"), the code is returned to the app and shown as a labelled demo SMS.
// - Sessions: after a valid code the server issues a Supabase session (magic-link token exchange).
// - Admin sign-in additionally requires the administrator passcode (bcrypt hash in kc_admin_secrets).
// - Registration, account deletion and sandbox tools run here with the service role.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } });
const fail = (m: string, status = 400) => json({ error: m }, status);
const OTP_SANDBOX = Deno.env.get('OTP_SANDBOX') !== 'false';
const SANDBOX_VERIFICATION = Deno.env.get('SANDBOX_VERIFICATION') !== 'false';
const CITIES = ['karachi', 'lahore', 'islamabad', 'rawalpindi', 'faisalabad', 'multan', 'hyderabad', 'peshawar', 'quetta', 'sukkur'];
const SERVICES = ['electrician', 'plumber', 'carpenter', 'painter', 'ac', 'appliance', 'mechanic', 'cleaner', 'gardener', 'mason', 'welder', 'tailor', 'handyman'];

function normalizePhone(input: unknown) {
  const d = String(input ?? '').replace(/\D/g, '');
  let l = d.startsWith('92') ? d.slice(2) : d;
  if (l.startsWith('0')) l = l.slice(1);
  return /^3\d{9}$/.test(l) ? '+92' + l : null;
}
const emailFor = (phone: string) => `${phone.slice(1)}@phone.kaamconnect.app`;
async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
const notif = (userId: string, text: string) => { const id = rid('n'); return { id, user_id: userId, data: { id, userId, text, at: Date.now(), read: false } }; };
const rid = (p: string) => `${p}_${Date.now().toString(36)}${crypto.randomUUID().slice(0, 6)}`;

async function caller(db: SupabaseClient, req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: u } = await db.from('kc_users').select('id, role, status, data').eq('auth_uid', data.user.id).maybeSingle();
  return { auth: data.user, app: u as { id: string; role: string; status: string; data: Record<string, unknown> } | null };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('Method not allowed', 405);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail('Invalid request'); }

  try {
    switch (body.action) {
      /* ---------------- OTP ---------------- */
      case 'request_otp': {
        const phone = normalizePhone(body.phone);
        if (!phone) return fail('Enter a valid Pakistani mobile number, e.g. 0300 1234567');
        const now = Date.now();
        const { data: prev } = await db.from('kc_otps').select('*').eq('phone', phone).maybeSingle();
        const inWindow = prev && now - new Date(prev.window_start).getTime() < 15 * 60_000;
        if (inWindow && prev.sent_count >= 5) return fail('Too many codes requested. Please wait 15 minutes.', 429);
        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        await db.from('kc_otps').upsert({ phone, code_hash: await sha256(phone + ':' + code), expires_at: new Date(now + 5 * 60_000).toISOString(), attempts: 0,
          sent_count: inWindow ? prev.sent_count + 1 : 1, window_start: inWindow ? prev.window_start : new Date(now).toISOString() });
        // Production: send `code` through the SMS provider here and do NOT return it.
        return json({ ok: true, expiresInSec: 300, sandbox: OTP_SANDBOX, demoCode: OTP_SANDBOX ? code : undefined });
      }
      case 'verify_otp': {
        const phone = normalizePhone(body.phone);
        const code = String(body.code ?? '').trim();
        if (!phone || !/^\d{6}$/.test(code)) return fail('Enter the 6-digit code.');
        const { data: otp } = await db.from('kc_otps').select('*').eq('phone', phone).maybeSingle();
        if (!otp || new Date(otp.expires_at).getTime() < Date.now()) return fail('Code expired. Please request a new one.');
        if (otp.attempts >= 5) return fail('Too many attempts. Request a new code.', 429);
        if (otp.code_hash !== await sha256(phone + ':' + code)) {
          await db.from('kc_otps').update({ attempts: otp.attempts + 1 }).eq('phone', phone);
          return fail('Incorrect code. Please check and try again.');
        }
        const { data: priv } = await db.from('kc_user_private').select('id').eq('phone', phone).maybeSingle();
        const { data: appUser } = priv ? await db.from('kc_users').select('id, role, status').eq('id', priv.id).maybeSingle() : { data: null };
        if (appUser?.status === 'suspended') return fail('This account is suspended. Contact support.', 403);
        if (appUser?.role === 'admin') {
          if (!body.passcode) return fail('Administrators must use Staff sign-in.', 403);
          const { data: ok } = await db.rpc('kc_check_admin_passcode', { p_user: appUser.id, p_pass: String(body.passcode) });
          if (!ok) { await db.from('kc_otps').update({ attempts: otp.attempts + 1 }).eq('phone', phone); return fail('Invalid administrator credentials.', 403); }
        } else if (body.passcode) return fail('Invalid administrator credentials.', 403);
        await db.from('kc_otps').delete().eq('phone', phone);

        const email = emailFor(phone);
        const created = await db.auth.admin.createUser({ email, email_confirm: true, password: crypto.randomUUID() + crypto.randomUUID(), user_metadata: { phone } });
        if (created.error && !/already/i.test(created.error.message)) throw created.error;
        const link = await db.auth.admin.generateLink({ type: 'magiclink', email });
        if (link.error) throw link.error;
        if (appUser) await db.from('kc_users').update({ auth_uid: link.data.user.id }).eq('id', appUser.id);
        return json({ token_hash: link.data.properties.hashed_token, email, existing: !!appUser, role: appUser?.role ?? null });
      }

      /* ---------------- registration ---------------- */
      case 'register': {
        const me = await caller(db, req);
        if (!me) return fail('Please verify your phone number again.', 401);
        if (me.app) return fail('An account with this number already exists. Please log in.');
        const phone = (me.auth.user_metadata?.phone as string) ?? '+' + (me.auth.email ?? '').split('@')[0];
        const role = body.role === 'worker' ? 'worker' : body.role === 'customer' ? 'customer' : null;
        const name = String(body.name ?? '').trim();
        const city = String(body.city ?? ''); const locality = String(body.locality ?? '').slice(0, 60);
        if (!role) return fail('Choose customer or worker.');
        if (name.length < 3 || name.length > 80) return fail('Please enter your full name.');
        if (!CITIES.includes(city) || !locality) return fail('Choose your city and area.');
        const photo = typeof body.photo === 'string' && body.photo.length < 400_000 ? body.photo : undefined;
        const id = rid(role === 'worker' ? 'u_wrk' : 'u_cust');
        let workerData: Record<string, unknown> | null = null;
        if (role === 'worker') {
          const w = (body.worker ?? {}) as Record<string, unknown>;
          const services = (Array.isArray(w.services) ? w.services : []).filter((s) => SERVICES.includes(String(s)));
          const rate = Number(w.hourlyRate);
          if (!services.length) return fail('Select at least one service.');
          if (!(rate >= 100 && rate <= 20000)) return fail('Hourly rate should be between Rs. 100 and Rs. 20,000.');
          const approx = w.approx as { lat: number; lng: number } | undefined;
          workerData = {
            userId: id, services, skills: (Array.isArray(w.skills) ? w.skills : []).map(String).slice(0, 30), experience: Math.max(0, Math.min(60, Number(w.experience) || 0)),
            hourlyRate: Math.round(rate), inspectionFee: Math.max(0, Math.round(Number(w.inspectionFee) || 0)), radiusKm: Math.max(1, Math.min(50, Number(w.radiusKm) || 10)),
            available: false, bio: String(w.bio ?? '').slice(0, 300), ratingAvg: 0, ratingCount: 0, jobsDone: 0, portfolio: [], verification: 'unverified', qualification: 'self_declared',
            approx: approx && typeof approx.lat === 'number' ? approx : { lat: 0, lng: 0 } };
        }
        const user = { id, role, name, phone: '', city, locality, photo, createdAt: Date.now(), status: 'active', demo: false, blocked: [], privacy: { shareLocation: true, showLastName: true } };
        const ins = await db.from('kc_users').insert({ id, auth_uid: me.auth.id, role, status: 'active', demo: false, data: user });
        if (ins.error) throw ins.error;
        await db.from('kc_user_private').insert({ id, phone, service_address: String(body.address ?? '').slice(0, 300) || null });
        if (role === 'worker') await db.from('kc_workers').insert({ id, data: workerData });
        await db.from('kc_notifications').insert(notif(id, role === 'worker' ? 'Welcome! Verify your identity to start receiving jobs.' : 'Welcome to KaamDastak! Search for a service to get started.'));
        return json({ id });
      }

      /* ---------------- account deletion ---------------- */
      case 'delete_account': {
        const me = await caller(db, req);
        if (!me?.app) return fail('Please sign in again.', 401);
        if (me.app.role === 'admin') return fail('Administrator accounts are removed by the platform owner.');
        const { data: active } = await db.from('kc_bookings').select('id').or(`customer_id.eq.${me.app.id},worker_id.eq.${me.app.id}`)
          .in('data->>status', ['accepted', 'visited', 'quoted', 'approved', 'in_progress', 'awaiting_confirmation', 'completed']);
        if (active?.length) return fail('Finish or cancel your active bookings before deleting your account.');
        const uid = me.app.id;
        // anonymise reviews written by this customer; receipts are kept for financial records
        const { data: revs } = await db.from('kc_reviews').select('id, data').eq('customer_id', uid);
        for (const r of revs ?? []) await db.from('kc_reviews').update({ data: { ...r.data, customerId: 'deleted', reviewerName: 'Former customer' } }).eq('id', r.id);
        await db.from('kc_notifications').delete().eq('user_id', uid);
        await db.from('kc_verifications').delete().eq('worker_id', uid);
        await db.from('kc_workers').delete().eq('id', uid);
        await db.from('kc_user_private').delete().eq('id', uid);
        await db.from('kc_users').delete().eq('id', uid);
        await db.from('kc_otps').delete().eq('phone', (me.auth.user_metadata?.phone as string) ?? '');
        await db.auth.admin.deleteUser(me.auth.id);
        return json({ ok: true });
      }

      /* ---------------- sandbox tools (clearly simulated) ---------------- */
      case 'sandbox_verify': {
        if (!SANDBOX_VERIFICATION) return fail('Simulated verification is disabled. An authorised provider or administrator must review your identity.');
        const me = await caller(db, req);
        if (!me?.app || me.app.role !== 'worker') return fail('Workers only.', 403);
        const { data: vs } = await db.from('kc_verifications').select('id, data').eq('worker_id', me.app.id);
        const v = (vs ?? []).filter((x) => x.data.status === 'pending').sort((a, b) => b.data.submittedAt - a.data.submittedAt)[0];
        if (!v) return fail('No pending verification found.');
        const approve = Number(v.data.ocrConfidence) >= 0.85;
        await db.from('kc_verifications').update({ data: { ...v.data, providerCheck: 'simulated_match', ...(approve ? { status: 'verified', reviewedAt: Date.now(), reviewedBy: 'simulated-provider' } : {}) } }).eq('id', v.id);
        if (approve) {
          const { data: w } = await db.from('kc_workers').select('data').eq('id', me.app.id).single();
          await db.from('kc_workers').update({ data: { ...w!.data, verification: 'verified' } }).eq('id', me.app.id);
          await db.from('kc_notifications').insert(notif(me.app.id, 'Your identity is verified (simulated provider). Your blue badge is now live.'));
        }
        return json({ approved: approve });
      }
      case 'sandbox_reset': {
        const me = await caller(db, req);
        if (me?.app?.role !== 'admin') return fail('Administrator authentication required.', 403);
        const { data: sim } = await db.from('kc_bookings').select('id').like('data->>description', '[Simulated]%');
        const ids = (sim ?? []).map((b) => b.id);
        if (ids.length) { await db.from('kc_payments').delete().in('booking_id', ids); await db.from('kc_bookings').delete().in('id', ids); }
        const { data: tests } = await db.from('kc_users').select('id').like('data->>name', 'Test %').eq('demo', true).is('auth_uid', null);
        const tids = (tests ?? []).map((u) => u.id);
        if (tids.length) await db.from('kc_users').delete().in('id', tids);
        const aid = rid('au');
        await db.from('kc_audit').insert({ id: aid, admin_id: me.app.id, data: { id: aid, adminId: me.app.id, action: `Sandbox cleaned: removed ${ids.length} simulated bookings and ${tids.length} test accounts`, at: Date.now() } });
        return json({ bookings: ids.length, accounts: tids.length });
      }
      default:
        return fail('Unknown action');
    }
  } catch (e) {
    console.error(e);
    return fail('Server error. Please try again.', 500);
  }
});
