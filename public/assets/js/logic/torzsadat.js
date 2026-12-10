// Törzsadatok: rendezés, kategóriafa, névellenőrzés. Tiszta függvények, DOM nélkül (node --test).

export const TARCA_TIPUSOK = [
  { kulcs: 'keszpenz', nev: 'Készpénz', ikon: '💵' },
  { kulcs: 'bankszamla', nev: 'Bankszámla', ikon: '🏦' },
  { kulcs: 'hitelkartya', nev: 'Hitelkártya', ikon: '💳' },
  { kulcs: 'megtakaritas', nev: 'Megtakarítás', ikon: '🐷' },
  { kulcs: 'szep', nev: 'SZÉP-kártya', ikon: '🍴' },
  { kulcs: 'egyeb', nev: 'Egyéb', ikon: '👛' },
];

export function tarcaTipus(kulcs) {
  return TARCA_TIPUSOK.find((t) => t.kulcs === kulcs) ?? TARCA_TIPUSOK.at(-1);
}

/** Választható színek (kategória, címke). */
export const SZINEK = [
  '#16a34a', '#0d9488', '#0891b2', '#2563eb', '#4f46e5', '#7c3aed',
  '#9333ea', '#db2777', '#e11d48', '#dc2626', '#ea580c', '#d97706',
  '#ca8a04', '#65a30d', '#a16207', '#475569',
];

/** Gyakori kategóriaikonok a választóhoz (emoji). Saját is megadható. */
export const IKONOK = [
  '🛒', '🧽', '🧴', '🏠', '💡', '🚗', '⛽', '🚌', '🍽️', '☕', '💊', '🩺',
  '👕', '👟', '🧸', '🎒', '🎬', '🎮', '📚', '✈️', '🏖️', '🎁', '🛡️', '🐾',
  '💼', '🧾', '👪', '📈', '💰', '📱', '💻', '🔧', '🌱', '🍺', '🚬', '💇',
  '🏋️', '⚽', '🎵', '📦',
];

const RENDEZO = new Intl.Collator('hu', { sensitivity: 'base', numeric: true });

/** Sorrend szerint, azon belül név szerint (magyar ábécé). Nem módosítja a bemenetet. */
export function rendezes(lista) {
  return [...lista].sort((a, b) => (a.sorrend ?? 0) - (b.sorrend ?? 0) || RENDEZO.compare(a.nev ?? '', b.nev ?? ''));
}

/** Név szerint (magyar ábécé). */
export function nevSzerint(lista) {
  return [...lista].sort((a, b) => RENDEZO.compare(a.nev ?? '', b.nev ?? ''));
}

/** A következő sorrendérték egy listában: a legnagyobb + 10 (így később közé is lehet sorolni). */
export function kovetkezoSorrend(lista) {
  return lista.reduce((max, r) => Math.max(max, r.sorrend ?? 0), 0) + 10;
}

/**
 * Kategóriafa egy típusra: főkategóriák rendezve, mindegyikben az alkategóriái.
 * Az archivált főkategória az alkategóriáival együtt rejtett (hacsak nem archivalttal).
 * Az árva alkategória (törölt vagy hiányzó szülő) főkategóriaként jelenik meg, hogy ne vesszen el.
 */
export function kategoriaFa(kategoriak, { tipus, archivalttal = false } = {}) {
  const elo = kategoriak.filter((k) => !k.torolve && (!tipus || k.tipus === tipus));
  const idk = new Set(elo.map((k) => k.id));
  const lathato = (k) => archivalttal || !k.archivalt;
  const fok = elo.filter((k) => (!k.szulo_id || !idk.has(k.szulo_id)) && lathato(k));
  return rendezes(fok).map((fo) => ({
    ...fo,
    alok: rendezes(elo.filter((k) => k.szulo_id === fo.id && lathato(k))),
  }));
}

/** A kategória teljes neve: "Rezsi › Áram". */
export function kategoriaTeljesNev(kategoria, kategoriak) {
  if (!kategoria) return '';
  const szulo = kategoria.szulo_id ? kategoriak.find((k) => k.id === kategoria.szulo_id) : null;
  return szulo ? `${szulo.nev} › ${kategoria.nev}` : kategoria.nev;
}

/** A megjelenítendő ikon: a sajátja, vagy alkategóriánál a szülőé. */
export function kategoriaIkon(kategoria, kategoriak) {
  if (!kategoria) return '';
  if (kategoria.ikon) return kategoria.ikon;
  const szulo = kategoria.szulo_id ? kategoriak.find((k) => k.id === kategoria.szulo_id) : null;
  return szulo?.ikon ?? '🏷️';
}

/** Névellenőrzés: hibaüzenet vagy null. */
export function nevHiba(nev, max) {
  const tiszta = (nev ?? '').trim();
  if (!tiszta) return 'Add meg a nevet.';
  if (tiszta.length > max) return `Legfeljebb ${max} karakter lehet.`;
  return null;
}

function nevKulcs(nev) {
  return (nev ?? '').trim().toLocaleLowerCase('hu');
}

/**
 * Van-e már ugyanilyen nevű (kis- és nagybetűtől függetlenül) nem törölt rekord ugyanabban a körben.
 * A kör a csoportositas függvény értéke (pl. kategóriánál típus + szülő).
 */
export function nevUtkozik(lista, rekord, csoportositas = () => '') {
  const kulcs = nevKulcs(rekord.nev);
  const kor = csoportositas(rekord);
  return lista.some((r) => !r.torolve && r.id !== rekord.id && nevKulcs(r.nev) === kulcs && csoportositas(r) === kor);
}
