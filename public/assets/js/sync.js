// Szinkron: a kimenő sor feltöltése és a szerver változásainak letöltése.
// Indul: belépés után, hálózat visszatérésekor, az app előtérbe kerülésekor, helyi mentés után
// (rövid késleltetéssel) és percenként, amíg az app látszik.
import { api, KILEPTETVE_ESEMENY } from './api.js';
import * as helyi from './db.js';
import { ervenyesValasz, kuldesiSorrend } from './logic/kimeno.js';

const KOTEG = 200; // ennyi változás megy fel egy kérésben (a szerver legfeljebb 500-at fogad)
const KESLELTETES_MS = 1500;
const IDOZITO_MS = 60_000;

const allapot = {
  fut: false,
  utolso: null, // az utolsó sikeres szinkron ideje (ISO)
  hiba: null,
  fuggo: 0,
  fotok: 0, // feltöltésre váró blokkfotók
  hibas: 0,
  hibak: [],
  verzio: 0,
  ujraepites: false, // teljes újraszinkron vár (eldobás vagy szerverváltás után)
  oraelteresMp: null, // a tablet órája ennyivel jár a szerverhez képest (negatív: késik)
};
const figyelok = new Set();

function frissit(valtozas) {
  Object.assign(allapot, valtozas);
  const masolat = { ...allapot };
  figyelok.forEach((f) => f(masolat));
}

export function szinkronAllapot() {
  return { ...allapot };
}

export function szinkronFigyeles(f) {
  figyelok.add(f);
  f({ ...allapot });
  return () => figyelok.delete(f);
}

async function szamlalokFrissitese() {
  const { fuggo, fotok, hibas, hibak } = await helyi.kimenoSzam();
  frissit({
    fuggo, fotok, hibas, hibak,
    verzio: (await helyi.metaOlvas('verzio')) ?? 0,
    ujraepites: Boolean(await helyi.metaOlvas('ujraepites')),
  });
}

// Ezeknél a válaszoknál a fotó a sorban marad, és a következő szinkron újra próbálkozik
// (pl. tárhely-oldali tiltás, túlterhelés, hiányzó végpont egy félbeszakadt feltöltés után).
const ATMENETI_FOTO_KODOK = new Set([403, 404, 408, 425, 429]);

/**
 * A fotósor feltöltése. Csak az a fotó megy, amelynek tranzakciója már nincs a kimenő sorban
 * (vagyis a szerver elfogadta). Végleges hiba (pl. nem kép) esetén megjelöli; átmeneti hibánál
 * (hálózat, szerverhiba, érvénytelen válasz) megáll, és a fotó a sorban marad.
 */
async function fotokFeltoltese() {
  const kimeno = new Set((await helyi.kimenoLista()).map((k) => k.kulcs));
  for (const foto of await helyi.fotosorLista()) {
    if (foto.hiba || kimeno.has('tranzakcio:' + foto.tranzakcio_id)) continue;
    const urlap = new FormData();
    urlap.append('id', foto.id);
    urlap.append('tranzakcio_id', foto.tranzakcio_id);
    urlap.append('letrehozva', foto.letrehozva);
    urlap.append('fajl', foto.blob, foto.id + (foto.mime === 'image/png' ? '.png' : '.jpg'));

    let valasz;
    try {
      valasz = await fetch('api/csatolmany.php', {
        method: 'POST',
        body: urlap,
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'penzugy' },
      });
    } catch {
      throw new Error('A szerver nem érhető el.');
    }
    const adat = await valasz.json().catch(() => null);
    if (valasz.status === 401) {
      dispatchEvent(new CustomEvent(KILEPTETVE_ESEMENY));
      throw new Error('A belépés lejárt.');
    }
    if (valasz.ok) {
      // Pl. egy wifi-bejelentkező oldal is 200-zal válaszolhat: csak a valódi válasz számít sikernek.
      if (adat?.csatolmany?.id !== foto.id) throw new Error('Érvénytelen válasz a szervertől.');
      await helyi.fotoFeltoltve(foto.id, adat.csatolmany);
    } else if (valasz.status === 409 && adat?.kod === 'torolt_tranzakcio') {
      await helyi.fotosorTorles(foto.id); // a tételt azóta törölték: a fotója sem kell
    } else if (valasz.status === 409 && adat?.kod === 'ismeretlen_tranzakcio') {
      // A tétel még nincs a szerveren (pl. egy visszaállítás után újra feltöltődik): később újra.
      const tetel = await helyi.egy('tranzakcio', foto.tranzakcio_id);
      if (!tetel || tetel.torolve) await helyi.fotoHiba(foto.id, 'A fotóhoz tartozó tétel nem található.');
    } else if (valasz.status >= 500 || ATMENETI_FOTO_KODOK.has(valasz.status) || !adat) {
      throw new Error(adat?.hiba ?? `Szerverhiba (${valasz.status})`);
    } else {
      await helyi.fotoHiba(foto.id, adat.hiba ?? `Elutasítva (${valasz.status})`);
    }
  }
}

