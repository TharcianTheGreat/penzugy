// Áttekintő: tárcaegyenlegek a választott tárcacsoportra, havi költés kategóriánként (kördiagram és sávok),
// utolsó tételek.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { useKimenoKulcsok, useMa, useTipus } from '../adat.js';
import { helyiIr, helyiOlvas } from '../helyi.js';
import { forint } from '../logic/penz.js';
import { datumSzoveg } from '../logic/rogzites.js';
import {
  csoportTarcai, haviKategoriank, honapEltolas, honapHatarai, honapSzoveg, tarcaEgyenlegek,
} from '../logic/egyenleg.js';
import { cikkSzinek, korcikkek } from '../logic/kordiagram.js';
import { kategoriaIkon, kategoriaTeljesNev, nevSzerint, rendezes, tarcaTipus } from '../logic/torzsadat.js';
import { Fejlec } from '../components/elrendezes.js';
import { ChipValaszto } from '../components/urlap.js';
import { listaSzures } from './lista.js';

const elojeles = (o) => (o < 0 ? '−' : '') + forint(Math.abs(o));

function listara(szuro) {
  listaSzures(szuro);
  location.hash = '#/lista';
}

// Tárcaegyenlegek ------------------------------------------------------------------------

function TarcaEgyenlegek({ tarcak, egyenlegek }) {
  const lathato = rendezes(tarcak).filter((t) => !t.archivalt || egyenlegek.get(t.id)?.egyenleg);
  if (!lathato.length) {
    return html`<p class="halvany">Még nincs tárca. <a href="#/torzsadat/tarcak/uj">Tárca létrehozása</a></p>`;
  }
  const osszesen = lathato.reduce((s, t) => s + (egyenlegek.get(t.id)?.egyenleg ?? 0), 0);
  const jovobeli = lathato.reduce((s, t) => s + (egyenlegek.get(t.id)?.jovobeli ?? 0), 0);
  return html`
    <ul class="egyenleg-lista">
      ${lathato.map((t) => {
        const e = egyenlegek.get(t.id) ?? { egyenleg: 0, jovobeli: 0 };
        return html`<li>
          <button type="button" class="egyenleg-sor" onClick=${() => listara({ idoszak: 'mind', tarcak: [t.id] })}>
            <span class="sor-ikon">${tarcaTipus(t.tipus).ikon}</span>
            <span class="sor-szoveg">
              <strong>${t.nev}</strong>
              <small>${tarcaTipus(t.tipus).nev}${t.archivalt ? ' · archivált' : ''}${e.jovobeli ? ` · jövőbeli: ${elojeles(e.jovobeli)}` : ''}</small>
            </span>
            <span class=${'egyenleg-ertek' + (e.egyenleg < 0 ? ' negativ' : '')}>${elojeles(e.egyenleg)}</span>
          </button>
        </li>`;
      })}
    </ul>
    <div class="egyenleg-osszesen">
      <span>Összesen</span>
      <strong class=${osszesen < 0 ? 'negativ' : ''}>${elojeles(osszesen)}</strong>
    </div>
    ${jovobeli !== 0 && html`<p class="halvany kis-megjegyzes">A mai napnál későbbi dátumú tételek (${elojeles(jovobeli)}) még nincsenek benne.</p>`}
  `;
}

// Havi költés --------------------------------------------------------------------------------

const szazalek = (resz, egesz) => Math.round((resz / egesz) * 100);

/** Gyűrű alakú kördiagram; egy cikkre koppintva kijelöli (és lent kinyitja) a kategóriát. */
export function KorDiagram({ kategoriak, osszesen, szinek, kijelolt, onValaszt }) {
  const k = kategoriak.find((x) => x.id === kijelolt);
  return html`
    <div class="kordiagram">
      <svg viewBox="0 0 100 100" role="img" aria-label="Kördiagram a kategóriák arányáról">
        ${korcikkek(kategoriak).map((c) => {
          const kat = kategoriak.find((x) => x.id === c.id);
          return html`<path d=${c.d} fill=${szinek.get(c.id)} fill-rule="evenodd"
            class=${'cikk' + (kijelolt && kijelolt !== c.id ? ' halvanyitott' : '')}
            onClick=${() => onValaszt(kijelolt === c.id ? null : c.id)}>
            <title>${kat.nev}: ${forint(kat.osszeg)} (${szazalek(kat.osszeg, osszesen)}%)</title>
          </path>`;
        })}
      </svg>
      <div class="kordiagram-kozep" aria-live="polite">
        ${k
          ? html`<span class="kozep-ikon">${k.ikon}</span><strong>${szazalek(k.osszeg, osszesen)}%</strong><small>${k.nev}</small>`
          : html`<small>összesen</small><strong>${forint(osszesen)}</strong>`}
      </div>
    </div>
  `;
}

