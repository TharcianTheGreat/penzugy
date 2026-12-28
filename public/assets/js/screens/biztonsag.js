// Beállítások: mentés és export, a kétlépcsős belépés és a PIN-kód kártyája.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { api } from '../api.js';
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
  utolsoLetoltes,
} from '../mentes.js';
import { pinBeallitas, pinBeallitva, pinEllenorzes, pinFormatumOk, pinTorles, zarolas } from '../pin.js';
import { qrSvgUtvonal } from '../logic/qr.js';

const NAP_MS = 24 * 60 * 60 * 1000;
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
        Hetente tölts le egy mentést, és tedd el máshová is (pl. a Google Drive-ra): ha a tárhellyel baj
        történik, ebből minden visszaállítható.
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
        A letöltött (.json) vagy a szerver napi mentése (.json.gz) is jó. A blokkfotókat a mentés nem
        tartalmazza: azok a szerveren maradnak.
      </p>
      <input ref=${fajlRef} type="file" accept=".json,.gz,application/json,application/gzip" hidden onChange=${fajlValasztas} />
      ${!beolvasott &&
      html`<div class="gombsor">
        <button type="button" class="gomb" onClick=${() => fajlRef.current?.click()} disabled=${!!folyamat}>
          ${folyamat === 'beolvasas' ? 'Beolvasás…' : 'Mentésfájl kiválasztása…'}
        </button>
      </div>`}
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