// A szinkron menete ------------------------------------------------------------------

let futo = null;
let ujraKell = false;
let lezarva = false; // kilépés közben: új szinkronkör nem indulhat (a törölt adatbázist újra létrehozná)

/** Szinkron indítása. Ha már fut, a végén még egyszer lefut (így a közben mentett változás is felmegy). */
export function szinkron() {
  if (lezarva) return Promise.resolve();
  if (futo) {
    ujraKell = true;
    return futo;
  }
  futo = (async () => {
    try {
      do {
        ujraKell = false;
        await egyKor();
      } while (ujraKell && !lezarva);
    } finally {
      futo = null;
      await szamlalokFrissitese();
    }
  })();
  return futo;
}

async function egyKor() {
  frissit({ fut: true });
  try {
    // Teljes újraszinkron vár (eldobás után, vagy egy félbeszakadt korábbi miatt): elölről, de a helyi
    // adat törlése nélkül. A végén csak az törlődik, ami a szerveren nincs meg (kapott: amit láttunk).
    let jelzo = await helyi.metaOlvas('ujraepites');
    let kapott = jelzo ? new Set() : null;
    let verzio = jelzo ? 0 : ((await helyi.metaOlvas('verzio')) ?? 0);
    // Üres helyi tár mellett tárolt verzió (pl. egy kilépéssel összeakadt régi kör nyoma): mindent le kell tölteni.
    if (verzio > 0 && (await helyi.uresTar())) verzio = 0;
    let ismert = (await helyi.metaOlvas('adatbazis')) ?? '';

    let kesz = false;
    for (let kor = 0; kor < 1000 && !kesz; kor++) {
      const kuldendo = kuldesiSorrend((await helyi.kimenoLista()).filter((k) => !k.hiba)).slice(0, KOTEG);
      const { allapot: kod, adat, offline } = kuldendo.length
        ? await api('szinkron.php', {
            metodus: 'POST',
            adat: {
              ota_verzio: verzio,
              adatbazis: ismert,
              valtozasok: kuldendo.map((k) => ({ tipus: k.tipus, adat: k.adat })),
            },
          })
        : await api(`szinkron.php?ota_verzio=${verzio}&adatbazis=${encodeURIComponent(ismert)}`);

      if (offline) throw new Error(adat.hiba ?? 'A szerver nem érhető el.');
      if (kod === 401) throw new Error('A belépés lejárt.');
      if (kod !== 200) throw new Error(adat.hiba ?? `Szerverhiba (${kod})`);
      if (!ervenyesValasz(adat, kuldendo.length)) throw new Error('Érvénytelen válasz a szervertől.');

      if (adat.szerver_ido) {
        const elteresMs = Date.now() - Date.parse(adat.szerver_ido);
        frissit({ oraelteresMp: Math.round(elteresMs / 1000) });
        helyi.oraElteresBeallitas(elteresMs);
      }

      if (adat.ujraepites) {
        // A szerver adatbázisa régebbi a helyi másolatnál (pl. a tárhely visszaállította), vagy egy másik
        // adatbázis lett. A feltöltött változásokat nem dolgozta fel. Minden helyi rekord visszamegy
        // (a szerveren lévő újabb változat így is megmarad), és elölről letöltünk mindent.
        ismert = typeof adat.adatbazis === 'string' ? adat.adatbazis : '';
        jelzo = await helyi.teljesUjraszinkron(ismert);
        kapott = new Set();
        verzio = 0;
        await szamlalokFrissitese();
        continue;
      }
      if (!ismert && typeof adat.adatbazis === 'string' && adat.adatbazis) {
        ismert = adat.adatbazis; // első szinkron: ezt az adatbázist ismerjük meg
        await helyi.metaIr('adatbazis', ismert);
      }
      if (kapott) kapottGyujtese(kapott, adat, kuldendo);

      if (kuldendo.length) await helyi.eredmenyekAlkalmazasa(kuldendo, adat.eredmenyek);
      const atmeneti = kuldendo.length > 0 && adat.eredmenyek.some((e) => e?.eredmeny === 'kesobb');

      await helyi.szerverValtozasokAlkalmazasa(adat.valtozasok);
      verzio = adat.verzio;
      await helyi.metaIr('verzio', verzio);
      if (atmeneti) throw new Error('A szerver átmenetileg nem tudott menteni; a szinkron később újrapróbálja.');

      const maradt = (await helyi.kimenoLista()).filter((k) => !k.hiba).length;
      kesz = !adat.tobb && maradt === 0;
    }
    if (!kesz) throw new Error('A szinkron nem fejeződött be; a következő körben folytatódik.');

    if (jelzo) {
      await helyi.szellemekTorlese(kapott);
      await helyi.ujraepitesVege(jelzo);
    }
    await fotokFeltoltese();
    frissit({ utolso: new Date().toISOString(), hiba: null });
  } catch (e) {
    frissit({ hiba: e.message });
  } finally {
    frissit({ fut: false });
  }
}

