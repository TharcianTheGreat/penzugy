// Tárcaegyenlegek és havi költés. Tiszta függvények, DOM nélkül (node --test).
//
// Egyenleg = nyitó egyenleg + bevételek fizetési sorai − kiadások fizetési sorai
//            + bejövő átvezetések − kimenő átvezetések   (a törölt tételek nélkül).
// Alapból a mai napig (beleértve) számol; a jövőbeli dátumú tételek külön összegként jönnek vissza.

/**
 * @returns {Map<string, {egyenleg: number, jovobeli: number}>} tárcánként
 */
export function tarcaEgyenlegek({ tarcak, tranzakciok, atvezetesek }, ma) {
  const e = new Map(tarcak.filter((t) => !t.torolve).map((t) => [t.id, { egyenleg: t.nyito_egyenleg ?? 0, jovobeli: 0 }]));
  const hozzaad = (tarcaId, osszeg, datum) => {
    const sor = e.get(tarcaId);
    if (!sor) return;
    if (ma && datum > ma) sor.jovobeli += osszeg;
    else sor.egyenleg += osszeg;
  };
  for (const t of tranzakciok) {
    if (t.torolve) continue;
    const elojel = t.tipus === 'bevetel' ? 1 : -1;
    for (const f of t.fizetesek) hozzaad(f.tarca_id, elojel * f.osszeg, t.datum);
  }
  for (const a of atvezetesek) {
    if (a.torolve) continue;
    hozzaad(a.honnan_tarca_id, -a.osszeg, a.datum);
    hozzaad(a.hova_tarca_id, a.osszeg, a.datum);
  }
  return e;
}

/** A csoport tárcái (null csoport = minden nem törölt tárca). */
export function csoportTarcai(csoport, tarcak) {
  const elo = tarcak.filter((t) => !t.torolve);
  if (!csoport) return elo;
  const tagok = new Set(csoport.tagok ?? []);
  return elo.filter((t) => tagok.has(t.id));
}

// Hónapok ------------------------------------------------------------------------------

export function honapEltolas(honap, db) {
  const [e, h] = honap.split('-').map(Number);
  const d = new Date(e, h - 1 + db, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const HONAP_NEV = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long' });
export function honapSzoveg(honap) {
  const [e, h] = honap.split('-').map(Number);
  return HONAP_NEV.format(new Date(e, h - 1, 1));
}

export function honapHatarai(honap) {
  const [e, h] = honap.split('-').map(Number);
  const utolso = new Date(e, h, 0).getDate();
  return { tol: `${honap}-01`, ig: `${honap}-${String(utolso).padStart(2, '0')}` };
}

// Arányos szétosztás -------------------------------------------------------------------

/**
 * Egész szám szétosztása súlyok arányában, a legnagyobb maradék módszerével, így a részek összege
 * pontosan az egész. Pl. 15 000 a [11 250, 4 200, 3 000] súlyokkal → [9 146, 3 415, 2 439].
 */
export function aranyosan(egesz, sulyok) {
  const ossz = sulyok.reduce((s, x) => s + x, 0);
  if (!ossz) return sulyok.map(() => 0);
  const nyers = sulyok.map((s) => (egesz * s) / ossz);
  const reszek = nyers.map(Math.floor);
  let maradek = egesz - reszek.reduce((s, x) => s + x, 0);
  const sorrend = nyers.map((n, i) => [n - Math.floor(n), i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of sorrend) {
    if (maradek <= 0) break;
    reszek[i]++;
    maradek--;
  }
  return reszek;
}

/**
 * Egy tranzakció bontássorainak a csoportra eső része. Ha nincs csoportszűrés (tarcaHalmaz null),
 * a bontássorok teljes összege; különben a csoport tárcáiból fizetett rész, arányosan szétosztva.
 */
export function csoportReszek(t, tarcaHalmaz) {
  if (!tarcaHalmaz) return t.tetelek.map((s) => s.osszeg);
  const fizetett = t.fizetesek.filter((f) => tarcaHalmaz.has(f.tarca_id)).reduce((s, f) => s + f.osszeg, 0);
  if (fizetett === 0) return t.tetelek.map(() => 0);
  if (fizetett === t.vegosszeg) return t.tetelek.map((s) => s.osszeg);
  return aranyosan(fizetett, t.tetelek.map((s) => s.osszeg));
}

/**
 * Havi összeg főkategóriánként (az alkategóriák a főkategóriába gördülnek fel).
 * @returns {{ osszesen: number, kategoriak: Array<{id, nev, ikon, szin, osszeg, alok: Array<{id, nev, osszeg}>}> }}
 *   csökkenő összeg szerint; a 0 összegűek nélkül.
 */
export function haviKategoriank({ tranzakciok, kategoriak }, honap, { tipus = 'kiadas', tarcaHalmaz = null } = {}) {
  const { tol, ig } = honapHatarai(honap);
  const kat = new Map(kategoriak.map((k) => [k.id, k]));
  const fok = new Map();
  let osszesen = 0;
  for (const t of tranzakciok) {
    if (t.torolve || t.tipus !== tipus || t.datum < tol || t.datum > ig) continue;
    const reszek = csoportReszek(t, tarcaHalmaz);
    t.tetelek.forEach((s, i) => {
      const ertek = reszek[i];
      if (!ertek) return;
      const k = kat.get(s.kategoria_id);
      const fo = k?.szulo_id && kat.has(k.szulo_id) ? kat.get(k.szulo_id) : k;
      const foId = fo?.id ?? 'ismeretlen';
      if (!fok.has(foId)) {
        fok.set(foId, { id: foId, nev: fo?.nev ?? 'Ismeretlen kategória', ikon: fo?.ikon ?? '❓', szin: fo?.szin ?? null, osszeg: 0, alok: new Map() });
      }
      const sor = fok.get(foId);
      sor.osszeg += ertek;
      const alId = k?.id ?? 'ismeretlen';
      const al = sor.alok.get(alId) ?? { id: alId, nev: k && k.id !== foId ? k.nev : `${sor.nev} (általános)`, osszeg: 0 };
      al.osszeg += ertek;
      sor.alok.set(alId, al);
      osszesen += ertek;
    });
  }
  const lista = [...fok.values()]
    .map((f) => ({ ...f, alok: [...f.alok.values()].sort((a, b) => b.osszeg - a.osszeg) }))
    .sort((a, b) => b.osszeg - a.osszeg);
  return { osszesen, kategoriak: lista };
}
