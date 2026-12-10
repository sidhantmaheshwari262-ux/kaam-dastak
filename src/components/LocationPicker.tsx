import { useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import type { CityId } from '../lib/types';
import { CITIES, cityById } from '../lib/constants';
import { distanceKm } from '../services/api';
import { Button, Sheet, toast, confirmDialog } from './ui';
import { getUI, setUI } from '../lib/store';
import { currentPosition } from '../lib/native';

export function CityLocalityFields({ city, locality, onChange }: { city: CityId; locality: string; onChange: (city: CityId, locality: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="block"><span className="label">City</span>
        <select className="field" value={city} onChange={(e) => { const c = e.target.value as CityId; onChange(c, cityById(c).localities[0].name); }}>
          {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="block"><span className="label">Area / locality</span>
        <select className="field" value={locality} onChange={(e) => onChange(city, e.target.value)}>
          {cityById(city).localities.map((l) => <option key={l.name}>{l.name}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Consent-based GPS: asks first, then snaps to the nearest supported locality. */
export async function requestGpsLocation(): Promise<{ city: CityId; locality: string } | null> {
  if (!getUI().locationConsent) {
    const ok = await confirmDialog({ title: 'Allow location access?', body: 'KaamDastak uses your location only to show nearby workers and approximate distances. It is not shared with workers until you confirm a booking. You can turn this off in Settings.', confirm: 'Allow' });
    if (!ok) return null;
    setUI({ locationConsent: true });
  }
  try {
    const p = await currentPosition();
    let best = { city: CITIES[0].id, locality: CITIES[0].localities[0].name, d: Infinity };
    for (const c of CITIES) for (const l of c.localities) { const d = distanceKm(p, { lat: c.lat + l.dLat, lng: c.lng + l.dLng }); if (d < best.d) best = { city: c.id, locality: l.name, d }; }
    if (best.d > 60) toast(`You seem to be outside our supported cities. Showing ${cityById(best.city).name}.`, 'info', 5000);
    return { city: best.city, locality: best.locality };
  } catch (e) {
    toast((e as Error).message || 'Could not get your location. Please choose your area manually.', 'err');
    return null;
  }
}

export function LocationButton({ compact }: { compact?: boolean }) {
  const ui = getUI();
  const [open, setOpen] = useState(false);
  const [city, setCity] = useState<CityId>(ui.location?.city ?? 'lahore');
  const [loc, setLoc] = useState(ui.location?.locality ?? cityById(city).localities[0].name);
  const [busy, setBusy] = useState(false);
  const cur = ui.location;
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex min-w-0 items-center gap-1.5 rounded-xl px-1 py-1 text-left">
        <MapPin className="h-4 w-4 shrink-0 text-brand-500" />
        <span className="min-w-0">
          {!compact && <span className="block text-[11px] leading-none text-white/60">Service location</span>}
          <span className="block truncate text-[14px] font-semibold">{cur ? `${cur.locality}, ${cityById(cur.city).name}` : 'Choose location'}</span>
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Service location"
        footer={<Button block onClick={() => { setUI({ location: { city, locality: loc, source: 'manual' } }); setOpen(false); }}>Use this location</Button>}>
        <Button variant="secondary" block loading={busy} icon={<LocateFixed className="h-4 w-4" />} onClick={async () => { setBusy(true); const r = await requestGpsLocation(); setBusy(false); if (r) { setCity(r.city); setLoc(r.locality); setUI({ location: { ...r, source: 'gps' } }); setOpen(false); } }}>Use my current location</Button>
        <div className="my-4 text-center text-xs text-muted">or enter it manually</div>
        <CityLocalityFields city={city} locality={loc} onChange={(c, l) => { setCity(c); setLoc(l); }} />
        <p className="mt-3 text-xs text-muted">Workers see only your area until you confirm a booking and allow address sharing.</p>
      </Sheet>
    </>
  );
}
