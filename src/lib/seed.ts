// Entirely fictional demo data. Names, phone numbers, CNICs and reviews are invented.
import type { Booking, CityId, DB, Message, Payment, Review, ServiceId, Thread, User, WorkerProfile, IdentityVerification, Payout, CommissionSettlement } from './types';
import { APP, CITIES, SERVICES, localityCoords } from './constants';
import { commissionBreakdown, REFERENCE_JOBS, estimate, assessQuote } from './pricing';

export const DB_VERSION = 8;

export const DEMO = {
  customerId: 'u_cust_ayesha',
  workerId: 'u_wrk_bilal',
  pendingWorkerId: 'u_wrk_kashif',
  adminId: 'u_admin',
  adminPhone: '+923000000000',
  adminPasscode: 'KC-ADMIN-2026',
};

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const r = rng(20261209);
const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
const between = (a: number, b: number) => a + r() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const id = (p: string) => p + '_' + Math.floor(r() * 1e9).toString(36);
const DAY = 86400000;

const MALE = ['Bilal', 'Imran', 'Usman', 'Asif', 'Kashif', 'Rizwan', 'Shahid', 'Naveed', 'Faisal', 'Zubair', 'Tariq', 'Adnan', 'Waqas', 'Hamza', 'Junaid', 'Sajid', 'Arif', 'Nadeem', 'Saleem', 'Javed', 'Irfan', 'Majid', 'Noman', 'Yasir', 'Kamran', 'Shoaib', 'Aslam', 'Rashid', 'Akhtar', 'Ghulam Abbas', 'Zahid', 'Babar', 'Iqbal', 'Sohail', 'Aamir', 'Fahad', 'Danish', 'Gul Khan', 'Wali', 'Sher Ali'];
const FEMALE = ['Ayesha', 'Fatima', 'Sana', 'Hira', 'Mehwish', 'Rabia', 'Nida', 'Saima', 'Zainab', 'Amna', 'Kiran', 'Farah', 'Bushra', 'Shazia'];
const SURNAMES = ['Ahmed', 'Khan', 'Hussain', 'Malik', 'Butt', 'Qureshi', 'Siddiqui', 'Chaudhry', 'Raza', 'Iqbal', 'Shah', 'Abbasi', 'Mughal', 'Baloch', 'Memon', 'Afridi', 'Yousafzai', 'Bhatti', 'Awan', 'Jatoi', 'Soomro', 'Kakar'];

const REVIEW_TEXTS = [
  'Arrived on time and explained the problem clearly before starting. Very neat work.',
  'Bohat acha kaam kiya, price bhi pehle bata di thi. Recommended.',
  'Fixed the issue in one visit. Showed me the old part he replaced.',
  'Polite and professional. Slightly late but called ahead.',
  'Fair price and good quality. Will hire again.',
  'Kaam theek hai, lekin safai thori aur ki ja sakti thi.',
  'Very knowledgeable, suggested a cheaper solution than I expected.',
  'Quotation matched the final bill exactly. No hidden charges.',
  'Good work but took longer than estimated.',
  'Excellent! Bilkul professional tareeqay se kaam kiya.',
];

const BIOS: Record<ServiceId, string> = {
  electrician: 'Licensed-trade electrician for homes and small shops. Safe wiring, neat finishing, and I always test before leaving.',
  plumber: 'Leak detection, motor and geyser work. I explain the fault first and give the price before starting.',
  carpenter: 'Custom woodwork, repairs and polish. Clean work and on-time delivery.',
  painter: 'Interior and exterior painting with proper surface preparation. Furniture covered, site left clean.',
  ac: 'Split and inverter AC service, gas refill and installation. Pressure-checked and tested on the spot.',
  appliance: 'Fridge, washing machine and microwave repairs. Original or compatible parts, your choice.',
  mechanic: 'Doorstep car and bike service. Transparent parts pricing.',
  cleaner: 'Deep cleaning team with our own equipment. Kitchens, bathrooms, sofas and carpets.',
  gardener: 'Lawn care, seasonal planting and kitchen gardens.',
  mason: 'Tiles, plaster and seepage repairs with neat finishing.',
  welder: 'Gates, grills and railings. On-site welding with a portable unit.',
  tailor: 'Gents and ladies stitching, alterations and home pickup.',
  handyman: 'All the small jobs: mounting, fixing and assembling. One visit, many tasks.',
};

