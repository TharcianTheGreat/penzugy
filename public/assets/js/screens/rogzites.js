// Bontásos rögzítés. Útvonalak: #/rogzites (új kiadás), #/rogzites?tipus=bevetel, #/rogzites/<id> (szerkesztés).
//
// A bontássorok összegei egymástól függetlenek; ha a végösszeg nincs beírva, az a bontások összege, ha be van
// írva és eltér, azt jelezzük. A fizetési sorok közül az első a „maradék” (végösszeg − a többi sor).
// A számbillentyűzet mindig az aktív összegmezőbe ír (logika: logic/rogzites.js).
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { useTipus, useVaroFotok } from '../adat.js';
import * as helyi from '../db.js';
import { forint } from '../logic/penz.js';
import {
  alapTarca, allapotRekordbol, billentyu, datumISO, ellenorzes, szamitas, tranzakcioRekord, ujSor,
} from '../logic/rogzites.js';
import { kategoriaIkon, kategoriaTeljesNev, nevSzerint, tarcaTipus } from '../logic/torzsadat.js';
import { Fejlec } from '../components/elrendezes.js';
import { ChipValaszto } from '../components/urlap.js';
import { KategoriaRacs } from '../components/kategoria-racs.js';
import { TarcaValaszto } from '../components/tarca-valaszto.js';
import { SzamBillentyuzet } from '../components/szambillentyuzet.js';
import { BoltValaszto } from '../components/bolt-valaszto.js';
import { DatumValaszto } from '../components/datum-valaszto.js';
import { uzenet } from '../components/uzenet.js';
import { FotoKep } from '../components/foto-kep.js';
import { fotoElokeszites } from '../foto.js';

export function RogzitesKepernyo({ id, lekerdezes }) {
  const kategoriak = useTipus('kategoria', { torolttel: true });
  const tarcak = useTipus('tarca', { torolttel: true });
  const boltok = useTipus('bolt', { torolttel: true });
  const cimkek = useTipus('cimke');
  const tranzakciok = useTipus('tranzakcio', { torolttel: true });

  if ([kategoriak, tarcak, boltok, cimkek, tranzakciok].some((x) => x === null)) {
    return html`<div class="kozep halvany">Betöltés…</div>`;
  }
  const meglevo = id ? tranzakciok.find((t) => t.id === id) : null;
  if (id && (!meglevo || meglevo.torolve)) {
    return html`<div class="kepernyo"><${Fejlec} cim="Tétel" vissza="#/" /><div class="ures">Ez a tétel nem található.</div></div>`;
  }
  const tipus = meglevo?.tipus ?? (lekerdezes.get('tipus') === 'bevetel' ? 'bevetel' : 'kiadas');
  return html`<${RogzitoUrlap}
    key=${id ?? 'uj-' + tipus}
    meglevo=${meglevo}
    kezdoTipus=${tipus}
    adatok=${{ kategoriak, tarcak, boltok, cimkek, tranzakciok }}
  />`;
}

function kezdoAllapot(tipus, { tranzakciok, tarcak }) {
  return {
    id: crypto.randomUUID(),
    tipus,
    datum: datumISO(new Date()),
    bolt_id: null,
    vegosszeg: null,
    megjegyzes: '',
    letrehozva: null,
    tetelek: [ujSor({ kategoria_id: null, cimkek: [], alapbol: true })],
    fizetesek: [ujSor({ tarca_id: alapTarca(tranzakciok, tarcak), alapbol: true })],
  };
}

