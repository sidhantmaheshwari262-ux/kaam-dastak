// Domain model. Mirrors the tables in supabase/migrations/0001_init.sql so the
// simulated store can be swapped for Supabase without touching the screens.

export type Role = 'customer' | 'worker' | 'admin';
export type CityId =
  | 'karachi' | 'lahore' | 'islamabad' | 'rawalpindi' | 'faisalabad'
  | 'multan' | 'hyderabad' | 'peshawar' | 'quetta' | 'sukkur';

export type ServiceId =
  | 'electrician' | 'plumber' | 'carpenter' | 'painter' | 'ac' | 'appliance'
  | 'mechanic' | 'cleaner' | 'gardener' | 'mason' | 'welder' | 'tailor' | 'handyman';

export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type PaymentMethod = 'jazzcash' | 'easypaisa' | 'raast' | 'bank' | 'card' | 'cash';

export interface User {
  id: string;
  role: Role;
  name: string;
  phone: string;            // E.164 +92… — never shown to other users
  city: CityId;
  locality: string;
  photo?: string;           // data URL (demo) / storage path (prod)
  createdAt: number;
  status: 'active' | 'suspended';
  demo: boolean;            // fictional demo / test account
  blocked: string[];        // user ids this user has blocked
  serviceAddress?: string;  // private; revealed per-booking only
  privacy: { shareLocation: boolean; showLastName: boolean };
}

export interface WorkerProfile {
  userId: string;
  services: ServiceId[];
  skills: string[];
  experience: number;
  hourlyRate: number;
  inspectionFee: number;
  radiusKm: number;
  available: boolean;
  bio: string;
  ratingAvg: number;
  ratingCount: number;
  jobsDone: number;
  portfolio: { id: string; caption: string; image?: string; hue: number }[];
  verification: VerificationStatus;
  qualification: 'not_submitted' | 'self_declared' | 'certified';
  // Approximate public location: locality centroid + jitter. Never a home address.
  approx: { lat: number; lng: number };
}

export interface IdentityVerification {
  id: string;
  workerId: string;
  legalName: string;
  cnicLast4: string;        // only the last 4 digits are kept in clear text
  cnicHash: string;         // SHA-256 of the full number (prod: encrypted column + KMS)
  dob: string;
  frontScanned: boolean;
  backScanned: boolean;
  ocrConfidence: number;
  providerCheck: 'not_run' | 'simulated_match' | 'simulated_mismatch';
  status: VerificationStatus;
  submittedAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  note?: string;
}

export type BookingStatus =
  | 'requested' | 'accepted' | 'declined' | 'visited' | 'quoted'
  | 'approved' | 'in_progress' | 'awaiting_confirmation' | 'completed'
  | 'paid' | 'cancelled';

export interface QuoteLine { label: string; amount: number; kind: 'labour' | 'material' }

export interface Quotation {
  id: string;
  lines: QuoteLine[];
  labour: number;
  materials: number;
  inspection: number;
  note: string;
  justification?: string;
  ai?: AIAssessment;
  status: 'pending' | 'accepted' | 'rejected' | 'revision_requested';
  createdAt: number;
}

export interface ExtraCharge { id: string; label: string; amount: number; status: 'pending' | 'approved' | 'rejected' }

export interface TimeLog { start: number; end?: number }

export interface Booking {
  id: string;
  customerId: string;
  workerId: string;
  service: ServiceId;
  type: 'hourly' | 'quote';
  status: BookingStatus;
  description: string;
  photos: string[];
  scheduledFor: string;
  estHours: number;
  estMaterials: number;
  hourlyRate: number;       // locked at booking
  inspectionFee: number;    // disclosed before confirmation
  commissionPct: number;    // worker commission rate locked at booking (5%)
  address: string;
  addressConsent: boolean;  // customer authorised sharing after acceptance
  time: { logs: TimeLog[]; disputed?: boolean };
  quotation?: Quotation;
  quoteHistory: Quotation[];
  extras: ExtraCharge[];
  paymentMethod: PaymentMethod;
  paymentId?: string;
  reviewed: boolean;
  createdAt: number;
  updatedAt: number;
  cancelReason?: string;
  timeline: { at: number; text: string }[];
}

