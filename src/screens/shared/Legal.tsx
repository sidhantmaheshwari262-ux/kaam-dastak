import { Sheet } from '../../components/ui';
import { Page } from '../../components/layout';

import { PRIVACY, TERMS, LEGAL_UPDATED } from '../../lib/legal-content';
type Section = [string, string[]];

function Body({ s }: { s: Section[] }) {
  return (
    <div className="space-y-5 text-[14.5px] leading-relaxed">
      <p className="text-[12.5px] text-muted">Last updated {LEGAL_UPDATED}</p>
      {s.map(([h, ps]) => (
        <section key={h}><h3 className="mb-1.5 text-[15.5px] font-bold">{h}</h3>
          {ps.length > 1 ? <ul className="list-disc space-y-1 ps-5 text-muted">{ps.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-muted">{ps[0]}</p>}
        </section>
      ))}
    </div>
  );
}
export function LegalSheet({ page, onClose }: { page: null | 'privacy' | 'terms'; onClose: () => void }) {
  return <Sheet open={!!page} onClose={onClose} title={page === 'terms' ? 'Terms of Service' : 'Privacy Policy'} wide><Body s={page === 'terms' ? TERMS : PRIVACY} /></Sheet>;
}
export function LegalScreen({ page }: { page: 'privacy' | 'terms' }) {
  return <Page title={page === 'terms' ? 'Terms of Service' : 'Privacy Policy'}><div className="p-5 pb-12"><Body s={page === 'terms' ? TERMS : PRIVACY} /></div></Page>;
}
