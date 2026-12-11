// Mentés letöltése, visszatöltése és CSV-export a böngészőből.
import { api } from './api.js';
import { helyiOlvas, helyiIr } from './helyi.js';

const LETOLTES_KULCS = 'utolsoMentesLetoltes';

/** Egy szerveres fájl letöltése a böngészőbe (a belépési süti megy vele). */
async function fajlLetoltes(utvonal, alapNev) {
  let valasz;
  try {
    valasz = await fetch('api/' + utvonal, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Requested-With': 'penzugy' },
    });
  } catch {
    throw new Error('A szerver nem érhető el. A letöltéshez internet kell.');
  }
  if (!valasz.ok) {
    let uzenet = `Hiba a letöltésnél (${valasz.status}).`;
    try {
      uzenet = (await valasz.json()).hiba ?? uzenet;
    } catch {
      // nem JSON hibaválasz
    }
    throw new Error(uzenet);
  }
  const nev = /filename="([^"]+)"/.exec(valasz.headers.get('Content-Disposition') ?? '')?.[1] ?? alapNev;
  const url = URL.createObjectURL(await valasz.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nev;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return nev;
}

export async function mentesLetoltese() {
  const nev = await fajlLetoltes('mentes.php', 'penzugy-mentes.json');
  helyiIr(LETOLTES_KULCS, new Date().toISOString());
  return nev;
}

export function utolsoLetoltes() {
  return helyiOlvas(LETOLTES_KULCS);
}

export function csvLetoltese(tol, ig) {
  const p = new URLSearchParams();
  if (tol) p.set('tol', tol);
  if (ig) p.set('ig', ig);
  return fajlLetoltes('export.php?' + p, 'penzugy-export.csv');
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

export async function mentesVisszatoltese(mentes) {
  const { allapot, adat, offline } = await api('mentes.php', { metodus: 'POST', adat: mentes, tomorites: true });
  if (offline) throw new Error('A szerver nem érhető el. A visszatöltéshez internet kell.');
  if (allapot !== 200) throw new Error(adat.hiba ?? `Hiba a visszatöltésnél (${allapot}).`);
  return adat;
}
