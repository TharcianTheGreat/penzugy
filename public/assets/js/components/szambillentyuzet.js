// Nagy számbillentyűzet az összegekhez: a rendszerbillentyűzet eltakarná az űrlapot.
// A ⌫ egyet töröl, hosszan nyomva az egészet.
import { useRef } from 'preact/hooks';
import { html } from '../html.js';

const GOMBOK = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'];
const HOSSZU_MS = 500;

export function SzamBillentyuzet({ onGomb, cimke }) {
  const idozito = useRef(null);
  const hosszu = useRef(false);

  const torlesLe = () => {
    hosszu.current = false;
    idozito.current = setTimeout(() => {
      hosszu.current = true;
      onGomb('torol');
      navigator.vibrate?.(20);
    }, HOSSZU_MS);
  };
  const torlesFel = () => clearTimeout(idozito.current);

  return html`
    <div class="szambillentyuzet" role="group" aria-label=${cimke ?? 'Számbillentyűzet'}>
      ${GOMBOK.map(
        (g) => html`<button type="button" class="szam-gomb" onClick=${() => onGomb(g)}>${g}</button>`
      )}
      <button
        type="button"
        class="szam-gomb torles"
        aria-label="Törlés (hosszan: mind)"
        onPointerDown=${torlesLe}
        onPointerUp=${torlesFel}
        onPointerLeave=${torlesFel}
        onPointerCancel=${torlesFel}
        onContextMenu=${(e) => e.preventDefault()}
        onClick=${() => {
          if (!hosszu.current) onGomb('vissza');
          hosszu.current = false;
        }}
      >⌫</button>
    </div>
  `;
}