function phone(n: number) { return '+923' + String(n).padStart(9, '0').slice(0, 9); }

function mkUser(p: Partial<User> & Pick<User, 'id' | 'role' | 'name' | 'city' | 'locality'>): User {
  return { phone: phone(int(100000000, 499999999)), createdAt: Date.now() - int(20, 200) * DAY, status: 'active', demo: true, blocked: [], privacy: { shareLocation: true, showLastName: true }, ...p };
}

export function buildSeed(): DB {
  const users: User[] = [];
  const workers: WorkerProfile[] = [];
  const verifications: IdentityVerification[] = [];

  // Featured demo accounts
  users.push(mkUser({ id: DEMO.customerId, role: 'customer', name: 'Ayesha Khan', phone: '+923001234567', city: 'lahore', locality: 'Gulberg', serviceAddress: 'House 14, Street 3, Gulberg III, Lahore (demo address)' }));
  users.push(mkUser({ id: DEMO.adminId, role: 'admin', name: 'KC Operations (Demo Admin)', phone: DEMO.adminPhone, city: 'islamabad', locality: 'F-7' }));

  const addWorker = (u: User, w: Partial<WorkerProfile> & { services: ServiceId[] }) => {
    const c = localityCoords(u.city, u.locality);
    const svc = SERVICES.find((s) => s.id === w.services[0])!;
    const exp = w.experience ?? int(1, 18);
    const rate = w.hourlyRate ?? Math.round(between(svc.baseRate[0], svc.baseRate[1]) * (1 + exp / 60) / 50) * 50;
    const profile: WorkerProfile = {
      userId: u.id, skills: svc.skills.filter(() => r() > 0.45).slice(0, 4).concat(svc.skills[0]).filter((v, i, a) => a.indexOf(v) === i),
      experience: exp, hourlyRate: rate, inspectionFee: pick([0, 300, 300, 500, 500]), radiusKm: pick([5, 8, 10, 15]), available: r() > 0.25,
      bio: BIOS[svc.id], ratingAvg: 0, ratingCount: 0, jobsDone: 0,
      portfolio: [0, 1, 2].map((i) => ({ id: id('pf'), caption: pick(svc.skills) + (i === 0 ? ' (before/after)' : ''), hue: int(0, 360) })),
      verification: 'verified', qualification: pick(['not_submitted', 'self_declared', 'self_declared', 'certified']),
      approx: { lat: c.lat + between(-0.012, 0.012), lng: c.lng + between(-0.012, 0.012) }, ...w,
    };
    workers.push(profile);
    if (profile.verification !== 'unverified') {
      verifications.push({ id: id('ver'), workerId: u.id, legalName: u.name, cnicLast4: String(int(1000, 9999)), cnicHash: 'demo-hash-' + u.id, dob: `19${int(70, 99)}-0${int(1, 9)}-1${int(0, 9)}`,
        frontScanned: true, backScanned: true, ocrConfidence: +between(0.86, 0.99).toFixed(2), providerCheck: profile.verification === 'verified' ? 'simulated_match' : 'not_run',
        status: profile.verification, submittedAt: u.createdAt + DAY, reviewedAt: profile.verification === 'verified' ? u.createdAt + 2 * DAY : undefined, reviewedBy: profile.verification === 'verified' ? DEMO.adminId : undefined });
    }
  };

  const bilal = mkUser({ id: DEMO.workerId, role: 'worker', name: 'Bilal Ahmed', phone: '+923211234567', city: 'lahore', locality: 'Model Town' });
  users.push(bilal);
  addWorker(bilal, { services: ['electrician', 'handyman'], experience: 9, hourlyRate: 1100, inspectionFee: 300, available: true, skills: ['House wiring', 'Fan installation', 'UPS / inverter', 'DB & breakers', 'Wall mounting'], qualification: 'certified' });

  const kashif = mkUser({ id: DEMO.pendingWorkerId, role: 'worker', name: 'Kashif Memon', phone: '+923331234567', city: 'karachi', locality: 'Gulshan-e-Iqbal' });
  users.push(kashif);
  addWorker(kashif, { services: ['plumber'], experience: 4, verification: 'pending', available: false });

  // Generated workers: every city gets a spread of services.
  const svcCycle: ServiceId[] = ['electrician', 'plumber', 'ac', 'carpenter', 'painter', 'appliance', 'mechanic', 'cleaner', 'mason', 'welder', 'tailor', 'gardener', 'handyman'];
  let k = 0;
  for (const city of CITIES) {
    const count = ['karachi', 'lahore', 'islamabad'].includes(city.id) ? 9 : 5;
    for (let i = 0; i < count; i++) {
      const service = svcCycle[(k + i * 3) % svcCycle.length];
      const female = service === 'tailor' || service === 'cleaner' ? r() > 0.4 : false;
      const name = `${female ? pick(FEMALE) : pick(MALE)} ${pick(SURNAMES)}`;
      const u = mkUser({ id: id('u_wrk'), role: 'worker', name, city: city.id, locality: pick(city.localities).name });
      users.push(u);
      const RELATED: Partial<Record<ServiceId, ServiceId[]>> = { electrician: ['handyman', 'ac'], plumber: ['handyman', 'mason'], ac: ['appliance', 'electrician'], carpenter: ['handyman', 'painter'], painter: ['mason'], appliance: ['ac', 'electrician'], mason: ['painter', 'plumber'], welder: ['handyman'], cleaner: ['gardener'], gardener: ['cleaner'] };
      const rel = RELATED[service] ?? [];
      const second = rel.length && r() > 0.6 ? [pick(rel)] : [];
      addWorker(u, { services: [service, ...second], verification: r() > 0.12 ? 'verified' : 'pending' });
      k++;
    }
  }
  // Guarantee a few same-city alternatives for the Lahore demo customer.
  for (const [n, s, loc] of [['Usman Butt', 'electrician', 'Johar Town'], ['Naveed Malik', 'plumber', 'Gulberg'], ['Hamza Qureshi', 'ac', 'DHA'], ['Imran Raza', 'electrician', 'Shadman']] as const) {
    const u = mkUser({ id: id('u_wrk'), role: 'worker', name: n, city: 'lahore', locality: loc });
    users.push(u); addWorker(u, { services: [s], available: true });
  }

  // Customers
  const customers: User[] = [users[0]];
  for (const city of CITIES) {
    for (let i = 0; i < 2; i++) {
      const u = mkUser({ id: id('u_cust'), role: 'customer', name: `${r() > 0.5 ? pick(FEMALE) : pick(MALE)} ${pick(SURNAMES)}`, city: city.id, locality: pick(city.localities).name, serviceAddress: 'Demo address (fictional)' });
      users.push(u); customers.push(u);
    }
  }

  // Historical paid bookings → payments, reviews, revenue history (last ~6 months).
  const bookings: Booking[] = []; const payments: Payment[] = []; const reviews: Review[] = [];
  const verifiedWorkers = workers.filter((w) => w.verification === 'verified');
  for (let i = 0; i < 150; i++) {
    const w = i < 10 ? workers[0] : pick(verifiedWorkers);
    const wu = users.find((u) => u.id === w.userId)!;
    const cands = customers.filter((c) => c.city === wu.city);
    const c = i < 6 ? users[0] : pick(cands.length ? cands : customers);
    const service = w.services[0];
    const job = REFERENCE_JOBS.find((j) => j.service === service);
    const at = Date.now() - Math.floor(Math.pow(r(), 0.8) * 180) * DAY - int(0, 20) * 3600000;
    const type: Booking['type'] = r() > 0.5 ? 'hourly' : 'quote';
    const hours = Math.max(1, Math.round(between(1, 4) * 4) / 4);
    const labour = type === 'hourly' ? Math.round(hours * w.hourlyRate) : Math.round(between(job?.labour[0] ?? 1000, job?.labour[1] ?? 3000) / 50) * 50;
    const materials = Math.round(between(job?.materials[0] ?? 0, job?.materials[1] ?? 1000) / 50) * 50;
    const inspection = type === 'quote' ? w.inspectionFee : 0;
    const commissionPct = APP.commissionPct;
    const cb = commissionBreakdown(labour + materials + inspection, commissionPct);
    const bid = id('bk'); const pid = id('pay');
    const method = pick<Payment['method']>(['jazzcash', 'easypaisa', 'cash', 'cash', 'raast', 'card', 'bank']);
    payments.push({ id: pid, bookingId: bid, method, labour, materials, inspection, commission: cb.commission, commissionPct, commissionStatus: method === 'cash' ? 'outstanding' : 'deducted', total: cb.total, workerEarnings: cb.workerEarnings, reference: 'KC-SIM-' + Math.floor(r() * 1e8).toString().padStart(8, '0'), at, status: 'succeeded', simulated: true });
    bookings.push({ id: bid, customerId: c.id, workerId: w.userId, service, type, status: 'paid', description: job?.label ?? 'General job', photos: [], scheduledFor: new Date(at).toISOString().slice(0, 16),
      estHours: hours, estMaterials: materials, hourlyRate: w.hourlyRate, inspectionFee: inspection, commissionPct, address: c.serviceAddress ?? '', addressConsent: true,
      time: { logs: type === 'hourly' ? [{ start: at - hours * 3600000, end: at }] : [] }, quoteHistory: [], extras: [], paymentMethod: method, paymentId: pid, reviewed: r() > 0.15,
      quotation: type === 'quote' ? { id: id('q'), lines: [{ label: 'Labour', amount: labour, kind: 'labour' }, { label: 'Materials', amount: materials, kind: 'material' }], labour, materials, inspection, note: '', status: 'accepted', createdAt: at - DAY } : undefined,
      createdAt: at - 2 * DAY, updatedAt: at, timeline: [{ at: at - 2 * DAY, text: 'Booking requested' }, { at, text: 'Payment recorded (simulated)' }] });
    const b = bookings[bookings.length - 1];
    if (b.reviewed) {
      const stars = r() > 0.85 ? int(3, 4) : r() > 0.5 ? 5 : 4;
      const a = () => Math.min(5, Math.max(1, stars + (r() > 0.7 ? -1 : 0)));
      reviews.push({ id: id('rv'), bookingId: bid, workerId: w.userId, customerId: c.id, reviewerName: c.name.split(' ')[0], stars, aspects: { quality: a(), behaviour: a(), punctuality: a(), pricing: a(), communication: a() }, text: pick(REVIEW_TEXTS), reply: r() > 0.8 ? 'Shukriya! Glad I could help.' : undefined, at: at + 3600000 });
    }
  }
  for (const w of workers) {
    const rv = reviews.filter((x) => x.workerId === w.userId);
    const done = bookings.filter((b) => b.workerId === w.userId).length;
    w.jobsDone = done + int(0, 40);
    w.ratingCount = rv.length;
    w.ratingAvg = rv.length ? +(rv.reduce((s, x) => s + x.stars, 0) / rv.length).toFixed(1) : 0;
  }

  // Worker withdrawals and cash-commission settlements (history older than ~3 weeks is settled/withdrawn).
  const payouts: Payout[] = []; const settlements: CommissionSettlement[] = [];
  const cutoff = Date.now() - 21 * DAY;
  for (const w of workers) {
    const old = payments.filter((p) => p.at < cutoff && bookings.find((b) => b.id === p.bookingId)?.workerId === w.userId);
    const cashOwed = old.filter((p) => p.method === 'cash').reduce((sum, p) => sum + p.commission, 0);
    if (cashOwed > 0) settlements.push({ id: id('st'), workerId: w.userId, amount: cashOwed, method: pick(['balance', 'jazzcash', 'easypaisa']), reference: 'KC-SET-' + Math.floor(r() * 1e8), at: cutoff + int(1, 5) * 3600000, simulated: true });
    const onlineNet = old.filter((p) => p.method !== 'cash').reduce((sum, p) => sum + p.workerEarnings, 0);
    const fromBal = settlements.filter((x) => x.workerId === w.userId && x.method === 'balance').reduce((sum, x) => sum + x.amount, 0);
    const amt = Math.floor(((onlineNet - fromBal) * 0.8) / 500) * 500;
    if (amt >= 500) payouts.push({ id: id('po'), workerId: w.userId, amount: amt, method: pick(['jazzcash', 'easypaisa', 'bank']), account: '•••• ' + int(1000, 9999), reference: 'KC-PO-' + Math.floor(r() * 1e8), status: 'completed', at: cutoff + int(6, 40) * 3600000, simulated: true });
  }

  // Live demo bookings
  const now = Date.now();
  const W = (uid: string) => workers.find((w) => w.userId === uid)!;
  const usman = users.find((u) => u.name === 'Usman Butt')!;
  const hamza = users.find((u) => u.name === 'Hamza Qureshi')!;
  const lahoreCust = customers.find((c) => c.city === 'lahore' && c.id !== DEMO.customerId)!;
  const base = (p: Partial<Booking> & Pick<Booking, 'id' | 'customerId' | 'workerId' | 'service' | 'type' | 'status' | 'description'>): Booking => ({
    photos: [], scheduledFor: new Date(now + DAY).toISOString().slice(0, 16), estHours: 2, estMaterials: 0, hourlyRate: W(p.workerId).hourlyRate,
    inspectionFee: W(p.workerId).inspectionFee, commissionPct: APP.commissionPct, address: users.find((u) => u.id === p.customerId)!.serviceAddress ?? '', addressConsent: true,
    time: { logs: [] }, quoteHistory: [], extras: [], paymentMethod: 'jazzcash', reviewed: false, createdAt: now - 3 * 3600000, updatedAt: now - 3600000,
    timeline: [{ at: now - 3 * 3600000, text: 'Booking requested' }], ...p,
  });

  // Ayesha: quotation awaiting her decision (matches the spec's Rs 3,500 example)
  const q1Lines = [{ label: 'Labour: remove old tap, fit new mixer, reseal', amount: 2300, kind: 'labour' as const }, { label: 'Mixer tap and connector pipes', amount: 1200, kind: 'material' as const }];
  bookings.push(base({ id: 'bk_q7m2x4', customerId: DEMO.customerId, workerId: users.find((u) => u.name === 'Naveed Malik')!.id, service: 'plumber', type: 'quote', status: 'quoted',
    description: 'Kitchen ka nalka tapak raha hai, washer ya poori tonti badalni pare gi.', inspectionFee: 300,
    quotation: { id: 'q_demo1', lines: q1Lines, labour: 2300, materials: 1200, inspection: 300, note: 'Old tap body is cracked, so a washer change will not hold. Recommending a full mixer replacement.', status: 'pending', createdAt: now - 1800000 },
    timeline: [{ at: now - 5 * 3600000, text: 'Inspection requested' }, { at: now - 4 * 3600000, text: 'Worker accepted the inspection' }, { at: now - 2 * 3600000, text: 'Worker visited the site' }, { at: now - 1800000, text: 'Quotation received' }] }));
  // Ayesha: hourly job in progress with Bilal (timer running)
  bookings.push(base({ id: 'bk_l3n8p1', customerId: DEMO.customerId, workerId: DEMO.workerId, service: 'electrician', type: 'hourly', status: 'in_progress', estHours: 2, estMaterials: 400,
    description: 'Install 2 ceiling fans in the bedrooms; hooks already present.', time: { logs: [{ start: now - 52 * 60000 }] },
    timeline: [{ at: now - 4 * 3600000, text: 'Booking requested' }, { at: now - 3 * 3600000, text: 'Worker accepted' }, { at: now - 52 * 60000, text: 'Job timer started' }] }));
  // Bilal: incoming requests from other customers
  bookings.push(base({ id: 'bk_r5t9c2', customerId: lahoreCust.id, workerId: DEMO.workerId, service: 'electrician', type: 'hourly', status: 'requested', estHours: 3, estMaterials: 1500,
    description: 'UPS ki wiring karni hai, 3 rooms backup pe chahiye.', createdAt: now - 25 * 60000, timeline: [{ at: now - 25 * 60000, text: 'Booking requested' }] }));
  bookings.push(base({ id: 'bk_r8w1d6', customerId: customers.find((c) => c.city === 'lahore' && c.id !== DEMO.customerId && c.id !== lahoreCust.id)?.id ?? lahoreCust.id, workerId: DEMO.workerId, service: 'electrician', type: 'quote', status: 'requested',
    description: 'Frequent tripping in the DB when the AC and iron run together. Please inspect and quote.', createdAt: now - 70 * 60000, timeline: [{ at: now - 70 * 60000, text: 'Inspection requested' }] }));
  // Ayesha: completed job awaiting her confirmation (to demo pay → receipt → review)
  bookings.push(base({ id: 'bk_d4k6h9', customerId: DEMO.customerId, workerId: hamza.id, service: 'ac', type: 'hourly', status: 'awaiting_confirmation', estHours: 1.5, estMaterials: 0,
    description: 'Split AC general service (1.5 ton, lounge).', time: { logs: [{ start: now - 3 * 3600000, end: now - 3 * 3600000 + 80 * 60000 }] }, scheduledFor: new Date(now - 4 * 3600000).toISOString().slice(0, 16),
    timeline: [{ at: now - 26 * 3600000, text: 'Booking requested' }, { at: now - 25 * 3600000, text: 'Worker accepted' }, { at: now - 3 * 3600000, text: 'Job timer started' }, { at: now - 3 * 3600000 + 80 * 60000, text: 'Worker marked the job complete' }] }));

  // Threads & messages
  const threads: Thread[] = []; const messages: Message[] = [];
  const thread = (a: string, b: string, bookingId: string, msgs: [string, string][]) => {
    const tid = 't_' + bookingId; threads.push({ id: tid, members: [a, b], bookingId, updatedAt: now - 600000, lastRead: { [a]: now - 3600000, [b]: now } });
    msgs.forEach(([from, text], i) => messages.push({ id: id('m'), threadId: tid, from, kind: from === 'system' ? 'system' : 'text', text, at: now - (msgs.length - i) * 600000 }));
  };
  thread(DEMO.customerId, DEMO.workerId, 'bk_l3n8p1', [['system', 'Booking confirmed. Phone numbers stay private; chat here.'], [DEMO.workerId, 'Assalam o Alaikum, main 15 minute mein pohanch raha hoon.'], [DEMO.customerId, 'Theek hai, gate pe guard ko bata diya hai.'], [DEMO.workerId, 'Started. Will need one new capacitor (Rs. 400), as discussed.']]);
  thread(DEMO.customerId, bookings.find((b) => b.id === 'bk_q7m2x4')!.workerId, 'bk_q7m2x4', [['system', 'Inspection booked.'], [bookings.find((b) => b.id === 'bk_q7m2x4')!.workerId, 'I have sent the quotation. The tap body is cracked, so it needs a full replacement.']]);
  thread(lahoreCust.id, DEMO.workerId, 'bk_r5t9c2', [['system', 'New booking request.'], [lahoreCust.id, 'Kal subah 10 baje aa sakte hain?']]);

  // A few cancelled/declined bookings for realistic stats.
  for (let i = 0; i < 6; i++) {
    const w = pick(verifiedWorkers); const c = pick(customers); const at = now - int(2, 90) * DAY;
    bookings.push(base({ id: id('bk'), customerId: c.id, workerId: w.userId, service: w.services[0], type: i % 2 ? 'quote' : 'hourly', status: i % 3 ? 'cancelled' : 'declined',
      description: 'Cancelled demo booking', cancelReason: i % 3 ? 'Customer changed plans' : 'Worker unavailable', createdAt: at, updatedAt: at, timeline: [{ at, text: i % 3 ? 'Cancelled by customer: Customer changed plans' : 'Worker declined' }] }));
  }
  const db: DB = {
    version: DB_VERSION, users, workers, verifications, bookings, payments, payouts, settlements, reviews, threads, messages,
    notifications: [
      { id: id('n'), userId: DEMO.customerId, text: 'New quotation from Naveed Malik: Rs. 3,500 + inspection. Kaam AI recommends asking for an explanation.', at: now - 1800000, read: false, link: 'booking:bk_q7m2x4' },
      { id: id('n'), userId: DEMO.customerId, text: 'Hamza Qureshi marked your AC service as complete. Please confirm.', at: now - 3 * 3600000 + 80 * 60000, read: false, link: 'booking:bk_d4k6h9' },
      { id: id('n'), userId: DEMO.workerId, text: 'New hourly booking request in Lahore.', at: now - 25 * 60000, read: false, link: 'booking:bk_r5t9c2' },
    ],
    reports: [
      { id: id('rp'), by: users[0].id, target: users.find((u) => u.name === 'Naveed Malik')!.id, targetType: 'quotation', reason: 'Quotation seems too high', detail: 'Rs. 3,500 for a dripping kitchen tap.', at: now - 1000000, status: 'open', bookingId: 'bk_q7m2x4' },
      { id: id('rp'), by: workers[5].userId, target: customers[3].id, targetType: 'user', reason: 'Abusive messages', detail: 'Customer used abusive language after the job.', at: now - 3 * DAY, status: 'open' },
    ],
    disputes: [{ id: id('dp'), bookingId: bookings[12].id, by: bookings[12].customerId, kind: 'payment', detail: 'Paid by JazzCash but the worker says he did not receive it.', at: now - 2 * DAY, status: 'open' }],
    audit: [{ id: id('au'), adminId: DEMO.adminId, action: 'Seeded sandbox demo data', at: now - DAY }],
    errors: [{ id: id('er'), level: 'warn', message: 'SMS gateway not configured: OTP shown on-screen (sandbox)', at: now - DAY }],
    categories: SERVICES.map((s) => ({ id: s.id, enabled: true })),
    settings: { commissionPct: APP.commissionPct, features: { kaamAI: true, mapView: true, cashPayments: true, messaging: true, urdu: true },
      announcements: [{ id: 'an1', text: 'Welcome to the KaamDastak sandbox. All accounts, CNICs and payments are fictional.', at: now - DAY, audience: 'all' }] },
    pricingOverrides: {},
  };
  // Kaam AI assessment for seeded quotations (same logic used live).
  for (const b of db.bookings) {
    if (b.quotation && !b.quotation.ai && b.status !== 'paid') {
      const est = estimate(db, { text: b.description, city: db.users.find((u) => u.id === b.customerId)!.city, service: b.service, experience: db.workers.find((w) => w.userId === b.workerId)?.experience });
      b.quotation.ai = assessQuote(est, b.quotation.labour + b.quotation.materials);
    }
  }
  return db;
}

export function cityOf(db: DB, userId: string): CityId { return db.users.find((u) => u.id === userId)?.city ?? 'lahore'; }
