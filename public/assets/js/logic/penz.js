// Pénzösszegek: egész számok a pénznem legkisebb egységében (forintnál forint). Nincs lebegőpont.

// useGrouping: 'always' → a négyjegyű összeg is tagolt ("1 500"), így a számoszlopok egységesek.
const FORMAZO = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 0, useGrouping: 'always' });

/** 12345 → "12 345 Ft" (a szóköz nem törhető). */
export function forint(osszeg) {
  if (!Number.isInteger(osszeg)) return '';
  return FORMAZO.format(osszeg) + ' Ft';
}

/** Csak a szám, ezres tagolással: 12345 → "12 345". */
export function tagolt(osszeg) {
  return Number.isInteger(osszeg) ? FORMAZO.format(osszeg) : '';
}

/**
 * Begépelt összeg → egész szám, vagy null, ha nem értelmezhető.
 * Elfogadja a szóközös, pontos tagolást és az előjelet: "12 345", "-1.500", "+300".
 */
export function osszegBeolvasas(szoveg, { negativ = false } = {}) {
  if (typeof szoveg !== 'string') return null;
  const tiszta = szoveg.replace(/[\s  .]/g, '').replace(/Ft$/i, '');
  if (!/^[+-]?\d{1,15}$/.test(tiszta)) return null;
  const ertek = Number(tiszta);
  if (!Number.isSafeInteger(ertek)) return null;
  if (!negativ && ertek < 0) return null;
  return ertek === 0 ? 0 : ertek; // -0 helyett 0
}
