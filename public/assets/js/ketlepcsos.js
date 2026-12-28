// Kétlépcsős belépés a Supabase Auth hitelesítő appjaival (TOTP). Egy fiókhoz több hitelesítő app is
// tartozhat (pl. két telefon): bármelyik kódja jó. Tartalékkód nincs, a második telefon tölti be a
// szerepét; ha minden telefon elveszne, a Supabase felületén (Authentication → Users) törölhetők.
//
// A függvények első paramétere a supabase-js `auth.mfa` objektuma (a tesztekben egy utánzat).
import { halozatiHiba, ugyfel } from './supabase.js';

export const KIADO = 'Penzugy'; // ezen a néven látszik a hitelesítő appban

export async function mfa() {
  return (await ugyfel()).auth.mfa;
}

function hibauzenet(hiba) {
  const szoveg = `${hiba?.code ?? ''} ${hiba?.message ?? ''}`;
  if (halozatiHiba(hiba)) return 'Ehhez internetkapcsolat kell.';
  if (hiba.status === 429 || /rate limit/i.test(szoveg)) return 'Túl sok próbálkozás. Várj néhány percet, és próbáld újra.';
  if (/name_conflict|friendly name .* already exists/i.test(szoveg)) return 'Ilyen nevű hitelesítő app már van, adj neki más nevet.';
  if (/insufficient_aal|aal2/i.test(szoveg)) return 'Ehhez előbb lépj ki és be újra, a hitelesítő app kódjával.';
  if (/limit|too many/i.test(szoveg)) return 'Elérted a hitelesítő appok legnagyobb számát. Előbb távolíts el egyet.';
  return `A művelet nem sikerült (${hiba.message}).`;
}

export function kodHibauzenet(hiba) {
  if (halozatiHiba(hiba) || hiba.status === 429 || /rate limit/i.test(hiba.message ?? '')) return hibauzenet(hiba);
  return 'Hibás vagy lejárt kód. Írd be a hitelesítő appban épp látható kódot.';
}

/** A fiók hitelesítő appjai: a megerősítettek, és a félbehagyott (meg nem erősített) beállítások. */
export async function hitelesitoAppok(m) {
  const { data, error } = await m.listFactors();
  if (error) throw new Error(hibauzenet(error));
  const totp = data.all.filter((f) => f.factor_type === 'totp');
  return {
    aktiv: totp.filter((f) => f.status === 'verified'),
    felbehagyott: totp.filter((f) => f.status !== 'verified'),
  };
}

/**
 * Új hitelesítő app beállításának indítása. A félbehagyott korábbi beállítások előbb törlődnek
 * (különben a név ütközhetne). Az eredmény a QR-kódhoz kell.
 * @returns {Promise<{faktorId: string, uri: string, titok: string}>}
 */
export async function inditas(m, nev) {
  const tiszta = nev.trim();
  if (!tiszta) throw new Error('Adj nevet a telefonnak (pl. „Saját telefon”).');
  if (tiszta.length > 40) throw new Error('A név legfeljebb 40 karakter lehet.');
  const { felbehagyott } = await hitelesitoAppok(m);
  for (const f of felbehagyott) {
    const { error } = await m.unenroll({ factorId: f.id });
    if (error) throw new Error(hibauzenet(error));
  }
  const { data, error } = await m.enroll({ factorType: 'totp', friendlyName: tiszta, issuer: KIADO });
  if (error) throw new Error(hibauzenet(error));
  return { faktorId: data.id, uri: data.totp.uri, titok: data.totp.secret };
}

/** A beállítás befejezése az appban látható kóddal. Siker után ez a belépés is kétlépcsős lesz. */
export async function megerosites(m, faktorId, kod) {
  if (!/^\d{6}$/.test(kod)) throw new Error('Írd be a hitelesítő app 6 jegyű kódját.');
  const { error } = await m.challengeAndVerify({ factorId: faktorId, code: kod });
  if (error) throw new Error(kodHibauzenet(error));
}

/** Félbehagyott beállítás eldobása (Mégse). Hiba esetén sem baj: a következő indítás eltakarítja. */
export async function megszakitas(m, faktorId) {
  try {
    await m.unenroll({ factorId: faktorId });
  } catch {
    // nem baj
  }
}

/**
 * Egy hitelesítő app eltávolítása. Előtte egy friss kód kell bármelyik regisztrált appból: így egy
 * feloldva hagyott eszközön más nem kapcsolhatja ki a védelmet. Az utolsó eltávolításával a
 * kétlépcsős belépés kikapcsol.
 */
export async function eltavolitas(m, faktorId, kod) {
  if (!/^\d{6}$/.test(kod)) throw new Error('Írd be a hitelesítő app 6 jegyű kódját.');
  const { aktiv } = await hitelesitoAppok(m);
  if (!aktiv.some((f) => f.id === faktorId)) throw new Error('Ez a hitelesítő app már nincs a fiókban.');
  let hiba = new Error('Nincs hitelesítő app a fiókban.');
  for (const f of aktiv) {
    ({ error: hiba } = await m.challengeAndVerify({ factorId: f.id, code: kod }));
    if (!hiba) break;
  }
  if (hiba) throw new Error(kodHibauzenet(hiba));
  const { error } = await m.unenroll({ factorId: faktorId });
  if (error) throw new Error(hibauzenet(error));
}
