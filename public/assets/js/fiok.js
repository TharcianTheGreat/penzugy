// Belépési állapot a Supabase Auth-tal. A munkamenetet a supabase-js tartja a böngészőben, és magától
// megújítja. Offline indításkor az utoljára belépett fiókkal enged tovább; a szinkron majd újra ellenőrzi.
import { halozatiHiba, rpc, sajatKilepesKozben, ugyfel } from './supabase.js';
import { helyiOlvas, helyiIr } from './helyi.js';

// Indításkor legfeljebb ennyit vár a szerverre; utána a mentett belépéssel, a helyi adatokkal indul.
const INDULASI_IDOKORLAT_MS = 6000;

function idokorlattal(igeret, ms) {
  let idozito;
  return Promise.race([
    igeret,
    new Promise((_, elutasit) => {
      idozito = setTimeout(() => elutasit(Object.assign(new Error('Időtúllépés'), { name: 'AuthRetryableFetchError' })), ms);
    }),
  ]).finally(() => clearTimeout(idozito));
}

/** Kilépés csak ezen az eszközön (a munkamenet a szerveren is megszűnik, ha van net). */
async function helyiKilepes(sb) {
  await sajatKilepesKozben(() => sb.auth.signOut({ scope: 'local' }));
  helyiIr('email', null);
}

/** Kell-e még a hitelesítő app kódja ehhez a munkamenethez. */
async function kodKell(sb) {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  return data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
}

/** @returns {Promise<{allapot: 'belepve'|'kilepve'|'hiba', email?: string, offline?: boolean, uzenet?: string}>} */
export async function fiokEllenorzes() {
  const mentett = helyiOlvas('email');
  const offline = () =>
    mentett
      ? { allapot: 'belepve', email: mentett, offline: true }
      : { allapot: 'hiba', uzenet: 'Az első belépéshez internetkapcsolat kell.' };

  let sb;
  try {
    sb = await ugyfel();
  } catch (e) {
    return { allapot: 'hiba', uzenet: e.message };
  }
  try {
    const { data, error } = await idokorlattal(sb.auth.getSession(), INDULASI_IDOKORLAT_MS);
    if (!data?.session) {
      if (error && halozatiHiba(error)) return offline();
      helyiIr('email', null);
      return { allapot: 'kilepve' };
    }
    // A munkamenet a szerveren is érvényes-e (pl. nem vonták-e vissza).
    const { data: f, error: fHiba } = await idokorlattal(sb.auth.getUser(), INDULASI_IDOKORLAT_MS);
    if (fHiba) {
      if (halozatiHiba(fHiba)) return offline();
      await helyiKilepes(sb);
      return { allapot: 'kilepve' };
    }
    // A jelszó megvolt, de a kód nem (pl. a kódnál bezárták az appot): elölről.
    if (await kodKell(sb)) {
      await helyiKilepes(sb);
      return { allapot: 'kilepve' };
    }
    helyiIr('email', f.user.email);
    return { allapot: 'belepve', email: f.user.email };
  } catch (e) {
    if (halozatiHiba(e)) return offline();
    return { allapot: 'hiba', uzenet: e.message || 'Ismeretlen hiba' };
  }
}

function belepesiHibauzenet(hiba) {
  if (halozatiHiba(hiba)) return 'A szerver nem érhető el. A belépéshez internet kell.';
  if (hiba.status === 429 || /rate limit/i.test(hiba.message)) return 'Túl sok próbálkozás. Várj néhány percet, és próbáld újra.';
  if (hiba.code === 'invalid_credentials' || /invalid login credentials/i.test(hiba.message)) return 'Hibás e-mail-cím vagy jelszó.';
  return `A belépés nem sikerült (${hiba.message}).`;
}

function kodHibauzenet(hiba) {
  if (halozatiHiba(hiba)) return 'A szerver nem érhető el. A belépéshez internet kell.';
  if (hiba.status === 429 || /rate limit/i.test(hiba.message)) return 'Túl sok próbálkozás. Várj néhány percet, és próbáld újra.';
  return 'Hibás vagy lejárt kód. Írd be a hitelesítő appban épp látható kódot.';
}

/**
 * Belépés. Ha a fiókban be van kapcsolva a kétlépcsős belépés, a jelszó után kellKod: true a válasz:
 * ekkor ugyanezekkel az adatokkal és a hitelesítő app kódjával kell újra hívni.
 * @returns {Promise<{ok: true, email: string} | {ok: false, uzenet: string, kellKod: boolean}>}
 */
export async function belepes(email, jelszo, kod = '') {
  let sb;
  try {
    sb = await ugyfel();
  } catch (e) {
    return { ok: false, kellKod: false, uzenet: e.message };
  }
  try {
    // A kódnál a jelszavas belépés már megvan; ha közben elveszett (pl. újratöltés), megismételjük.
    const { data: meglevo } = kod ? await sb.auth.getSession() : { data: { session: null } };
    if (!meglevo.session || meglevo.session.user.email !== email.trim().toLowerCase()) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: jelszo });
      if (error) return { ok: false, kellKod: false, uzenet: belepesiHibauzenet(error) };
    }

    if (await kodKell(sb)) {
      if (!kod) return { ok: false, kellKod: true, uzenet: '' };
      // Két regisztrált hitelesítő app (pl. két telefon) bármelyikének kódja jó.
      const { data: faktorok, error: fHiba } = await sb.auth.mfa.listFactors();
      if (fHiba) return { ok: false, kellKod: true, uzenet: kodHibauzenet(fHiba) };
      let hiba = new Error('Nincs hitelesítő app a fiókban.');
      for (const faktor of faktorok.totp) {
        ({ error: hiba } = await sb.auth.mfa.challengeAndVerify({ factorId: faktor.id, code: kod }));
        if (!hiba) break;
      }
      if (hiba) return { ok: false, kellKod: true, uzenet: kodHibauzenet(hiba) };
    }

    // A fiók hozzáfér-e az adatokhoz (szerepel-e a jogosultak között).
    const ellenorzes = await rpc('allapot');
    if (ellenorzes.allapot !== 200) {
      if (ellenorzes.allapot === 403) await helyiKilepes(sb);
      return { ok: false, kellKod: false, uzenet: ellenorzes.adat.hiba ?? 'A belépés nem sikerült.' };
    }

    const { data } = await sb.auth.getUser();
    helyiIr('email', data.user.email);
    return { ok: true, email: data.user.email };
  } catch (e) {
    return { ok: false, kellKod: false, uzenet: halozatiHiba(e) ? belepesiHibauzenet(e) : e.message };
  }
}

export async function kilepes() {
  let sb;
  try {
    sb = await ugyfel();
  } catch (e) {
    return { ok: false, uzenet: e.message };
  }
  const { error } = await sajatKilepesKozben(() => sb.auth.signOut({ scope: 'local' }));
  if (error && halozatiHiba(error)) {
    // A munkamenet csak a szerveren vonható vissza; offline nem léptetünk ki félig.
    return { ok: false, uzenet: 'A kilépéshez internetkapcsolat kell.' };
  }
  helyiIr('email', null);
  return { ok: true };
}
