// A törzsadat-képernyők közös részei: listasor, betöltő, mentés.
import { useState } from 'preact/hooks';
import { html } from '../../html.js';
import { useTipus } from '../../adat.js';
import { mentes, torles } from '../../db.js';
import { Kapcsolo } from '../../components/urlap.js';
import { zarral } from '../../components/mentes-zar.js';
import { uzenet } from '../../components/uzenet.js';

export function ListaSor({ href, aktiv, ikon, szin, cim, alcim, jelzo, behuzott = false, halvany = false }) {
  return html`
    <li>
      <a
        href=${href}
        class=${'lista-sor' + (aktiv ? ' aktiv' : '') + (behuzott ? ' behuzott' : '') + (halvany ? ' archivalt' : '')}
        aria-current=${aktiv ? 'true' : undefined}
      >
        ${ikon !== undefined && html`<span class="sor-ikon" style=${szin ? { background: szin + '22', color: szin } : null}>${ikon}</span>`}
        ${ikon === undefined && szin && html`<span class="szin-potty nagy" style=${{ background: szin }}></span>`}
        <span class="sor-szoveg">
          <strong>${cim}</strong>
          ${alcim && html`<small>${alcim}</small>`}
        </span>
        ${jelzo && html`<span class="sor-jelzo">${jelzo}</span>`}
      </a>
    </li>
  `;
}

/** Lista fejléce: „+ Új” gomb és opcionális archivált-kapcsoló. */
export function ListaFej({ ujHref, ujFelirat = 'Új', archivalt, setArchivalt, children }) {
  return html`
    <div class="lista-fej">
      ${children}
      <span class="kitolto"></span>
      <a href=${ujHref} class="gomb fo kicsi">+ ${ujFelirat}</a>
    </div>
    ${setArchivalt &&
    html`<div class="lista-kapcsolo">
      <${Kapcsolo} cim="Archiváltak mutatása" ertek=${archivalt} onValtozas=${setArchivalt} />
    </div>`}
  `;
}

export function useArchivaltKapcsolo() {
  return useState(false);
}

/**
 * Betölti a típus rekordjait, és megkeresi a szerkesztendőt. A render függvény (rekord|null, lista)
 * paramétereket kap. Új rekordnál az id null.
 */
export function UrlapBetolto({ tipus, id, render }) {
  const lista = useTipus(tipus, { torolttel: true });
  if (lista === null) return html`<div class="ures">Betöltés…</div>`;
  const rekord = id ? lista.find((r) => r.id === id) : null;
  if (id && (!rekord || rekord.torolve)) return html`<div class="ures">Ez a tétel nem található (lehet, hogy törölték).</div>`;
  return render(rekord, lista.filter((r) => !r.torolve));
}

export async function mentesEsVissza(tipus, rekord, vissza) {
  await zarral(async () => {
    try {
      await mentes(tipus, rekord);
      location.hash = vissza;
    } catch (e) {
      uzenet('A mentés nem sikerült: ' + e.message);
    }
  });
}

export async function torlesMegerositessel(tipus, rekord, vissza, kerdes) {
  if (!confirm(kerdes ?? `Biztosan törlöd: „${rekord.nev}”?`)) return;
  await torles(tipus, rekord.id);
  location.hash = vissza;
}
