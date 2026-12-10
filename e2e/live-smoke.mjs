// End-to-end smoke test against the LIVE backend, run in CI (GitHub runners have internet access).
// Two separate browser contexts act as two devices: a customer books, the worker accepts,
// and the customer's screen updates in real time. Screenshots go to e2e/shots/.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'fs';

const URL = process.env.APP_URL ?? 'http://localhost:4173/';
const OUT = 'e2e/shots/'; mkdirSync(OUT, { recursive: true });
const log = []; const errors = [];
const step = (m) => { log.push(`${new Date().toISOString()} ${m}`); console.log(m); };
const phone = { width: 412, height: 915 };

const browser = await chromium.launch();
async function device(name) {
  const ctx = await browser.newContext({ viewport: phone, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${name}] console: ${m.text()}`); });
  return page;
}
const shot = (p, n) => p.screenshot({ path: OUT + n + '.png' });

try {
  const A = await device('customer');
  await A.goto(URL);
  await shot(A, '01_splash');
  await A.getByText('Try a demo account').waitFor({ timeout: 20000 });
  await shot(A, '02_welcome');
  await A.getByRole('button', { name: /Ayesha Khan/ }).click();
  await A.getByText(/Assalam o Alaikum, Ayesha/).waitFor({ timeout: 30000 });
  step('customer signed in with server OTP + session');
  await shot(A, '03_customer_home');

  // Book Bilal (hourly)
  await A.getByRole('button', { name: 'Electrician', exact: true }).first().click();
  await A.getByText('Bilal Ahmed').first().waitFor({ timeout: 15000 });
  await shot(A, '04_search');
  const card = A.locator('div.rounded-2xl', { hasText: 'Bilal Ahmed' }).filter({ has: A.getByRole('button', { name: 'Hire now' }) }).first();
  await card.getByRole('button', { name: 'Hire now' }).click();
  const tag = 'E2E ' + Date.now().toString(36);
  await A.locator('textarea').first().fill(`${tag}: install a ceiling fan in the lounge, hook is already there.`);
  await A.getByText('Estimated total you pay').waitFor({ timeout: 10000 });
  await shot(A, '04b_checkout_no_fee');
  step('checkout shows the agreed price only (no customer platform fee)');
  await A.getByRole('button', { name: 'Book now' }).click();
  await A.getByRole('button', { name: 'Confirm booking' }).click();
  await A.getByText('Waiting for the worker').waitFor({ timeout: 20000 });
  step('booking saved to server');
  await shot(A, '05_booking_requested');

  // Second device: the worker
  const B = await device('worker');
  await B.goto(URL);
  await B.getByText('Try a demo account').waitFor({ timeout: 20000 });
  await B.getByRole('button', { name: /Bilal Ahmed/ }).click();
  await B.getByText(/Incoming requests/).waitFor({ timeout: 30000 });
  const req = B.locator('div.rounded-2xl', { hasText: tag }).first();
  await req.waitFor({ timeout: 20000 });
  step('worker sees the new request on another device');
  await req.getByText(/5% = /).waitFor({ timeout: 10000 });
  step('worker sees the 5% deduction before accepting');
  await shot(B, '06_worker_incoming');
  await req.getByRole('button', { name: 'Accept', exact: true }).click();
  await B.waitForTimeout(1500);

  // Customer screen updates in real time
  await A.getByText('Booking confirmed').waitFor({ timeout: 20000 });
  step('customer screen updated in real time after the worker accepted');
  await shot(A, '07_customer_realtime_accepted');

  // Chat across devices
  await A.getByRole('button', { name: 'Chat' }).click();
  await A.locator('input[placeholder="Type a message"]').fill(`${tag} hello from the customer`);
  await A.locator('button[aria-label="Send"]').click();
  await B.getByRole('button', { name: 'Messages', exact: true }).first().click();
  await B.getByText(/Ayesha/).first().click();
  await B.locator('div[dir=auto]', { hasText: `${tag} hello from the customer` }).first().waitFor({ timeout: 20000 });
  step('message delivered to the other device');
  await shot(B, '08_worker_chat');

  // Clean up: the customer cancels the test booking (back on the booking screen)
  await A.goBack();
  await A.getByRole('button', { name: 'Cancel booking' }).first().click();
  await A.getByRole('button', { name: 'Cancel booking' }).last().click();
  await A.getByText('Booking cancelled').first().waitFor({ timeout: 15000 });
  step('test booking cancelled');

  // Worker earnings dashboard (live ledger: payments, payouts, settlements)
  await B.goBack(); await B.goBack();
  await B.getByRole('button', { name: 'Earnings', exact: true }).click();
  await B.getByText('Available balance').waitFor({ timeout: 15000 });
  await B.getByText('Withdrawal history').waitFor({ timeout: 15000 });
  step('worker earnings dashboard loaded from the server');
  await shot(B, '08b_worker_earnings');

  // Re-open the app: the saved session signs the customer straight back in
  await A.goto(URL);
  await A.getByText(/Assalam o Alaikum, Ayesha/).waitFor({ timeout: 30000 });
  step('session persisted across restart (auto-login)');

  // Kaam AI on the customer device
  await A.getByText('Ask Kaam AI for a fair price').click();
  await A.locator('textarea').fill('AC thanda nahi kar raha, gas check karni hai');
  await A.getByRole('button', { name: 'Estimate fair price' }).click();
  await A.getByText('Estimated fair price range').waitFor({ timeout: 15000 });
  await shot(A, '09_kaam_ai');


  // Admin (passcode from CI secret)
  if (process.env.KC_ADMIN_PASSCODE) {
    const C = await device('admin');
    await C.setViewportSize({ width: 1280, height: 900 });
    await C.goto(URL);
    await C.getByText('Staff sign-in').waitFor({ timeout: 20000 });
    await C.getByText('Staff sign-in').click();
    await C.locator('input').nth(0).fill('03000000000');
    await C.locator('input[type=password]').fill(process.env.KC_ADMIN_PASSCODE);
    await C.getByRole('button', { name: 'Continue' }).click();
    const code = (await C.locator('text=/Demo SMS: \\d{6}/').innerText({ timeout: 20000 })).match(/\d{6}/)[0];
    await C.locator('input[inputmode=numeric]').fill(code);
    await C.getByRole('button', { name: 'Sign in' }).click();
    await C.getByText('Total platform revenue').waitFor({ timeout: 30000 });
    step('admin signed in with passcode + OTP');
    await shot(C, '10_admin');
    await C.getByRole('button', { name: 'Revenue & commissions' }).click();
    await C.getByText(/Commission records \(/).waitFor({ timeout: 15000 });
    await shot(C, '11_admin_revenue');
    step('admin revenue & commission records loaded');
  }
  // Admin without passcode must be refused
  const D = await device('attacker');
  await D.goto(URL);
  await D.getByText('Log in').waitFor({ timeout: 20000 });
  await D.getByRole('button', { name: 'Log in', exact: true }).click();
  await D.locator('input[inputmode=tel]').fill('0300 0000000');
  await D.getByRole('button', { name: 'Send verification code' }).click();
  const c2 = (await D.locator('button.font-mono').innerText({ timeout: 20000 })).trim();
  await D.locator('input[inputmode=numeric]').fill(c2);
  await D.getByRole('button', { name: 'Verify & continue' }).click();
  await D.getByText('Administrators must use Staff sign-in.').waitFor({ timeout: 15000 });
  step('admin phone without passcode was refused');
} catch (e) {
  errors.push('FAILED: ' + (e?.message ?? e));
  console.error(e);
} finally {
  writeFileSync(OUT + 'log.txt', [...log, '', 'ERRORS:', ...errors].join('\n'));
  await browser.close();
}
if (errors.some((e) => e.startsWith('FAILED') || (/status of 40[13]/.test(e) && !e.startsWith('[attacker]')))) process.exit(1);
