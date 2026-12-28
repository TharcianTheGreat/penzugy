// A Supabase-kapcsolat: a belépés (Supabase Auth), az adatbázis-függvények hívása és a fotótároló.
// A supabase-js könyvtárat az index.html tölti be (assets/lib/supabase.js, globális `supabase`);
// a projekt címe és kulcsa a supabase-beallitas.js-ben van (helyben kézzel, közzétételkor a GitHub
// titkaiból készül). Mindkettő csak az első használatkor kell, így ez a modul Node-ban is betölthető.

export const KILEPTETVE_ESEMENY = 'penzugy:kileptetve';
export const FOTO_TAROLO = 'csatolmanyok';

let ugyfelIgeret = null;
let sajatKilepes = 0;

/** A Supabase-kliens (egyszer jön létre). */
export function ugyfel() {
  if (!ugyfelIgeret) {
    ugyfelIgeret = (async () => {
      let beallitas;
      try {
        beallitas = await import('./supabase-beallitas.js');
      } catch {
        throw new Error('Hiányzik az app beállítása (supabase-beallitas.js).');
      }
      if (!globalThis.supabase?.createClient) throw new Error('A Supabase-könyvtár nem töltődött be.');
      const sb = globalThis.supabase.createClient(beallitas.SUPABASE_URL, beallitas.SUPABASE_KULCS, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storageKey: 'penzugy-belepes',
        },
      });
      // Ha a Supabase maga lépteti ki a felhasználót (pl. a munkamenetet máshonnan visszavonták),
      // az app visszavált a belépő képernyőre. A saját kilépésünknél ez nem kell.
      sb.auth.onAuthStateChange((esemeny) => {
        if (esemeny === 'SIGNED_OUT' && !sajatKilepes) kileptetes('A belépés lejárt, lépj be újra.');
      });
      return sb;
    })();
    ugyfelIgeret.catch(() => {
      ugyfelIgeret = null; // a következő hívás újrapróbálja
    });
  }
  return ugyfelIgeret;
}

export function kileptetes(uzenet) {
  dispatchEvent(new CustomEvent(KILEPTETVE_ESEMENY, { detail: { uzenet } }));
}

/** A saját kilépésünk alatt a Supabase „kiléptetve” jelzése nem számít váratlannak. */
export async function sajatKilepesKozben(muvelet) {
  sajatKilepes++;
  try {
    return await muvelet();
  } finally {
    sajatKilepes--;
  }
}

/** Hálózati (átmeneti) hiba-e a Supabase Auth hibája: ilyenkor a mentett belépéssel megyünk tovább. */
export function halozatiHiba(hiba) {
  return Boolean(hiba) && (hiba.name === 'AuthRetryableFetchError' || !hiba.status || hiba.status >= 500);
}

/**
 * Egy adatbázis-függvény hívása. Az eredmény formája ugyanaz, mint a régi api() függvényé:
 * { allapot, adat, offline }. allapot: 200 siker, 0 + offline: nem érhető el a szerver,
 * 401: nincs (érvényes) belépés, 403: a fiók nem fér hozzá az adatokhoz.
 */
export async function rpc(nev, parameterek, { idokorlatMs = 0 } = {}) {
  let sb;
  try {
    sb = await ugyfel();
  } catch (e) {
    return { allapot: 0, adat: { hiba: e.message }, offline: true };
  }

  // Lejárt belépésnél a supabase-js előbb megújítja; ha ez a hálózat miatt nem megy, a kérés
  // belépés nélkül menne el (és kiléptetné a felhasználót), ezért inkább offline-nak számít.
  const { data: munkamenet, error: munkamenetHiba } = await sb.auth.getSession();
  if (!munkamenet.session) {
    if (halozatiHiba(munkamenetHiba)) return { allapot: 0, adat: { hiba: 'A szerver nem érhető el.' }, offline: true };
    kileptetes('A belépés lejárt, lépj be újra.');
    return { allapot: 401, adat: { hiba: 'Nincs belépve.' }, offline: false };
  }

  let keres = parameterek === undefined ? sb.rpc(nev) : sb.rpc(nev, parameterek);
  const vezerlo = idokorlatMs > 0 ? new AbortController() : null;
  const idozito = vezerlo ? setTimeout(() => vezerlo.abort(), idokorlatMs) : null;
  if (vezerlo) keres = keres.abortSignal(vezerlo.signal);
  try {
    const { data, error, status } = await keres;
    if (!error) {
      if (data === null || typeof data !== 'object') {
        return { allapot: 0, adat: { hiba: 'Érvénytelen válasz a szervertől.' }, offline: true };
      }
      return { allapot: 200, adat: data, offline: false };
    }
    // Nincs válasz (nincs net, időtúllépés), vagy nem a Supabase válaszolt (pl. wifi-bejelentkező oldal).
    if (!status || status === 200) return { allapot: 0, adat: { hiba: 'A szerver nem érhető el.' }, offline: true };
    if (status === 401 || error.hint === 'aal2' || error.hint === 'kileptetve') {
      const uzenet = {
        aal2: 'Lépj be újra, a hitelesítő app kódjával.',
        kileptetve: 'Ezt az eszközt kiléptették. Lépj be újra.',
      }[error.hint] ?? 'A belépés lejárt, lépj be újra.';
      kileptetes(uzenet);
      return { allapot: 401, adat: { hiba: uzenet }, offline: false };
    }
    return { allapot: status, adat: { hiba: error.message || `Szerverhiba (${status})` }, offline: false };
  } finally {
    clearTimeout(idozito);
  }
}
