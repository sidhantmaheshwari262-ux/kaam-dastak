// Plain-language legal pages. Keep in sync with legal/privacy-policy.html and legal/terms.html
// (the hosted copies linked from the Google Play listing). Have a Pakistani lawyer review before launch.
export const LEGAL_UPDATED = '9 December 2026';
const CONTACT = 'support@kaamdastak.pk';

type Section = [string, string[]];
export const PRIVACY: Section[] = [
  ['Who we are', ['KaamDastak Pakistan (“KaamDastak”, “we”) runs a marketplace that connects customers with independent skilled workers. This policy explains what we collect, why, and the choices you have.']],
  ['What we collect', [
    'Account: your name, Pakistani mobile number (verified by one-time code), city and area, optional profile photo.',
    'Workers: services, skills, rates, experience, description, work photos, availability, and an approximate service location (area only, never your home address).',
    'Identity verification (workers): legal name, date of birth, CNIC images and CNIC number. We store only a one-way hash and the last digits of the CNIC in our app database. Images are used only for verification.',
    'Bookings: job descriptions, photos you attach, schedules, quotations, job-timer records, payments and receipts, reviews, messages and reports.',
    'Customer address: stored privately and shared with a worker only after they accept your booking and you have allowed sharing.',
    'Device and usage: approximate location if you allow it, app diagnostics and error logs.',
  ]],
  ['How we use it', [
    'To create and secure your account and keep you signed in.',
    'To show nearby verified workers, run bookings, timers, quotations, payments and receipts.',
    'To estimate fair prices with Kaam AI (estimates only, never guaranteed prices).',
    'To prevent fraud, resolve disputes, enforce our Terms and meet legal obligations.',
    'To send service notifications about your bookings and messages.',
  ]],
  ['What other users see', [
    'Workers’ public profiles show name, photo, services, rates, ratings, reviews, area and the blue identity badge. CNIC data is never shown.',
    'Your phone number is never shown to other users. Chat masks phone numbers automatically.',
    'Customers are visible only to workers they book or chat with.',
  ]],
  ['Sharing', [
    'Service providers that host our database and authentication (Supabase), and, when enabled, authorised identity-verification, SMS and payment providers in Pakistan. They process data only on our instructions.',
    'Authorities when required by Pakistani law or to protect someone’s safety.',
    'We do not sell your personal data.',
  ]],
  ['Security', ['Data is encrypted in transit. Database access is restricted per user by row-level security. Administrator access needs a separate passcode and one-time code and is audit-logged. No system is perfectly secure, so please report concerns to ' + CONTACT + '.']],
  ['Retention', ['We keep account data while your account is active. Receipts and payment records may be kept for up to 10 years for tax and accounting. Identity images are deleted after verification and the retention period required by law.']],
  ['Your choices and rights', [
    'Edit your profile at any time in Profile → Edit profile.',
    'Turn location access on or off in Settings → Privacy, or in Android settings.',
    'Delete your account in Settings → Delete account. This removes your profile, identity data and notifications, and anonymises your reviews. You can also email ' + CONTACT + ' to request deletion.',
    'Ask for a copy or correction of your data by emailing ' + CONTACT + '.',
  ]],
  ['Children', ['KaamDastak is not for children. Workers must be at least 18. We do not knowingly collect data from children under 18.']],
  ['Prototype notice', ['During the pilot, one-time codes, identity checks and payments are simulated and clearly labelled in the app. Do not upload a real CNIC or enter real card details until production services are announced.']],
  ['Changes and contact', ['We will notify you in the app about material changes. Questions: ' + CONTACT + '.']],
];
export const TERMS: Section[] = [
  ['The service', ['KaamDastak is a platform that connects customers with independent workers. Workers are not our employees. Each job is an agreement between the customer and the worker.']],
  ['Accounts', ['You must provide accurate information and keep your phone number secure. One person, one account. We may suspend accounts for fraud, abuse or breach of these Terms.']],
  ['Workers', ['Workers must be 18 or older and legally allowed to work in Pakistan, and must complete identity verification before taking paid jobs. The blue badge confirms identity only. It does not certify skills or qualifications. Workers are responsible for their work, tools, safety and any licences their trade requires.']],
  ['Prices, quotations and extra charges', ['Hourly jobs are billed on time recorded by the in-app timer, in 15-minute steps with a one-hour minimum. Either party can dispute the time. Quotation jobs start only after the customer approves a written quotation. Any extra charge must be approved by the customer before it is added. Any inspection charge is shown before you confirm.']],
  ['Kaam AI', ['Kaam AI gives price estimates for guidance only. They are not guaranteed market prices and do not stop workers from charging more with a valid reason.']],
  ['Platform commission', ['Customers pay only the agreed job price. No platform fee is added to their bill. KaamDastak earns a fixed 5% commission on each completed and paid job (hourly or quotation), deducted from the worker’s payment: the worker receives 95%. The rate is shown to workers before they accept a job and is locked on the booking. No commission is charged on cancelled or fully refunded bookings, and a refund reverses any commission already taken.']],
  ['Payments', ['Supported methods include JazzCash, Easypaisa, Raast, bank transfer, cards and cash on completion. During the pilot, digital payments are simulated and no money moves. Online payments are split automatically (95% to the worker’s balance, 5% to KaamDastak). For cash jobs the worker keeps the full amount and owes the 5% commission, which they settle in the app from their balance or by wallet or bank transfer. Withdrawals are paused while commission is outstanding. Real collection and payouts will only be enabled through an authorised payment provider.']],
  ['Cancellations and disputes', ['Bookings can be cancelled before work starts. A disclosed inspection charge may apply after a visit. Report problems in the app. KaamDastak support will review evidence such as timer records, chat and quotations, and may issue refunds where appropriate.']],
  ['Conduct', ['No harassment, discrimination, fraud, fake reviews, or requests to pay outside the app to avoid fees. Only customers with completed bookings may review. Workers may reply professionally and may report customers.']],
  ['Liability', ['To the extent permitted by Pakistani law, KaamDastak is not liable for the quality of work, damage or injury caused by a worker or customer. Our total liability is limited to the commission we received for the booking concerned.']],
  ['Law', ['These Terms are governed by the laws of Pakistan. Contact ' + CONTACT + ' with any questions.']],
];

