// Tranzakciólista szűrése és összesítése. Tiszta függvények, DOM nélkül (node --test).
//
// Összeg-szabályok:
// - Kategóriára vagy címkére szűrve a tétel összege az EGYEZŐ BONTÁSSOROK összege (nem a teljes blokké).
//   Pl. egy 18 450 Ft-os blokkból a #gyerek címkés 3000 Ft-os sor 3000 Ft-tal számít.
// - Csak tárcára szűrve az egyező FIZETÉSI SOROK összege számít (pl. a blokk készpénzes része).
// - Ha kategória/címke és tárca is van, a tárca csak kiválaszt; az összeg a bontássorokból jön.
// - Az átvezetés nem kiadás és nem bevétel; tárcaszűrésnél a kiválasztott tárcák nettó változását adja.

import { napEltolas } from './rogzites.js';

export const IDOSZAKOK = [
  { kulcs: 'ho', nev: 'Ez a hónap' },
  { kulcs: 'elozo', nev: 'Előző hónap' },
  { kulcs: '30', nev: 'Utolsó 30 nap' },
  { kulcs: 'ev', nev: 'Idei év' },
  { kulcs: 'mind', nev: 'Mind' },
  { kulcs: 'egyedi', nev: 'Egyedi' },
];

export const TIPUS_SZUROK = [
  { kulcs: 'mind', nev: 'Mind' },
  { kulcs: 'kiadas', nev: 'Kiadás' },
  { kulcs: 'bevetel', nev: 'Bevétel' },
  { kulcs: 'atvezetes', nev: 'Átvezetés' },
];

export function alapSzuro() {
  return {
    idoszak: 'ho',
    tol: null, // csak 'egyedi' időszaknál
    ig: null,
    tipus: 'mind',
    szoveg: '',
    tarcak: [],
    kategoriak: [],
    cimkek: [],
    boltok: [],
    osszegTol: null,
    osszegIg: null,
  };
}

/** Az időszak első és utolsó napja (ISO, mindkettő beleértve); null = nyitott. */
export function idoszakHatarok(sz, ma) {
  const [ev, ho] = ma.split('-').map(Number);
  const honapEleje = (e, h) => `${e}-${String(h).padStart(2, '0')}-01`;
  switch (sz.idoszak) {
    case 'ho':
      return { tol: honapEleje(ev, ho), ig: napEltolas(honapEleje(ho === 12 ? ev + 1 : ev, ho === 12 ? 1 : ho + 1), -1) };
    case 'elozo': {
      const e = ho === 1 ? ev - 1 : ev;
      const h = ho === 1 ? 12 : ho - 1;
      return { tol: honapEleje(e, h), ig: napEltolas(honapEleje(ev, ho), -1) };
    }
    case '30':
      return { tol: napEltolas(ma, -29), ig: ma };
    case 'ev':
      return { tol: `${ev}-01-01`, ig: `${ev}-12-31` };
    case 'egyedi':
      return { tol: sz.tol || null, ig: sz.ig || null };
    default:
      return { tol: null, ig: null };
  }
}

/** Hány szűrő tér el az alapértelmezettől (a jelvényhez). */
export function aktivSzurokSzama(sz) {
  const alap = alapSzuro();
  let db = 0;
  if (sz.idoszak !== alap.idoszak) db++;
  if (sz.tipus !== 'mind') db++;
  if (sz.szoveg.trim()) db++;
  for (const k of ['tarcak', 'kategoriak', 'cimkek', 'boltok']) if (sz[k].length) db++;
  if (sz.osszegTol !== null || sz.osszegIg !== null) db++;
  return db;
}

/**
 * A kiválasztott kategóriák tényleges halmaza. Főkategória = önmaga + minden alkategóriája,
 * kivéve ha az alkategóriái közül is választottál: akkor csak azokra szűkít.
 */
export function hatasosKategoriak(valasztott, kategoriak) {
  if (!valasztott.length) return null;
  const v = new Set(valasztott);
  const eredmeny = new Set();
  for (const id of v) {
    const k = kategoriak.find((x) => x.id === id);
    if (!k) continue;
    if (k.szulo_id) {
      eredmeny.add(id);
      continue;
    }
    const alok = kategoriak.filter((x) => x.szulo_id === id);
    if (alok.some((a) => v.has(a.id))) continue; // szűkítve az alkategóriákra (azok külön bekerülnek)
    eredmeny.add(id);
    alok.forEach((a) => eredmeny.add(a.id));
  }
  return eredmeny;
}

export const ekezetNelkul = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function szovegEgyezik(szavak, darabok) {
  if (!szavak.length) return true;
  const szoveg = ekezetNelkul(darabok.filter(Boolean).join(' '));
  return szavak.every((s) => szoveg.includes(s));
}

const osszeg = (sorok) => sorok.reduce((s, r) => s + r.osszeg, 0);

/**
 * Szűrés és összesítés.
 * @returns {{ talalatok: Array<{fajta: 'tranzakcio'|'atvezetes', rekord, osszeg: number, teljes: number,
 *   tetelek?: Array, elojel: number}>, osszesites: {kiadas, bevetel, egyenleg, db, atvezetesDb, atvezetesNetto} }}
 *   Az elojel: kiadás −1, bevétel +1, átvezetés: a kiválasztott tárcák szempontjából (+1, −1 vagy 0).
 */
