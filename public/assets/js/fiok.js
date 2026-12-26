// Belépési állapot. Offline indításkor az utoljára belépett fiókkal enged tovább,
// mert a token a sütiben marad, és a szinkron majd újra ellenőrzi.
import { api } from './api.js';
import { helyiOlvas, helyiIr } from './helyi.js';

// Indításkor legfeljebb ennyit vár a szerverre; utána a mentett belépéssel, a helyi adatokkal indul.
const INDULASI_IDOKORLAT_MS = 6000;

/** @returns {Promise<{allapot: 'belepve'|'kilepve'|'hiba', email?: string, offline?: boolean, uzenet?: string}>} */
export async function fiokEllenorzes() {
  const { allapot, adat, offline } = await api('en.php', { idokorlatMs: INDULASI_IDOKORLAT_MS });
  if (allapot === 200 && typeof adat.email === 'string') {
    helyiIr('email', adat.email);
    return { allapot: 'belepve', email: adat.email };
  }
  if (allapot === 401) {
    helyiIr('email', null);
    return { allapot: 'kilepve' };
  }
  const mentett = helyiOlvas('email');
  if (mentett) {
    return { allapot: 'belepve', email: mentett, offline: true };
  }
  return {
    allapot: 'hiba',
    uzenet: offline ? 'Az első belépéshez internetkapcsolat kell.' : (adat.hiba ?? 'Ismeretlen hiba'),
  };
}

/**
 * Belépés. Ha a fiókban be van kapcsolva a kétlépcsős belépés, az első (kód nélküli) kérésre
 * kellKod: true a válasz: ekkor a hitelesítő app kódjával (vagy tartalékkóddal) újra kell küldeni.
 * @returns {Promise<{ok: true, email: string, tartalekMaradt: number|null} | {ok: false, uzenet: string, kellKod: boolean}>}
 */
export async function belepes(email, jelszo, eszkozNev, kod = '') {
  const { allapot, adat } = await api('belepes.php', {
    metodus: 'POST',
    adat: { email, jelszo, eszkoz_nev: eszkozNev, ...(kod ? { kod } : {}) },
  });
  if (allapot === 200) {
    helyiIr('email', adat.felhasznalo.email);
    return { ok: true, email: adat.felhasznalo.email, tartalekMaradt: adat.tartalek_maradt ?? null };
  }
  return { ok: false, uzenet: adat.hiba ?? 'A belépés nem sikerült.', kellKod: adat.kell_kod === true };
}

export async function kilepes() {
  const { allapot, offline } = await api('kilepes.php', { metodus: 'POST' });
  if (offline || allapot !== 200) {
    // A token csak a szerveren vonható vissza; offline nem léptetünk ki félig.
    return { ok: false, uzenet: 'A kilépéshez internetkapcsolat kell.' };
  }
  helyiIr('email', null);
  return { ok: true };
}

export function alapEszkozNev() {
  const ua = navigator.userAgent;
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android telefon' : 'Android tablet';
  if (/iPad|iPhone/.test(ua)) return 'iOS';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Böngésző';
}