function HaviKoltes({ tranzakciok, kategoriak, tarcaHalmaz, csoportNev }) {
  const maHonap = useMa().slice(0, 7);
  const [honap, setHonap] = useState(maHonap);
  // Hónapváltáskor (éjfél után nyitva hagyott appban) az aktuális hónapot mutató nézet továbblép;
  // ha a felhasználó egy másik hónapot nézett, az marad.
  const elozoMaHonap = useRef(maHonap);
  useEffect(() => {
    if (elozoMaHonap.current === maHonap) return;
    setHonap((h) => (h === elozoMaHonap.current ? maHonap : h));
    elozoMaHonap.current = maHonap;
  }, [maHonap]);
  const [tipus, setTipus] = useState('kiadas');
  const [nyitott, setNyitott] = useState(null);

  const adat = haviKategoriank({ tranzakciok, kategoriak }, honap, { tipus, tarcaHalmaz });
  const elozo = haviKategoriank({ tranzakciok, kategoriak }, honapEltolas(honap, -1), { tipus, tarcaHalmaz }).osszesen;
  const kulonbseg = adat.osszesen - elozo;
  const max = adat.kategoriak[0]?.osszeg ?? 0;
  const szinek = cikkSzinek(adat.kategoriak);
  const { tol, ig } = honapHatarai(honap);

  return html`
    <div class="honap-lepteto">
      <button type="button" class="ikon-gomb" aria-label="Előző hónap" onClick=${() => setHonap(honapEltolas(honap, -1))}>‹</button>
      <strong>${honapSzoveg(honap)}</strong>
      <button type="button" class="ikon-gomb" aria-label="Következő hónap" disabled=${honap >= maHonap}
        onClick=${() => setHonap(honapEltolas(honap, 1))}>›</button>
    </div>
    <${ChipValaszto} cimke="Típus" ertek=${tipus} onValtozas=${(v) => { setTipus(v); setNyitott(null); }}
      opciok=${[{ kulcs: 'kiadas', nev: 'Kiadás' }, { kulcs: 'bevetel', nev: 'Bevétel' }]} />
    <div class="havi-osszeg">
      <strong>${forint(adat.osszesen)}</strong>
      <small class="halvany">
        előző hónap: ${forint(elozo)}${elozo || adat.osszesen ? ` (${kulonbseg > 0 ? '+' : kulonbseg < 0 ? '−' : '±'}${forint(Math.abs(kulonbseg))})` : ''}
      </small>
      ${csoportNev && html`<small class="halvany">Csak a(z) „${csoportNev}” tárcáiból fizetett rész, arányosan.</small>`}
    </div>
    ${!adat.kategoriak.length && html`<p class="halvany">Ebben a hónapban nincs ${tipus === 'kiadas' ? 'kiadás' : 'bevétel'}.</p>`}
    ${adat.kategoriak.length > 0 &&
    html`<${KorDiagram} kategoriak=${adat.kategoriak} osszesen=${adat.osszesen} szinek=${szinek}
      kijelolt=${nyitott} onValaszt=${setNyitott} />`}
    <ul class="kategoria-savok">
      ${adat.kategoriak.map((k) => html`
        <li>
          <button type="button" class="kategoria-sav" aria-expanded=${nyitott === k.id ? 'true' : 'false'}
            onClick=${() => setNyitott(nyitott === k.id ? null : k.id)}>
            <span class="sav-fej">
              <span class="sav-ikon">${k.ikon}</span>
              <span class="sav-nev">${k.nev}</span>
              <span class="sav-osszeg">${forint(k.osszeg)}</span>
              <span class="sav-szazalek halvany">${szazalek(k.osszeg, adat.osszesen)}%</span>
            </span>
            <span class="sav-hatter"><span class="sav" style=${{ width: `${(k.osszeg / max) * 100}%`, background: szinek.get(k.id) }}></span></span>
          </button>
          ${nyitott === k.id && html`
            <div class="sav-reszletek">
              ${k.alok.length > 1 && html`<ul>${k.alok.map((a) => html`<li><span>${a.nev}</span><span>${forint(a.osszeg)}</span></li>`)}</ul>`}
              ${k.id !== 'ismeretlen' && html`<button type="button" class="gomb kicsi"
                onClick=${() => listara({
                  idoszak: 'egyedi', tol, ig, tipus, kategoriak: [k.id],
                  // Csoportnézetben a lista is csak a csoport tárcáiból fizetett részt mutassa, mint a kártya.
                  ...(tarcaHalmaz ? { tarcak: [...tarcaHalmaz], aranyos: true } : {}),
                })}>Tételek megnyitása</button>`}
            </div>
          `}
        </li>
      `)}
    </ul>
  `;
}

// Utolsó tételek -------------------------------------------------------------------------------

