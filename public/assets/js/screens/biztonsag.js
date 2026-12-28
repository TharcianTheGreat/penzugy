// Beállítások: mentés és export, a kétlépcsős belépés és a PIN-kód kártyája.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import * as ketlepcsos from '../ketlepcsos.js';
import { rpc } from '../supabase.js';
import { kimenoSzam } from '../db.js';
import { szinkron } from '../sync.js';
import { uzenet } from '../components/uzenet.js';
import {
  csvLetoltese,
  mentesBeolvasasa,
  mentesLetoltese,
  mentesOsszegzes,
  mentesVisszatoltese,
  szerverMentes,
  szerverMentesek,
  utolsoLetoltes,
} from '../mentes.js';
import { pinBeallitas, pinBeallitva, pinEllenorzes, pinFormatumOk, pinTorles, zarolas } from '../pin.js';
import { qrSvgUtvonal } from '../logic/qr.js';

const NAP_MS = 24 * 60 * 60 * 1000;
const MENTES_TIPUS = {
  napi: 'Napi mentés',
  visszatoltes_elott: 'Visszatöltés előtti állapot',
  visszaugras_elott: 'Megőrzött mentés (visszaugrás előtt)',
};
const EMLEKEZTETO_NAP = 7;

const TIPUS_NEVEK = {
  tranzakcio: 'tranzakció',
  atvezetes: 'átvezetés',
  tarca: 'tárca',
  kategoria: 'kategória',
  bolt: 'bolt',
  cimke: 'címke',
  tarca_csoport: 'tárcacsoport',
  csatolmany: 'blokkfotó-adat',
};

function datumIdo(iso) {
  return iso
    ? new Date(iso).toLocaleString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'még nem volt';
}

function maISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function Sor({ cim, ertek, allapot }) {
  return html`
    <li class="adatsor">
      <span>${cim}</span>
      <span class=${'ertek ' + (allapot ?? '')}>${ertek}</span>
    </li>
  `;
}

// Mentés és export -------------------------------------------------------------------------

