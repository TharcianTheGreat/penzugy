// Egy tranzakció részletei: bontások, fizetések, fotók, szerkesztés, törlés. Útvonal: #/lista/<id>
import { html } from '../html.js';
import { useKimenoKulcsok, useTipus, useVaroFotok } from '../adat.js';
import * as helyi from '../db.js';
import { forint } from '../logic/penz.js';
import { datumSzoveg } from '../logic/rogzites.js';
import { kategoriaIkon, kategoriaTeljesNev, tarcaTipus } from '../logic/torzsadat.js';
import { Fejlec } from '../components/elrendezes.js';
import { uzenet } from '../components/uzenet.js';

const IDO = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function TetelReszletek({ id }) {
  const tranzakciok = useTipus('tranzakcio', { torolttel: true });
  const kategoriak = useTipus('kategoria', { torolttel: true }) ?? [];
  const cimkek = useTipus('cimke', { torolttel: true }) ?? [];
  const tarcak = useTipus('tarca', { torolttel: true }) ?? [];
  const boltok = useTipus('bolt', { torolttel: true }) ?? [];
  const csatolmanyok = useTipus('csatolmany') ?? [];
  const kimeno = useKimenoKulcsok();
  const varoFotok = useVaroFotok(id);

  if (tranzakciok === null) return html`<div class="ures">Betöltés…</div>`;
  const t = tranzakciok.find((x) => x.id === id);
  if (!t || t.torolve) {
    return html`<${Fejlec} cim="Tétel" vissza="#/lista" /><div class="ures">Ez a tétel nem található (lehet, hogy törölték).</div>`;
  }

  const bevetel = t.tipus === 'bevetel';
  const bolt = boltok.find((b) => b.id === t.bolt_id);
  const sorok = [...t.tetelek].sort((a, b) => a.sorrend - b.sorrend);
  const fizetesek = [...t.fizetesek].sort((a, b) => b.osszeg - a.osszeg);
  const fotok = csatolmanyok.filter((c) => c.tranzakcio_id === t.id);

  async function torles() {
    if (!confirm('Biztosan törlöd ezt a tételt?')) return;
    await helyi.torles('tranzakcio', t.id);
    uzenet('Tétel törölve');
    location.hash = '#/lista';
  }

  return html`
    <${Fejlec} cim=${bevetel ? 'Bevétel' : 'Kiadás'} vissza="#/lista">
      <a href=${'#/rogzites/' + t.id} class="gomb fo">Szerkesztés</a>
    <//>
    <div class="reszletek">
      <section class="kartya reszlet-fej">
        <strong class=${'reszlet-osszeg' + (bevetel ? ' bevetel' : '')}>${bevetel ? '+' : '−'}${forint(t.vegosszeg)}</strong>
        <div>${bolt?.nev ?? (bevetel ? 'Bevétel' : 'Kiadás')}</div>
        <div class="halvany">${datumSzoveg(t.datum)}</div>
        ${t.megjegyzes && html`<p class="reszlet-megjegyzes">${t.megjegyzes}</p>`}
      </section>

      <section class="kartya">
        <h2>Bontás</h2>
        <ul class="adatlista">
          ${sorok.map((s) => {
            const k = kategoriak.find((x) => x.id === s.kategoria_id);
            const nevek = (s.cimkek ?? []).map((c) => cimkek.find((x) => x.id === c && !x.torolve)?.nev).filter(Boolean);
            return html`<li class="adatsor">
              <span class="reszlet-sor">
                <span class="rogz-ikon">${k ? kategoriaIkon(k, kategoriak) : '❓'}</span>
                <span>
                  ${k ? kategoriaTeljesNev(k, kategoriak) : 'Ismeretlen kategória'}
                  ${nevek.length > 0 && html`<span class="sor-cimkek-inline">${nevek.map((n) => html`<span class="mini-cimke">#${n}</span>`)}</span>`}
                </span>
              </span>
              <span class="ertek">${forint(s.osszeg)}</span>
            </li>`;
          })}
        </ul>
      </section>

      <section class="kartya">
        <h2>${bevetel ? 'Hova érkezett' : 'Fizetés'}</h2>
        <ul class="adatlista">
          ${fizetesek.map((f) => {
            const tarca = tarcak.find((x) => x.id === f.tarca_id);
            return html`<li class="adatsor">
              <span class="reszlet-sor"><span class="rogz-ikon">${tarca ? tarcaTipus(tarca.tipus).ikon : '❓'}</span>${tarca?.nev ?? 'Ismeretlen tárca'}</span>
              <span class="ertek">${forint(f.osszeg)}</span>
            </li>`;
          })}
        </ul>
      </section>

      ${(fotok.length > 0 || varoFotok.length > 0) &&
      html`<section class="kartya">
        <h2>Blokkfotó</h2>
        <div class="fotok">
          ${fotok.map((c) => html`<a class="foto nagy" href=${'api/csatolmany.php?id=' + c.id} target="_blank" rel="noopener">
            <img src=${'api/csatolmany.php?id=' + c.id} alt="Blokkfotó" loading="lazy" /></a>`)}
          ${varoFotok.map((f) => html`<span class="foto nagy var"><img src=${f.url} alt="Feltöltésre váró blokkfotó" />
            <small>${f.hiba ? 'hiba: ' + f.hiba : 'feltöltésre vár'}</small></span>`)}
        </div>
      </section>`}

      <section class="kartya reszlet-meta halvany">
        <div>Rögzítve: ${t.letrehozva ? IDO.format(new Date(t.letrehozva)) : '–'}</div>
        <div>Utoljára módosítva: ${IDO.format(new Date(t.modositva))}</div>
        <div>${kimeno.has('tranzakcio:' + t.id) ? 'Feltöltésre vár' : 'A szerveren'}</div>
      </section>

      <button type="button" class="gomb veszely" onClick=${torles}>Tétel törlése</button>
    </div>
  `;
}