function RogzitoUrlap({ meglevo, kezdoTipus, adatok }) {
  const { kategoriak, tarcak, boltok, cimkek, tranzakciok } = adatok;
  const [a, setA] = useState(() =>
    meglevo ? allapotRekordbol(meglevo, new Set(cimkek.map((c) => c.id))) : kezdoAllapot(kezdoTipus, adatok)
  );
  const [aktiv, setAktiv] = useState(meglevo ? null : { mezo: 'vegosszeg' });
  const [nyitottKat, setNyitottKat] = useState(null);
  const [nyitottCimke, setNyitottCimke] = useState(null);
  const [nyitottTarca, setNyitottTarca] = useState(null);
  const [ujFotok, setUjFotok] = useState([]);
  const ujFotokRef = useRef([]); // a mentés és a bezárás mindig a legfrissebb listát látja
  const feldolgozasRef = useRef(new Set()); // a még előkészítés alatt álló fotók
  const [feldolgozas, setFeldolgozas] = useState(0);
  const [mentes, setMentes] = useState(false);

  // Elhagyásvédelem: ha a félig kitöltött űrlapról a menüvel lépnél el, előbb megkérdezi.
  // (A Mégse gomb szándékos elvetés, arra nem kérdez.)
  const kezdoA = useRef(a);
  const valtozott = a !== kezdoA.current || ujFotok.length > 0;
  const valtozottRef = useRef(false);
  valtozottRef.current = valtozott && !mentes;
  useEffect(() => {
    const kattintas = (e) => {
      const link = e.target.closest?.('.nav a[href]');
      if (!link || !valtozottRef.current) return;
      if (!confirm('A félig kitöltött tétel nincs mentve, és elvész. Elhagyod az oldalt?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('click', kattintas, true);
    return () => document.removeEventListener('click', kattintas, true);
  }, []);

  const kiadas = a.tipus === 'kiadas';
  const sz = szamitas(a);
  const { tetelek, fizetesek } = sz;
  const ell = ellenorzes({ tipus: a.tipus, ...sz });
  const vissza = meglevo ? '#/lista/' + meglevo.id : '#/';

  // Állapotmódosítók -------------------------------------------------------------------

  const modosit = (f) => setA((elozo) => f(elozo));
  const sorModosit = (lista, sorId, valtozas) =>
    modosit((e) => ({ ...e, [lista]: e[lista].map((s) => (s.id === sorId ? { ...s, ...valtozas } : s)) }));

  function aktivErtek(e) {
    if (!aktiv) return null;
    if (aktiv.mezo === 'vegosszeg') return e.vegosszeg;
    return e[aktiv.mezo === 'tetel' ? 'tetelek' : 'fizetesek'].find((s) => s.id === aktiv.id)?.osszeg ?? null;
  }

  function gomb(g) {
    if (!aktiv) return;
    modosit((e) => {
      const uj = billentyu(aktivErtek(e), g);
      if (aktiv.mezo === 'vegosszeg') return { ...e, vegosszeg: uj };
      const lista = aktiv.mezo === 'tetel' ? 'tetelek' : 'fizetesek';
      return { ...e, [lista]: e[lista].map((s) => (s.id === aktiv.id ? { ...s, osszeg: uj } : s)) };
    });
  }

  // Fizikai billentyűzet (gépen): számok és törlés, ha nem szövegmezőben gépelünk.
  useEffect(() => {
    const fogad = (e) => {
      if (e.target.closest?.('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) gomb(e.key);
      else if (e.key === 'Backspace') gomb('vissza');
      else if (e.key === 'Escape') setAktiv(null);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', fogad);
    return () => removeEventListener('keydown', fogad);
  });

  function boltValasztas(bolt) {
    modosit((e) => {
      const kov = { ...e, bolt_id: bolt?.id ?? null };
      // Archivált (vagy archivált főkategória alatti) kategóriát és archivált tárcát nem tölt ki magától.
      const hasznalhato = (k) => k && !k.torolve && !k.archivalt;
      const kat = kategoriak.find((k) => k.id === bolt?.alap_kategoria_id && hasznalhato(k) && k.tipus === e.tipus
        && (!k.szulo_id || hasznalhato(kategoriak.find((s) => s.id === k.szulo_id))));
      const elso = e.tetelek[0];
      if (kat && (elso.alapbol || !elso.kategoria_id)) {
        kov.tetelek = [{ ...elso, kategoria_id: kat.id, alapbol: true }, ...e.tetelek.slice(1)];
      }
      const tarca = tarcak.find((t) => t.id === bolt?.alap_tarca_id && !t.torolve && !t.archivalt);
      const elsoFiz = e.fizetesek[0];
      if (tarca && (elsoFiz.alapbol || !elsoFiz.tarca_id)) {
        kov.fizetesek = [{ ...elsoFiz, tarca_id: tarca.id, alapbol: true }, ...e.fizetesek.slice(1)];
      }
      return kov;
    });
  }

  async function ujBolt(nev) {
    if (!nev) return null;
    return helyi.mentes('bolt', { nev, alap_kategoria_id: null, alap_tarca_id: null, archivalt: false });
  }

  function tipusValtas(uj) {
    if (uj === a.tipus) return;
    modosit((e) => ({
      ...e,
      tipus: uj,
      tetelek: e.tetelek.map((t) => ({ ...t, kategoria_id: null, alapbol: true })),
    }));
    setNyitottKat(a.tetelek[0].id);
  }

  function ujBontas() {
    const sor = ujSor({ kategoria_id: null, cimkek: blokkCimkek(), alapbol: false });
    modosit((e) => ({ ...e, tetelek: [...e.tetelek, sor] }));
    setAktiv({ mezo: 'tetel', id: sor.id });
    setNyitottKat(sor.id);
  }

  function ujFizetes() {
    const sor = ujSor({ tarca_id: null, alapbol: false });
    modosit((e) => ({ ...e, fizetesek: [...e.fizetesek, sor] }));
    setAktiv({ mezo: 'fizetes', id: sor.id });
    setNyitottTarca(sor.id);
  }

  function sorTorles(lista, sorId) {
    modosit((e) => ({ ...e, [lista]: e[lista].filter((s) => s.id !== sorId) }));
    if (aktiv?.id === sorId) setAktiv({ mezo: 'vegosszeg' });
  }

  // Címkék: soronként, vagy egyszerre az egész blokkra.
  function blokkCimkek() {
    if (!a.tetelek.length) return [];
    return (a.tetelek[0].cimkek ?? []).filter((c) => a.tetelek.every((t) => (t.cimkek ?? []).includes(c)));
  }
  function blokkCimkeValtas(f) {
    modosit((e) => {
      const regi = (e.tetelek[0].cimkek ?? []).filter((c) => e.tetelek.every((t) => (t.cimkek ?? []).includes(c)));
      const uj = f(regi);
      const elvett = regi.filter((c) => !uj.includes(c));
      const hozzaadott = uj.filter((c) => !regi.includes(c));
      return {
        ...e,
        tetelek: e.tetelek.map((t) => ({
          ...t,
          cimkek: [...new Set([...(t.cimkek ?? []).filter((c) => !elvett.includes(c)), ...hozzaadott])],
        })),
      };
    });
  }

  function fotoLista(lista) {
    ujFotokRef.current = lista;
    setUjFotok(lista);
  }

  async function fotoValasztas(e) {
    const fajlok = [...e.currentTarget.files];
    e.currentTarget.value = '';
    const munka = (async () => {
      for (const fajl of fajlok) {
        try {
          const { blob, mime } = await fotoElokeszites(fajl);
          fotoLista([...ujFotokRef.current, { id: crypto.randomUUID(), blob, mime, url: URL.createObjectURL(blob) }]);
        } catch {
          uzenet('A kép nem olvasható be.');
        }
      }
    })();
    feldolgozasRef.current.add(munka);
    setFeldolgozas(feldolgozasRef.current.size);
    try {
      await munka;
    } finally {
      feldolgozasRef.current.delete(munka);
      setFeldolgozas(feldolgozasRef.current.size);
    }
  }

  function fotoEltavolitas(f) {
    URL.revokeObjectURL(f.url);
    fotoLista(ujFotokRef.current.filter((x) => x.id !== f.id));
  }
  useEffect(() => () => ujFotokRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  async function mentesKattintas() {
    if (ell.hibak.length || mentes) return;
    setMentes(true);
    try {
      // A közvetlenül a mentés előtt készült fotó még előkészítés alatt lehet: megvárjuk, különben elveszne.
      await Promise.all([...feldolgozasRef.current]);
      const rekord = tranzakcioRekord(a);
      await helyi.mentes('tranzakcio', rekord);
      for (const f of ujFotokRef.current) await helyi.fotoHozzaadas({ tranzakcio_id: rekord.id, blob: f.blob, mime: f.mime });
      uzenet(`${kiadas ? 'Kiadás' : 'Bevétel'} mentve: ${forint(rekord.vegosszeg)}`);
      location.hash = vissza;
    } catch (e) {
      setMentes(false);
      uzenet('A mentés nem sikerült: ' + e.message);
    }
  }

  async function torlesKattintas() {
    if (!confirm('Biztosan törlöd ezt a tételt?')) return;
    await helyi.torles('tranzakcio', a.id);
    uzenet('Tétel törölve');
    location.hash = '#/lista';
  }

  // Megjelenítés --------------------------------------------------------------------------

  const elo = (lista) => lista.filter((x) => !x.torolve);
  const kat = (kid) => kategoriak.find((k) => k.id === kid);
  const tarca = (tid) => tarcak.find((t) => t.id === tid);
  const cimkeNev = (cid) => cimkek.find((c) => c.id === cid);
  const aktivE = (mezo, sorId) => aktiv?.mezo === mezo && (mezo === 'vegosszeg' || aktiv.id === sorId);

  const osszegGomb = (mezo, sor) => {
    if (sor.maradek) {
      return html`<span class="sor-osszeg maradek" title="A maradékot kapja">
        <small>maradék</small>${sz.vegosszeg ? forint(sor.osszeg) : '–'}
      </span>`;
    }
    if (sor.egesz) {
      return html`<button type="button" class=${'sor-osszeg egesz' + (aktivE(mezo, sor.id) ? ' aktiv' : '')}
        title="Egyetlen bontássor: a teljes végösszeget kapja. Koppints rá, ha külön összeget írnál be."
        onClick=${() => setAktiv({ mezo, id: sor.id })}>
        <small>teljes összeg</small>${sz.vegosszeg ? forint(sz.vegosszeg) : '–'}
      </button>`;
    }
    return html`<button type="button" class=${'sor-osszeg' + (aktivE(mezo, sor.id) ? ' aktiv' : '')}
      onClick=${() => setAktiv({ mezo, id: sor.id })}>
      ${sor.osszeg === null ? html`<span class="halvany">összeg</span>` : forint(sor.osszeg)}
    </button>`;
  };

  const bontasSor = (sor) => {
    const k = kat(sor.kategoria_id);
    return html`
      <li class="rogz-sor">
        <div class="rogz-sor-fo">
          <button type="button" class=${'rogz-valaszto' + (!k ? ' ures-ertek' : '')}
            aria-expanded=${nyitottKat === sor.id ? 'true' : 'false'}
            onClick=${() => { setNyitottKat(nyitottKat === sor.id ? null : sor.id); setNyitottCimke(null); }}>
            <span class="rogz-ikon">${k ? kategoriaIkon(k, kategoriak) : '❓'}</span>
            <span class="rogz-nev">${k ? kategoriaTeljesNev(k, kategoriak) : 'Kategória…'}</span>
          </button>
          <button type="button" class=${'ikon-gomb cimke-gomb' + ((sor.cimkek ?? []).length ? ' van' : '')}
            aria-label="Címkék" aria-expanded=${nyitottCimke === sor.id ? 'true' : 'false'}
            onClick=${() => { setNyitottCimke(nyitottCimke === sor.id ? null : sor.id); setNyitottKat(null); }}>#</button>
          ${osszegGomb('tetel', sor)}
          ${a.tetelek.length > 1 &&
          html`<button type="button" class="ikon-gomb" aria-label="Sor törlése" onClick=${() => sorTorles('tetelek', sor.id)}>✕</button>`}
        </div>
        ${(sor.cimkek ?? []).length > 0 &&
        html`<div class="sor-cimkek">${sor.cimkek.map((c) => cimkeNev(c) && html`<span class="mini-cimke">#${cimkeNev(c).nev}</span>`)}</div>`}
        ${nyitottKat === sor.id &&
        html`<div class="sor-valaszto">
          <${KategoriaRacs} kategoriak=${elo(kategoriak)} tipus=${a.tipus} ertek=${sor.kategoria_id}
            onValaszt=${(kid) => {
              sorModosit('tetelek', sor.id, { kategoria_id: kid, alapbol: false });
              const k2 = kategoriak.find((x) => x.id === kid);
              const vanAl = k2 && !k2.szulo_id && kategoriak.some((x) => x.szulo_id === kid && !x.torolve && !x.archivalt);
              if (!vanAl || sor.kategoria_id === kid) setNyitottKat(null);
            }} />
        </div>`}
        ${nyitottCimke === sor.id &&
        html`<div class="sor-valaszto">
          ${cimkek.length
            ? html`<${ChipValaszto} tobbes=${true} cimke="Címkék"
                opciok=${nevSzerint(cimkek).map((c) => ({ kulcs: c.id, nev: '#' + c.nev, szin: c.szin }))}
                ertek=${sor.cimkek}
                onValtozas=${(f) => modosit((e) => ({ ...e, tetelek: e.tetelek.map((t) => (t.id === sor.id ? { ...t, cimkek: f(t.cimkek) } : t)) }))} />`
            : html`<p class="halvany">Még nincs címke. A Törzsadatok → Címkék alatt hozhatsz létre.</p>`}
        </div>`}
      </li>
    `;
  };

  const fizetesSor = (sor) => {
    const t = tarca(sor.tarca_id);
    return html`
      <li class="rogz-sor">
        <div class="rogz-sor-fo">
          <button type="button" class=${'rogz-valaszto' + (!t ? ' ures-ertek' : '')}
            aria-expanded=${nyitottTarca === sor.id ? 'true' : 'false'}
            onClick=${() => setNyitottTarca(nyitottTarca === sor.id ? null : sor.id)}>
            <span class="rogz-ikon">${t ? tarcaTipus(t.tipus).ikon : '❓'}</span>
            <span class="rogz-nev">${t ? t.nev : 'Tárca…'}</span>
          </button>
          ${osszegGomb('fizetes', sor)}
          ${a.fizetesek.length > 1 &&
          html`<button type="button" class="ikon-gomb" aria-label="Sor törlése" onClick=${() => sorTorles('fizetesek', sor.id)}>✕</button>`}
        </div>
        ${nyitottTarca === sor.id &&
        html`<div class="sor-valaszto">
          <${TarcaValaszto} tarcak=${tarcak} ertek=${sor.tarca_id}
            onValtozas=${(tid) => { sorModosit('fizetesek', sor.id, { tarca_id: tid, alapbol: false }); setNyitottTarca(null); }} />
        </div>`}
      </li>
    `;
  };

  const ellenorzoSav = (hiba, okSzoveg) =>
    sz.vegosszeg > 0 &&
    html`<p class=${'ellenorzo-sav' + (hiba ? ' hibas' : '')} role=${hiba ? 'alert' : undefined}>${hiba ?? okSzoveg}</p>`;

  const csatolt = elo(useTipus('csatolmany') ?? []).filter((c) => c.tranzakcio_id === a.id);
  const varoFotok = useVaroFotok(a.id);
  const cim = meglevo ? (kiadas ? 'Kiadás szerkesztése' : 'Bevétel szerkesztése') : kiadas ? 'Új kiadás' : 'Új bevétel';

  return html`
    <div class="kepernyo rogzites">
      <${Fejlec} cim=${cim}>
        <a href=${vissza} class="gomb">Mégse</a>
        <button type="button" class="gomb fo" disabled=${ell.hibak.length > 0 || mentes}
          title=${ell.hibak[0] ?? ''} onClick=${mentesKattintas}>${mentes ? 'Mentés…' : 'Mentés'}</button>
      <//>

      <div class="rogzites-racs">
        <section class="rogz-fej kartya">
          ${!meglevo &&
          html`<${ChipValaszto} cimke="Típus" ertek=${a.tipus} onValtozas=${tipusValtas}
            opciok=${[{ kulcs: 'kiadas', nev: 'Kiadás' }, { kulcs: 'bevetel', nev: 'Bevétel' }]} />`}
          <button type="button" class=${'vegosszeg' + (aktivE('vegosszeg') ? ' aktiv' : '')}
            onClick=${() => setAktiv({ mezo: 'vegosszeg' })}>
            <small>Végösszeg${sz.auto && sz.vegosszeg ? ' (a bontások összege)' : ''}</small>
            <strong>${sz.vegosszeg === null ? '0 Ft' : forint(sz.vegosszeg)}</strong>
          </button>
          <div class="mezo">
            <span class="mezo-cim">${kiadas ? 'Bolt, szolgáltatás' : 'Kitől (nem kötelező)'}</span>
            <${BoltValaszto} boltok=${boltok} tranzakciok=${tranzakciok} ertek=${a.bolt_id}
              onValaszt=${boltValasztas} onUjBolt=${ujBolt} />
          </div>
          <div class="mezo">
            <span class="mezo-cim">Dátum</span>
            <${DatumValaszto} ertek=${a.datum} onValtozas=${(d) => modosit((e) => ({ ...e, datum: d }))} />
          </div>
        </section>

        <section class="rogz-jobb">
          <div class="kartya">
            <div class="kartya-fej">
              <h2>Bontás</h2>
              <span class="halvany">${a.tetelek.length} sor</span>
            </div>
            <ul class="rogz-lista">${tetelek.map(bontasSor)}</ul>
            <button type="button" class="gomb teljes" onClick=${ujBontas}>+ Bontás</button>
            ${ellenorzoSav(ell.bontas.hiba, sz.auto ? 'Végösszeg = a bontások összege ✓' : 'Bontások = végösszeg ✓')}
            ${sz.elteres !== 0 && tetelek.every((t) => t.osszeg > 0) &&
            html`<button type="button" class="gomb kicsi" onClick=${() => modosit((e) => ({ ...e, vegosszeg: null }))}>
              Végösszeg legyen a bontások összege (${forint(sz.bontasOsszeg)})
            </button>`}
          </div>

          <div class="kartya">
            <div class="kartya-fej">
              <h2>${kiadas ? 'Fizetés' : 'Hova érkezett'}</h2>
            </div>
            <ul class="rogz-lista">${fizetesek.map(fizetesSor)}</ul>
            <button type="button" class="gomb teljes" onClick=${ujFizetes}>+ ${kiadas ? 'Fizetés' : 'Tárca'}</button>
            ${ellenorzoSav(ell.fizetes.hiba, kiadas ? 'Fizetések = végösszeg ✓' : 'Összeg = végösszeg ✓')}
          </div>

          ${cimkek.length > 0 &&
          html`<div class="kartya">
            <h2>Címkék az egész blokkra</h2>
            <${ChipValaszto} tobbes=${true} cimke="Címkék az egész blokkra"
              opciok=${nevSzerint(cimkek).map((c) => ({ kulcs: c.id, nev: '#' + c.nev, szin: c.szin }))}
              ertek=${blokkCimkek()} onValtozas=${blokkCimkeValtas} />
          </div>`}

          <div class="kartya">
            <h2>Megjegyzés és fotó</h2>
            <textarea class="megjegyzes" rows="2" maxlength="2000" placeholder="Megjegyzés (nem kötelező)"
              value=${a.megjegyzes} onInput=${(e) => { const v = e.currentTarget.value; modosit((x) => ({ ...x, megjegyzes: v })); }}></textarea>
            <div class="fotok">
              ${csatolt.map((c) => html`<${FotoKep} key=${c.id} csatolmany=${c} />`)}
              ${varoFotok.map((f) => html`<span class="foto var"><img src=${f.url} alt="Feltöltésre váró blokkfotó" />
                <small>${f.hiba ? 'hiba: ' + f.hiba : 'feltöltésre vár'}</small></span>`)}
              ${ujFotok.map((f) => html`<span class="foto uj"><img src=${f.url} alt="Új blokkfotó" />
                <button type="button" class="foto-torles" aria-label="Fotó eltávolítása"
                  onClick=${() => fotoEltavolitas(f)}>✕</button></span>`)}
              ${feldolgozas > 0 && html`<span class="halvany">Fotó előkészítése…</span>`}
              <label class="foto-hozzaadas gomb">
                📷 Fotó
                <input type="file" accept="image/*" capture="environment" multiple onChange=${fotoValasztas} />
              </label>
            </div>
          </div>

          ${ell.hibak.length > 0 && sz.vegosszeg > 0 &&
          html`<ul class="hianyzik">${ell.hibak.map((h) => html`<li>${h}</li>`)}</ul>`}
          ${meglevo && html`<button type="button" class="gomb veszely" onClick=${torlesKattintas}>Tétel törlése</button>`}
        </section>

        <div class=${'rogz-billentyuzet' + (aktiv ? '' : ' rejtett')}>
          <div class="billentyuzet-fej">
            <span>${aktiv?.mezo === 'vegosszeg' ? 'Végösszeg' : aktiv?.mezo === 'tetel' ? 'Bontássor összege' : aktiv ? 'Fizetési sor összege' : ''}</span>
            <button type="button" class="gomb kicsi" onClick=${() => setAktiv(null)}>Kész</button>
          </div>
          <${SzamBillentyuzet} onGomb=${gomb} />
        </div>
      </div>
    </div>
  `;
}