export function MentesKartya() {
  const [szerver, setSzerver] = useState(null);
  const [utolso, setUtolso] = useState(utolsoLetoltes());
  const [folyamat, setFolyamat] = useState('');
  const [hiba, setHiba] = useState('');
  const [tol, setTol] = useState(`${new Date().getFullYear()}-01-01`);
  const [ig, setIg] = useState(maISO());
  const [beolvasott, setBeolvasott] = useState(null); // { nev, mentes, darab }
  const [taroltak, setTaroltak] = useState(null); // a szerveren tárolt mentések listája, ha meg van nyitva
  const fajlRef = useRef(null);

  useEffect(() => {
    rpc('allapot').then((v) => setSzerver(v.allapot === 200 ? v.adat.mentesek : { hiba: v.adat.hiba ?? 'nem érhető el' }));
  }, []);

  async function muvelet(nev, f) {
    setHiba('');
    setFolyamat(nev);
    try {
      await f();
    } catch (e) {
      setHiba(e.message);
    } finally {
      setFolyamat('');
    }
  }

  const letoltes = () =>
    muvelet('letoltes', async () => {
      const nev = await mentesLetoltese();
      setUtolso(utolsoLetoltes());
      uzenet(`Letöltve: ${nev}`);
    });

  const csv = () =>
    muvelet('csv', async () => {
      if (tol && ig && tol > ig) throw new Error('A kezdő dátum nem lehet a záró után.');
      uzenet(`Letöltve: ${await csvLetoltese(tol, ig)}`);
    });

  const fajlValasztas = (e) => {
    const fajl = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!fajl) return;
    muvelet('beolvasas', async () => {
      const mentes = await mentesBeolvasasa(fajl);
      setBeolvasott({ nev: fajl.name, mentes, darab: mentesOsszegzes(mentes) });
    });
  };

  const taroltakMegnyitasa = () =>
    muvelet('taroltak', async () => {
      setTaroltak(await szerverMentesek());
    });

  const taroltValasztas = (m) =>
    muvelet('beolvasas', async () => {
      const mentes = await szerverMentes(m.id);
      setTaroltak(null);
      setBeolvasott({ nev: `${MENTES_TIPUS[m.tipus] ?? 'Mentés'} a szerverről`, mentes, darab: mentesOsszegzes(mentes) });
    });

  const visszatoltes = () =>
    muvelet('visszatoltes', async () => {
      // Előbb minden menjen fel, hogy a visszatöltés ne ütközzön a tablet fel nem töltött változásaival.
      await szinkron();
      const { fuggo, fotok, hibas } = await kimenoSzam();
      if (fuggo + fotok + hibas > 0) {
        throw new Error(
          `Még ${fuggo + fotok + hibas} változás vagy fotó nincs a szerveren. Szinkronizálj (vagy dobd el az elutasítottakat), utána töltsd vissza a mentést.`
        );
      }
      const eredmeny = await mentesVisszatoltese(beolvasott.mentes);
      setBeolvasott(null);
      await szinkron();
      uzenet(`Visszatöltve. Ami nem volt a mentésben, törölve lett (${eredmeny.torolve} rekord).`);
    });

  const regi = !utolso || Date.now() - Date.parse(utolso) > EMLEKEZTETO_NAP * NAP_MS;
  const legutobbiSzerver = szerver?.legutobbi?.find((m) => m.tipus === 'napi');

  return html`
    <section class="kartya">
      <h2>Mentés és export</h2>
      <ul class="adatlista">
        <${Sor}
          cim="Automatikus napi mentés a szerveren"
          ertek=${szerver === null ? '…' : szerver.hiba ?? (legutobbiSzerver ? datumIdo(legutobbiSzerver.ido) : 'még nem volt')}
          allapot=${szerver?.hiba ? 'hiba' : legutobbiSzerver ? 'ok' : 'figy'}
        />
        <${Sor} cim="Utolsó letöltött mentés" ertek=${datumIdo(utolso)} allapot=${regi ? 'figy' : 'ok'} />
      </ul>
      ${regi &&
      html`<p class="figyelmeztetes">
        Hetente tölts le egy mentést, és tedd el máshová is (pl. a Google Drive-ra): ha a Supabase-fiókkal
        baj történik, ebből minden visszaállítható.
      </p>`}
      <div class="gombsor">
        <button type="button" class="gomb fo" onClick=${letoltes} disabled=${!!folyamat}>
          ${folyamat === 'letoltes' ? 'Készül…' : 'Teljes mentés letöltése'}
        </button>
      </div>

      <h3 class="alcim">CSV-export (Excelhez)</h3>
      <div class="datum-par">
        <label class="mezo"><span>Ettől</span><input type="date" value=${tol} onInput=${(e) => setTol(e.currentTarget.value)} /></label>
        <label class="mezo"><span>Eddig</span><input type="date" value=${ig} onInput=${(e) => setIg(e.currentTarget.value)} /></label>
      </div>
      <div class="gombsor">
        <button type="button" class="gomb" onClick=${csv} disabled=${!!folyamat}>
          ${folyamat === 'csv' ? 'Készül…' : 'CSV letöltése'}
        </button>
      </div>

      <h3 class="alcim">Visszatöltés mentésből</h3>
      <p class="halvany kis-szoveg">
        Egy letöltött mentésfájl (.json, a régi program mentése is jó), vagy a szerveren tárolt mentések
        egyike (az elmúlt 30 nap napi mentései és a visszatöltések előtti állapotok). A blokkfotókat a mentés
        nem tartalmazza: azok a szerveren maradnak.
      </p>
      <input ref=${fajlRef} type="file" accept=".json,.gz,application/json,application/gzip" hidden onChange=${fajlValasztas} />
      ${!beolvasott &&
      html`<div class="gombsor">
        <button type="button" class="gomb" onClick=${() => fajlRef.current?.click()} disabled=${!!folyamat}>
          ${folyamat === 'beolvasas' ? 'Beolvasás…' : 'Mentésfájl kiválasztása…'}
        </button>
        <button type="button" class="gomb" onClick=${taroltak ? () => setTaroltak(null) : taroltakMegnyitasa} disabled=${!!folyamat}>
          ${folyamat === 'taroltak' ? 'Betöltés…' : taroltak ? 'Lista bezárása' : 'Szerveren tárolt mentések…'}
        </button>
      </div>`}
      ${!beolvasott && taroltak &&
      html`<ul class="adatlista">
        ${taroltak.length === 0 && html`<li class="adatsor"><span class="halvany">Még nincs tárolt mentés.</span></li>`}
        ${taroltak.map((m) => html`
          <li class="adatsor">
            <span>${MENTES_TIPUS[m.tipus] ?? m.tipus}<br />
              <small class="halvany">${datumIdo(m.ido)} · ${m.darabszam?.tranzakcio ?? 0} tétel</small></span>
            <button type="button" class="gomb kicsi" disabled=${!!folyamat} onClick=${() => taroltValasztas(m)}>Kiválasztás</button>
          </li>`)}
      </ul>`}
      ${beolvasott &&
      html`<div class="figyelmeztetes visszatoltes-doboz">
        <p><strong>${beolvasott.nev}</strong>, készült: ${datumIdo(beolvasott.mentes.keszult)}</p>
        <p>
          ${['tranzakcio', 'atvezetes', 'tarca', 'kategoria', 'bolt', 'cimke']
            .map((t) => `${beolvasott.darab[t] ?? 0} ${TIPUS_NEVEK[t]}`)
            .join(', ')}
        </p>
        <p>
          A visszatöltés a jelenlegi adatok helyére ezt az állapotot teszi: ami azóta került be, törlődik.
          Előtte a szerver automatikusan elmenti a mostani állapotot.
        </p>
        <div class="gombsor">
          <button type="button" class="gomb veszely" onClick=${visszatoltes} disabled=${!!folyamat}>
            ${folyamat === 'visszatoltes' ? 'Visszatöltés…' : 'Visszatöltés'}
          </button>
          <button type="button" class="gomb" onClick=${() => setBeolvasott(null)} disabled=${!!folyamat}>Mégse</button>
        </div>
      </div>`}
      <p class="hiba uzenet" role="alert">${hiba}</p>
    </section>
  `;
}

