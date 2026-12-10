// API-hívások: azonos eredet, a szerveroldali CSRF-ellenőrzéshez szükséges fejlécekkel.
// Eredmény: { allapot, adat, offline }. Az allapot 0, ha a szerver nem érhető el.

export const KILEPTETVE_ESEMENY = 'penzugy:kileptetve';

export async function api(utvonal, { metodus = 'GET', adat } = {}) {
  const beallitas = { method: metodus, credentials: 'same-origin', cache: 'no-store', headers: {} };
  if (metodus !== 'GET') {
    beallitas.headers['X-Requested-With'] = 'penzugy';
    beallitas.headers['Content-Type'] = 'application/json';
    beallitas.body = JSON.stringify(adat ?? {});
  }

  let valasz;
  try {
    valasz = await fetch('api/' + utvonal, beallitas);
  } catch {
    return { allapot: 0, adat: { hiba: 'A szerver nem érhető el.' }, offline: true };
  }

  let json;
  try {
    json = await valasz.json();
  } catch {
    json = { hiba: 'Érvénytelen válasz a szervertől.' };
  }

  // Lejárt vagy visszavont token: az app visszavált a belépő képernyőre.
  if (valasz.status === 401 && utvonal !== 'belepes.php' && utvonal !== 'en.php') {
    dispatchEvent(new CustomEvent(KILEPTETVE_ESEMENY));
  }
  return { allapot: valasz.status, adat: json, offline: false };
}
