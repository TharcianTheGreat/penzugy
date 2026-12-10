// Törzsadatok: fekvő módban bal oldalt fülek + lista, jobb oldalt az űrlap; álló módban egymás után.
// Útvonalak: #/torzsadat/<fajta>, #/torzsadat/<fajta>/<id>, #/torzsadat/<fajta>/uj[?tipus=…&szulo=…]
import { html } from '../html.js';
import { Fejlec, KetPanel } from '../components/elrendezes.js';
import { KategoriaLista, KategoriaUrlapKeret } from './torzsadat/kategoriak.js';
import { TarcaLista, TarcaUrlapKeret } from './torzsadat/tarcak.js';
import { CsoportLista, CsoportUrlapKeret } from './torzsadat/csoportok.js';
import { BoltLista, BoltUrlapKeret } from './torzsadat/boltok.js';
import { CimkeLista, CimkeUrlapKeret } from './torzsadat/cimkek.js';

const FAJTAK = [
  { kulcs: 'kategoriak', cim: 'Kategóriák', egyes: 'kategória', Lista: KategoriaLista, Urlap: KategoriaUrlapKeret },
  { kulcs: 'tarcak', cim: 'Tárcák', egyes: 'tárca', Lista: TarcaLista, Urlap: TarcaUrlapKeret },
  { kulcs: 'csoportok', cim: 'Tárcacsoportok', egyes: 'tárcacsoport', Lista: CsoportLista, Urlap: CsoportUrlapKeret },
  { kulcs: 'boltok', cim: 'Boltok', egyes: 'bolt', Lista: BoltLista, Urlap: BoltUrlapKeret },
  { kulcs: 'cimkek', cim: 'Címkék', egyes: 'címke', Lista: CimkeLista, Urlap: CimkeUrlapKeret },
];

export function TorzsadatKepernyo({ fajta, id, lekerdezes }) {
  const f = FAJTAK.find((x) => x.kulcs === fajta) ?? FAJTAK[0];
  const uj = id === 'uj';
  const szerkesztettId = uj ? null : id;

  const bal = html`
    <${Fejlec} cim="Törzsadatok" />
    <nav class="fulek" aria-label="Törzsadat-fajták">
      ${FAJTAK.map(
        (x) => html`<a href=${'#/torzsadat/' + x.kulcs} class=${'ful' + (x.kulcs === f.kulcs ? ' aktiv' : '')}
          aria-current=${x.kulcs === f.kulcs ? 'page' : undefined}>${x.cim}</a>`
      )}
    </nav>
    <div class="panel-tartalom">
      <${f.Lista} aktivId=${szerkesztettId} lekerdezes=${lekerdezes} />
    </div>
  `;

  const jobb = id
    ? html`
        <${Fejlec} cim=${uj ? 'Új ' + f.egyes : f.egyes[0].toUpperCase() + f.egyes.slice(1) + ' szerkesztése'}
          vissza=${'#/torzsadat/' + f.kulcs} csakKeskenyen=${true} />
        <div class="panel-tartalom">
          <${f.Urlap} id=${szerkesztettId} lekerdezes=${lekerdezes} />
        </div>
      `
    : html`<div class="ures kozep">Válassz egy elemet a listából, vagy hozz létre újat.</div>`;

  return html`<${KetPanel} bal=${bal} jobb=${jobb} reszletNyitva=${Boolean(id)} />`;
}
