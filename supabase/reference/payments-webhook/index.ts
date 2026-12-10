// Supabase Edge Function: payment provider callback (JazzCash / Easypaisa / Raast PSP / card gateway).
// Each provider signs callbacks differently; verify the signature before trusting anything.
// Secrets: SUPABASE_SERVICE_ROLE_KEY, JAZZCASH_INTEGRITY_SALT, EASYPAISA_HASH_KEY, CARD_WEBHOOK_SECRET
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const provider = new URL(req.url).searchParams.get('provider');
  const raw = await req.text();
  if (!(await verifySignature(provider, raw, req.headers))) return new Response('Bad signature', { status: 401 });
  const evt = JSON.parse(raw) as { booking_id: string; reference: string; status: 'succeeded' | 'failed'; amount_pkr: number; method: string };

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: calc } = await db.rpc('compute_payment', { p_booking: evt.booking_id }).single();
  if (!calc || calc.total !== evt.amount_pkr) return new Response('Amount mismatch', { status: 409 });   // never trust client amounts

  const { error } = await db.from('payments').upsert({
    booking_id: evt.booking_id, method: evt.method, labour_pkr: calc.labour, materials_pkr: calc.materials, inspection_pkr: calc.inspection,
    fee_pct: (await db.from('bookings').select('fee_pct').eq('id', evt.booking_id).single()).data!.fee_pct,
    fee_pkr: calc.fee, total_pkr: calc.total, worker_earnings_pkr: calc.total - calc.fee,
    provider_reference: evt.reference, status: evt.status, settled_at: new Date().toISOString(),
  }, { onConflict: 'provider_reference' });
  if (error) return new Response(error.message, { status: 500 });
  if (evt.status === 'succeeded') await db.from('bookings').update({ status: 'paid', updated_at: new Date().toISOString() }).eq('id', evt.booking_id).eq('status', 'completed');
  return new Response('ok');
});

async function verifySignature(provider: string | null, body: string, headers: Headers) {
  const secret = provider === 'jazzcash' ? Deno.env.get('JAZZCASH_INTEGRITY_SALT') : provider === 'easypaisa' ? Deno.env.get('EASYPAISA_HASH_KEY') : Deno.env.get('CARD_WEBHOOK_SECRET');
  const sig = headers.get('x-signature');
  if (!secret || !sig) return false;
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  return mac === sig;   // replace with each provider's documented scheme before going live
}
