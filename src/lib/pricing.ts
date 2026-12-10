import type { AIAssessment, AIEstimate, Booking, CityId, DB, ServiceId } from './types';
import { cityById, serviceById } from './constants';

/* ------------------------------------------------------------------ */
/* Platform commission                                                 */
/* ------------------------------------------------------------------ */

export const roundRs = (n: number) => Math.round(n);
export const pkr = (n: number) => (n < 0 ? '−Rs. ' : 'Rs. ') + Math.abs(Math.round(n)).toLocaleString('en-PK');

/** Customers pay only the agreed job price. KaamDastak keeps a fixed commission (5%) of that price,
 *  deducted from the worker's payment:  commission = total × 0.05,  worker = total − commission (= 95%). */
export function commissionBreakdown(total: number, pct: number) {
  const t = roundRs(total);
  const commission = roundRs((t * pct) / 100);
  return { total: t, customerPays: t, commission, workerEarnings: t - commission };
}

export function bookingCharges(b: Booking) {
  const approvedExtras = b.extras.filter((e) => e.status === 'approved').reduce((s, e) => s + e.amount, 0);
  if (b.type === 'quote' && b.quotation && ['quoted', 'approved', 'in_progress', 'awaiting_confirmation', 'completed', 'paid'].includes(b.status)) {
    const q = b.quotation;
    const labour = q.labour;
    const materials = q.materials + approvedExtras;
    const inspection = q.inspection;
    return { labour, materials, inspection, ...commissionBreakdown(labour + materials + inspection, b.commissionPct) };
  }
  if (b.type === 'quote') {
    // Before a quotation exists only the inspection charge is known.
    return { labour: 0, materials: 0, inspection: b.inspectionFee, ...commissionBreakdown(b.inspectionFee, b.commissionPct) };
  }
  const hours = billedHours(b) || b.estHours;
  const labour = roundRs(hours * b.hourlyRate);
  const materials = b.estMaterials + approvedExtras;
  return { labour, materials, inspection: 0, ...commissionBreakdown(labour + materials, b.commissionPct) };
}

export function trackedMs(b: Booking, now = Date.now()) {
  return b.time.logs.reduce((s, l) => s + ((l.end ?? now) - l.start), 0);
}
/** Billed in 15-minute increments, minimum 1 hour, once work has been timed. */
export function billedHours(b: Booking) {
  const ms = trackedMs(b);
  if (!ms) return 0;
  const quarters = Math.ceil(ms / (15 * 60 * 1000));
  return Math.max(1, quarters / 4);
}

/* ------------------------------------------------------------------ */
/* Kaam AI — reference data                                            */
/* ------------------------------------------------------------------ */
// DEMO REFERENCE DATA. These ranges are illustrative placeholders written for the
// prototype, NOT surveyed market prices. Production must replace them with curated,
// dated market data (admin-managed in the `ai_reference_prices` table).

export interface RefJob {
  key: string; service: ServiceId; label: string;
  keywords: string[];          // English, Roman Urdu and Urdu terms
  labour: [number, number]; materials: [number, number]; hours: [number, number];
  questions: string[];
}

