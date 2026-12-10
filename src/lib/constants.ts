import type { CityId, PaymentMethod, ServiceId } from './types';

export const APP = {
  name: 'KaamDastak Pakistan',
  short: 'KaamDastak',
  tagline: 'Right Worker. Fair Price. Verified Identity.',
  /** Fixed platform commission, deducted from the worker's payment. Customers pay no platform fee. */
  commissionPct: 5,
  minPayout: 500,
  minWorkerAge: 18,
};

export interface City { id: CityId; name: string; ur: string; lat: number; lng: number; localities: { name: string; dLat: number; dLng: number }[] }

// City centroids are approximate; locality offsets are rough and only used for demo distances.
export const CITIES: City[] = [
  { id: 'karachi', name: 'Karachi', ur: 'کراچی', lat: 24.8607, lng: 67.0011, localities: [
    { name: 'Gulshan-e-Iqbal', dLat: 0.06, dLng: 0.09 }, { name: 'DHA', dLat: -0.06, dLng: 0.06 }, { name: 'Clifton', dLat: -0.04, dLng: 0.02 },
    { name: 'North Nazimabad', dLat: 0.08, dLng: 0.03 }, { name: 'Saddar', dLat: 0.0, dLng: 0.02 }, { name: 'Korangi', dLat: -0.03, dLng: 0.13 } ] },
  { id: 'lahore', name: 'Lahore', ur: 'لاہور', lat: 31.5204, lng: 74.3587, localities: [
    { name: 'Gulberg', dLat: 0.0, dLng: -0.01 }, { name: 'Johar Town', dLat: -0.05, dLng: -0.07 }, { name: 'Model Town', dLat: -0.04, dLng: -0.03 },
    { name: 'DHA', dLat: -0.04, dLng: 0.06 }, { name: 'Iqbal Town', dLat: -0.02, dLng: -0.06 }, { name: 'Shadman', dLat: 0.02, dLng: -0.02 } ] },
  { id: 'islamabad', name: 'Islamabad', ur: 'اسلام آباد', lat: 33.6844, lng: 73.0479, localities: [
    { name: 'F-7', dLat: 0.035, dLng: 0.0 }, { name: 'G-9', dLat: -0.0, dLng: -0.01 }, { name: 'I-8', dLat: -0.02, dLng: 0.03 },
    { name: 'E-11', dLat: 0.02, dLng: -0.07 }, { name: 'Bahria Enclave', dLat: 0.07, dLng: 0.18 } ] },
  { id: 'rawalpindi', name: 'Rawalpindi', ur: 'راولپنڈی', lat: 33.5651, lng: 73.0169, localities: [
    { name: 'Saddar', dLat: 0.0, dLng: 0.04 }, { name: 'Satellite Town', dLat: 0.04, dLng: 0.05 }, { name: 'Bahria Town', dLat: -0.06, dLng: 0.08 }, { name: 'Chaklala', dLat: 0.0, dLng: 0.08 } ] },
  { id: 'faisalabad', name: 'Faisalabad', ur: 'فیصل آباد', lat: 31.4504, lng: 73.135, localities: [
    { name: "People's Colony", dLat: -0.02, dLng: 0.01 }, { name: 'Madina Town', dLat: -0.03, dLng: -0.02 }, { name: 'D Ground', dLat: -0.0, dLng: 0.0 }, { name: 'Gulberg', dLat: 0.01, dLng: 0.02 } ] },
  { id: 'multan', name: 'Multan', ur: 'ملتان', lat: 30.1575, lng: 71.5249, localities: [
    { name: 'Cantt', dLat: -0.01, dLng: -0.0 }, { name: 'Gulgasht', dLat: 0.03, dLng: 0.0 }, { name: 'Shah Rukn-e-Alam', dLat: 0.02, dLng: -0.03 }, { name: 'Bosan Road', dLat: 0.04, dLng: -0.02 } ] },
  { id: 'hyderabad', name: 'Hyderabad', ur: 'حیدرآباد', lat: 25.396, lng: 68.3578, localities: [
    { name: 'Latifabad', dLat: -0.03, dLng: 0.01 }, { name: 'Qasimabad', dLat: 0.0, dLng: -0.04 }, { name: 'Saddar', dLat: 0.0, dLng: 0.01 } ] },
  { id: 'peshawar', name: 'Peshawar', ur: 'پشاور', lat: 34.0151, lng: 71.5249, localities: [
    { name: 'Hayatabad', dLat: -0.01, dLng: -0.09 }, { name: 'University Town', dLat: 0.0, dLng: -0.04 }, { name: 'Saddar', dLat: 0.0, dLng: 0.01 }, { name: 'Gulbahar', dLat: 0.01, dLng: 0.03 } ] },
  { id: 'quetta', name: 'Quetta', ur: 'کوئٹہ', lat: 30.1798, lng: 66.975, localities: [
    { name: 'Satellite Town', dLat: -0.03, dLng: 0.0 }, { name: 'Jinnah Town', dLat: -0.03, dLng: -0.02 }, { name: 'Cantt', dLat: 0.02, dLng: 0.0 } ] },
  { id: 'sukkur', name: 'Sukkur', ur: 'سکھر', lat: 27.7052, lng: 68.8574, localities: [
    { name: 'Military Road', dLat: 0.0, dLng: 0.0 }, { name: 'Barrage Colony', dLat: -0.01, dLng: -0.01 }, { name: 'New Sukkur', dLat: 0.01, dLng: 0.02 } ] },
];
export const cityById = (id: CityId) => CITIES.find((c) => c.id === id)!;

