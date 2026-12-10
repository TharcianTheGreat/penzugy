// localStorage apró kényelmi adatokhoz (pl. a belépett e-mail-cím offline induláshoz).
// A valódi adatok az IndexedDB-be kerülnek (3. lépés). Minden hívás hibatűrő.

const ELOTAG = 'penzugy.';

export function helyiOlvas(kulcs, alap = null) {
  try {
    const ertek = localStorage.getItem(ELOTAG + kulcs);
    return ertek === null ? alap : JSON.parse(ertek);
  } catch {
    return alap;
  }
}

export function helyiIr(kulcs, ertek) {
  try {
    if (ertek === null || ertek === undefined) {
      localStorage.removeItem(ELOTAG + kulcs);
    } else {
      localStorage.setItem(ELOTAG + kulcs, JSON.stringify(ertek));
    }
  } catch {
    // privát mód vagy tiltott tárhely: nem baj, csak nem emlékszik
  }
}
