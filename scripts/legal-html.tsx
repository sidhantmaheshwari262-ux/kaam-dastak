// Writes standalone HTML copies of the in-app legal pages for the Play Store listing.
import { writeFileSync } from 'fs';
import { PRIVACY, TERMS, LEGAL_UPDATED } from '../src/lib/legal-content';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const page = (title: string, secs: [string, string[]][]) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · KaamDastak Pakistan</title>
<style>body{margin:0;font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0d1b2e;background:#f3f5f7}header{background:#08111f;color:#fff;padding:28px 20px}header b{color:#34d399}main{max-width:760px;margin:0 auto;padding:24px 20px 60px}h1{margin:0;font-size:28px}h2{font-size:19px;margin:28px 0 6px}li,p{color:#334155}small{color:#64748b}</style></head>
<body><header><div>KaamDastak <b>Pakistan</b></div><h1>${title}</h1><small style="color:#94a3b8">Last updated ${LEGAL_UPDATED}</small></header><main>
${secs.map(([h, ps]) => `<h2>${esc(h)}</h2>${ps.length > 1 ? `<ul>${ps.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : `<p>${esc(ps[0])}</p>`}`).join('\n')}
</main></body></html>`;
writeFileSync('legal/privacy-policy.html', page('Privacy Policy', PRIVACY));
writeFileSync('legal/terms.html', page('Terms of Service', TERMS));
console.log('legal pages written');