export interface Payment {
  id: string;
  bookingId: string;
  method: PaymentMethod;
  labour: number;
  materials: number;
  inspection: number;
  commission: number;       // platform commission deducted from the worker (5% of total)
  commissionPct: number;
  /** deducted: taken from an online payment · outstanding: cash job, worker still owes it
   *  settled: cash commission paid by the worker · reversed: payment refunded, no commission */
  commissionStatus: 'deducted' | 'outstanding' | 'settled' | 'reversed';
  total: number;
  workerEarnings: number;
  reference: string;
  at: number;
  status: 'succeeded' | 'refunded' | 'disputed';
  simulated: true;
}

/** Worker withdrawal from the available balance (simulated until a payout provider is connected). */
export interface Payout {
  id: string; workerId: string; amount: number; method: 'jazzcash' | 'easypaisa' | 'bank';
  account: string;          // masked
  reference: string; status: 'completed' | 'failed'; at: number; simulated: true;
}
/** Worker paying the 5% commission owed on cash jobs. */
export interface CommissionSettlement {
  id: string; workerId: string; amount: number; method: 'balance' | 'jazzcash' | 'easypaisa' | 'bank';
  reference: string; at: number; simulated: true;
}

export interface ReviewAspects { quality: number; behaviour: number; punctuality: number; pricing: number; communication: number }
export interface Review {
  id: string; bookingId: string; workerId: string; customerId: string;
  stars: number; aspects: ReviewAspects; text: string; reply?: string; at: number; reviewerName?: string;
}

export interface Message {
  id: string;
  threadId: string;
  from: string;             // user id or 'system'
  kind: 'text' | 'image' | 'quote' | 'system';
  text: string;
  image?: string;
  at: number;
}
export interface Thread { id: string; members: [string, string]; bookingId?: string; updatedAt: number; lastRead: Record<string, number> }

export interface Notification { id: string; userId: string; text: string; at: number; read: boolean; link?: string }

export interface Report {
  id: string; by: string; target: string; targetType: 'user' | 'quotation' | 'review';
  reason: string; detail: string; at: number; status: 'open' | 'resolved' | 'dismissed'; bookingId?: string;
}
export interface Dispute {
  id: string; bookingId: string; by: string; kind: 'time' | 'payment' | 'quality' | 'charge';
  detail: string; at: number; status: 'open' | 'resolved'; resolution?: string;
}
export interface AuditEntry { id: string; adminId: string; action: string; target?: string; at: number }
export interface ErrorLog { id: string; level: 'error' | 'warn'; message: string; at: number }

export interface Category { id: ServiceId; enabled: boolean }

export interface AIEstimate {
  matched: boolean;
  jobKey?: string;
  jobLabel?: string;
  service?: ServiceId;
  complexity: 'simple' | 'standard' | 'complex';
  labour: [number, number];
  materials: [number, number];
  total: [number, number];
  hours: [number, number];
  confidence: 'low' | 'medium' | 'high';
  explanation: string[];
  questions: string[];
  comparables: { count: number; median?: number };
  detectedLanguage: 'english' | 'urdu' | 'roman_urdu';
}
export interface AIAssessment {
  level: 'green' | 'yellow' | 'red' | 'unknown';
  quoted: number;
  range?: [number, number];
  message: string;
}

export interface Settings {
  commissionPct: number;
  features: { kaamAI: boolean; mapView: boolean; cashPayments: boolean; messaging: boolean; urdu: boolean };
  announcements: { id: string; text: string; at: number; audience: 'all' | 'customers' | 'workers' }[];
}

export interface DB {
  version: number;
  users: User[];
  workers: WorkerProfile[];
  verifications: IdentityVerification[];
  bookings: Booking[];
  payments: Payment[];
  payouts: Payout[];
  settlements: CommissionSettlement[];
  reviews: Review[];
  threads: Thread[];
  messages: Message[];
  notifications: Notification[];
  reports: Report[];
  disputes: Dispute[];
  audit: AuditEntry[];
  errors: ErrorLog[];
  categories: Category[];
  settings: Settings;
  pricingOverrides: Record<string, { low: number; high: number }>;
}