export const REFERENCE_JOBS: RefJob[] = [
  { key: 'fan_install', service: 'electrician', label: 'Ceiling fan installation / replacement', keywords: ['fan', 'pankha', 'pankhay', 'ceiling fan', 'پنکھا', 'پنکھے'], labour: [800, 1500], materials: [0, 600], hours: [0.75, 1.5], questions: ['Is a hook already installed in the ceiling?', 'Will you reuse my existing capacitor or supply a new one?'] },
  { key: 'wiring_fault', service: 'electrician', label: 'Wiring fault / short circuit', keywords: ['short circuit', 'wiring', 'wire', 'taar', 'spark', 'bijli nahi', 'light nahi', 'tripping', 'trip', 'وائرنگ', 'شارٹ', 'بجلی'], labour: [1500, 3500], materials: [300, 2500], hours: [1, 3], questions: ['Can you show me the faulty section before replacing wire?', 'What gauge and brand of wire will you use?'] },
  { key: 'switchboard', service: 'electrician', label: 'Switch / socket / board replacement', keywords: ['switch', 'socket', 'board', 'button', 'سوئچ', 'ساکٹ'], labour: [500, 1200], materials: [200, 1200], hours: [0.5, 1], questions: ['How many switches or sockets need replacing?'] },
  { key: 'ups_install', service: 'electrician', label: 'UPS / inverter installation', keywords: ['ups', 'inverter', 'battery', 'load shedding', 'loadshedding', 'یو پی ایس'], labour: [1500, 3000], materials: [500, 3000], hours: [1.5, 3], questions: ['Which circuits will be on backup?', 'Is separate wiring needed for the UPS line?'] },
  { key: 'tap_leak', service: 'plumber', label: 'Tap / mixer leak repair', keywords: ['tap', 'nalka', 'tonti', 'mixer', 'drip', 'tapak', 'ٹونٹی', 'نلکا'], labour: [500, 1200], materials: [200, 1500], hours: [0.5, 1], questions: ['Is it a washer change or a full tap replacement?'] },
  { key: 'pipe_leak', service: 'plumber', label: 'Pipe leakage / seepage from pipe', keywords: ['leak', 'leakage', 'pipe', 'paani tapak', 'seepage', 'rasaav', 'لیک', 'پائپ', 'رساؤ'], labour: [1500, 4000], materials: [500, 3000], hours: [1.5, 4], questions: ['Will the wall or floor need to be broken? Who repairs the tiles afterwards?', 'Which pipe type (PPRC, GI, PVC) will be used?'] },
  { key: 'motor', service: 'plumber', label: 'Water motor / pump repair', keywords: ['motor', 'pump', 'tanki', 'tank', 'donkey', 'paani nahi', 'موٹر', 'ٹینکی'], labour: [1200, 3000], materials: [0, 4000], hours: [1, 2.5], questions: ['Is the motor being repaired on-site or taken to a workshop?', 'Is rewinding needed, and is it included?'] },
  { key: 'geyser', service: 'plumber', label: 'Geyser repair / installation', keywords: ['geyser', 'gyser', 'garam paani', 'hot water', 'گیزر'], labour: [1500, 3000], materials: [300, 3500], hours: [1, 3], questions: ['Is the issue the thermostat, burner or tank?'] },
  { key: 'drain', service: 'plumber', label: 'Drain / gutter unblocking', keywords: ['block', 'blocked', 'drain', 'gutter', 'band', 'nali', 'گٹر', 'نالی'], labour: [1000, 2500], materials: [0, 500], hours: [0.75, 2], questions: ['Will machine/spring be used, and is it extra?'] },
  { key: 'ac_service', service: 'ac', label: 'Split AC general service', keywords: ['ac service', 'service', 'cleaning', 'thanda nahi', 'cooling', 'servicing', 'اے سی سروس'], labour: [2000, 3500], materials: [0, 300], hours: [1, 1.5], questions: ['Is it a standard or master (deep) service?', 'Will you check the gas pressure?'] },
  { key: 'ac_gas', service: 'ac', label: 'AC gas refill / leak repair', keywords: ['gas', 'refill', 'charging', 'گیس'], labour: [1500, 3000], materials: [2500, 6000], hours: [1, 2.5], questions: ['What gas type (R-410A / R-22 / R-32), and is it a full refill or top-up?', 'Will you find and fix the leak first?'] },
  { key: 'ac_install', service: 'ac', label: 'Split AC installation', keywords: ['install', 'installation', 'lagana', 'fitting', 'shift', 'انسٹال'], labour: [3500, 6000], materials: [1500, 6000], hours: [2, 4], questions: ['How many feet of copper pipe are included?', 'Is a stand or bracket included?'] },
  { key: 'door_repair', service: 'carpenter', label: 'Door / lock / hinge repair', keywords: ['door', 'darwaza', 'lock', 'tala', 'hinge', 'قبضہ', 'دروازہ', 'تالا'], labour: [800, 2500], materials: [300, 2500], hours: [0.75, 2], questions: ['Is the frame damaged, or only the hinges/lock?'] },
  { key: 'furniture', service: 'carpenter', label: 'Furniture assembly / repair', keywords: ['furniture', 'cabinet', 'almari', 'wardrobe', 'bed', 'table', 'chair', 'kursi', 'فرنیچر', 'الماری'], labour: [1200, 4000], materials: [0, 3000], hours: [1, 4], questions: ['Are fittings and hardware included in the price?'] },
  { key: 'room_paint', service: 'painter', label: 'Room painting (single room)', keywords: ['paint', 'rang', 'room', 'kamra', 'distemper', 'emulsion', 'پینٹ', 'رنگ', 'کمرہ'], labour: [6000, 14000], materials: [5000, 15000], hours: [8, 16], questions: ['How many coats, and which paint brand and type?', 'Are putty and wall repairs included?'] },
  { key: 'fridge', service: 'appliance', label: 'Refrigerator repair', keywords: ['fridge', 'refrigerator', 'freezer', 'frij', 'فریج'], labour: [1500, 3500], materials: [0, 6000], hours: [1, 2.5], questions: ['Is it a compressor, gas or thermostat issue?', 'Is there a warranty on replaced parts?'] },
  { key: 'washing', service: 'appliance', label: 'Washing machine repair', keywords: ['washing machine', 'washing', 'machine', 'kapre', 'dryer', 'واشنگ مشین'], labour: [1200, 3000], materials: [0, 4000], hours: [1, 2], questions: ['Which part needs replacing, and is it original or compatible?'] },
  { key: 'car_service', service: 'mechanic', label: 'Car general service (labour)', keywords: ['car', 'gari', 'gaari', 'oil change', 'tuning', 'گاڑی'], labour: [1500, 3500], materials: [3000, 9000], hours: [1, 2.5], questions: ['Which oil grade and filter brand?'] },
  { key: 'bike_tuning', service: 'mechanic', label: 'Motorcycle tuning', keywords: ['bike', 'motorcycle', 'motor cycle', 'cd 70', 'cd70', '125', 'بائیک', 'موٹر سائیکل'], labour: [500, 1200], materials: [0, 1500], hours: [0.5, 1.5], questions: ['Does tuning include a plug and air-filter check?'] },
  { key: 'deep_clean', service: 'cleaner', label: 'Deep cleaning (per room/area)', keywords: ['clean', 'cleaning', 'safai', 'deep clean', 'sofa', 'carpet', 'صفائی'], labour: [2500, 6000], materials: [300, 1500], hours: [3, 6], questions: ['How many people will come, and is the equipment included?'] },
  { key: 'lawn', service: 'gardener', label: 'Lawn and plant maintenance visit', keywords: ['lawn', 'grass', 'ghaas', 'plants', 'paudey', 'garden', 'baghicha', 'گھاس', 'پودے'], labour: [1200, 3000], materials: [0, 1500], hours: [2, 4], questions: ['Is waste removal included?'] },
  { key: 'tiles', service: 'mason', label: 'Tile fixing / minor masonry', keywords: ['tile', 'tiles', 'plaster', 'crack', 'deewar', 'wall', 'ٹائل', 'پلستر', 'دیوار'], labour: [2500, 8000], materials: [1000, 10000], hours: [3, 10], questions: ['Is the price per square foot or a fixed total?'] },
  { key: 'gate_weld', service: 'welder', label: 'Gate / grill welding repair', keywords: ['gate', 'grill', 'welding', 'weld', 'railing', 'گیٹ', 'گرل', 'ویلڈنگ'], labour: [1200, 3500], materials: [300, 3000], hours: [1, 3], questions: ['Is painting after welding included?'] },
  { key: 'stitching', service: 'tailor', label: 'Shalwar kameez stitching (one suit)', keywords: ['suit', 'silai', 'stitch', 'stitching', 'kameez', 'shalwar', 'alteration', 'سلائی', 'سوٹ'], labour: [1200, 3000], materials: [0, 500], hours: [2, 4], questions: ['What is the delivery date, and are buttons and lining included?'] },
  { key: 'mounting', service: 'handyman', label: 'TV / shelf / curtain rod mounting', keywords: ['mount', 'tv', 'shelf', 'curtain', 'parda', 'rod', 'drill', 'پردے', 'ٹی وی'], labour: [600, 1500], materials: [0, 800], hours: [0.5, 1.5], questions: ['Are wall plugs and screws included?'] },
];

