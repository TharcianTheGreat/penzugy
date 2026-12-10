import { html } from '../html.js';

// Egyszerű vonalas ikonok (24×24, currentColor). Csak beépített, állandó jelölés kerül bele.
const IKONOK = {
  attekinto: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  lista: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  torzsadat: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  beallitasok: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  plusz: '<path d="M12 5v14M5 12h14"/>',
  vissza: '<path d="M15 18l-6-6 6-6"/>',
  jobbra: '<path d="M9 6l6 6-6 6"/>',
  atvezetes: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
};

export function Ikon({ nev, meret = 24 }) {
  return html`<svg
    class="ikon"
    width=${meret}
    height=${meret}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    dangerouslySetInnerHTML=${{ __html: IKONOK[nev] ?? '' }}
  />`;
}
