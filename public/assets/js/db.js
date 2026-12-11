// Helyi adattár (IndexedDB). A szerver adatainak másolata + a kimenő sor a még fel nem töltött
// változásokról. Minden helyi mentés egy IndexedDB-tranzakcióban kerül a tárba és a kimenő sorba.
import { deleteDB, openDB } from 'idb';
import { hibasLeiras, kovetkezoModositas } from './logic/kimeno.js';
import { helyiIr, helyiOlvas } from './helyi.js';

const DB_NEV = 'penzugy';
const DB_VERZIO = 1;

export const TIPUSOK = ['tarca', 'tarca_csoport', 'kategoria', 'bolt', 'cimke', 'tranzakcio', 'atvezetes', 'csatolmany'];

let dbIgeret = null;

export function adatbazis() {
  dbIgeret ??= openDB(DB_NEV, DB_VERZIO, {
    upgrade(db) {
      for (const tipus of TIPUSOK) {
        const tar = db.createObjectStore(tipus, { keyPath: 'id' });
        if (tipus === 'tranzakcio' || tipus === 'atvezetes') tar.createIndex('datum', 'datum');
        if (tipus === 'csatolmany') tar.createIndex('tranzakcio_id', 'tranzakcio_id');
      }
      // kulcs = "<tipus>:<id>"; egy rekordnak mindig csak a legutolsó változata vár feltöltésre.
      db.createObjectStore('kimeno', { keyPath: 'kulcs' }).createIndex('sorszam', 'sorszam');
      db.createObjectStore('meta');
      db.createObjectStore('fotosor', { keyPath: 'id' }); // 5. lépés
    },
    blocking() {
      // Egy másik lap újabb adatbázis-verziót nyitna: engedjük át.
      dbIgeret?.then((db) => db.close());
      dbIgeret = null;
    },
  });
  return dbIgeret;
}

// Változásértesítés ----------------------------------------------------------------

const figyelok = new Set();

/** Feliratkozás a helyi adatváltozásokra. A függvény {tipusok: Set, forras: 'helyi'|'szerver'} objektumot kap. */
export function valtozasFigyeles(f) {
  figyelok.add(f);
  return () => figyelok.delete(f);
}

function ertesites(tipusok, forras) {
  const esemeny = { tipusok: new Set(tipusok), forras };
  figyelok.forEach((f) => f(esemeny));
}

// Olvasás ----------------------------------------------------------------------------

/** Egy típus összes rekordja; a törölt jelölésűek alapból nélkül. */
export async function osszes(tipus, { torolttel = false } = {}) {
  const sorok = await (await adatbazis()).getAll(tipus);
  return torolttel ? sorok : sorok.filter((s) => !s.torolve);
}

export async function egy(tipus, id) {
  return (await adatbazis()).get(tipus, id);
}

export async function metaOlvas(kulcs) {
  return (await adatbazis()).get('meta', kulcs);
}

export async function metaIr(kulcs, ertek) {
  return (await adatbazis()).put('meta', ertek, kulcs);
}

// Helyi írás --------------------------------------------------------------------------

/**
 * Létrehozás vagy módosítás. Kitölti az azonosítót (ha nincs), a módosítás idejét és a törölt jelzőt,
 * majd egy tranzakcióban menti a tárba és a kimenő sorba. A mentett rekordot adja vissza.
 */
export async function mentes(tipus, rekord) {
  if (!TIPUSOK.includes(tipus) || tipus === 'csatolmany') throw new Error('Nem menthető típus: ' + tipus);
  const alap = jolFormalt({
    ...rekord,
    id: rekord.id ?? crypto.randomUUID(),
    torolve: Boolean(rekord.torolve),
  });
  // Törölt tranzakció még fel nem töltött fotói sem kellenek már (a szerver úgyis elutasítaná őket).
  const fotokTorlese = tipus === 'tranzakcio' && alap.torolve;
  const db = await adatbazis();
  const tx = db.transaction([tipus, 'kimeno', ...(fotokTorlese ? ['fotosor'] : [])], 'readwrite');
  const elozo = await tx.objectStore(tipus).get(alap.id);
  const mentendo = { ...alap, modositva: modositasIdo(elozo?.modositva) };
  const kimeno = tx.objectStore('kimeno');
  const kulcs = `${tipus}:${mentendo.id}`;
  const meglevo = await kimeno.get(kulcs);
  let sorszam = meglevo?.sorszam;
  if (sorszam === undefined) {
    const utolso = await kimeno.index('sorszam').openCursor(null, 'prev');
    sorszam = (utolso?.value.sorszam ?? 0) + 1;
  }
  await tx.objectStore(tipus).put(mentendo);
  await kimeno.put({ kulcs, tipus, id: mentendo.id, adat: mentendo, sorszam, hiba: null });
  if (fotokTorlese) {
    const fotosor = tx.objectStore('fotosor');
    for (const foto of await fotosor.getAll()) {
      if (foto.tranzakcio_id === mentendo.id) await fotosor.delete(foto.id);
    }
  }
  await tx.done;
  ertesites(fotokTorlese ? [tipus, 'fotosor'] : [tipus], 'helyi');
  return mentendo;
}

