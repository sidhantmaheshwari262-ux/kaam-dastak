import { useUI } from './store';

// English / Urdu UI strings. Unknown keys fall back to English.
const en = {
  hire: 'I Want to Hire a Worker', provide: 'I Want to Provide Services',
  hireSub: 'Find verified electricians, plumbers, AC technicians and more near you.',
  provideSub: 'Get verified, set your rate and receive jobs in your area.',
  login: 'Log in', haveAccount: 'Already have an account?', staff: 'Staff sign-in',
  work: 'Work', profile: 'Profile', bookings: 'Bookings', messages: 'Messages', notifications: 'Notifications',
  searchPh: 'What do you need? e.g. electrician, AC service', popular: 'Popular services', nearby: 'Nearby verified workers',
  topRated: 'Highly rated professionals', active: 'Active bookings', seeAll: 'See all', viewProfile: 'View profile', hireNow: 'Hire now',
  available: 'Available', unavailable: 'Unavailable', verified: 'ID verified', perHour: '/hr', jobs: 'jobs', km: 'km',
  kaamAI: 'Kaam AI', askAI: 'Ask Kaam AI for a fair price', filters: 'Filters', map: 'Map', list: 'List',
  home: 'Home', requests: 'Requests', earnings: 'Earnings', inbox: 'Inbox',
  logout: 'Log out', settings: 'Settings', language: 'Language', darkMode: 'Dark mode', dataSaver: 'Data saver',
  safety: 'Safety & support', privacy: 'Privacy', deleteAccount: 'Delete account', location: 'Location',
};
const ur: Partial<typeof en> = {
  hire: 'مجھے کاریگر چاہیے', provide: 'میں خدمات فراہم کرنا چاہتا ہوں',
  hireSub: 'اپنے قریب تصدیق شدہ الیکٹریشن، پلمبر، اے سی ٹیکنیشن اور مزید تلاش کریں۔',
  provideSub: 'تصدیق کروائیں، اپنا ریٹ طے کریں اور اپنے علاقے میں کام حاصل کریں۔',
  login: 'لاگ اِن', haveAccount: 'پہلے سے اکاؤنٹ ہے؟', staff: 'اسٹاف سائن اِن',
  work: 'کام', profile: 'پروفائل', bookings: 'بُکنگز', messages: 'پیغامات', notifications: 'اطلاعات',
  searchPh: 'آپ کو کیا چاہیے؟ مثلاً الیکٹریشن، اے سی سروس', popular: 'مقبول خدمات', nearby: 'قریبی تصدیق شدہ کاریگر',
  topRated: 'اعلیٰ ریٹنگ والے ماہرین', active: 'جاری بُکنگز', seeAll: 'سب دیکھیں', viewProfile: 'پروفائل دیکھیں', hireNow: 'ابھی بُک کریں',
  available: 'دستیاب', unavailable: 'غیر دستیاب', verified: 'شناخت تصدیق شدہ', perHour: '/گھنٹہ', jobs: 'کام', km: 'کلومیٹر',
  kaamAI: 'کام AI', askAI: 'مناسب قیمت کے لیے کام AI سے پوچھیں', filters: 'فلٹرز', map: 'نقشہ', list: 'فہرست',
  home: 'ہوم', requests: 'درخواستیں', earnings: 'آمدنی', inbox: 'پیغامات',
  logout: 'لاگ آؤٹ', settings: 'ترتیبات', language: 'زبان', darkMode: 'ڈارک موڈ', dataSaver: 'ڈیٹا سیور',
  safety: 'حفاظت اور مدد', privacy: 'رازداری', deleteAccount: 'اکاؤنٹ حذف کریں', location: 'مقام',
};
export type TKey = keyof typeof en;
export function useT() {
  const { lang } = useUI();
  return (k: TKey) => (lang === 'ur' ? ur[k] ?? en[k] : en[k]);
}