// Relative cost-of-service factors for the demo only.
export const CITY_FACTOR: Record<CityId, number> = {
  karachi: 1.1, lahore: 1.05, islamabad: 1.2, rawalpindi: 1.05, faisalabad: 0.9,
  multan: 0.88, hyderabad: 0.85, peshawar: 0.9, quetta: 0.92, sukkur: 0.8,
};

const COMPLEX_WORDS = ['complex', 'whole house', 'poora ghar', 'pura ghar', 'multiple', 'kai', 'bohat', 'bahut', 'purana', 'old', 'urgent', 'emergency', 'raat', 'night', 'پورا گھر', 'پرانا', 'فوری'];
const SIMPLE_WORDS = ['small', 'chota', 'chhota', 'minor', 'sirf', 'only', 'just', 'ek', 'one', 'تھوڑا', 'صرف'];

/** Whole-word match for Latin terms (so "ek" doesn't match "check"); substring match for Urdu script. */
function has(text: string, kw: string) {
  const k = kw.toLowerCase();
  if (/[\u0600-\u06FF]/.test(k)) return text.includes(k);
  return new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(text);
}

export function detectLanguage(text: string): AIEstimate['detectedLanguage'] {
  if (/[؀-ۿ]/.test(text)) return 'urdu';
  const roman = ['nahi', 'hai', 'kar', 'raha', 'rahi', 'mera', 'meri', 'ghar', 'kya', 'chal', 'paani', 'bijli', 'theek', 'kharab', 'ho', 'gaya', 'gayi', 'lagana'];
  const words = text.toLowerCase().split(/\W+/);
  return words.filter((w) => roman.includes(w)).length >= 1 ? 'roman_urdu' : 'english';
}

