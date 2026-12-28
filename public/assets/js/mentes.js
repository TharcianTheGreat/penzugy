// Mentés letöltése, visszatöltése és CSV-export a böngészőből.
// A mentés a Supabase mentes_letoltes() függvényéből jön; a CSV a helyi adatokból készül.
import { rpc } from './supabase.js';
import * as helyi from './db.js';
import { helyiOlvas, helyiIr } from './helyi.js';
import { csvFajlnev, csvKeszites } from './logic/csv.js';

const LETOLTES_KULCS = 'utolsoMentesLetoltes';

/** Egy fájl letöltése a böngészőbe a megadott tartalommal. */
function fajlMentese(nev, tartalom, tipus) {
  const url = URL.createObjectURL(new Blob([tartalom], { type: tipus }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nev;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return nev;
}

/** A mai nap a magyar idő szerint, ÉÉÉÉ-HH-NN. */
function maiNap() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
}

async function hivas(nev, parameterek, mivel) {
  const { allapot, adat, offline } = await rpc(nev, parameterek);
  if (offline) throw new Error(`A szerver nem érhető el. ${mivel} internet kell.`);
  if (allapot !== 200) throw new Error(adat.hiba ?? `Szerverhiba (${allapot}).`);
  return adat;
}

export async function mentesLetoltese() {
  const mentes = await hivas('mentes_letoltes', undefined, 'A letöltéshez');
  const nev = fajlMentese(`penzugy-mentes-${maiNap()}.json`, JSON.stringify(mentes), 'application/json');
  helyiIr(LETOLTES_KULCS, new Date().toISOString());
  return nev;
}

export function utolsoLetoltes() {
  return helyiOlvas(LETOLTES_KULCS);
}

export async function csvLetoltese(tol, ig) {
  const [tranzakciok, atvezetesek, tarcak, boltok, kategoriak, cimkek] = await Promise.all(
    ['tranzakcio', 'atvezetes', 'tarca', 'bolt', 'kategoria', 'cimke'].map((t) => helyi.osszes(t, { torolttel: true }))
  );
  const tartalom = csvKeszites({ tranzakciok, atvezetesek, tarcak, boltok, kategoriak, cimkek }, tol, ig);
  return fajlMentese(csvFajlnev(tol, ig), tartalom, 'text/csv;charset=utf-8');
}

/** A szerveren tárolt mentések (napi pillanatképek, visszatöltés előttiek), a legújabb elöl. */
export function szerverMentesek() {
  return hivas('mentesek', undefined, 'Ehhez');
}

/** Egy szerveren tárolt mentés tartalma (visszatöltéshez). */
export function szerverMentes(id) {
  return hivas('mentes_tartalom', { mentes_id: id }, 'Ehhez');
}

/**
 * Egy mentésfájl beolvasása. A szerver napi mentései tömörítettek (.json.gz), a letöltöttek nem;
 * mindkettő jó.
 */
export async function mentesBeolvasasa(fajl) {
  const fej = new Uint8Array(await fajl.slice(0, 2).arrayBuffer());
  let szoveg;
  if (fej[0] === 0x1f && fej[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Ez a böngésző nem tud .gz fájlt kibontani.');
    szoveg = await new Response(fajl.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } else {
    szoveg = await fajl.text();
  }
  let mentes;
  try {
    mentes = JSON.parse(szoveg);
  } catch {
    throw new Error('A fájl nem olvasható JSON-ként.');
  }
  if (mentes?.formatum !== 'penzugy-mentes' || typeof mentes.adatok !== 'object') {
    throw new Error('Ez nem a pénzügyi program mentésfájlja.');
  }
  return mentes;
}

/** Hány élő (nem törölt) rekord van a mentésben típusonként: ezt mutatja a megerősítés. */
export function mentesOsszegzes(mentes) {
  const db = {};
  for (const [tipus, sorok] of Object.entries(mentes.adatok ?? {})) {
    db[tipus] = Array.isArray(sorok) ? sorok.filter((s) => !s?.torolve).length : 0;
  }
  return db;
}

export function mentesVisszatoltese(mentes) {
  return hivas('mentes_visszatoltes', { p: mentes }, 'A visszatöltéshez');
}
