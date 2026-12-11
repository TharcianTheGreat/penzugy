// API-hívások: azonos eredet, a szerveroldali CSRF-ellenőrzéshez szükséges fejlécekkel.
// Eredmény: { allapot, adat, offline }. Az allapot 0 és offline = true, ha a szerver nem érhető el,
// nem válaszol időben, vagy a 2xx-es válasz nem a szervertől jött (pl. wifi-bejelentkező oldal).

export const KILEPTETVE_ESEMENY = 'penzugy:kileptetve';

export async function api(utvonal, { metodus = 'GET', adat, idokorlatMs = 0, tomorites = false } = {}) {
  // A saját fejlécet a szerver minden kérésnél megköveteli (a GET-nél is: így a böngészőbe beírt
  // API-cím nem ad ki adatot).
  const beallitas = { method: metodus, credentials: 'same-origin', cache: 'no-store', headers: { 'X-Requested-With': 'penzugy' } };
  if (metodus !== 'GET') {
    beallitas.headers['Content-Type'] = 'application/json';
    beallitas.body = JSON.stringify(adat ?? {});
    // Nagy adatnál (mentés visszatöltése) gzip-pel tömörítve küldjük: így a tárhely feltöltési
    // korlátja (post_max_size) sokkal később jön el (E1).
    if (tomorites && typeof CompressionStream === 'function') {
      const folyam = new Blob([beallitas.body]).stream().pipeThrough(new CompressionStream('gzip'));
      beallitas.body = await new Response(folyam).blob();
      beallitas.headers['X-Tomorites'] = 'gzip';
    }
  }
  const vezerlo = idokorlatMs > 0 ? new AbortController() : null;
  const idozito = vezerlo ? setTimeout(() => vezerlo.abort(), idokorlatMs) : null;
  if (vezerlo) beallitas.signal = vezerlo.signal;

  try {
    let valasz;
    try {
      valasz = await fetch('api/' + utvonal, beallitas);
    } catch {
      return { allapot: 0, adat: { hiba: 'A szerver nem érhető el.' }, offline: true };
    }

    let json = null;
    try {
      json = await valasz.json();
    } catch {
      // nem JSON, vagy közben lejárt az időkorlát
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      if (valasz.ok) {
        return { allapot: 0, adat: { hiba: 'Érvénytelen válasz a szervertől (pl. wifi-bejelentkező oldal).' }, offline: true };
      }
      json = { hiba: `Szerverhiba (${valasz.status})` };
    }

    // Lejárt vagy visszavont token: az app visszavált a belépő képernyőre.
    if (valasz.status === 401 && utvonal !== 'belepes.php' && utvonal !== 'en.php') {
      dispatchEvent(new CustomEvent(KILEPTETVE_ESEMENY));
    }
    return { allapot: valasz.status, adat: json, offline: false };
  } finally {
    clearTimeout(idozito);
  }
}