// Óraeltérés -------------------------------------------------------------------------------
//
// Az ütközéseket a módosítás ideje dönti el, ezért egy siető vagy késő tablet órája visszaállíthatná
// a javításokat. A szinkron méri, mennyivel jár el a tablet órája a szerverétől; 30 mp felett ezzel
// korrigálunk. A rekord új ideje ráadásul mindig későbbi az előzőnél, így a saját javítás nem vész el.

const ORA_KUSZOB_MS = 30_000;
let oraKorrekcioMs = Number(helyiOlvas('oraKorrekcioMs', 0)) || 0;

/** A szinkron hívja: a tablet órája ennyivel jár a szerverhez képest (ms, negatív: késik). */
export function oraElteresBeallitas(elteresMs) {
  oraKorrekcioMs = Math.abs(elteresMs) >= ORA_KUSZOB_MS ? elteresMs : 0;
  helyiIr('oraKorrekcioMs', oraKorrekcioMs);
}

function modositasIdo(elozo) {
  return kovetkezoModositas(elozo, Date.now() - oraKorrekcioMs);
}

/**
 * A szövegekből a magányos UTF-16 helyettesítő karakterek cseréje (pl. egy félbevágott emoji).
 * Ilyet a szerver JSON-olvasója nem fogad el, és az egész szinkronkérést visszadobná.
 */
function jolFormalt(ertek) {
  if (typeof ertek === 'string') return ertek.toWellFormed ? ertek.toWellFormed() : ertek;
  if (Array.isArray(ertek)) return ertek.map(jolFormalt);
  if (ertek && typeof ertek === 'object' && !(ertek instanceof Blob)) {
    return Object.fromEntries(Object.entries(ertek).map(([k, v]) => [k, jolFormalt(v)]));
  }
  return ertek;
}

/** Törlés jelöléssel (így a törlés is szinkronizálható). */
export async function torles(tipus, id) {
  const rekord = await egy(tipus, id);
  if (!rekord) return null;
  return mentes(tipus, { ...rekord, torolve: true });
}

// Kimenő sor ----------------------------------------------------------------------------

export async function kimenoLista() {
  return (await adatbazis()).getAllFromIndex('kimeno', 'sorszam');
}

export async function kimenoSzam() {
  const lista = await kimenoLista();
  const fotok = await fotosorLista();
  const hibak = [
    ...lista.filter((k) => k.hiba).map((k) => ({ tipus: k.tipus, id: k.id, hiba: k.hiba, ...hibasLeiras(k.tipus, k.adat) })),
    ...fotok.filter((f) => f.hiba).map((f) => ({
      tipus: 'foto',
      id: f.id,
      hiba: f.hiba,
      szoveg: 'Blokkfotó',
      cim: `#/rogzites/${f.tranzakcio_id}`,
    })),
  ];
  return {
    fuggo: lista.filter((k) => !k.hiba).length,
    fotok: fotok.filter((f) => !f.hiba).length,
    hibas: hibak.length,
    hibak,
  };
}

// Fotósor: a még fel nem töltött blokkfotók (Blobként). A tranzakció után töltődnek fel. ------

export async function fotoHozzaadas({ tranzakcio_id, blob, mime }) {
  const rekord = { id: crypto.randomUUID(), tranzakcio_id, blob, mime, letrehozva: new Date().toISOString(), hiba: null };
  await (await adatbazis()).put('fotosor', rekord);
  ertesites(['fotosor'], 'helyi');
  return rekord;
}

export async function fotosorLista(tranzakcioId = null) {
  const lista = await (await adatbazis()).getAll('fotosor');
  return tranzakcioId ? lista.filter((f) => f.tranzakcio_id === tranzakcioId) : lista;
}

export async function fotosorTorles(id) {
  await (await adatbazis()).delete('fotosor', id);
  ertesites(['fotosor'], 'helyi');
}

/** Sikeres feltöltés: kikerül a sorból, a szerver rekordja a csatolmányok közé kerül. */
export async function fotoFeltoltve(id, csatolmany) {
  const db = await adatbazis();
  const tx = db.transaction(['fotosor', 'csatolmany'], 'readwrite');
  await Promise.all([tx.objectStore('fotosor').delete(id), tx.objectStore('csatolmany').put(csatolmany), tx.done]);
  ertesites(['fotosor', 'csatolmany'], 'szerver');
}