export function localityCoords(city: CityId, locality: string) {
  const c = cityById(city);
  const l = c.localities.find((x) => x.name === locality) ?? c.localities[0];
  return { lat: c.lat + l.dLat, lng: c.lng + l.dLng };
}

export interface Service { id: ServiceId; name: string; ur: string; icon: string; skills: string[]; baseRate: [number, number] }

// icon = lucide icon name, resolved in components/Icon.tsx
export const SERVICES: Service[] = [
  { id: 'electrician', name: 'Electrician', ur: 'الیکٹریشن', icon: 'Zap', baseRate: [700, 1500], skills: ['House wiring', 'Fan installation', 'UPS / inverter', 'Switchboards', 'DB & breakers', 'Solar panel wiring', 'Lighting'] },
  { id: 'plumber', name: 'Plumber', ur: 'پلمبر', icon: 'Droplets', baseRate: [600, 1400], skills: ['Leak repair', 'Water motor', 'Geyser installation', 'Drain unblocking', 'Bathroom fittings', 'Water tank'] },
  { id: 'carpenter', name: 'Carpenter', ur: 'بڑھئی', icon: 'Hammer', baseRate: [700, 1500], skills: ['Door repair', 'Kitchen cabinets', 'Furniture assembly', 'Wardrobes', 'Polish', 'Locks & hinges'] },
  { id: 'painter', name: 'Painter', ur: 'پینٹر', icon: 'PaintRoller', baseRate: [600, 1300], skills: ['Interior painting', 'Exterior painting', 'Distemper', 'Weather coat', 'Wood polish', 'Seepage treatment'] },
  { id: 'ac', name: 'AC Technician', ur: 'اے سی ٹیکنیشن', icon: 'AirVent', baseRate: [900, 1800], skills: ['Split AC service', 'Gas refill', 'AC installation', 'Inverter AC repair', 'Window AC', 'PCB repair'] },
  { id: 'appliance', name: 'Appliance Repair', ur: 'آلات کی مرمت', icon: 'WashingMachine', baseRate: [800, 1600], skills: ['Refrigerator', 'Washing machine', 'Microwave', 'Geyser', 'Water dispenser', 'Deep freezer'] },
  { id: 'mechanic', name: 'Mechanic', ur: 'مکینک', icon: 'Wrench', baseRate: [700, 1600], skills: ['Car service', 'Motorcycle tuning', 'Brakes', 'Battery', 'Engine diagnostics', 'Car AC'] },
  { id: 'cleaner', name: 'Cleaner', ur: 'صفائی', icon: 'Sparkles', baseRate: [450, 900], skills: ['Deep house cleaning', 'Sofa cleaning', 'Carpet cleaning', 'Kitchen cleaning', 'Water tank cleaning', 'Post-construction'] },
  { id: 'gardener', name: 'Gardener', ur: 'مالی', icon: 'Sprout', baseRate: [450, 900], skills: ['Lawn mowing', 'Plant care', 'Hedge trimming', 'Landscaping', 'Kitchen garden'] },
  { id: 'mason', name: 'Mason', ur: 'مستری', icon: 'BrickWall', baseRate: [700, 1400], skills: ['Brickwork', 'Plaster', 'Tile fixing', 'Seepage repair', 'Boundary wall', 'Flooring'] },
  { id: 'welder', name: 'Welder', ur: 'ویلڈر', icon: 'Flame', baseRate: [700, 1500], skills: ['Gate repair', 'Window grills', 'Steel structures', 'Railings', 'Shed fabrication'] },
  { id: 'tailor', name: 'Tailor', ur: 'درزی', icon: 'Scissors', baseRate: [400, 900], skills: ['Shalwar kameez', 'Alterations', 'Ladies suits', 'Curtains', 'Bridal wear', 'Uniforms'] },
  { id: 'handyman', name: 'General Handyman', ur: 'ہر کام والا', icon: 'Drill', baseRate: [500, 1100], skills: ['Wall mounting', 'Curtain rods', 'Minor repairs', 'Furniture moving', 'Fixture installation'] },
];
export const serviceById = (id: ServiceId) => SERVICES.find((s) => s.id === id)!;

