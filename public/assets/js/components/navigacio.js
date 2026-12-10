import { html } from '../html.js';
import { Ikon } from './ikon.js';
import { useOnline } from '../online.js';
import { useSzinkron } from '../adat.js';

const PONTOK = [
  { kulcs: 'attekinto', cim: 'Áttekintő', href: '#/' },
  { kulcs: 'lista', cim: 'Tételek', href: '#/lista' },
  { kulcs: 'torzsadat', cim: 'Törzsadatok', href: '#/torzsadat' },
  { kulcs: 'beallitasok', cim: 'Beállítások', href: '#/beallitasok' },
];

/** Rövid állapotjelzés: offline, feltöltésre váró vagy elutasított változások. */
function allapotCimke(online, sz) {
  const var_ = sz.fuggo + (sz.fotok ?? 0);
  if (sz.hibas > 0) return { szoveg: `${sz.hibas} elutasított változás`, osztaly: 'hiba' };
  if (!online) return { szoveg: var_ > 0 ? `Offline · ${var_} vár` : 'Offline', osztaly: 'figy' };
  if (var_ > 0) return { szoveg: `${var_} feltöltésre vár`, osztaly: 'figy' };
  return null;
}

/** Fekvő tableten keskeny ikonsáv a bal szélen, álló tableten és telefonon alsó menüsor (CSS dönti el). */
export function Navigacio({ aktiv }) {
  const online = useOnline();
  const cimke = allapotCimke(online, useSzinkron());
  return html`
    <nav class="nav" aria-label="Fő menü">
      ${PONTOK.map(
        (p) => html`
          <a
            href=${p.href}
            class=${'nav-pont' + (aktiv === p.kulcs ? ' aktiv' : '')}
            aria-current=${aktiv === p.kulcs ? 'page' : undefined}
          >
            <${Ikon} nev=${p.kulcs} />
            <span>${p.cim}</span>
          </a>
        `
      )}
      ${cimke &&
      html`<a href="#/beallitasok" class=${'nav-allapot ' + cimke.osztaly} role="status">${cimke.szoveg}</a>`}
    </nav>
  `;
}
