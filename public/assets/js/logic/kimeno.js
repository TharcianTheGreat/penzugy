// A kimenő sor tiszta segédfüggvényei: küldési sorrend és az elutasított tételek leírása.
import { forint } from './penz.js';

/**
 * A szerver a változásokat sorban, egyenként menti, és a hivatkozott rekordnak már léteznie kell.
 * Ezért előbb megy az, amire más hivatkozik: tárca → tárcacsoport → kategória (főkategória előbb)
 * → címke → bolt → tranzakció → átvezetés. Típuson belül a mentés sorrendje marad.
 */
export const KULDESI_TIPUSSORREND = ['tarca', 'tarca_csoport', 'kategoria', 'cimke', 'bolt', 'tranzakcio', 'atvezetes'];

function rang(tetel) {
  const tipus = KULDESI_TIPUSSORREND.indexOf(tetel.tipus);
  const alkategoria = tetel.tipus === 'kategoria' && tetel.adat?.szulo_id ? 1 : 0;
  return [tipus === -1 ? KULDESI_TIPUSSORREND.length : tipus, alkategoria, tetel.sorszam ?? 0];
}

/** A kimenő tételek küldési sorrendben (új tömb, az eredetit nem módosítja). */
export function kuldesiSorrend(tetelek) {
  return tetelek
    .map((t) => [rang(t), t])
    .sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
    .map(([, t]) => t);
}

export const TIPUS_NEVEK = {
  tranzakcio: 'Tétel',
  atvezetes: 'Átvezetés',
  tarca: 'Tárca',
  tarca_csoport: 'Tárcacsoport',
  kategoria: 'Kategória',
  bolt: 'Bolt',
  cimke: 'Címke',
  foto: 'Blokkfotó',
};

/** Egy elutasított tétel emberi leírása és a megnyitásához tartozó cím (ha van). */
export function hibasLeiras(tipus, adat) {
  const nev = TIPUS_NEVEK[tipus] ?? tipus;
  if (tipus === 'tranzakcio' && adat) {
    return { szoveg: `${nev}: ${adat.datum}, ${forint(adat.vegosszeg)}`, cim: `#/rogzites/${adat.id}` };
  }
  if (tipus === 'atvezetes' && adat) {
    return { szoveg: `${nev}: ${adat.datum}, ${forint(adat.osszeg)}`, cim: `#/atvezetes/${adat.id}` };
  }
  const fajta = { tarca: 'tarcak', tarca_csoport: 'csoportok', kategoria: 'kategoriak', bolt: 'boltok', cimke: 'cimkek' }[tipus];
  if (fajta && adat) {
    return { szoveg: `${nev}: ${adat.nev}`, cim: `#/torzsadat/${fajta}/${adat.id}` };
  }
  return { szoveg: nev, cim: null };
}

/**
 * A szinkronválasz alakjának ellenőrzése. Egy nem a szervertől jövő 200-as válasz
 * (pl. wifi-bejelentkező oldal, tárhely hibaoldala) így nem számít sikeres szinkronnak.
 */
export function ervenyesValasz(adat, kuldottDb) {
  if (!adat || typeof adat !== 'object') return false;
  if (!Number.isSafeInteger(adat.verzio) || adat.verzio < 0) return false;
  if (!adat.valtozasok || typeof adat.valtozasok !== 'object' || Array.isArray(adat.valtozasok)) return false;
  if (kuldottDb > 0 && (!Array.isArray(adat.eredmenyek) || adat.eredmenyek.length !== kuldottDb)) return false;
  return true;
}

const JOVO_TURES_MS = 120_000;

/**
 * Egy rekord új módosítási ideje: a (korrigált) mostani idő, de legalább 1 ms-mal az előző után, hogy a
 * saját javítás akkor se számítson régebbinek, ha közben visszaállították az órát. A túlzottan jövőbeli
 * előző időt (egy siető óra nyomát) figyelmen kívül hagyja, a szerver úgyis lecseréli.
 */
export function kovetkezoModositas(elozo, most) {
  const elozoMs = elozo ? Date.parse(elozo) : NaN;
  const also = Number.isFinite(elozoMs) && elozoMs <= most + JOVO_TURES_MS ? elozoMs + 1 : -Infinity;
  return new Date(Math.max(most, also)).toISOString();
}