export async function fotoHiba(id, uzenet) {
  const db = await adatbazis();
  const foto = await db.get('fotosor', id);
  if (foto) await db.put('fotosor', { ...foto, hiba: uzenet });
  ertesites(['fotosor'], 'szerver');
}

/**
 * A szerver válasza alapján: elfogadva/regebbi → törlés a sorból, hibas → megjelölés,
 * kesobb (átmeneti szerverhiba) → marad a sorban, a következő szinkron újraküldi.
 * Csak akkor nyúl a tételhez, ha közben nem szerkesztették újra (ugyanaz a módosítási idő).
 * A „regebbi” eredménynél a szerver aktuális változata kerül a helyi tárba.
 */
export async function eredmenyekAlkalmazasa(elkuldott, eredmenyek) {
  const db = await adatbazis();
  const tx = db.transaction(['kimeno', ...TIPUSOK], 'readwrite');
  const kimeno = tx.objectStore('kimeno');
  const erintett = new Set();
  for (let i = 0; i < elkuldott.length; i++) {
    const tetel = elkuldott[i];
    const e = eredmenyek[i];
    if (!e) continue;
    const jelenlegi = await kimeno.get(tetel.kulcs);
    if (!jelenlegi || jelenlegi.adat.modositva !== tetel.adat.modositva) continue;
    if (e.eredmeny === 'elfogadva' || e.eredmeny === 'regebbi') {
      await kimeno.delete(tetel.kulcs);
      if (e.eredmeny === 'regebbi' && e.aktualis) {
        await tx.objectStore(tetel.tipus).put(e.aktualis);
        erintett.add(tetel.tipus);
      }
    } else if (e.eredmeny === 'hibas') {
      await kimeno.put({ ...jelenlegi, hiba: e.hiba ?? 'Elutasítva' });
    }
  }
  await tx.done;
  if (erintett.size) ertesites(erintett, 'szerver');
}

/** Az elutasított változások és fotók újraküldése (pl. ha közben a hivatkozott adat felkerült). */
export async function hibasakUjraprobalasa() {
  const db = await adatbazis();
  const tx = db.transaction(['kimeno', 'fotosor'], 'readwrite');
  for (const tetel of await tx.objectStore('kimeno').getAll()) {
    if (tetel.hiba) await tx.objectStore('kimeno').put({ ...tetel, hiba: null });
  }
  for (const foto of await tx.objectStore('fotosor').getAll()) {
    if (foto.hiba) await tx.objectStore('fotosor').put({ ...foto, hiba: null });
  }
  await tx.done;
  ertesites(['fotosor'], 'helyi');
}

/**
 * Az elutasított változások eldobása. Utána teljes újraszinkron kell, hogy a szerver változata kerüljön
 * vissza. A helyi adat addig változatlan marad (offline sem ürül ki az app).
 */
export async function hibasakEldobasa() {
  const db = await adatbazis();
  const tx = db.transaction(['kimeno', 'fotosor', 'meta'], 'readwrite');
  const kimeno = tx.objectStore('kimeno');
  for (const tetel of await kimeno.getAll()) {
    if (tetel.hiba) await kimeno.delete(tetel.kulcs);
  }
  const fotosor = tx.objectStore('fotosor');
  for (const foto of await fotosor.getAll()) {
    if (foto.hiba) await fotosor.delete(foto.id);
  }
  // Egyedi jelző: egy éppen futó szinkronkör a végén nem törölheti (lásd ujraepitesVege).
  await tx.objectStore('meta').put(crypto.randomUUID(), 'ujraepites');
  await tx.done;
  ertesites(['fotosor'], 'helyi');
}

// Szerverről jött adatok -----------------------------------------------------------------

/**
 * A letöltött változások beírása. Ami a kimenő sorban vár, azt nem írja felül:
 * a helyi, még fel nem töltött szerkesztés az erősebb, amíg a szerver nem döntött róla.
 */
export async function szerverValtozasokAlkalmazasa(valtozasok) {
  const tipusok = Object.keys(valtozasok ?? {}).filter((t) => TIPUSOK.includes(t));
  if (!tipusok.length) return;
  const db = await adatbazis();
  const tx = db.transaction([...tipusok, 'kimeno'], 'readwrite');
  const kimeno = tx.objectStore('kimeno');
  for (const tipus of tipusok) {
    const tar = tx.objectStore(tipus);
    for (const rekord of valtozasok[tipus]) {
      if (await kimeno.getKey(`${tipus}:${rekord.id}`)) continue;
      await tar.put(rekord);
    }
  }
  await tx.done;
  ertesites(tipusok, 'szerver');
}

