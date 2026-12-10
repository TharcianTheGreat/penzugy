// Tárcaválasztó chipekkel. Az archivált tárca csak akkor látszik, ha éppen ki van választva.
import { html } from '../html.js';
import { rendezes, tarcaTipus } from '../logic/torzsadat.js';
import { ChipValaszto } from './urlap.js';

export function TarcaValaszto({ tarcak, ertek, onValtozas, tobbes = false, nincsOpcio = null }) {
  const kivalasztott = new Set(tobbes ? (ertek ?? []) : [ertek]);
  const lathato = rendezes((tarcak ?? []).filter((t) => !t.torolve && (!t.archivalt || kivalasztott.has(t.id))));
  const opciok = lathato.map((t) => ({ kulcs: t.id, nev: t.nev, ikon: tarcaTipus(t.tipus).ikon }));
  if (nincsOpcio && !tobbes) opciok.unshift({ kulcs: null, nev: nincsOpcio });
  if (!opciok.length) return html`<p class="halvany">Még nincs tárca. Előbb hozz létre egyet a Tárcák között.</p>`;
  return html`<${ChipValaszto} opciok=${opciok} ertek=${ertek} onValtozas=${onValtozas} tobbes=${tobbes} cimke="Tárca" />`;
}