export const PAYMENT_METHODS: { id: PaymentMethod; name: string; hint: string; needsCredentials: string }[] = [
  { id: 'jazzcash', name: 'JazzCash', hint: 'Mobile wallet', needsCredentials: 'JazzCash Merchant ID, password & integrity salt' },
  { id: 'easypaisa', name: 'Easypaisa', hint: 'Mobile wallet', needsCredentials: 'Easypaisa store ID & hash key' },
  { id: 'raast', name: 'Raast', hint: 'Instant bank transfer (SBP)', needsCredentials: 'Raast participant bank / PSP onboarding' },
  { id: 'bank', name: 'Bank transfer', hint: 'IBFT', needsCredentials: 'Bank/PSP collection account' },
  { id: 'card', name: 'Debit / credit card', hint: 'Visa, Mastercard, PayPak', needsCredentials: 'Card acquirer / PSP keys (PCI-DSS)' },
  { id: 'cash', name: 'Cash on completion', hint: 'Pay the worker directly', needsCredentials: '—' },
];

// Real, public emergency numbers in Pakistan.
export const EMERGENCY = [
  { name: 'Police', number: '15' },
  { name: 'Rescue (ambulance)', number: '1122' },
  { name: 'Edhi ambulance', number: '115' },
  { name: 'Fire brigade', number: '16' },
];

// External integrations and their status in this prototype.
export const INTEGRATIONS = [
  { name: 'SMS OTP', demo: 'Code shown on-screen', prod: 'Supabase Auth phone provider (e.g. Twilio / local SMS gateway)', key: 'SMS provider credentials' },
  { name: 'CNIC identity verification', demo: 'Fictional CNICs, simulated OCR + simulated provider match', prod: 'Authorised identity verification provider (e.g. NADRA-licensed service)', key: 'Provider API key + contract' },
  { name: 'Kaam AI', demo: 'Rule-based estimator on fictional reference data', prod: 'LLM via supabase/functions/kaam-ai (server-side key) + curated market data', key: 'LLM API key' },
  { name: 'Payments & payouts', demo: 'Simulated transactions, 5% commission split, withdrawals and cash-commission settlement', prod: 'Marketplace-capable PSP (split payments + worker payouts) with JazzCash / Easypaisa / Raast / cards, via server webhooks', key: 'Marketplace merchant credentials' },
  { name: 'Maps', demo: 'Schematic map of approximate areas', prod: 'Google Maps or Mapbox SDK', key: 'Maps API key (domain-restricted)' },
  { name: 'Masked calling', demo: 'Not available', prod: 'Telephony number masking', key: 'Telephony provider' },
];
