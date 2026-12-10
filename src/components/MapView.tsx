import { useState } from 'react';
import type { User, WorkerProfile } from '../lib/types';
import { push } from '../lib/router';
import { pkr } from '../lib/pricing';
import { Avatar, SimTag, VerifiedBadge } from './ui';

/** Schematic map of approximate worker areas. Production swaps this for Google Maps / Mapbox.
 *  Pins use locality-level approximate coordinates; never home addresses. */
export function MapView({ origin, rows, maxKm }: { origin: { lat: number; lng: number }; rows: { w: WorkerProfile; u: User; km: number }[]; maxKm: number }) {
  const [sel, setSel] = useState<string | null>(null);
  const R = Math.max(3, Math.min(maxKm, Math.max(...rows.map((r) => r.km), 3)));
  const S = 320, C = S / 2, scale = (C - 18) / R;
  const kmPerLat = 111, kmPerLng = 111 * Math.cos((origin.lat * Math.PI) / 180);
  const pos = (w: WorkerProfile) => ({ x: C + (w.approx.lng - origin.lng) * kmPerLng * scale, y: C - (w.approx.lat - origin.lat) * kmPerLat * scale });
  const s = rows.find((r) => r.u.id === sel);
  const rings = [R / 3, (2 * R) / 3, R];
  return (
    <div className="relative overflow-hidden rounded-3xl border border-line bg-[#e8f3ee] dark:bg-[#0f2a2a]">
      <svg viewBox={`0 0 ${S} ${S}`} className="block w-full" role="img" aria-label="Map of approximate worker areas">
        <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="currentColor" className="text-emerald-900/10 dark:text-emerald-200/10" /></pattern></defs>
        <rect width={S} height={S} fill="url(#grid)" />
        <path d={`M0 ${S * 0.62} C ${S * 0.3} ${S * 0.55}, ${S * 0.55} ${S * 0.8}, ${S} ${S * 0.7}`} stroke="#9cc9e8" strokeWidth="10" fill="none" opacity=".55" />
        <path d={`M${S * 0.2} 0 L ${S * 0.35} ${S}`} stroke="#fff" strokeWidth="5" opacity=".7" className="dark:opacity-10" />
        <path d={`M0 ${S * 0.3} L ${S} ${S * 0.42}`} stroke="#fff" strokeWidth="5" opacity=".7" className="dark:opacity-10" />
        {rings.map((r) => <g key={r}><circle cx={C} cy={C} r={r * scale} fill="none" stroke="#059669" strokeDasharray="3 4" opacity=".35" /><text x={C + r * scale - 4} y={C - 4} textAnchor="end" fontSize="9" fill="#047857">{r.toFixed(r < 10 ? 1 : 0)} km</text></g>)}
        {rows.map(({ w, u }) => { const p = pos(w); const active = sel === u.id; return (
          <g key={u.id} onClick={() => setSel(u.id)} className="cursor-pointer">
            <circle cx={p.x} cy={p.y} r={active ? 15 : 11} fill={w.available ? '#059669' : '#64748b'} stroke="#fff" strokeWidth="2.5" opacity=".95" />
            <text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#fff">{u.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</text>
          </g>); })}
        <circle cx={C} cy={C} r="20" fill="#0ea5e9" opacity=".15" /><circle cx={C} cy={C} r="7" fill="#0ea5e9" stroke="#fff" strokeWidth="2.5" />
      </svg>
      <div className="absolute left-3 top-3 flex flex-col gap-1"><SimTag>Map simulated</SimTag><span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10.5px] text-slate-700 dark:bg-black/40 dark:text-slate-200">Pins show approximate area only</span></div>
      {s && (
        <button onClick={() => push({ name: 'worker', id: s.u.id })} className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl bg-surface p-3 text-left shadow-xl anim-rise">
          <Avatar name={s.u.name} src={s.u.photo} size={44} />
          <div className="min-w-0 flex-1"><div className="flex items-center gap-1 font-bold">{s.u.name}{s.w.verification === 'verified' && <VerifiedBadge />}</div><div className="text-[12.5px] text-muted">★ {s.w.ratingAvg || 'New'} · {s.km} km · {s.w.available ? 'Available' : 'Unavailable'}</div></div>
          <div className="font-bold text-brand-700 dark:text-brand-400">{pkr(s.w.hourlyRate)}<span className="text-[11px] font-normal text-muted">/hr</span></div>
        </button>
      )}
    </div>
  );
}
