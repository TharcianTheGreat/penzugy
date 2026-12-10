// PIN-zár: indításkor és 5 perc tétlenség után a felületet egy 4–6 jegyű PIN-kód védi.
// Csak a tableten tárolt felületet zárja le (ha más is kézbe veszi a tabletet); a szerver
// védelme továbbra is a belépés. A PIN-ből csak egy sózott PBKDF2-hash marad meg.
import { helyiOlvas, helyiIr } from './helyi.js';

export const TETLENSEG_MS = 5 * 60 * 1000;
const PIN_KULCS = 'pin';
const PROBA_KULCS = 'pin.probak';
const ITERACIO = 150_000;
const SZABAD_PROBA = 5;
const MAX_VARAKOZAS_MS = 15 * 60 * 1000;

export function pinFormatumOk(pin) {
  return /^\d{4,6}$/.test(pin);
}

function base64(bajtok) {
  return btoa(String.fromCharCode(...new Uint8Array(bajtok)));
}

function base64Vissza(szoveg) {
  return Uint8Array.from(atob(szoveg), (c) => c.charCodeAt(0));
}

export async function pinHash(pin, so, iteracio) {
  const kulcs = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bitek = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: base64Vissza(so), iterations: iteracio },
    kulcs,
    256
  );
  return base64(bitek);
}

export function pinBeallitva() {
  return Boolean(helyiOlvas(PIN_KULCS)?.hash);
}

/** A beállított PIN hossza: a zárképernyő ennyi számjegy után magától ellenőriz. */
export function pinHossz() {
  return helyiOlvas(PIN_KULCS)?.hossz ?? null;
}

export async function pinBeallitas(pin) {
  if (!pinFormatumOk(pin)) throw new Error('A PIN 4–6 számjegy legyen.');
  const so = base64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await pinHash(pin, so, ITERACIO);
  helyiIr(PIN_KULCS, { so, hash, iteracio: ITERACIO, hossz: pin.length });
  helyiIr(PROBA_KULCS, null);
  ertesites();
}

export function pinTorles() {
  helyiIr(PIN_KULCS, null);
  helyiIr(PROBA_KULCS, null);
  zarolva = false;
  ertesites();
}

/** Hány ms-ig kell még várni a következő próbálkozásig (sok hibás PIN után). */
export function varakozasMs() {
  const p = helyiOlvas(PROBA_KULCS);
  return p?.zarolvaIg ? Math.max(0, p.zarolvaIg - Date.now()) : 0;
}

/** @returns {Promise<{ok: boolean, varakozas?: number}>} */
export async function pinEllenorzes(pin) {
  const tarolt = helyiOlvas(PIN_KULCS);
  if (!tarolt?.hash) return { ok: true };
  const varni = varakozasMs();
  if (varni > 0) return { ok: false, varakozas: varni };

  const ok = (await pinHash(pin, tarolt.so, tarolt.iteracio)) === tarolt.hash;
  if (ok) {
    helyiIr(PROBA_KULCS, null);
    return { ok: true };
  }
  // 5 hibás próba után 30 mp szünet, utána minden újabb hibánál kétszer annyi (legfeljebb 15 perc).
  const hibak = (helyiOlvas(PROBA_KULCS)?.hibak ?? 0) + 1;
  const varakozas = hibak >= SZABAD_PROBA ? Math.min(MAX_VARAKOZAS_MS, 30_000 * 2 ** (hibak - SZABAD_PROBA)) : 0;
  helyiIr(PROBA_KULCS, { hibak, zarolvaIg: varakozas ? Date.now() + varakozas : 0 });
  return { ok: false, varakozas };
}

// Zárállapot -----------------------------------------------------------------------------

let zarolva = pinBeallitva(); // induláskor zárva, ha van PIN
let utolsoAktivitas = Date.now();
const figyelok = new Set();

function ertesites() {
  for (const f of figyelok) f(zarolva);
}

export function zarAllapot() {
  return zarolva;
}

export function zarFigyeles(f) {
  figyelok.add(f);
  return () => figyelok.delete(f);
}

export function zarolas() {
  if (!pinBeallitva() || zarolva) return;
  zarolva = true;
  ertesites();
}

export function feloldas() {
  zarolva = false;
  utolsoAktivitas = Date.now();
  ertesites();
}

function tetlensegEllenorzes() {
  if (!zarolva && pinBeallitva() && Date.now() - utolsoAktivitas >= TETLENSEG_MS) zarolas();
}

let figyelesFut = false;

/** Érintés, billentyű és görgetés számít aktivitásnak; a háttérben töltött idő tétlenség. */
export function tetlensegFigyelesInditasa() {
  if (figyelesFut) return;
  figyelesFut = true;
  const aktivitas = () => {
    if (!zarolva) utolsoAktivitas = Date.now();
  };
  for (const esemeny of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    addEventListener(esemeny, aktivitas, { capture: true, passive: true });
  }
  // Ha az app előtérbe kerül, azonnal ellenőriz; a háttérben az időzítők nem megbízhatók.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tetlensegEllenorzes();
  });
  setInterval(tetlensegEllenorzes, 15_000);
}
