// Szinkron: a kimenő sor feltöltése és a szerver változásainak letöltése.
// Indul: belépés után, hálózat visszatérésekor, az app előtérbe kerülésekor, helyi mentés után
// (rövid késleltetéssel) és percenként, amíg az app látszik.
import { api, KILEPTETVE_ESEMENY } from './api.js';
import * as helyi from './db.js';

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
  frissit({ fuggo, fotok, hibas, hibak, verzio: (await helyi.metaOlvas('verzio')) ?? 0 });
}

/**
 * A fotósor feltöltése. Csak az a fotó megy, amelynek tranzakciója már nincs a kimenő sorban
 * (vagyis a szerver elfogadta). Végleges hiba (pl. túl nagy) esetén megjelöli; hálózati hibánál megáll.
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
    const adat = await valasz.json().catch(() => ({}));
    if (valasz.status === 401) {
      dispatchEvent(new CustomEvent(KILEPTETVE_ESEMENY));
      throw new Error('A belépés lejárt.');
    }
    if (valasz.ok) {
      await helyi.fotoFeltoltve(foto.id, adat.csatolmany);
    } else if (valasz.status >= 500) {
      throw new Error(adat.hiba ?? `Szerverhiba (${valasz.status})`);
    } else {
      await helyi.fotoHiba(foto.id, adat.hiba ?? `Elutasítva (${valasz.status})`);
    }
  }
}

// A szinkron menete ------------------------------------------------------------------

let futo = null;
let ujraKell = false;

/** Szinkron indítása. Ha már fut, a végén még egyszer lefut (így a közben mentett változás is felmegy). */
export function szinkron() {
  if (futo) {
    ujraKell = true;
    return futo;
  }
  futo = (async () => {
    try {
      do {
        ujraKell = false;
        await egyKor();
      } while (ujraKell);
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
    let verzio = (await helyi.metaOlvas('verzio')) ?? 0;
    if (await helyi.metaOlvas('ujraepites')) {
      await helyi.masolatTorlese();
      verzio = 0;
    }

    for (let kor = 0; kor < 1000; kor++) {
      const kuldendo = (await helyi.kimenoLista()).filter((k) => !k.hiba).slice(0, KOTEG);
      const { allapot: kod, adat, offline } = kuldendo.length
        ? await api('szinkron.php', {
            metodus: 'POST',
            adat: { ota_verzio: verzio, valtozasok: kuldendo.map((k) => ({ tipus: k.tipus, adat: k.adat })) },
          })
        : await api('szinkron.php?ota_verzio=' + verzio);

      if (offline) throw new Error('A szerver nem érhető el.');
      if (kod === 401) throw new Error('A belépés lejárt.');
      if (kod !== 200) throw new Error(adat.hiba ?? `Szerverhiba (${kod})`);

      if (adat.szerver_ido) {
        frissit({ oraelteresMp: Math.round((Date.now() - Date.parse(adat.szerver_ido)) / 1000) });
      }
      if (kuldendo.length) await helyi.eredmenyekAlkalmazasa(kuldendo, adat.eredmenyek ?? []);

      if (adat.ujraepites) {
        // A szerver adatbázisa régebbi a helyi másolatnál (pl. mentésből visszaállították).
        await helyi.metaIr('ujraepites', true);
        await helyi.masolatTorlese();
        verzio = 0;
        continue;
      }

      await helyi.szerverValtozasokAlkalmazasa(adat.valtozasok);
      verzio = adat.verzio;
      await helyi.metaIr('verzio', verzio);

      const maradt = (await helyi.kimenoLista()).filter((k) => !k.hiba).length;
      if (!adat.tobb && maradt === 0) break;
    }

    await helyi.metaIr('ujraepites', false);
    await fotokFeltoltese();
    frissit({ utolso: new Date().toISOString(), hiba: null });
  } catch (e) {
    frissit({ hiba: e.message });
  } finally {
    frissit({ fut: false });
  }
}

// Automatikus indítás ---------------------------------------------------------------------

let leallitok = [];

export function szinkronInditasa() {
  szinkronLeallitasa();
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

/** Elutasított változások eldobása, majd teljes újraszinkron a szerver változatával. */
export async function hibasakEldobasa() {
  await helyi.hibasakEldobasa();
  await szamlalokFrissitese();
  return szinkron();
}
