// htm: JSX-szerű sablonok build-lépés nélkül. Használat: html`<div class="x">${ertek}</div>`
import { h } from 'preact';
import htm from 'htm';

export const html = htm.bind(h);