/** Teljes újraszinkronnál: minden, amiről a szerver válaszából kiderül, hogy a szerveren megvan. */
function kapottGyujtese(kapott, adat, kuldendo) {
  for (const [tipus, sorok] of Object.entries(adat.valtozasok)) {
    if (Array.isArray(sorok)) sorok.forEach((s) => kapott.add(`${tipus}:${s?.id}`));
  }
  (adat.eredmenyek ?? []).forEach((e, i) => {
    if (e?.eredmeny === 'elfogadva' || e?.eredmeny === 'regebbi') kapott.add(kuldendo[i].kulcs);
  });
}

// Automatikus indítás ---------------------------------------------------------------------

let leallitok = [];

export function szinkronInditasa() {
  szinkronLeallitasa();
  lezarva = false;
  helyi.tartosTarhelyKerese();

  let kesleltetes = null;
  const kesleltetett = () => {
    clearTimeout(kesleltetes);
    kesleltetes = setTimeout(szinkron, KESLELTETES_MS);
  };
  const lathato = () => {
    if (document.visibilityState === 'visible') szinkron();
  };
  const idozito = setInterval(lathato, IDOZITO_MS);

  addEventListener('online', szinkron);
  document.addEventListener('visibilitychange', lathato);
  const helyiLeiratkozas = helyi.valtozasFigyeles((e) => {
    if (e.forras === 'helyi') {
      szamlalokFrissitese();
      kesleltetett();
    }
  });

  leallitok = [
    () => removeEventListener('online', szinkron),
    () => document.removeEventListener('visibilitychange', lathato),
    () => clearInterval(idozito),
    () => clearTimeout(kesleltetes),
    helyiLeiratkozas,
  ];
  szamlalokFrissitese();
  return szinkron();
}

export function szinkronLeallitasa() {
  leallitok.forEach((f) => f());
  leallitok = [];
}

/**
 * Kilépés előtt: leállítja az automatikus indítást, megvárja a még futó kört, és amíg a
 * szinkronInditasa() újra nem engedi, új kör nem indulhat. Így egy késve érkező válasz nem írhat
 * a kilépéskor törölt (és ettől újra létrejövő) helyi adatbázisba.
 */
export async function szinkronLezarasa() {
  szinkronLeallitasa();
  lezarva = true;
  try {
    await futo;
  } catch {
    // a félbemaradt kör hibája itt nem számít
  }
}

/** Elutasított változások eldobása, majd teljes újraszinkron a szerver változatával. */
export async function hibasakEldobasa() {
  await helyi.hibasakEldobasa();
  await szamlalokFrissitese();
  return szinkron();
}

/** Az elutasított változások és fotók újraküldése. */
export async function hibasakUjraprobalasa() {
  await helyi.hibasakUjraprobalasa();
  await szamlalokFrissitese();
  return szinkron();
}