// Kétlépcsős belépés -----------------------------------------------------------------------

/** A titok négyes csoportokban, hogy kézzel könnyebb legyen beírni a hitelesítő appba. */
function csoportositva(titok) {
  return titok.replace(/(.{4})(?=.)/g, '$1 ');
}

function QrKod({ szoveg }) {
  const { d, meret } = qrSvgUtvonal(szoveg);
  // Mindig fekete-fehér (sötét módban is): a telefon kamerája így olvassa a legbiztosabban.
  return html`
    <svg class="qr-kod" viewBox=${`0 0 ${meret} ${meret}`} role="img" aria-label="QR-kód a hitelesítő apphoz"
      shape-rendering="crispEdges">
      <rect width=${meret} height=${meret} fill="#fff" />
      <path d=${d} fill="#000" />
    </svg>
  `;
}

export function KetlepcsosKartya({ offline }) {
  const [appok, setAppok] = useState(null); // null: töltés | {aktiv: [...]} | 'nem-erheto'
  // Lépés: null | 'nev' (új telefon neve) | 'qr' | {eltavolit: faktor}
  const [lepes, setLepes] = useState(null);
  const [nev, setNev] = useState('');
  const [kod, setKod] = useState('');
  const [beallitas, setBeallitas] = useState(null); // {faktorId, uri, titok}
  const [hiba, setHiba] = useState('');
  const [fut, setFut] = useState(false);

  async function betoltes() {
    try {
      setAppok(await ketlepcsos.hitelesitoAppok(await ketlepcsos.mfa()));
    } catch (e) {
      setAppok('nem-erheto');
      if (!offline) setHiba(e.message);
    }
  }
  useEffect(() => { betoltes(); }, [offline]);

  const aktiv = appok && appok !== 'nem-erheto' ? appok.aktiv : [];

  async function alaphelyzet() {
    if (lepes === 'qr' && beallitas) await ketlepcsos.megszakitas(await ketlepcsos.mfa(), beallitas.faktorId);
    setLepes(null);
    setNev('');
    setKod('');
    setBeallitas(null);
    setHiba('');
  }

  function ujTelefon() {
    setHiba('');
    setNev(aktiv.length === 0 ? 'Saját telefon' : 'Második telefon');
    setLepes('nev');
  }

  async function urlapKuldes(e) {
    e.preventDefault();
    setHiba('');
    setFut(true);
    try {
      const m = await ketlepcsos.mfa();
      if (lepes === 'nev') {
        setBeallitas(await ketlepcsos.inditas(m, nev));
        setLepes('qr');
      } else if (lepes === 'qr') {
        await ketlepcsos.megerosites(m, beallitas.faktorId, kod);
        uzenet(aktiv.length === 0 ? 'A kétlépcsős belépés bekapcsolva.' : 'A hitelesítő app hozzáadva.');
        setBeallitas(null);
        setLepes(null);
        setKod('');
      } else if (lepes?.eltavolit) {
        await ketlepcsos.eltavolitas(m, lepes.eltavolit.id, kod);
        uzenet(aktiv.length <= 1 ? 'A kétlépcsős belépés kikapcsolva.' : 'A hitelesítő app eltávolítva.');
        setLepes(null);
        setKod('');
      }
      await betoltes();
    } catch (err) {
      setHiba(err.message);
    } finally {
      setFut(false);
    }
  }

  const kodMezo = html`
    <label class="mezo">
      <span>Hitelesítő kód</span>
      <input class="kod-mezo" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6"
        value=${kod} onInput=${(e) => setKod(e.currentTarget.value.replace(/\D/g, ''))} />
    </label>
  `;

  return html`
    <section class="kartya">
      <h2>Kétlépcsős belépés</h2>
      <ul class="adatlista">
        <${Sor}
          cim="Állapot"
          ertek=${appok === null ? '…' : appok === 'nem-erheto' ? 'nem érhető el (ehhez internet kell)' : aktiv.length ? 'bekapcsolva' : 'kikapcsolva'}
          allapot=${appok === null ? '' : appok === 'nem-erheto' ? 'figy' : aktiv.length ? 'ok' : 'figy'}
        />
        ${aktiv.map(
          (f) => html`<li class="adatsor">
            <span>📱 ${f.friendly_name || 'Hitelesítő app'}<br />
              <small class="halvany">hozzáadva: ${datumIdo(f.created_at)}</small></span>
            ${!lepes &&
            html`<button type="button" class="gomb kicsi veszely" onClick=${() => { setHiba(''); setLepes({ eltavolit: f }); }}>
              Eltávolítás
            </button>`}
          </li>`
        )}
      </ul>
      <p class="halvany kis-szoveg">
        Bekapcsolva a belépéshez a jelszó mellé a telefonod hitelesítő appjának (pl. Google vagy Microsoft
        Authenticator) 6 jegyű kódja is kell. Így a jelszavad önmagában nem elég senkinek. Bekapcsolás után a
        többi eszközön is újra be kell lépni, már a kóddal.
      </p>
      ${aktiv.length === 1 &&
      html`<p class="figyelmeztetes">
        Csak egy telefon van beállítva. Ha elveszik vagy elromlik, nem tudsz belépni. Adj hozzá egy második
        telefont (pl. egy régi telefont vagy tabletet, amit otthon tartasz): bármelyik kódja jó lesz.
      </p>`}

      ${!lepes && appok && appok !== 'nem-erheto' &&
      html`<div class="gombsor">
        <button type="button" class=${aktiv.length ? 'gomb' : 'gomb fo'} onClick=${ujTelefon}>
          ${aktiv.length ? 'Másik telefon hozzáadása' : 'Bekapcsolás'}
        </button>
      </div>`}

      ${lepes === 'nev' &&
      html`<form class="ketlepcsos-urlap" onSubmit=${urlapKuldes}>
        <p>Milyen néven jelenjen meg ez a telefon a listában?</p>
        <label class="mezo">
          <span>A telefon neve</span>
          <input type="text" maxlength="40" required value=${nev} onInput=${(e) => setNev(e.currentTarget.value)} />
        </label>
        <div class="gombsor">
          <button type="submit" class="gomb fo" disabled=${fut}>Tovább</button>
          <button type="button" class="gomb" onClick=${alaphelyzet} disabled=${fut}>Mégse</button>
        </div>
      </form>`}

      ${lepes === 'qr' && beallitas &&
      html`<form class="ketlepcsos-beallitas" onSubmit=${urlapKuldes}>
        <ol class="lepesek">
          <li>
            Telepíts egy hitelesítő appot a telefonra, ha még nincs
            (pl. <strong>Google Authenticator</strong> vagy <strong>Microsoft Authenticator</strong>).
          </li>
          <li>Az appban válaszd az új fiók hozzáadását (+), majd a <strong>QR-kód beolvasását</strong>, és olvasd be ezt
            a kódot:
            <${QrKod} szoveg=${beallitas.uri} />
            <p class="halvany kis-szoveg">
              Ha ezen a telefonon vagy, és itt van az app: <a href=${beallitas.uri}>megnyitás a hitelesítő appban</a>.
              Kézzel is beírhatod ezt a kulcsot (időalapú kód):
            </p>
            <p><code class="titok">${csoportositva(beallitas.titok)}</code></p>
          </li>
          <li>Írd be az appban a <strong>${ketlepcsos.KIADO}</strong> alatt megjelenő 6 jegyű kódot:${kodMezo}</li>
        </ol>
        <div class="gombsor">
          <button type="submit" class="gomb fo" disabled=${fut || kod.length !== 6}>
            ${aktiv.length ? 'Hozzáadás' : 'Bekapcsolás'}
          </button>
          <button type="button" class="gomb" onClick=${alaphelyzet} disabled=${fut}>Mégse</button>
        </div>
      </form>`}

      ${lepes?.eltavolit &&
      html`<form class="ketlepcsos-urlap" onSubmit=${urlapKuldes}>
        <p>
          <strong>${lepes.eltavolit.friendly_name || 'Hitelesítő app'}</strong> eltávolítása.
          ${aktiv.length <= 1 ? ' Ez az utolsó: utána a kétlépcsős belépés kikapcsol.' : ''}
          Megerősítésként írd be bármelyik beállított telefon hitelesítő appjának kódját.
        </p>
        ${kodMezo}
        <div class="gombsor">
          <button type="submit" class="gomb veszely" disabled=${fut || kod.length !== 6}>Eltávolítás</button>
          <button type="button" class="gomb" onClick=${alaphelyzet} disabled=${fut}>Mégse</button>
        </div>
      </form>`}

      <p class="halvany kis-szoveg">
        Ha minden telefon elveszne: a Supabase felületén (Authentication → Users → a felhasználód) törölheted a
        hitelesítő appokat, és utána jelszóval be tudsz lépni.
      </p>
      <p class="hiba uzenet" role="alert">${hiba}</p>
    </section>
  `;
}

