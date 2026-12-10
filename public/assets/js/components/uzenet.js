// Rövid visszajelzés a képernyő alján (pl. „Kiadás mentve”), magától eltűnik.
import { useEffect, useState } from 'preact/hooks';
import { html } from '../html.js';

const ESEMENY = 'penzugy:uzenet';

export function uzenet(szoveg) {
  dispatchEvent(new CustomEvent(ESEMENY, { detail: szoveg }));
}

export function UzenetSav() {
  const [szoveg, setSzoveg] = useState(null);
  useEffect(() => {
    let idozito;
    const fogad = (e) => {
      setSzoveg(e.detail);
      clearTimeout(idozito);
      idozito = setTimeout(() => setSzoveg(null), 3500);
    };
    addEventListener(ESEMENY, fogad);
    return () => {
      removeEventListener(ESEMENY, fogad);
      clearTimeout(idozito);
    };
  }, []);
  return szoveg ? html`<div class="uzenet-sav" role="status">${szoveg}</div>` : null;
}
