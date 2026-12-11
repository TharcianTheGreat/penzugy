// Érintésre szabott űrlapelemek: legalább 48 px magas célok, legördülő menük helyett chipek.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { osszegBeolvasas, tagolt } from '../logic/penz.js';
import { IKONOK, SZINEK } from '../logic/torzsadat.js';
import { useMentesFut } from './mentes-zar.js';

/**
 * Egyszerű űrlapállapot: [adat, mezőállító(név, érték)]. Az érték függvény is lehet (előző → új),
 * így a gyors egymás utáni módosítások sem írják felül egymást.
 */
export function useUrlap(kezdo) {
  // Új rekord az űrlap megnyitásakor kap azonosítót: egy dupla koppintás így ugyanazt a rekordot
  // menti kétszer, nem kettőt hoz létre.
  const [adat, setAdat] = useState(() => (kezdo && !kezdo.id ? { ...kezdo, id: crypto.randomUUID() } : kezdo));
  return [
    adat,
    (nev, ertek) => setAdat((elozo) => ({ ...elozo, [nev]: typeof ertek === 'function' ? ertek(elozo[nev]) : ertek })),
  ];
}

export function Mezo({ cim, hiba, segitseg, children }) {
  return html`
    <div class="mezo">
      <span class="mezo-cim">${cim}</span>
      ${children}
      ${segitseg && !hiba && html`<small class="halvany">${segitseg}</small>`}
      ${hiba && html`<small class="hiba" role="alert">${hiba}</small>`}
    </div>
  `;
}

export function SzovegMezo({ cim, ertek, onValtozas, max, hiba, segitseg, autoFocus = false, placeholder }) {
  // Az autofocus attribútum csak oldalbetöltéskor hat; menet közben kirajzolt mezőnél kódból kell.
  const mezoRef = useRef(null);
  useEffect(() => {
    if (autoFocus) mezoRef.current?.focus();
  }, []);
  return html`
    <${Mezo} cim=${cim} hiba=${hiba} segitseg=${segitseg}>
      <input
        ref=${mezoRef}
        type="text"
        value=${ertek ?? ''}
        maxlength=${max}
        placeholder=${placeholder}
        aria-invalid=${hiba ? 'true' : undefined}
        onInput=${(e) => onValtozas(e.currentTarget.value)}
      />
    <//>
  `;
}

/**
 * Egész forintösszeg. Gépelés közben szabad szöveg, elhagyáskor tagolt formára vált.
 * onValtozas: egész szám, vagy null, ha üres/érvénytelen.
 */
export function OsszegMezo({ cim, ertek, onValtozas, negativ = false, hiba, segitseg }) {
  const [szoveg, setSzoveg] = useState(Number.isInteger(ertek) ? tagolt(ertek) : '');
  useEffect(() => {
    // Kívülről érkező változás (pl. másik rekord betöltése) esetén igazodik.
    if (osszegBeolvasas(szoveg, { negativ }) !== ertek) setSzoveg(Number.isInteger(ertek) ? tagolt(ertek) : '');
  }, [ertek]);
  return html`
    <${Mezo} cim=${cim} hiba=${hiba} segitseg=${segitseg}>
      <div class="osszeg-mezo">
        <input
          type="text"
          inputmode=${negativ ? 'text' : 'numeric'}
          value=${szoveg}
          aria-invalid=${hiba ? 'true' : undefined}
          onInput=${(e) => {
            setSzoveg(e.currentTarget.value);
            onValtozas(osszegBeolvasas(e.currentTarget.value, { negativ }));
          }}
          onBlur=${() => Number.isInteger(ertek) && setSzoveg(tagolt(ertek))}
        />
        <span class="osszeg-egyseg">Ft</span>
      </div>
    <//>
  `;
}

/**
 * Egy- vagy többválasztós chipsor. opciok: [{kulcs, nev, ikon?, szin?}]
 * Többes módban az onValtozas függvényt kap (előző lista → új lista), ezt a useUrlap mezőállítója kezeli.
 */