const round50 = (n: number) => Math.round(n / 50) * 50;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function estimate(db: DB, input: { text: string; city: CityId; service?: ServiceId; experience?: number }): AIEstimate {
  const text = input.text.toLowerCase();
  const lang = detectLanguage(input.text);
  const candidates = REFERENCE_JOBS.filter((j) => !input.service || j.service === input.service);
  let best: RefJob | undefined; let bestScore = 0;
  for (const j of candidates) {
    const score = j.keywords.reduce((s, k) => s + (has(text, k) ? k.length : 0), 0);
    if (score > bestScore) { best = j; bestScore = score; }
  }
  const complexity: AIEstimate['complexity'] = COMPLEX_WORDS.some((w) => has(text, w)) ? 'complex' : SIMPLE_WORDS.some((w) => has(text, w)) ? 'simple' : 'standard';
  const city = cityById(input.city);

  if (!best || !db.settings.features.kaamAI) {
    return {
      matched: false, service: input.service, complexity, labour: [0, 0], materials: [0, 0], total: [0, 0], hours: [0, 0], confidence: 'low',
      detectedLanguage: lang, comparables: { count: 0 },
      explanation: [
        "Kaam AI couldn't match this description to its reference data, so it won't guess a price.",
        'Add details (what is broken, which appliance, how many items) or request an on-site inspection quotation.',
      ],
      questions: ['Can you inspect first and give a written, itemised quotation?', 'Is there a visiting/inspection charge?'],
    };
  }

  const override = db.pricingOverrides[best.key];
  const cf = CITY_FACTOR[input.city];
  const xf = complexity === 'complex' ? 1.45 : complexity === 'simple' ? 0.85 : 1;
  const ef = input.experience == null ? 1 : input.experience >= 10 ? 1.08 : input.experience <= 2 ? 0.93 : 1;
  const baseLabour = override ? [override.low, override.high] : best.labour;
  const labour: [number, number] = [round50(baseLabour[0] * cf * xf * ef), round50(baseLabour[1] * cf * xf * ef)];
  const materials: [number, number] = [round50(best.materials[0] * xf), round50(best.materials[1] * xf)];
  const hours: [number, number] = [+(best.hours[0] * xf).toFixed(2), +(best.hours[1] * xf).toFixed(2)];

  // Comparable completed jobs on the platform (same service and city).
  const comps = db.bookings.filter((b) => b.status === 'paid' && b.service === best!.service && db.users.find((u) => u.id === b.customerId)?.city === input.city)
    .map((b) => db.payments.find((p) => p.id === b.paymentId)).filter(Boolean).map((p) => p!.labour + p!.materials);
  const comparables = { count: comps.length, median: comps.length ? round50(median(comps)) : undefined };

  const confidence: AIEstimate['confidence'] = bestScore >= 6 && comps.length >= 3 ? 'high' : bestScore >= 3 ? 'medium' : 'low';
  const explanation = [
    `Matched to “${best.label}” (${serviceById(best.service).name}).`,
    `${city.name} adjustment ×${cf.toFixed(2)} applied to labour.`,
    complexity !== 'standard' ? `Description suggests a ${complexity} job (×${xf}).` : 'Treated as a standard job.',
    input.experience != null ? `Worker experience: ${input.experience} years.` : '',
    comps.length ? `${comps.length} comparable completed jobs on KaamDastak in ${city.name}; median Rs. ${comparables.median!.toLocaleString('en-PK')} (labour + materials).` : 'No comparable completed jobs on the platform yet for this city.',
    'Materials vary most: brand and quantity can move the total outside this range.',
  ].filter(Boolean);
  return {
    matched: true, jobKey: best.key, jobLabel: best.label, service: best.service, complexity, labour, materials,
    total: [labour[0] + materials[0], labour[1] + materials[1]], hours, confidence, explanation, questions: best.questions, comparables, detectedLanguage: lang,
  };
}

/** Compare a quotation (labour + materials, excluding the inspection charge) to the estimate. */
export function assessQuote(est: AIEstimate, quoted: number): AIAssessment {
  if (!est.matched) return { level: 'unknown', quoted, message: "Kaam AI doesn't have reliable reference data for this job, so it can't rate this quotation. Ask the worker for an itemised breakdown." };
  const [lo, hi] = est.total;
  if (quoted <= hi) {
    return { level: 'green', quoted, range: est.total, message: quoted < lo * 0.8
      ? 'This quotation is within or below the estimated range. It is unusually low, so confirm that the full scope and materials are included.'
      : 'This quotation is within the estimated fair price range.' };
  }
  if (quoted <= hi * 1.3) return { level: 'yellow', quoted, range: est.total, message: 'This quotation is above the estimated range. Ask the worker for a detailed explanation of labour and material costs.' };
  return { level: 'red', quoted, range: est.total, message: 'This quotation is significantly above the estimated range. Further explanation is recommended before you approve. Higher prices can be justified (premium materials, hidden damage, urgent timing).' };
}
