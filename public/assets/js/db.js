// Helyi adattár (IndexedDB). A szerver adatainak másolata + a kimenő sor a még fel nem töltött
// változásokról. Minden helyi mentés egy IndexedDB-tranzakcióban kerül a tárba és a kimenő sorba.
import { deleteDB, openDB } from 'idb';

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
  const mentendo = {
    ...rekord,
    id: rekord.id ?? crypto.randomUUID(),
    modositva: new Date().toISOString(),
    torolve: Boolean(rekord.torolve),
  };
  const db = await adatbazis();
  const tx = db.transaction([tipus, 'kimeno'], 'readwrite');
  const kimeno = tx.objectStore('kimeno');
  const kulcs = `${tipus}:${mentendo.id}`;
  const meglevo = await kimeno.get(kulcs);
  let sorszam = meglevo?.sorszam;
  if (sorszam === undefined) {
    // A sorrend számít: egy új kategóriának az őt használó tranzakció előtt kell feltöltődnie.
    const utolso = await kimeno.index('sorszam').openCursor(null, 'prev');
    sorszam = (utolso?.value.sorszam ?? 0) + 1;
  }
  await Promise.all([
    tx.objectStore(tipus).put(mentendo),
    kimeno.put({ kulcs, tipus, id: mentendo.id, adat: mentendo, sorszam, hiba: null }),
    tx.done,
  ]);
  ertesites([tipus], 'helyi');
  return mentendo;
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
  const hibas = [...lista, ...fotok].filter((k) => k.hiba);
  return {
    fuggo: lista.filter((k) => !k.hiba).length,
    fotok: fotok.filter((f) => !f.hiba).length,
    hibas: hibas.length,
    hibak: hibas.map((k) => ({ tipus: k.tipus ?? 'fotó', id: k.id, hiba: k.hiba })),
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
 * A szerver válasza alapján: elfogadva/regebbi → törlés a sorból, hibas → megjelölés.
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
    } else {
      await kimeno.put({ ...jelenlegi, hiba: e.hiba ?? 'Elutasítva' });
    }
  }
  await tx.done;
  if (erintett.size) ertesites(erintett, 'szerver');
}

/** Az elutasított változások eldobása. Utána teljes újraépítés kell, hogy a szerver változata kerüljön vissza. */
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
  await tx.objectStore('meta').put(true, 'ujraepites');
  await tx.done;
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

/**
 * Teljes újraépítés előtt: a helyi másolat törlése. A kimenő sor megmarad, és a benne lévő
 * változatok visszakerülnek a tárba, hogy a felület ne veszítse el őket.
 */
export async function masolatTorlese() {
  const db = await adatbazis();
  const tx = db.transaction([...TIPUSOK, 'kimeno', 'meta'], 'readwrite');
  for (const tipus of TIPUSOK) await tx.objectStore(tipus).clear();
  for (const tetel of await tx.objectStore('kimeno').getAll()) {
    await tx.objectStore(tetel.tipus).put(tetel.adat);
  }
  await tx.objectStore('meta').put(0, 'verzio');
  await tx.done;
  ertesites(TIPUSOK, 'szerver');
}

/** Kilépéskor: a teljes helyi adatbázis törlése. */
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