function TartalekkodLista({ kodok, onKesz }) {
  const [elmentve, setElmentve] = useState(false);
  const szoveg =
    'Pénzügyi kezelő – tartalékkódok a kétlépcsős belépéshez\n' +
    `Készült: ${new Date().toLocaleString('hu-HU')}\n` +
    'Mindegyik kód egyszer használható, ha nincs nálad a telefon.\n\n' +
    kodok.join('\n') +
    '\n';

  async function masolas() {
    try {
      await navigator.clipboard.writeText(szoveg);
      uzenet('A tartalékkódok a vágólapra kerültek.');
    } catch {
      uzenet('A másolás nem sikerült: írd fel a kódokat, vagy töltsd le őket.');
    }
  }

  function letoltes() {
    const url = URL.createObjectURL(new Blob([szoveg], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'penzugy-tartalekkodok.txt';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return html`
    <div class="figyelmeztetes">
      <p><strong>A tartalékkódjaid.</strong> Ezek most látszanak utoljára. Ha a telefonod elveszik vagy elromlik,
        ezekkel tudsz belépni (mindegyikkel egyszer). Írd fel vagy nyomtasd ki őket, és tedd el biztos helyre,
        ne a telefonra.</p>
      <ol class="tartalekkodok">
        ${kodok.map((k) => html`<li><code>${k}</code></li>`)}
      </ol>
      <div class="gombsor">
        <button type="button" class="gomb" onClick=${masolas}>Másolás</button>
        <button type="button" class="gomb" onClick=${letoltes}>Letöltés szövegfájlként</button>
      </div>
      <label class="jelolo">
        <input type="checkbox" checked=${elmentve} onChange=${(e) => setElmentve(e.currentTarget.checked)} />
        <span>Elmentettem a tartalékkódokat</span>
      </label>
      <div class="gombsor">
        <button type="button" class="gomb fo" disabled=${!elmentve} onClick=${onKesz}>Kész</button>
      </div>
    </div>
  `;
}

export function KetlepcsosKartya({ offline }) {
  const [allapot, setAllapot] = useState(null); // null: töltés | {aktiv, tartalek_maradt} | 'nem-erheto'
  // Lépés: null | 'jelszo-be' (bekapcsolás: jelszó) | 'qr' | 'kodok' | 'jelszo-uj' (új tartalékkódok) | 'ki'
  const [lepes, setLepes] = useState(null);
  const [jelszo, setJelszo] = useState('');
  const [kod, setKod] = useState('');
  const [beallitas, setBeallitas] = useState(null); // {titok, uri}
  const [kodok, setKodok] = useState([]);
  const [hiba, setHiba] = useState('');
  const [fut, setFut] = useState(false);

  async function betoltes() {
    const v = await api('ketlepcsos.php');
    setAllapot(v.allapot === 200 ? v.adat : 'nem-erheto');
    if (v.allapot !== 200 && !v.offline) setHiba(v.adat?.hiba ?? '');
  }
  useEffect(() => { betoltes(); }, [offline]);

  function alaphelyzet() {
    setLepes(null);
    setJelszo('');
    setKod('');
    setBeallitas(null);
    setKodok([]);
    setHiba('');
  }

  async function kuldes(adat) {
    setHiba('');
    setFut(true);
    try {
      const v = await api('ketlepcsos.php', { metodus: 'POST', adat });
      if (v.offline) throw new Error('Ehhez internetkapcsolat kell.');
      if (v.allapot !== 200) throw new Error(v.adat?.hiba ?? 'A művelet nem sikerült.');
      return v.adat;
    } finally {
      setFut(false);
    }
  }

  async function urlapKuldes(e) {
    e.preventDefault();
    try {
      if (lepes === 'jelszo-be') {
        const adat = await kuldes({ muvelet: 'inditas', jelszo });
        setJelszo('');
        setBeallitas(adat);
        setLepes('qr');
      } else if (lepes === 'qr') {
        const adat = await kuldes({ muvelet: 'megerosites', kod });
        setKod('');
        setBeallitas(null);
        setKodok(adat.tartalekkodok);
        setLepes('kodok');
        uzenet('A kétlépcsős belépés bekapcsolva.');
      } else if (lepes === 'jelszo-uj') {
        const adat = await kuldes({ muvelet: 'uj_tartalek', jelszo });
        setJelszo('');
        setKodok(adat.tartalekkodok);
        setLepes('kodok');
      } else if (lepes === 'ki') {
        await kuldes({ muvelet: 'kikapcsolas', jelszo, kod });
        alaphelyzet();
        uzenet('A kétlépcsős belépés kikapcsolva.');
      }
      await betoltes();
    } catch (err) {
      setHiba(err.message);
    }
  }

  const aktiv = allapot && allapot !== 'nem-erheto' && allapot.aktiv;
  const keves = aktiv && allapot.tartalek_maradt <= 3;

  const jelszoMezo = html`
    <label class="mezo">
      <span>Jelszó</span>
      <input type="password" autocomplete="current-password" required value=${jelszo}
        onInput=${(e) => setJelszo(e.currentTarget.value)} />
    </label>
  `;

  return html`
    <section class="kartya">
      <h2>Kétlépcsős belépés</h2>
      <ul class="adatlista">
        <${Sor}
          cim="Állapot"
          ertek=${allapot === null ? '…' : allapot === 'nem-erheto' ? 'nem érhető el (ehhez internet kell)' : aktiv ? 'bekapcsolva' : 'kikapcsolva'}
          allapot=${allapot === null ? '' : allapot === 'nem-erheto' ? 'figy' : aktiv ? 'ok' : 'figy'}
        />
        ${aktiv &&
        html`<${Sor} cim="Fel nem használt tartalékkód" ertek=${`${allapot.tartalek_maradt} db`} allapot=${keves ? 'figy' : 'ok'} />`}
      </ul>
      <p class="halvany kis-szoveg">
        Bekapcsolva új eszközön a belépéshez a jelszó mellé a telefonod hitelesítő appjának (pl. Google vagy
        Microsoft Authenticator) 6 jegyű kódja is kell. Így a jelszavad önmagában nem elég senkinek. A már
        belépett eszközöknek nem kell újra belépniük.
      </p>
      ${keves &&
      html`<p class="figyelmeztetes">Kevés tartalékkódod maradt: kérj újakat, és tedd el őket.</p>`}

      ${!lepes && allapot && allapot !== 'nem-erheto' &&
      html`<div class="gombsor">
        ${!aktiv && html`<button type="button" class="gomb fo" onClick=${() => setLepes('jelszo-be')}>Bekapcsolás</button>`}
        ${aktiv &&
        html`
          <button type="button" class="gomb" onClick=${() => setLepes('jelszo-uj')}>Új tartalékkódok</button>
          <button type="button" class="gomb veszely" onClick=${() => setLepes('ki')}>Kikapcsolás</button>
        `}
      </div>`}

      ${(lepes === 'jelszo-be' || lepes === 'jelszo-uj') &&
      html`<form class="ketlepcsos-urlap" onSubmit=${urlapKuldes}>
        <p>${lepes === 'jelszo-be' ? 'A bekapcsoláshoz add meg a jelszavadat.' : 'Az új tartalékkódokhoz add meg a jelszavadat. A régi tartalékkódok érvénytelenek lesznek.'}</p>
        ${jelszoMezo}
        <div class="gombsor">
          <button type="submit" class="gomb fo" disabled=${fut}>Tovább</button>
          <button type="button" class="gomb" onClick=${alaphelyzet} disabled=${fut}>Mégse</button>
        </div>
      </form>`}

      ${lepes === 'qr' && beallitas &&
      html`<form class="ketlepcsos-beallitas" onSubmit=${urlapKuldes}>
        <ol class="lepesek">
          <li>
            Telepíts egy hitelesítő appot a telefonodra, ha még nincs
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
          <li>Írd be az appban megjelenő 6 jegyű kódot:
            <label class="mezo">
              <span>Hitelesítő kód</span>
              <input class="kod-mezo" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6"
                value=${kod} onInput=${(e) => setKod(e.currentTarget.value.replace(/\D/g, ''))} />
            </label>
          </li>
        </ol>
        <div class="gombsor">
          <button type="submit" class="gomb fo" disabled=${fut || kod.length !== 6}>Bekapcsolás</button>
          <button type="button" class="gomb" onClick=${alaphelyzet} disabled=${fut}>Mégse</button>
        </div>
      </form>`}

      ${lepes === 'kodok' &&
      html`
        <${TartalekkodLista} kodok=${kodok} onKesz=${alaphelyzet} />
        <p class="halvany kis-szoveg">
          A többi, már belépett eszköz belépve marad. Ha biztosra akarsz menni, a „Belépett eszközök” résznél
          kiléptetheted őket: újra belépni már csak a kóddal lehet.
        </p>
      `}

      ${lepes === 'ki' &&
      html`<form class="ketlepcsos-urlap" onSubmit=${urlapKuldes}>
        <p>A kikapcsoláshoz add meg a jelszavadat és a hitelesítő app kódját (vagy egy tartalékkódot).</p>
        ${jelszoMezo}
        <label class="mezo">
          <span>Hitelesítő kód vagy tartalékkód</span>
          <input class="kod-mezo" type="text" autocomplete="one-time-code" autocapitalize="off" spellcheck="false"
            maxlength="20" value=${kod} onInput=${(e) => setKod(e.currentTarget.value)} />
        </label>
        <div class="gombsor">
          <button type="submit" class="gomb veszely" disabled=${fut}>Kikapcsolás</button>
          <button type="button" class="gomb" onClick=${alaphelyzet} disabled=${fut}>Mégse</button>
        </div>
      </form>`}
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