function UtolsoTetelek({ tranzakciok, kategoriak, boltok }) {
  const kimeno = useKimenoKulcsok();
  const utolsok = [...tranzakciok]
    .sort((a, b) => b.datum.localeCompare(a.datum) || (b.letrehozva ?? '').localeCompare(a.letrehozva ?? ''))
    .slice(0, 10);
  if (!utolsok.length) {
    return html`<p class="halvany">Még nincs rögzített tétel. Az „Új kiadás” gombbal kezdheted.</p>`;
  }
  return html`
    <ul class="lista">
      ${utolsok.map((t) => {
        const tetelek = [...t.tetelek].sort((a, b) => a.sorrend - b.sorrend);
        const elsoKat = kategoriak.find((k) => k.id === tetelek[0]?.kategoria_id);
        const bolt = boltok.find((b) => b.id === t.bolt_id);
        const katNevek = tetelek
          .map((s) => kategoriak.find((k) => k.id === s.kategoria_id))
          .filter(Boolean)
          .map((k) => kategoriaTeljesNev(k, kategoriak));
        const bevetel = t.tipus === 'bevetel';
        return html`
          <li>
            <a href=${'#/lista/' + t.id} class="lista-sor">
              <span class="sor-ikon">${elsoKat ? kategoriaIkon(elsoKat, kategoriak) : '🧾'}</span>
              <span class="sor-szoveg">
                <strong>${bolt?.nev ?? katNevek[0] ?? (bevetel ? 'Bevétel' : 'Kiadás')}</strong>
                <small>
                  ${datumSzoveg(t.datum)}${tetelek.length > 1 ? ` · ${tetelek.length} bontás: ${katNevek.join(', ')}` : bolt ? ` · ${katNevek[0] ?? ''}` : ''}
                  ${kimeno.has('tranzakcio:' + t.id) ? ' · feltöltésre vár' : ''}
                </small>
              </span>
              <span class=${'tetel-sor-osszeg' + (bevetel ? ' bevetel' : '')}>${bevetel ? '+' : '−'}${forint(t.vegosszeg)}</span>
            </a>
          </li>
        `;
      })}
    </ul>
  `;
}

// Képernyő ---------------------------------------------------------------------------------------

export function AttekintoKepernyo() {
  const ma = useMa();
  const tranzakciok = useTipus('tranzakcio');
  const atvezetesek = useTipus('atvezetes');
  const tarcak = useTipus('tarca');
  const csoportok = useTipus('tarca_csoport');
  const kategoriak = useTipus('kategoria', { torolttel: true });
  const boltok = useTipus('bolt', { torolttel: true });
  const [csoportId, setCsoportId] = useState(() => helyiOlvas('attekinto.csoport', null));

  const fej = html`
    <${Fejlec} cim="Áttekintő">
      <a href="#/rogzites?tipus=bevetel" class="gomb">+ Bevétel</a>
    <//>
  `;
  if ([tranzakciok, atvezetesek, tarcak, csoportok, kategoriak, boltok].some((x) => x === null)) {
    return html`<div class="kepernyo">${fej}<div class="ures">Betöltés…</div></div>`;
  }

  const csoport = csoportok.find((c) => c.id === csoportId) ?? null;
  const csoportTarcak = csoportTarcai(csoport, tarcak);
  const egyenlegek = tarcaEgyenlegek({ tarcak, tranzakciok, atvezetesek }, ma);
  const valaszt = (id) => {
    setCsoportId(id);
    helyiIr('attekinto.csoport', id);
  };

  return html`
    <div class="kepernyo">
      ${fej}
      ${csoportok.length > 0 &&
      html`<div class="csoport-valaszto">
        <${ChipValaszto} cimke="Tárcacsoport" ertek=${csoport?.id ?? null} onValtozas=${valaszt}
          opciok=${[{ kulcs: null, nev: 'Minden tárca' }, ...nevSzerint(csoportok).map((c) => ({ kulcs: c.id, nev: c.nev, ikon: '🗂️' }))]} />
      </div>`}
      <div class="racs">
        <section class="kartya">
          <h2>Tárcaegyenlegek${csoport ? ` – ${csoport.nev}` : ''}</h2>
          <${TarcaEgyenlegek} tarcak=${csoportTarcak} egyenlegek=${egyenlegek} />
        </section>
        <section class="kartya">
          <h2>Havi költés kategóriánként</h2>
          <${HaviKoltes}
            tranzakciok=${tranzakciok}
            kategoriak=${kategoriak}
            tarcaHalmaz=${csoport ? new Set(csoportTarcak.map((t) => t.id)) : null}
            csoportNev=${csoport?.nev}
          />
        </section>
        <section class="kartya szeles">
          <h2>Utolsó tételek</h2>
          <${UtolsoTetelek} tranzakciok=${tranzakciok} kategoriak=${kategoriak} boltok=${boltok} />
        </section>
      </div>
    </div>
  `;
}
