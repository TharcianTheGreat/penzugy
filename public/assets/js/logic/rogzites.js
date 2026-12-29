// A bontásos rögzítés számolásai. Tiszta függvények, DOM nélkül (node --test).
//
// Modell:
// - Bontás: minden sor összegét külön kell beírni, a sorok nem vonnak le egymásból. Ha a végösszeg
//   nincs beírva, az a bontások összege; ha be van írva és eltér tőlük, az hiba (a mentés előtt jelezzük).
//   Kivétel: egyetlen, összeg nélküli bontássor a teljes végösszeget kapja (egy kategóriás blokk).
// - Fizetés: az ELSŐ sor a „maradék”: összege végösszeg − a többi sor, így az utolsót nem kell beírni.

import { forint } from './penz.js';

const MAX_JEGY = 12;

/** Új bontás- vagy fizetési sor. */
export function ujSor(extra = {}) {
  return { id: crypto.randomUUID(), osszeg: null, ...extra };
}

/** A fizetési sorok a maradékkal kitöltve: az első sor összege a végösszeg és a többi különbsége. */
export function maradekkal(vegosszeg, sorok) {
  const tobbi = sorok.slice(1).reduce((s, r) => s + (r.osszeg ?? 0), 0);
  return sorok.map((r, i) =>
    i === 0 ? { ...r, osszeg: (vegosszeg ?? 0) - tobbi, maradek: true } : { ...r, maradek: false }
  );
}

/**
 * Az űrlap számolt értékei: a végösszeg (beírt, vagy a bontások összege), a bontássorok (az egyetlen,
 * összeg nélküli sor „egesz” jelzéssel a végösszeget kapja), az eltérés és a fizetési sorok maradékkal.
 */
export function szamitas(a) {
  const beirt = a.vegosszeg ?? null;
  const egesz = a.tetelek.length === 1 && a.tetelek[0].osszeg === null;
  let tetelek;
  let vegosszeg;
  let bontasOsszeg;
  if (egesz) {
    tetelek = [{ ...a.tetelek[0], osszeg: beirt, egesz: true }];
    vegosszeg = beirt;
    bontasOsszeg = beirt ?? 0;
  } else {
    tetelek = a.tetelek.map((t) => ({ ...t, egesz: false }));
    bontasOsszeg = tetelek.reduce((s, t) => s + (t.osszeg ?? 0), 0);
    vegosszeg = beirt ?? (bontasOsszeg > 0 ? bontasOsszeg : null);
  }
  return {
    vegosszeg,
    // A végösszeg a bontásokból jön (nincs beírva).
    auto: beirt === null && !egesz,
    tetelek,
    bontasOsszeg,
    // Pozitív: a bontások többek a beírt végösszegnél; negatív: kevesebbek.
    elteres: beirt === null || egesz ? 0 : bontasOsszeg - beirt,
    fizetesek: maradekkal(vegosszeg, a.fizetesek),
  };
}

/**
 * Számbillentyűzet: a gomb hatása egy összegre. Gombok: '0'–'9', '00', 'vissza', 'torol'.
 * Eredmény: egész szám vagy null (üres).
 */
export function billentyu(ertek, gomb) {
  if (gomb === 'torol') return null;
  if (gomb === 'vissza') {
    if (ertek === null || ertek < 10) return null;
    return Math.floor(ertek / 10);
  }
  if (!/^(\d|00)$/.test(gomb)) return ertek;
  const szoveg = String(ertek ?? '') + gomb;
  const tiszta = szoveg.replace(/^0+(?=\d)/, '');
  if (tiszta.length > MAX_JEGY) return ertek;
  return Number(tiszta);
}

/**
 * Mentés előtti ellenőrzés a szamitas() eredményén.
 * Eredmény: { hibak: [szöveg], bontas: {hiba}, fizetes: {hiba} } – a bontas/fizetes.hiba a piros sávba megy.
 */
export function ellenorzes({ tipus, vegosszeg, tetelek, fizetesek, bontasOsszeg = 0, elteres = 0 }) {
  const hibak = [];
  const eredmeny = { hibak, bontas: { hiba: null }, fizetes: { hiba: null } };
  if (!(vegosszeg > 0)) {
    hibak.push('Add meg a végösszeget vagy a bontások összegét.');
    return eredmeny;
  }

  if (!tetelek.length) hibak.push('Legalább egy bontássor kell.');
  tetelek.forEach((t, i) => {
    if (!t.kategoria_id) hibak.push(`A(z) ${i + 1}. bontássorhoz válassz kategóriát.`);
    if (!t.egesz && t.osszeg === null) hibak.push(`A(z) ${i + 1}. bontássor összege hiányzik.`);
    else if (!t.egesz && !(t.osszeg > 0)) hibak.push(`A(z) ${i + 1}. bontássor összege nem lehet 0.`);
  });
  if (elteres !== 0) {
    eredmeny.bontas.hiba = elteres > 0
      ? `A bontások összege ${forint(bontasOsszeg)}: ${forint(elteres)}-tal több a végösszegnél.`
      : `A bontások összege ${forint(bontasOsszeg)}: még ${forint(-elteres)} hiányzik a végösszegből.`;
    hibak.push(eredmeny.bontas.hiba);
  }

  const hova = tipus === 'bevetel' ? 'érkezési' : 'fizetési';
  if (!fizetesek.length) hibak.push(`Legalább egy ${hova} sor kell.`);
  fizetesek.forEach((f, i) => {
    if (!f.tarca_id) hibak.push(`A(z) ${i + 1}. ${hova} sorhoz válassz tárcát.`);
    if (i > 0 && !(f.osszeg > 0)) hibak.push(`A(z) ${i + 1}. ${hova} sor összege hiányzik.`);
  });
  const elsoFizetes = fizetesek[0]?.osszeg ?? 0;
  if (fizetesek.length > 1 && elsoFizetes <= 0) {
    eredmeny.fizetes.hiba = elsoFizetes < 0
      ? `A ${hova} sorok ${forint(-elsoFizetes)}-tal többek a végösszegnél.`
      : `A ${hova} sorok kiadják a teljes összeget, az első sorra nem marad semmi.`;
    hibak.push(eredmeny.fizetes.hiba);
  }
  return eredmeny;
}