export function ChipValaszto({ opciok, ertek, onValtozas, tobbes = false, cimke }) {
  const kivalasztva = (k) => (tobbes ? (ertek ?? []).includes(k) : ertek === k);
  const kattintas = (k) => {
    if (!tobbes) return onValtozas(k);
    onValtozas((lista) => {
      const elozo = lista ?? [];
      return elozo.includes(k) ? elozo.filter((x) => x !== k) : [...elozo, k];
    });
  };
  return html`
    <div class="chipek" role=${tobbes ? 'group' : 'radiogroup'} aria-label=${cimke}>
      ${opciok.map(
        (o) => html`
          <button
            type="button"
            class=${'chip' + (kivalasztva(o.kulcs) ? ' aktiv' : '')}
            role=${tobbes ? 'checkbox' : 'radio'}
            aria-checked=${kivalasztva(o.kulcs) ? 'true' : 'false'}
            onClick=${() => kattintas(o.kulcs)}
          >
            ${o.szin && html`<span class="szin-potty" style=${{ background: o.szin }}></span>`}
            ${o.ikon && html`<span class="chip-ikon">${o.ikon}</span>`}
            <span>${o.nev}</span>
          </button>
        `
      )}
    </div>
  `;
}

export function SzinValaszto({ ertek, onValtozas, uresEngedett = true }) {
  return html`
    <div class="szinek" role="radiogroup" aria-label="Szín">
      ${uresEngedett &&
      html`<button
        type="button"
        class=${'szin-gomb nincs' + (!ertek ? ' aktiv' : '')}
        aria-label="Nincs szín"
        aria-checked=${!ertek ? 'true' : 'false'}
        role="radio"
        onClick=${() => onValtozas(null)}
      ></button>`}
      ${SZINEK.map(
        (szin) => html`
          <button
            type="button"
            class=${'szin-gomb' + (ertek === szin ? ' aktiv' : '')}
            style=${{ background: szin }}
            aria-label=${szin}
            aria-checked=${ertek === szin ? 'true' : 'false'}
            role="radio"
            onClick=${() => onValtozas(szin)}
          ></button>
        `
      )}
    </div>
  `;
}

export function IkonValaszto({ ertek, onValtozas, uresEngedett = true }) {
  return html`
    <div class="ikon-valaszto">
      <div class="ikonok" role="radiogroup" aria-label="Ikon">
        ${uresEngedett &&
        html`<button type="button" role="radio" class=${'ikon-cella' + (!ertek ? ' aktiv' : '')}
          aria-checked=${!ertek ? 'true' : 'false'} onClick=${() => onValtozas(null)}>–</button>`}
        ${IKONOK.map(
          (ikon) => html`
            <button type="button" role="radio" class=${'ikon-cella' + (ertek === ikon ? ' aktiv' : '')}
              aria-checked=${ertek === ikon ? 'true' : 'false'} onClick=${() => onValtozas(ikon)}>${ikon}</button>
          `
        )}
      </div>
      <label class="sajat-ikon">
        <span class="halvany">Saját emoji:</span>
        <input type="text" maxlength="8" value=${IKONOK.includes(ertek) ? '' : (ertek ?? '')}
          onInput=${(e) => onValtozas(e.currentTarget.value.trim() || null)} />
      </label>
    </div>
  `;
}

export function Kapcsolo({ cim, leiras, ertek, onValtozas }) {
  return html`
    <label class="kapcsolo-sor">
      <span class="kapcsolo-szoveg">
        <strong>${cim}</strong>
        ${leiras && html`<small class="halvany">${leiras}</small>`}
      </span>
      <input type="checkbox" role="switch" class="kapcsolo" checked=${Boolean(ertek)}
        onChange=${(e) => onValtozas(e.currentTarget.checked)} />
    </label>
  `;
}

/** Az űrlap alján: Mégse (vissza a listára) és Mentés; opcionálisan egy veszélyes művelet bal oldalt. */
export function UrlapGombok({ megse, mentheto = true, onTorles, torlesFelirat = 'Törlés' }) {
  const fut = useMentesFut();
  return html`
    <div class="urlap-gombok">
      ${onTorles && html`<button type="button" class="gomb veszely" onClick=${onTorles}>${torlesFelirat}</button>`}
      <span class="kitolto"></span>
      <a href=${megse} class="gomb">Mégse</a>
      <button type="submit" class="gomb fo" disabled=${!mentheto || fut}>${fut ? 'Mentés…' : 'Mentés'}</button>
    </div>
  `;
}
