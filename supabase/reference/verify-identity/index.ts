// Supabase Edge Function: submit CNIC for identity verification.
// The client uploads CNIC images to the private `identity-documents` bucket, then calls this function.
// Secrets: SUPABASE_SERVICE_ROLE_KEY, CNIC_HMAC_KEY, CNIC_ENC_KEY, IDV_PROVIDER_URL, IDV_PROVIDER_KEY
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await anon.auth.getUser();
  if (!user) return new Response('Unauthorised', { status: 401 });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { legal_name, cnic, dob, front_path, back_path, ocr_confidence } = await req.json();
  if (!/^\d{5}-\d{7}-\d$/.test(cnic)) return bad('Invalid CNIC format');
  const age = (Date.now() - new Date(dob).getTime()) / (365.25 * 86400000);
  if (!(age >= 18)) return bad('Workers must be at least 18');
  if (![front_path, back_path].every((p: string) => typeof p === 'string' && p.startsWith(`${user.id}/`))) return bad('Invalid document path');

  const hash = await hmac(Deno.env.get('CNIC_HMAC_KEY')!, cnic);
  const { data: dup } = await admin.from('identity_verifications').select('id').eq('cnic_hash', hash).neq('worker_id', user.id).in('status', ['pending', 'verified']).maybeSingle();
  if (dup) return bad('This CNIC is linked to another account');

  // Encrypt the full CNIC with pgcrypto via RPC so the key never leaves the server.
  const { data: enc } = await admin.rpc('encrypt_text', { plain: cnic });

  // OCR and scans are NOT proof of identity. Ask the authorised provider to verify.
  let provider_result = 'not_run', provider_reference: string | null = null;
  const url = Deno.env.get('IDV_PROVIDER_URL');
  if (url) {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('IDV_PROVIDER_KEY')}`, 'content-type': 'application/json' }, body: JSON.stringify({ cnic, name: legal_name, dob }) });
    if (r.ok) { const j = await r.json(); provider_result = j.match ? 'match' : 'mismatch'; provider_reference = j.reference ?? null; } else provider_result = 'error';
  }

  const { error } = await admin.from('identity_verifications').insert({
    worker_id: user.id, legal_name, cnic_enc: enc, cnic_hash: hash, cnic_last4: cnic.slice(-6).replace('-', ''), dob,
    front_image_path: front_path, back_image_path: back_path, ocr_confidence, provider_result, provider_reference, status: 'pending',
  });
  if (error) return bad(error.message);
  await admin.from('worker_profiles').update({ verification: 'pending' }).eq('user_id', user.id);
  // Final approval: automatic only on a provider match; otherwise an admin reviews it.
  return new Response(JSON.stringify({ status: 'pending', provider_result }), { headers: { 'content-type': 'application/json' } });
});

const bad = (m: string) => new Response(JSON.stringify({ error: m }), { status: 400, headers: { 'content-type': 'application/json' } });
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)))).map((b) => b.toString(16).padStart(2, '0')).join('');
}