// Teljes újraszinkron -----------------------------------------------------------------------
//
// Akkor kell, ha a szerver adatbázisa megváltozott (régebbi állapotra ugrott vissza, vagy újat kapott),
// illetve elutasított változások eldobása után. A helyi adat közben megmarad: a letöltés rekordonként
// írja felül, és csak a végén törlődik az, ami a szerveren egyáltalán nincs meg.

/**
 * A szerver adatbázisa megváltozott: minden helyi rekord újra a kimenő sorba kerül az eredeti módosítási
 * idejével (ami már ott van, az marad). Ha a szerveren újabb változat van, az marad meg („regebbi”);
 * ami a szerverről elveszett, visszakerül. A teljes újraszinkron jelzőjét adja vissza.
 */
export async function teljesUjraszinkron(adatbazisAzonosito) {
  const feltoltheto = TIPUSOK.filter((t) => t !== 'csatolmany');
  const db = await adatbazis();
  const tx = db.transaction([...feltoltheto, 'kimeno', 'meta'], 'readwrite');
  const kimeno = tx.objectStore('kimeno');
  let sorszam = (await kimeno.index('sorszam').openCursor(null, 'prev'))?.value.sorszam ?? 0;
  for (const tipus of feltoltheto) {
    for (const rekord of await tx.objectStore(tipus).getAll()) {
      const kulcs = `${tipus}:${rekord.id}`;
      if (await kimeno.getKey(kulcs)) continue;
      await kimeno.put({ kulcs, tipus, id: rekord.id, adat: rekord, sorszam: ++sorszam, hiba: null });
    }
  }
  const jelzo = crypto.randomUUID();
  const meta = tx.objectStore('meta');
  await meta.put(jelzo, 'ujraepites');
  await meta.put(0, 'verzio');
  await meta.put(adatbazisAzonosito ?? '', 'adatbazis');
  await tx.done;
  return jelzo;
}

/**
 * A teljes újraszinkron végén: ami helyben megvan, de a szerver teljes letöltésében nem szerepelt, és nem
 * is vár feltöltésre, az a szerveren nem létezik (pl. egy eldobott, elutasított új tétel): törlődik,
 * a hozzá tartozó, fel nem töltött fotókkal együtt. A kapott halmaz elemei: "<tipus>:<id>".
 */
export async function szellemekTorlese(kapott) {
  const db = await adatbazis();
  const tx = db.transaction([...TIPUSOK, 'kimeno', 'fotosor'], 'readwrite');
  const kimeno = tx.objectStore('kimeno');
  const erintett = new Set();
  const tranzakciok = new Set();
  for (const tipus of TIPUSOK) {
    const tar = tx.objectStore(tipus);
    for (const id of await tar.getAllKeys()) {
      const kulcs = `${tipus}:${id}`;
      if (kapott.has(kulcs) || (await kimeno.getKey(kulcs))) continue;
      await tar.delete(id);
      erintett.add(tipus);
      if (tipus === 'tranzakcio') tranzakciok.add(id);
    }
  }
  if (tranzakciok.size) {
    const fotosor = tx.objectStore('fotosor');
    for (const foto of await fotosor.getAll()) {
      if (!tranzakciok.has(foto.tranzakcio_id)) continue;
      await fotosor.delete(foto.id);
      erintett.add('fotosor');
    }
  }
  await tx.done;
  if (erintett.size) ertesites(erintett, 'szerver');
  return erintett;
}

/** A teljes újraszinkron lezárása – csak ha közben nem kért újat valami (pl. egy újabb eldobás). */
export async function ujraepitesVege(jelzo) {
  const db = await adatbazis();
  const tx = db.transaction('meta', 'readwrite');
  if ((await tx.store.get('ujraepites')) === jelzo) await tx.store.delete('ujraepites');
  await tx.done;
}

/** Kilépéskor: a teljes helyi adatbázis törlése. */
/** Igaz, ha a helyi tárban nincs se kategória, se tranzakció (a szerver mindig ad kategóriákat). */
export async function uresTar() {
  const db = await adatbazis();
  return (await db.count('kategoria')) === 0 && (await db.count('tranzakcio')) === 0;
}

export async function helyiAdatTorlese() {
  if (dbIgeret) {
    (await dbIgeret).close();
    dbIgeret = null;
  }
  // Nincs értesítés: a felület ilyenkor a belépő képernyőre vált, és egy feliratkozó
  // olvasása feleslegesen újranyitná (üresen) az adatbázist.
  await deleteDB(DB_NEV);
}

/** Kéri a böngészőt, hogy helyhiány esetén se törölje a helyi adatokat. */
export async function tartosTarhelyKerese() {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return Boolean(await navigator.storage?.persist?.());
  } catch {
    return false;
  }
}
