// Belépési pont: service worker, belépés, útválasztás és a fő elrendezés.
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { html } from './html.js';
import { KILEPTETVE_ESEMENY } from './supabase.js';
import { fiokEllenorzes, kilepes } from './fiok.js';
import { helyiIr } from './helyi.js';
import { useUtvonal } from './router.js';
import { swRegisztracio } from './sw-kliens.js';
import { szinkron, szinkronInditasa, szinkronLeallitasa, szinkronLezarasa } from './sync.js';
import { helyiAdatTorlese, kimenoSzam } from './db.js';
import { Navigacio } from './components/navigacio.js';
import { FrissitesSav } from './components/frissites-sav.js';
import { UzenetSav } from './components/uzenet.js';
import { PinZar, useZar } from './components/pin-zar.js';
import { feloldas, pinTorles, tetlensegFigyelesInditasa } from './pin.js';
import { Ikon } from './components/ikon.js';
import { BelepesKepernyo } from './screens/belepes.js';
import { AttekintoKepernyo } from './screens/attekinto.js';
import { RogzitesKepernyo } from './screens/rogzites.js';
import { AtvezetesKepernyo } from './screens/atvezetes.js';
import { ListaKepernyo } from './screens/lista.js';
import { TorzsadatKepernyo } from './screens/torzsadat.js';
import { BeallitasokKepernyo } from './screens/beallitasok.js';

/** Az útvonal alapján: melyik képernyő, melyik menüpont aktív, és kell-e a lebegő „+” gomb. */
function kepernyoValasztas({ reszek, lekerdezes }, fiok, onKilepes) {
  const [elso, masodik, harmadik] = reszek;
  switch (elso) {
    case 'rogzites':
      return { menu: null, fab: false, tartalom: html`<${RogzitesKepernyo} id=${masodik} lekerdezes=${lekerdezes} />` };
    case 'atvezetes':
      return { menu: 'lista', fab: false, tartalom: html`<${AtvezetesKepernyo} id=${masodik} />` };
    case 'lista':
      return { menu: 'lista', fab: true, tartalom: html`<${ListaKepernyo} id=${masodik} />` };
    case 'torzsadat':
      return {
        menu: 'torzsadat',
        fab: false,
        tartalom: html`<${TorzsadatKepernyo} fajta=${masodik} id=${harmadik} lekerdezes=${lekerdezes} />`,
      };
    case 'beallitasok':
      return {
        menu: 'beallitasok',
        fab: false,
        tartalom: html`<${BeallitasokKepernyo} email=${fiok.email} offline=${fiok.offline} onKilepes=${onKilepes} />`,
      };
    default:
      return { menu: 'attekinto', fab: true, tartalom: html`<${AttekintoKepernyo} />` };
  }
}

function App() {
  const [fiok, setFiok] = useState({ allapot: 'betoltes' });
  const utvonal = useUtvonal();
  const zarolva = useZar();

  useEffect(() => {
    fiokEllenorzes().then(setFiok);
    const kileptetve = (e) => {
      // A helyi adatok és a kimenő sor megmaradnak: újbóli belépés után a szinkron folytatja.
      helyiIr('email', null);
      szinkronLeallitasa();
      setFiok({ allapot: 'kilepve', uzenet: e.detail?.uzenet ?? 'A belépés lejárt, lépj be újra.' });
    };
    addEventListener(KILEPTETVE_ESEMENY, kileptetve);
    return () => removeEventListener(KILEPTETVE_ESEMENY, kileptetve);
  }, []);

  // Belépve fut a szinkron; kilépve leáll.
  useEffect(() => {
    if (fiok.allapot === 'belepve') szinkronInditasa();
    return () => szinkronLeallitasa();
  }, [fiok.allapot]);

  /**
   * Kilépés. Alapból csak akkor, ha minden fent van a szerveren. A „kenyszer” az elfelejtett PIN-kód
   * esetére való: ilyenkor a fel nem töltött változások elvesznek, de a felhasználó nem ragad be.
   */
  async function onKilepes({ kenyszer = false, pinZarbol = false } = {}) {
    // Előbb minden menjen fel, különben a kilépéssel törölt helyi adatokkal elveszne.
    await szinkron();
    const { fuggo, fotok, hibas } = await kimenoSzam();
    if (!kenyszer && fuggo + fotok + hibas > 0) {
      return `Még ${fuggo + fotok + hibas} változás vagy fotó nincs a szerveren (${hibas} elutasítva). Szinkronizálj, vagy dobd el az elutasítottakat a kilépés előtt.`;
    }
    // Mostantól nem indulhat új szinkronkör, és a még futót megvárjuk: egy késve érkező válasz
    // különben a törölt helyi adatbázist újra létrehozná, régi verziószámmal.
    await szinkronLezarasa();
    const eredmeny = await kilepes();
    if (!eredmeny.ok) {
      szinkronInditasa(); // a kilépés nem sikerült (pl. nincs net): a szinkron folytatódik
      return eredmeny.uzenet;
    }
    await helyiAdatTorlese();
    pinTorles(); // a PIN ehhez a belépéshez tartozik; újbóli belépés után újat lehet megadni
    // Elfelejtett PIN után a következő belépéshez kézzel beírt jelszó kell: a böngészőben mentett
    // jelszóval különben bárki megkerülhetné a PIN-t (D2).
    if (pinZarbol) helyiIr('kezziJelszo', true);
    setFiok({ allapot: 'kilepve' });
    location.hash = '#/';
    return null;
  }

  if (fiok.allapot === 'betoltes') {
    return html`<div class="kozep halvany">Betöltés…</div>`;
  }
  if (fiok.allapot === 'hiba') {
    return html`<div class="kozep"><p class="hiba">${fiok.uzenet}</p></div>`;
  }
  if (fiok.allapot === 'kilepve') {
    return html`<${BelepesKepernyo}
      hibauzenet=${fiok.uzenet}
      onBelepve=${(email) => {
        feloldas(); // jelszóval épp most lépett be: ne kérjen rögtön PIN-t is
        setFiok({ allapot: 'belepve', email });
      }}
    />`;
  }

  const { menu, fab, tartalom } = kepernyoValasztas(utvonal, fiok, onKilepes);
  return html`
    ${zarolva && html`<${PinZar} onKilepes=${onKilepes} />`}
    <div class="app" inert=${zarolva} aria-hidden=${zarolva ? 'true' : undefined}>
      <${Navigacio} aktiv=${menu} />
      <main class="tartalom"><${FrissitesSav} />${tartalom}</main>
      ${fab &&
      html`<a href="#/rogzites" class="fab" aria-label="Új kiadás">
        <${Ikon} nev="plusz" meret=${28} />
        <span>Új kiadás</span>
      </a>`}
      <${UzenetSav} />
    </div>
  `;
}

const gyoker = document.getElementById('app');
gyoker.textContent = '';
render(html`<${App} />`, gyoker);
swRegisztracio();
tetlensegFigyelesInditasa();
