// Supabase Edge Function: Kaam AI fair-price estimate (server-side; API keys never reach the client).
// Deploy: supabase functions deploy kaam-ai   Secrets: LLM_API_KEY, LLM_MODEL (optional)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'Unauthorised' }, 401);

  const { text, city_id, category_id, quoted_pkr } = await req.json();
  if (typeof text !== 'string' || text.trim().length < 5 || text.length > 1000) return json({ error: 'Describe the problem (5–1000 characters).' }, 400);

  // Simple per-user rate limit: 20 estimates per hour.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await supabase.from('ai_price_estimates').select('id', { count: 'exact', head: true }).eq('requested_by', user.id).gte('created_at', since);
  if ((count ?? 0) >= 20) return json({ error: 'Too many requests. Try again later.' }, 429);

  // Ground the model in curated reference data only. It must not invent prices.
  let q = supabase.from('ai_reference_prices').select('*').lte('valid_from', new Date().toISOString().slice(0, 10)).limit(100);
  if (category_id) q = q.eq('category_id', category_id);
  const { data: refs } = await q;
  const reference = (refs ?? []).map((r) => ({ key: r.job_key, label: r.label, keywords: r.keywords, labour: [r.labour_low, r.labour_high], materials: [r.materials_low, r.materials_high], hours: [r.hours_low, r.hours_high], source: r.source }));

  const system = `You are Kaam AI, a fair-price assistant for home services in Pakistan.
The user may write in English, Urdu or Roman Urdu. Match the problem to ONE job in REFERENCE or to none.
Only use REFERENCE ranges (PKR). Never invent prices. If nothing matches reliably, set "matched": false.
Adjust for complexity only within ×0.85–×1.5 and explain why. Prices are estimates, not guarantees.
Return ONLY JSON: {"matched":bool,"job_key":string|null,"complexity":"simple"|"standard"|"complex","detected_language":"english"|"urdu"|"roman_urdu","explanation":string[],"questions":string[]}`;

  const llm = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': Deno.env.get('LLM_API_KEY')!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: Deno.env.get('LLM_MODEL') ?? 'claude-sonnet-5-5', max_tokens: 600, system, messages: [{ role: 'user', content: `REFERENCE: ${JSON.stringify(reference)}\nCITY: ${city_id}\nPROBLEM: ${text}` }] }),
  });
  if (!llm.ok) return json({ error: 'Kaam AI is unavailable right now.' }, 502);
  let parsed: { matched: boolean; job_key: string | null; complexity: string; detected_language: string; explanation: string[]; questions: string[] };
  try { parsed = JSON.parse((await llm.json()).content[0].text); } catch { return json({ error: 'Could not read the AI response.' }, 502); }

  // Numbers are computed here, deterministically, never taken from the model.
  const ref = reference.find((r) => r.key === parsed.job_key);
  const { data: city } = await supabase.from('cities').select('id').eq('id', city_id).single();
  const cityFactor: Record<string, number> = { karachi: 1.1, lahore: 1.05, islamabad: 1.2, rawalpindi: 1.05, faisalabad: 0.9, multan: 0.88, hyderabad: 0.85, peshawar: 0.9, quetta: 0.92, sukkur: 0.8 };
  const xf = parsed.complexity === 'complex' ? 1.45 : parsed.complexity === 'simple' ? 0.85 : 1;
  const cf = cityFactor[city?.id ?? ''] ?? 1;
  const r50 = (n: number) => Math.round(n / 50) * 50;
  const result = parsed.matched && ref ? {
    matched: true, labour: [r50(ref.labour[0] * cf * xf), r50(ref.labour[1] * cf * xf)], materials: [r50(ref.materials[0] * xf), r50(ref.materials[1] * xf)],
  } : { matched: false };
  const total = result.matched ? [result.labour![0] + result.materials![0], result.labour![1] + result.materials![1]] : null;
  let level: 'green' | 'yellow' | 'red' | 'unknown' = 'unknown';
  if (total && typeof quoted_pkr === 'number') level = quoted_pkr <= total[1] ? 'green' : quoted_pkr <= total[1] * 1.3 ? 'yellow' : 'red';

  await supabase.from('ai_price_estimates').insert({ requested_by: user.id, input_text: text, detected_language: parsed.detected_language, city_id, job_key: ref?.key ?? null, matched: !!total, total_low: total?.[0], total_high: total?.[1], level, explanation: parsed.explanation, model: Deno.env.get('LLM_MODEL') ?? 'claude-sonnet-5-5' });
  return json({ ...parsed, ...result, total, level, disclaimer: 'Estimate only, not a guaranteed market price.' });
});

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } });
