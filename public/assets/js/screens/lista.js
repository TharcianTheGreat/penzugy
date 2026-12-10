// Tranzakciólista szűrőkkel. Fekvő módban a szűrőpanel mindig látszik (bal oldalt), álló módban gombbal nyílik.
// Útvonalak: #/lista, #/lista/<id> (részletek a lista helyén; fekvő módban a szűrők mellett).
import { useMemo, useState } from 'preact/hooks';
import { html } from '../html.js';
import { useKimenoKulcsok, useTipus } from '../adat.js';
import { forint, osszegBeolvasas } from '../logic/penz.js';
import { datumISO, datumSzoveg } from '../logic/rogzites.js';
import {
  IDOSZAKOK, TIPUS_SZUROK, aktivSzurokSzama, alapSzuro, idoszakHatarok, naponkent, szures,
} from '../logic/szures.js';
import { kategoriaFa, kategoriaIkon, kategoriaTeljesNev, nevSzerint, rendezes, tarcaTipus } from '../logic/torzsadat.js';
import { Fejlec } from '../components/elrendezes.js';
import { Ikon } from '../components/ikon.js';
import { ChipValaszto } from '../components/urlap.js';
import { TetelReszletek } from './reszletek.js';

// A szűrők megmaradnak, amíg az app fut (részletekbe lépve és vissza).
let mentettSzuro = alapSzuro();
const LAP = 150;

/** Más képernyőről (pl. az Áttekintőből) előre beállított szűrő a listához. */
export function listaSzures(valtozas) {
  mentettSzuro = { ...alapSzuro(), ...valtozas };
}

export function ListaKepernyo({ id }) {
  const [sz, setSzBelso] = useState(mentettSzuro);
  const [panel, setPanel] = useState(false);
  const setSz = (f) =>
    setSzBelso((e) => {
      const uj = typeof f === 'function' ? f(e) : f;
      mentettSzuro = uj;
      return uj;
    });

  const aktivDb = aktivSzurokSzama(sz);
  return html`
    <div class="lista-elrendezes">
      <aside class=${'szuro-panel' + (panel ? ' nyitva' : '')} aria-label="Szűrők">
        <div class="szuro-fej">
          <h2>Szűrők</h2>
          ${aktivDb > 0 && html`<button type="button" class="gomb kicsi" onClick=${() => setSz(alapSzuro())}>Törlés</button>`}
          <button type="button" class="gomb kicsi csak-keskeny" onClick=${() => setPanel(false)}>Kész</button>
        </div>
        <${SzuroPanel} sz=${sz} setSz=${setSz} />
      </aside>
      <section class=${'lista-fo' + (panel ? ' rejtett-keskeny' : '')}>
        ${id
          ? html`<${TetelReszletek} id=${id} />`
          : html`<${Talalatlista} sz=${sz} aktivDb=${aktivDb} onSzurok=${() => setPanel(true)} />`}
      </section>
    </div>
  `;
}

// Találatok ----------------------------------------------------------------------------

function Talalatlista({ sz, aktivDb, onSzurok }) {
  const tranzakciok = useTipus('tranzakcio');
  const atvezetesek = useTipus('atvezetes');
  const kategoriak = useTipus('kategoria', { torolttel: true });
  const cimkek = useTipus('cimke', { torolttel: true });
  const tarcak = useTipus('tarca', { torolttel: true });
  const boltok = useTipus('bolt', { torolttel: true });
  const kimeno = useKimenoKulcsok();
  const [limit, setLimit] = useState(LAP);
  const ma = datumISO(new Date());

  const kesz = [tranzakciok, atvezetesek, kategoriak, cimkek, tarcak, boltok].every((x) => x !== null);
  const eredmeny = useMemo(
    () => (kesz ? szures({ tranzakciok, atvezetesek, kategoriak, cimkek, tarcak, boltok }, sz, ma) : null),
    [kesz, tranzakciok, atvezetesek, kategoriak, cimkek, tarcak, boltok, sz, ma]
  );

  const fej = html`
    <${Fejlec} cim="Tételek">
      <button type="button" class="gomb csak-keskeny" onClick=${onSzurok}>
        Szűrők${aktivDb ? html` <span class="jelveny">${aktivDb}</span>` : ''}
      </button>
      <a href="#/atvezetes" class="gomb" title="Új átvezetés"><${Ikon} nev="atvezetes" /> Átvezetés</a>
    <//>
  `;
  if (!eredmeny) return html`${fej}<div class="ures">Betöltés…</div>`;

  const { talalatok, osszesites: o } = eredmeny;
  const { tol, ig } = idoszakHatarok(sz, ma);
  const reszleges = sz.kategoriak.length || sz.cimkek.length || sz.tarcak.length;
  const napok = naponkent(talalatok.slice(0, limit));

  return html`
    ${fej}
    <section class="kartya osszesito" aria-label="Összesítés">
      <div class="osszesito-idoszak">
        ${(tol || ig ? `${tol ? datumSzoveg(tol) : '…'} – ${ig ? datumSzoveg(ig) : '…'}` : 'Teljes időszak') + ` · ${o.db + o.atvezetesDb} tétel`}
      </div>
      <div class="osszesito-szamok">
        <div><small>Kiadás</small><strong class="kiadas">−${forint(o.kiadas)}</strong></div>
        <div><small>Bevétel</small><strong class="bevetel">+${forint(o.bevetel)}</strong></div>
        <div><small>Egyenleg</small><strong>${o.egyenleg >= 0 ? '+' : '−'}${forint(Math.abs(o.egyenleg))}</strong></div>
        ${sz.tarcak.length > 0 && o.atvezetesNetto !== 0 &&
        html`<div><small>Átvezetések</small><strong>${o.atvezetesNetto > 0 ? '+' : '−'}${forint(Math.abs(o.atvezetesNetto))}</strong></div>`}
      </div>
      ${reszleges
        ? html`<p class="halvany osszesito-megjegyzes">
            ${sz.kategoriak.length || sz.cimkek.length
              ? 'Kategória- vagy címkeszűrésnél a blokkokból csak az egyező bontássorok számítanak.'
              : 'Tárcaszűrésnél csak az adott tárcából fizetett rész számít.'}
          </p>`
        : null}
    </section>

    ${!talalatok.length && html`<div class="ures">Nincs a szűrőknek megfelelő tétel.</div>`}
    ${napok.map(
      (nap) => html`
        <section class="nap">
          <h3 class="nap-fej">
            <span>${datumSzoveg(nap.datum)}</span>
            ${nap.napiOsszeg !== 0 && html`<span class="halvany">${nap.napiOsszeg > 0 ? '+' : '−'}${forint(Math.abs(nap.napiOsszeg))}</span>`}
          </h3>
          <ul class="lista">
            ${nap.talalatok.map((t) =>
              t.fajta === 'atvezetes'
                ? html`<${AtvezetesSor} t=${t} tarcak=${tarcak} varakozik=${kimeno.has('atvezetes:' + t.rekord.id)} />`
                : html`<${TranzakcioSor} t=${t} kategoriak=${kategoriak} boltok=${boltok} cimkek=${cimkek}
                    varakozik=${kimeno.has('tranzakcio:' + t.rekord.id)} />`
            )}
          </ul>
        </section>
      `
    )}
    ${talalatok.length > limit &&
    html`<button type="button" class="gomb teljes" onClick=${() => setLimit(limit + LAP)}>
      Továbbiak (még ${talalatok.length - limit})
    </button>`}
  `;
}

function TranzakcioSor({ t, kategoriak, boltok, cimkek, varakozik }) {
  const r = t.rekord;
  const sorok = [...t.tetelek].sort((a, b) => (a.sorrend ?? 0) - (b.sorrend ?? 0));
  const elsoKat = kategoriak.find((k) => k.id === sorok[0]?.kategoria_id);
  const bolt = boltok.find((b) => b.id === r.bolt_id);
  const katNevek = [...new Set(sorok.map((s) => kategoriak.find((k) => k.id === s.kategoria_id)).filter(Boolean).map((k) => kategoriaTeljesNev(k, kategoriak)))];
  const cimkeNevek = [...new Set(sorok.flatMap((s) => s.cimkek ?? []))].map((c) => cimkek.find((x) => x.id === c)?.nev).filter(Boolean);
  const bevetel = r.tipus === 'bevetel';
  return html`
    <li>
      <a href=${'#/lista/' + r.id} class="lista-sor tetel-sor">
        <span class="sor-ikon">${elsoKat ? kategoriaIkon(elsoKat, kategoriak) : '🧾'}</span>
        <span class="sor-szoveg">
          <strong>${bolt?.nev ?? katNevek[0] ?? (bevetel ? 'Bevétel' : 'Kiadás')}</strong>
          <small>
            ${katNevek.join(', ')}${cimkeNevek.length ? ' · ' + cimkeNevek.map((n) => '#' + n).join(' ') : ''}${varakozik ? ' · feltöltésre vár' : ''}
          </small>
        </span>
        <span class="sor-osszegek">
          <span class=${'tetel-sor-osszeg' + (bevetel ? ' bevetel' : '')}>${bevetel ? '+' : '−'}${forint(t.osszeg)}</span>
          ${t.osszeg !== t.teljes && html`<small class="halvany">/ ${forint(t.teljes)}</small>`}
        </span>
      </a>
    </li>
  `;
}

function AtvezetesSor({ t, tarcak, varakozik }) {
  const a = t.rekord;
  const nev = (id) => tarcak.find((x) => x.id === id)?.nev ?? '?';
  return html`
    <li>
      <a href=${'#/atvezetes/' + a.id} class="lista-sor tetel-sor">
        <span class="sor-ikon">🔁</span>
        <span class="sor-szoveg">
          <strong>Átvezetés</strong>
          <small>${nev(a.honnan_tarca_id)} → ${nev(a.hova_tarca_id)}${a.megjegyzes ? ' · ' + a.megjegyzes : ''}${varakozik ? ' · feltöltésre vár' : ''}</small>
        </span>
        <span class="sor-osszegek">
          <span class="tetel-sor-osszeg semleges">${t.elojel > 0 ? '+' : t.elojel < 0 ? '−' : ''}${forint(a.osszeg)}</span>
        </span>
      </a>
    </li>
  `;
}

// Szűrőpanel -----------------------------------------------------------------------------

function Szakasz({ cim, db, nyitva = false, children }) {
  return html`
    <details class="szuro-szakasz" open=${nyitva || db > 0}>
      <summary>${cim}${db > 0 && html`<span class="jelveny">${db}</span>`}</summary>
      <div class="szuro-tartalom">${children}</div>
    </details>
  `;
}