/** Az űrlap állapotából a szinkronizálható tranzakció-rekord. */
export function tranzakcioRekord(a, most = new Date()) {
  const { vegosszeg, tetelek, fizetesek } = szamitas(a);
  return {
    id: a.id,
    tipus: a.tipus,
    datum: a.datum,
    bolt_id: a.bolt_id ?? null,
    vegosszeg,
    megjegyzes: a.megjegyzes?.trim() || null,
    letrehozva: a.letrehozva ?? most.toISOString(),
    tetelek: tetelek.map((t, i) => ({
      id: t.id,
      kategoria_id: t.kategoria_id,
      osszeg: t.osszeg,
      megjegyzes: null,
      sorrend: i,
      cimkek: [...new Set(t.cimkek ?? [])],
    })),
    fizetesek: fizetesek.map((f) => ({ id: f.id, tarca_id: f.tarca_id, osszeg: f.osszeg })),
  };
}

/**
 * Meglévő tranzakcióból szerkeszthető űrlapállapot. Ha meg van adva az élő címkék azonosítóinak
 * halmaza, a törölt címkék lekerülnek a sorokról (mentéskor így a tételről is).
 */
export function allapotRekordbol(t, eloCimkek = null) {
  const cimkeSzuro = (c) => !eloCimkek || eloCimkek.has(c);
  return {
    id: t.id,
    tipus: t.tipus,
    datum: t.datum,
    bolt_id: t.bolt_id,
    vegosszeg: t.vegosszeg,
    megjegyzes: t.megjegyzes ?? '',
    letrehozva: t.letrehozva,
    // Egyetlen bontássornál az összeg üresen marad: így a végösszeg módosítása azt is viszi.
    tetelek: [...t.tetelek]
      .sort((a, b) => a.sorrend - b.sorrend)
      .map((s) => ({
        id: s.id, kategoria_id: s.kategoria_id, osszeg: t.tetelek.length === 1 ? null : s.osszeg,
        cimkek: (s.cimkek ?? []).filter(cimkeSzuro), alapbol: false,
      })),
    // A fizetési soroknak nincs tárolt sorrendje: a legnagyobb kerül előre, az lesz a maradék sor.
    fizetesek: [...t.fizetesek]
      .sort((a, b) => b.osszeg - a.osszeg)
      .map((f) => ({ id: f.id, tarca_id: f.tarca_id, osszeg: f.osszeg, alapbol: false })),
  };
}

// Dátumok (helyi idő szerint) ------------------------------------------------------------

export function datumISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function napEltolas(iso, napok) {
  const [e, h, n] = iso.split('-').map(Number);
  return datumISO(new Date(e, h - 1, n + napok));
}

const DATUM_SZOVEG = new Intl.DateTimeFormat('hu-HU', { month: 'short', day: 'numeric', weekday: 'long' });

/** '2026-11-27' → 'nov. 27., péntek' */
export function datumSzoveg(iso) {
  const [e, h, n] = iso.split('-').map(Number);
  return DATUM_SZOVEG.format(new Date(e, h - 1, n));
}

// Javaslatok -------------------------------------------------------------------------------

/** A legutóbb használt boltok (legfeljebb n), nem archiváltak; ha kevés, ábécé szerint kiegészítve. */
export function legutobbiBoltok(tranzakciok, boltok, n = 6) {
  const elo = new Map(boltok.filter((b) => !b.torolve && !b.archivalt).map((b) => [b.id, b]));
  const sorrend = [...tranzakciok]
    .filter((t) => !t.torolve && t.bolt_id)
    .sort((a, b) => (b.letrehozva ?? '').localeCompare(a.letrehozva ?? ''));
  const eredmeny = [];
  for (const t of sorrend) {
    const b = elo.get(t.bolt_id);
    if (b && !eredmeny.includes(b)) eredmeny.push(b);
    if (eredmeny.length >= n) return eredmeny;
  }
  const rendezo = new Intl.Collator('hu');
  for (const b of [...elo.values()].sort((a, c) => rendezo.compare(a.nev, c.nev))) {
    if (!eredmeny.includes(b)) eredmeny.push(b);
    if (eredmeny.length >= n) break;
  }
  return eredmeny;
}

/**
 * Alapértelmezett tárca: a legutóbbi tranzakció fő (legnagyobb) fizetési tárcája, különben az első tárca.
 * (A fizetési soroknak nincs tárolt sorrendje, ezért nem az „első” sor számít.)
 */
export function alapTarca(tranzakciok, tarcak) {
  const elo = new Set(tarcak.filter((t) => !t.torolve && !t.archivalt).map((t) => t.id));
  const foTarca = (t) => [...(t.fizetesek ?? [])].sort((a, b) => b.osszeg - a.osszeg)[0]?.tarca_id;
  const utolso = [...tranzakciok]
    .filter((t) => !t.torolve)
    .sort((a, b) => (b.letrehozva ?? '').localeCompare(a.letrehozva ?? ''))
    .find((t) => elo.has(foTarca(t)));
  if (utolso) return foTarca(utolso);
  return [...tarcak.filter((t) => elo.has(t.id))].sort((a, b) => (a.sorrend ?? 0) - (b.sorrend ?? 0))[0]?.id ?? null;
}