// PIN-kód ------------------------------------------------------------------------------------

function PinMezo({ cim, ertek, onValtozas, autoFocus }) {
  const ref = useRef(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, []);
  return html`
    <label class="mezo">
      <span>${cim}</span>
      <input
        ref=${ref}
        type="password"
        inputmode="numeric"
        autocomplete="off"
        maxlength="6"
        value=${ertek}
        onInput=${(e) => onValtozas(e.currentTarget.value.replace(/\D/g, ''))}
      />
    </label>
  `;
}

export function PinKartya() {
  const [beallitva, setBeallitva] = useState(pinBeallitva());
  const [mod, setMod] = useState(null); // null | 'uj' | 'modositas' | 'kikapcsolas'
  const [regi, setRegi] = useState('');
  const [uj1, setUj1] = useState('');
  const [uj2, setUj2] = useState('');
  const [hiba, setHiba] = useState('');
  const [fut, setFut] = useState(false);

  function bezaras() {
    setMod(null);
    setRegi('');
    setUj1('');
    setUj2('');
    setHiba('');
  }

  async function mentes(e) {
    e.preventDefault();
    setHiba('');
    setFut(true);
    try {
      if (mod !== 'uj') {
        const ell = await pinEllenorzes(regi);
        if (!ell.ok) {
          throw new Error(ell.varakozas ? 'Túl sok hibás próba, várj egy kicsit.' : 'A jelenlegi PIN-kód hibás.');
        }
      }
      if (mod === 'kikapcsolas') {
        pinTorles();
        uzenet('A PIN-zár kikapcsolva.');
      } else {
        if (!pinFormatumOk(uj1)) throw new Error('Az új PIN 4–6 számjegy legyen.');
        if (uj1 !== uj2) throw new Error('A két új PIN nem egyezik.');
        await pinBeallitas(uj1);
        uzenet(mod === 'uj' ? 'A PIN-zár bekapcsolva.' : 'A PIN-kód megváltozott.');
      }
      setBeallitva(pinBeallitva());
      bezaras();
    } catch (err) {
      setHiba(err.message);
    } finally {
      setFut(false);
    }
  }

  return html`
    <section class="kartya">
      <h2>PIN-zár</h2>
      <ul class="adatlista">
        <${Sor}
          cim="Állapot"
          ertek=${beallitva ? 'bekapcsolva' : 'kikapcsolva'}
          allapot=${beallitva ? 'ok' : 'figy'}
        />
      </ul>
      <p class="halvany kis-szoveg">
        Bekapcsolva az app induláskor és 5 perc tétlenség után PIN-kódot kér. Ez a tabletet védi, ha más
        is kézbe veszi; a PIN csak ezen az eszközön érvényes.
      </p>
      <p class="halvany kis-szoveg">
        Fontos: ne mentsd el a jelszót a Chrome-ban, és legyen képernyőzár a tableten. A mentett jelszóval
        (a böngésző adatainak törlése után) a PIN megkerülhető. Ha egy eszköz elveszett, a „Belépett eszközök”
        résznél kiléptetheted.
      </p>
      ${!mod &&
      html`<div class="gombsor">
        ${!beallitva && html`<button type="button" class="gomb fo" onClick=${() => setMod('uj')}>PIN-kód beállítása</button>`}
        ${beallitva &&
        html`
          <button type="button" class="gomb fo" onClick=${zarolas}>Zárolás most</button>
          <button type="button" class="gomb" onClick=${() => setMod('modositas')}>PIN módosítása</button>
          <button type="button" class="gomb veszely" onClick=${() => setMod('kikapcsolas')}>Kikapcsolás</button>
        `}
      </div>`}
      ${mod &&
      html`<form class="pin-urlap" onSubmit=${mentes}>
        ${mod !== 'uj' && html`<${PinMezo} cim="Jelenlegi PIN" ertek=${regi} onValtozas=${setRegi} autoFocus />`}
        ${mod !== 'kikapcsolas' &&
        html`
          <${PinMezo} cim="Új PIN (4–6 számjegy)" ertek=${uj1} onValtozas=${setUj1} autoFocus=${mod === 'uj'} />
          <${PinMezo} cim="Új PIN még egyszer" ertek=${uj2} onValtozas=${setUj2} />
        `}
        <div class="gombsor">
          <button type="submit" class=${'gomb ' + (mod === 'kikapcsolas' ? 'veszely' : 'fo')} disabled=${fut}>
            ${mod === 'kikapcsolas' ? 'Kikapcsolás' : 'Mentés'}
          </button>
          <button type="button" class="gomb" onClick=${bezaras} disabled=${fut}>Mégse</button>
        </div>
      </form>`}
      <p class="hiba uzenet" role="alert">${hiba}</p>
    </section>
  `;
}