function SzuroPanel({ sz, setSz }) {
  const kategoriak = useTipus('kategoria') ?? [];
  const cimkek = useTipus('cimke') ?? [];
  const tarcak = useTipus('tarca') ?? [];
  const boltok = useTipus('bolt') ?? [];
  const csoportok = useTipus('tarca_csoport') ?? [];
  const mezo = (nev) => (ertek) => setSz((e) => ({ ...e, [nev]: typeof ertek === 'function' ? ertek(e[nev]) : ertek }));

  const katTipus = sz.tipus === 'bevetel' ? 'bevetel' : sz.tipus === 'kiadas' ? 'kiadas' : null;
  const fa = katTipus ? kategoriaFa(kategoriak, { tipus: katTipus }) : [...kategoriaFa(kategoriak, { tipus: 'kiadas' }), ...kategoriaFa(kategoriak, { tipus: 'bevetel' })];
  const valasztottFok = fa.filter((f) => sz.kategoriak.includes(f.id) && f.alok.length);
  const tarcaSzuro = new Set(sz.tarcak);
  const osszegMezo = (nev, cimke) => html`
    <label class="osszeg-hatar">
      <span class="halvany">${cimke}</span>
      <input type="text" inputmode="numeric" placeholder="–"
        value=${sz[nev] ?? ''}
        onChange=${(e) => mezo(nev)(osszegBeolvasas(e.currentTarget.value))} />
    </label>
  `;

  return html`
    <div class="szurok">
      <${Szakasz} cim="Időszak" nyitva=${true}>
        <${ChipValaszto} opciok=${IDOSZAKOK} ertek=${sz.idoszak} onValtozas=${mezo('idoszak')} cimke="Időszak" />
        ${sz.idoszak === 'egyedi' &&
        html`<div class="egyedi-idoszak">
          <label><span class="halvany">Ettől</span><input type="date" value=${sz.tol ?? ''} onChange=${(e) => mezo('tol')(e.currentTarget.value || null)} /></label>
          <label><span class="halvany">Eddig</span><input type="date" value=${sz.ig ?? ''} onChange=${(e) => mezo('ig')(e.currentTarget.value || null)} /></label>
        </div>`}
      <//>
      <${Szakasz} cim="Típus" nyitva=${true}>
        <${ChipValaszto} opciok=${TIPUS_SZUROK} ertek=${sz.tipus} onValtozas=${mezo('tipus')} cimke="Típus" />
      <//>
      <${Szakasz} cim="Keresés" nyitva=${true}>
        <input class="kereso" type="search" placeholder="Bolt, kategória, címke, megjegyzés…" value=${sz.szoveg}
          onInput=${(e) => mezo('szoveg')(e.currentTarget.value)} />
      <//>
      <${Szakasz} cim="Címkék" db=${sz.cimkek.length}>
        ${cimkek.length
          ? html`<${ChipValaszto} tobbes=${true} cimke="Címkék" ertek=${sz.cimkek} onValtozas=${mezo('cimkek')}
              opciok=${nevSzerint(cimkek).map((c) => ({ kulcs: c.id, nev: '#' + c.nev, szin: c.szin }))} />`
          : html`<p class="halvany">Nincs címke.</p>`}
      <//>
      <${Szakasz} cim="Kategóriák" db=${sz.kategoriak.length}>
        <${ChipValaszto} tobbes=${true} cimke="Kategóriák" ertek=${sz.kategoriak} onValtozas=${mezo('kategoriak')}
          opciok=${fa.map((f) => ({ kulcs: f.id, nev: f.nev, ikon: f.ikon ?? '🏷️' }))} />
        ${valasztottFok.map(
          (fo) => html`<div class="alszuro">
            <small class="halvany">${fo.nev}: szűkítés alkategóriára</small>
            <${ChipValaszto} tobbes=${true} cimke=${fo.nev + ' alkategóriái'} ertek=${sz.kategoriak} onValtozas=${mezo('kategoriak')}
              opciok=${fo.alok.map((a) => ({ kulcs: a.id, nev: a.nev }))} />
          </div>`
        )}
      <//>
      <${Szakasz} cim="Tárcák" db=${sz.tarcak.length}>
        ${csoportok.length > 0 &&
        html`<div class="chipek csoport-chipek">
          ${nevSzerint(csoportok).map((c) => {
            const aktiv = c.tagok?.length && c.tagok.length === tarcaSzuro.size && c.tagok.every((t) => tarcaSzuro.has(t));
            return html`<button type="button" class=${'chip' + (aktiv ? ' aktiv' : '')}
              onClick=${() => mezo('tarcak')(aktiv ? [] : [...(c.tagok ?? [])])}>🗂️ ${c.nev}</button>`;
          })}
        </div>`}
        <${ChipValaszto} tobbes=${true} cimke="Tárcák" ertek=${sz.tarcak} onValtozas=${mezo('tarcak')}
          opciok=${rendezes(tarcak).map((t) => ({ kulcs: t.id, nev: t.nev, ikon: tarcaTipus(t.tipus).ikon }))} />
      <//>
      <${Szakasz} cim="Boltok" db=${sz.boltok.length}>
        ${boltok.length
          ? html`<${ChipValaszto} tobbes=${true} cimke="Boltok" ertek=${sz.boltok} onValtozas=${mezo('boltok')}
              opciok=${nevSzerint(boltok).map((b) => ({ kulcs: b.id, nev: b.nev }))} />`
          : html`<p class="halvany">Nincs bolt.</p>`}
      <//>
      <${Szakasz} cim="Összeg" db=${sz.osszegTol !== null || sz.osszegIg !== null ? 1 : 0}>
        <div class="egyedi-idoszak">${osszegMezo('osszegTol', 'Legalább (Ft)')}${osszegMezo('osszegIg', 'Legfeljebb (Ft)')}</div>
      <//>
    </div>
  `;
}