export function szures(adatok, sz, ma) {
  const { tranzakciok = [], atvezetesek = [], kategoriak = [], boltok = [], cimkek = [], tarcak = [] } = adatok;
  const { tol, ig } = idoszakHatarok(sz, ma);
  const datumOk = (d) => (!tol || d >= tol) && (!ig || d <= ig);
  const K = hatasosKategoriak(sz.kategoriak, kategoriak);
  const C = sz.cimkek.length ? new Set(sz.cimkek) : null;
  const T = sz.tarcak.length ? new Set(sz.tarcak) : null;
  const B = sz.boltok.length ? new Set(sz.boltok) : null;
  const szavak = ekezetNelkul(sz.szoveg).split(/\s+/).filter(Boolean);
  const osszegOk = (o) => (sz.osszegTol === null || o >= sz.osszegTol) && (sz.osszegIg === null || o <= sz.osszegIg);
  const nev = (lista, id) => lista.find((x) => x.id === id)?.nev;

  const talalatok = [];
  const osszesites = { kiadas: 0, bevetel: 0, egyenleg: 0, db: 0, atvezetesDb: 0, atvezetesNetto: 0 };

  if (sz.tipus !== 'atvezetes') {
    for (const t of tranzakciok) {
      if (t.torolve || !datumOk(t.datum)) continue;
      if (sz.tipus !== 'mind' && t.tipus !== sz.tipus) continue;
      if (B && !B.has(t.bolt_id)) continue;

      let tetelek = t.tetelek;
      if (K || C) {
        tetelek = t.tetelek.filter(
          (s) => (!K || K.has(s.kategoria_id)) && (!C || (s.cimkek ?? []).some((c) => C.has(c)))
        );
        if (!tetelek.length) continue;
      }
      let ertek = K || C ? osszeg(tetelek) : t.vegosszeg;
      if (T) {
        const fiz = t.fizetesek.filter((f) => T.has(f.tarca_id));
        if (!fiz.length) continue;
        if (!K && !C) ertek = osszeg(fiz);
      }
      if (!osszegOk(ertek)) continue;
      if (
        !szovegEgyezik(szavak, [
          t.megjegyzes,
          nev(boltok, t.bolt_id),
          ...t.tetelek.map((s) => nev(kategoriak, s.kategoria_id)),
          ...t.tetelek.flatMap((s) => (s.cimkek ?? []).map((c) => nev(cimkek, c))),
          ...t.fizetesek.map((f) => nev(tarcak, f.tarca_id)),
        ])
      ) continue;

      const elojel = t.tipus === 'bevetel' ? 1 : -1;
      talalatok.push({ fajta: 'tranzakcio', rekord: t, osszeg: ertek, teljes: t.vegosszeg, tetelek, elojel });
      if (elojel > 0) osszesites.bevetel += ertek;
      else osszesites.kiadas += ertek;
      osszesites.db++;
    }
  }

  const csakTranzakcioSzuro = K || C || B || sz.tipus === 'kiadas' || sz.tipus === 'bevetel';
  if (!csakTranzakcioSzuro) {
    for (const a of atvezetesek) {
      if (a.torolve || !datumOk(a.datum)) continue;
      if (T && !T.has(a.honnan_tarca_id) && !T.has(a.hova_tarca_id)) continue;
      if (!osszegOk(a.osszeg)) continue;
      if (!szovegEgyezik(szavak, [a.megjegyzes, nev(tarcak, a.honnan_tarca_id), nev(tarcak, a.hova_tarca_id), 'átvezetés']))
        continue;
      let elojel = 0;
      if (T) elojel = (T.has(a.hova_tarca_id) ? 1 : 0) - (T.has(a.honnan_tarca_id) ? 1 : 0);
      talalatok.push({ fajta: 'atvezetes', rekord: a, osszeg: a.osszeg, teljes: a.osszeg, elojel });
      osszesites.atvezetesDb++;
      osszesites.atvezetesNetto += elojel * a.osszeg;
    }
  }

  talalatok.sort(
    (x, y) =>
      y.rekord.datum.localeCompare(x.rekord.datum) ||
      (y.rekord.letrehozva ?? y.rekord.modositva ?? '').localeCompare(x.rekord.letrehozva ?? x.rekord.modositva ?? '')
  );
  osszesites.egyenleg = osszesites.bevetel - osszesites.kiadas;
  return { talalatok, osszesites };
}

/** Napok szerinti csoportosítás a listához: [{datum, talalatok, napiOsszeg}] (napiOsszeg előjelesen). */
export function naponkent(talalatok) {
  const napok = [];
  for (const t of talalatok) {
    let nap = napok.at(-1);
    if (!nap || nap.datum !== t.rekord.datum) {
      nap = { datum: t.rekord.datum, talalatok: [], napiOsszeg: 0 };
      napok.push(nap);
    }
    nap.talalatok.push(t);
    if (t.fajta === 'tranzakcio') nap.napiOsszeg += t.elojel * t.osszeg;
  }
  return napok;
}
