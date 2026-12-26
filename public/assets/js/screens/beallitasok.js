import { useEffect, useState } from 'preact/hooks';
import { html } from '../html.js';
import { api } from '../api.js';
import { Fejlec } from '../components/elrendezes.js';
import { KetlepcsosKartya, MentesKartya, PinKartya } from './biztonsag.js';
import { programVerzio } from '../sw-kliens.js';
import { useSzinkron } from '../adat.js';
import { hibasakEldobasa, hibasakUjraprobalasa, szinkron } from '../sync.js';

const HELYI_GEP = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function idoSzoveg(iso) {
  if (!iso) return 'még nem volt';
  const d = new Date(iso);
  return d.toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function SzinkronKartya() {
  const sz = useSzinkron();
  const [muvelet, setMuvelet] = useState(false);
  const elteresPerc = sz.oraelteresMp === null ? 0 : Math.round(sz.oraelteresMp / 60);

  return html`
    <section class="kartya">
      <div class="kartya-fej">
        <h2>Szinkron</h2>
        <button type="button" class="gomb" disabled=${sz.fut} onClick=${() => szinkron()}>
          ${sz.fut ? 'Folyamatban…' : 'Szinkronizálás most'}
        </button>
      </div>
      <ul class="adatlista">
        <${Sor} cim="Utolsó sikeres szinkron" ertek=${idoSzoveg(sz.utolso)} />
        <${Sor} cim="Feltöltésre vár" ertek=${String(sz.fuggo)} allapot=${sz.fuggo ? 'figy' : 'ok'} />
        <${Sor} cim="Feltöltésre váró fotó" ertek=${String(sz.fotok ?? 0)} allapot=${sz.fotok ? 'figy' : 'ok'} />
        <${Sor} cim="Elutasított változás" ertek=${String(sz.hibas)} allapot=${sz.hibas ? 'hiba' : 'ok'} />
        <${Sor} cim="Szerververzió" ertek=${String(sz.verzio)} />
        ${sz.ujraepites &&
        html`<${Sor} cim="Teljes újraszinkron" ertek="a következő sikeres szinkronnál" allapot="figy" />`}
        ${sz.hiba && html`<${Sor} cim="Legutóbbi hiba" ertek=${sz.hiba} allapot="hiba" />`}
      </ul>
      ${Math.abs(elteresPerc) >= 2 &&
      html`<p class="figyelmeztetes">
        A tablet órája ${Math.abs(elteresPerc)} perccel ${elteresPerc > 0 ? 'siet' : 'késik'} a szerverhez képest.
        Ütközésnél a módosítás ideje dönt, ezért érdemes az automatikus időt bekapcsolni.
      </p>`}
      ${sz.hibas > 0 &&
      html`
        <p class="kis-szoveg">
          A szerver ezeket nem fogadta el. Megnyitva javíthatod őket (mentéskor újra felmennek),
          vagy újrapróbálhatod a küldést, ha közben a hiba oka megszűnt.
        </p>
        <ul class="hibalista">
          ${sz.hibak.map(
            (h) => html`<li>
              ${h.cim ? html`<a href=${h.cim}>${h.szoveg}</a>` : h.szoveg}
              <span class="halvany"> – ${h.hiba}</span>
            </li>`
          )}
        </ul>
        <div class="gombsor">
          <button
            type="button"
            class="gomb fo"
            disabled=${muvelet || sz.fut}
            onClick=${async () => {
              setMuvelet(true);
              try {
                await hibasakUjraprobalasa();
              } finally {
                setMuvelet(false);
              }
            }}
          >
            Újrapróbálás
          </button>
          <button
            type="button"
            class="gomb"
            disabled=${muvelet || sz.fut}
            onClick=${async () => {
              if (!confirm('Az elutasított változások és fotók végleg elvesznek, és a szerveren lévő változat kerül vissza. Folytatod?')) return;
              setMuvelet(true);
              try {
                await hibasakEldobasa();
              } finally {
                setMuvelet(false);
              }
            }}
          >
            Eldobás
          </button>
        </div>
      `}
    </section>
  `;
}

function Sor({ cim, ertek, allapot }) {
  return html`
    <li class="adatsor">
      <span>${cim}</span>
      <span class=${'ertek ' + (allapot ?? '')}>${ertek}</span>
    </li>
  `;
}

function IgenNem({ cim, ok }) {
  return html`<${Sor} cim=${cim} ertek=${ok ? 'igen' : 'nem'} allapot=${ok ? 'ok' : 'hiba'} />`;
}

/** D1: a fiókba belépett eszközök; egy elveszett tablet innen kiléptethető. */
function EszkozokKartya({ offline }) {
  const [lista, setLista] = useState(null);
  const [hiba, setHiba] = useState('');
  const [fut, setFut] = useState(false);

  async function betoltes() {
    const { allapot, adat } = await api('eszkozok.php');
    if (allapot === 200) {
      setLista(adat.eszkozok);
      setHiba('');
    } else {
      setLista(null);
      setHiba(adat?.hiba ?? 'Az eszközlista nem érhető el (ehhez internet kell).');
    }
  }
  useEffect(() => { betoltes(); }, [offline]);

  async function kileptetes(adat, kerdes) {
    if (!confirm(kerdes)) return;
    setFut(true);
    const v = await api('eszkozok.php', { metodus: 'POST', adat });
    setFut(false);
    if (v.allapot !== 200) setHiba(v.adat?.hiba ?? 'A kiléptetés nem sikerült.');
    await betoltes();
  }

  const masok = (lista ?? []).filter((e) => !e.ez);
  return html`
    <section class="kartya">
      <h2>Belépett eszközök</h2>
      <p class="halvany">
        Ha egy eszköz elveszett vagy már nem használod, itt kiléptetheted. A következő kérésénél kilép, és csak
        e-mail-címmel és jelszóval (bekapcsolt kétlépcsős belépésnél a kóddal is) léphet be újra.
      </p>
      ${lista &&
      html`<ul class="adatlista">
        ${lista.map((e) => html`
          <li class="adatsor">
            <span>
              ${e.nev}${e.ez ? html` <strong>(ez az eszköz)</strong>` : ''}
              <br /><small class="halvany">belépett: ${idoSzoveg(e.letrehozva)} · utoljára aktív: ${idoSzoveg(e.utolso_hasznalat)}</small>
            </span>
            ${!e.ez &&
            html`<button type="button" class="gomb kicsi veszely" disabled=${fut}
              onClick=${() => kileptetes({ id: e.id }, `Kilépteted ezt az eszközt: ${e.nev}?`)}>Kiléptetés</button>`}
          </li>`)}
      </ul>`}
      ${masok.length > 1 &&
      html`<div class="gombsor">
        <button type="button" class="gomb veszely" disabled=${fut}
          onClick=${() => kileptetes({ mindenMas: true }, `Kiléptetsz minden más eszközt (${masok.length} db)?`)}>
          Minden más eszköz kiléptetése
        </button>
      </div>`}
      <p class="hiba uzenet" role="alert">${hiba}</p>
    </section>
  `;
}

function Rendszerallapot() {
  const [szerver, setSzerver] = useState(null);
  const [verzio, setVerzio] = useState(null);
  const [tarhely, setTarhely] = useState(null);

  async function betoltes() {
    setSzerver(null);
    setSzerver(await api('allapot.php'));
    setVerzio(await programVerzio());
    try {
      setTarhely(await navigator.storage?.persisted?.());
    } catch {
      setTarhely(null);
    }
  }
  useEffect(() => { betoltes(); }, []);

  const a = szerver?.adat;

  return html`
    <section class="kartya">
      <div class="kartya-fej">
        <h2>Rendszerállapot</h2>
        <button type="button" class="gomb" onClick=${betoltes}>Frissítés</button>
      </div>
      <ul class="adatlista">
        <${Sor} cim="Programverzió" ertek=${verzio ?? 'nincs telepítve (service worker nélkül fut)'} allapot=${verzio ? '' : 'figy'} />
        <${Sor} cim="Telepített appként fut" ertek=${matchMedia('(display-mode: standalone)').matches ? 'igen' : 'nem (böngészőben)'} />
        <${Sor} cim="Ablakméret" ertek=${`${innerWidth} × ${innerHeight} px`} />
        <${IgenNem} cim="Biztonságos eredet (HTTPS vagy localhost)" ok=${window.isSecureContext} />
        <${IgenNem} cim="Service worker" ok=${'serviceWorker' in navigator} />
        <${IgenNem} cim="IndexedDB" ok=${'indexedDB' in window} />
        <${Sor}
          cim="Tartós tárhely"
          ertek=${tarhely === true ? 'engedélyezve' : 'nincs engedélyezve (telepített appként általában megkapja)'}
          allapot=${tarhely === true ? 'ok' : 'figy'}
        />
        ${!szerver && html`<${Sor} cim="Szerver" ertek="lekérdezés…" />`}
        ${szerver && szerver.allapot !== 200 &&
        html`<${Sor} cim="Szerver" ertek=${a?.hiba ?? 'nem érhető el'} allapot="hiba" />`}
        ${szerver?.allapot === 200 && html`
          <${Sor} cim="PHP verzió" ertek=${a.php_verzio} allapot=${a.php_ok ? 'ok' : 'hiba'} />
          ${Object.entries(a.bovitmenyek).map(([nev, ok]) => html`<${IgenNem} cim=${'Bővítmény: ' + nev} ok=${ok} />`)}
          <${Sor}
            cim="Adatbázis"
            ertek=${a.adatbazis.allapot === 'ok' ? `ok (${a.adatbazis.verzio})` : a.adatbazis.allapot}
            allapot=${a.adatbazis.allapot === 'ok' ? 'ok' : 'hiba'}
          />
          <${Sor}
            cim="HTTPS"
            ertek=${a.https ? 'igen' : HELYI_GEP ? 'nem (helyben nem kell)' : 'nem'}
            allapot=${a.https ? 'ok' : HELYI_GEP ? 'figy' : 'hiba'}
          />
          ${a.adatmappa_webgyokerben &&
          html`<${Sor} cim="Adatmappa" ertek="a webgyökéren belül van (csak a .htaccess védi; ha lehet, tedd kívülre)" allapot="figy" />`}
          <${Sor}
            cim="Óraeltérés a szerverhez képest"
            ertek=${Math.round((Date.parse(a.szerver_ido_utc) - Date.now()) / 1000) + ' mp'}
          />
        `}
      </ul>
    </section>
  `;
}

export function BeallitasokKepernyo({ email, offline, onKilepes }) {
  const [uzenet, setUzenet] = useState('');
  const [kilepes, setKilepes] = useState(false);

  async function kilepesKattintas() {
    setUzenet('');
    setKilepes(true);
    const hiba = await onKilepes({});
    setKilepes(false);
    if (hiba) setUzenet(hiba);
  }

  return html`
    <div class="kepernyo">
      <${Fejlec} cim="Beállítások" />
      <div class="racs">
        <section class="kartya">
          <h2>Fiók</h2>
          <ul class="adatlista">
            <${Sor} cim="Belépve" ertek=${email} />
            ${offline && html`<${Sor} cim="Kapcsolat" ertek="offline (a mentett belépéssel)" allapot="figy" />`}
          </ul>
          <div class="gombsor">
            <button type="button" class="gomb" onClick=${kilepesKattintas} disabled=${kilepes}>Kilépés</button>
          </div>
          <p class="hiba uzenet" role="alert">${uzenet}</p>
        </section>
        <${SzinkronKartya} />
        <${EszkozokKartya} offline=${offline} />
        <${KetlepcsosKartya} offline=${offline} />
        <${MentesKartya} />
        <${PinKartya} />
        <div class="szeles"><${Rendszerallapot} /></div>
      </div>
    </div>
  `;
}
