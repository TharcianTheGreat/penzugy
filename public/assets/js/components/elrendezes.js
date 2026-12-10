import { html } from '../html.js';
import { Ikon } from './ikon.js';

/**
 * Két panel: 900 px felett egymás mellett (bal: lista vagy szűrők, jobb: részletek vagy űrlap).
 * Alatta egyszerre csak az egyik látszik: a jobb, ha részlet van nyitva, különben a bal.
 */
export function KetPanel({ bal, jobb, reszletNyitva }) {
  return html`
    <div class=${'ket-panel' + (reszletNyitva ? ' reszlet-nyitva' : '')}>
      <section class="panel-bal">${bal}</section>
      <section class="panel-jobb">${jobb}</section>
    </div>
  `;
}

/**
 * Képernyő- vagy panelfejléc. A „vissza” link csak egypaneles nézetben látszik,
 * ha csakKeskenyen igaz (két panelnél a lista amúgy is látszik).
 */
export function Fejlec({ cim, vissza, csakKeskenyen = false, children }) {
  return html`
    <header class="fejlec">
      ${vissza &&
      html`<a href=${vissza} class=${'ikon-gomb' + (csakKeskenyen ? ' csak-keskeny' : '')} aria-label="Vissza">
        <${Ikon} nev="vissza" />
      </a>`}
      <h1>${cim}</h1>
      <div class="fejlec-jobb">${children}</div>
    </header>
  `;
}

/** Helykitöltő egy későbbi lépésben elkészülő részhez. */
export function Keszul({ cim, lepes, children }) {
  return html`
    <div class="keszul">
      <strong>${cim}</strong>
      <p>${children ?? `Ez a rész a ${lepes}. lépésben készül el.`}</p>
    </div>
  `;
}
