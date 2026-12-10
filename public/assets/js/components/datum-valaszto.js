// Dátum: „Ma” és „Tegnap” gyorsgomb, mellette a natív dátumválasztó.
import { useRef } from 'preact/hooks';
import { html } from '../html.js';
import { datumISO, datumSzoveg, napEltolas } from '../logic/rogzites.js';

export function DatumValaszto({ ertek, onValtozas }) {
  const ma = datumISO(new Date());
  const tegnap = napEltolas(ma, -1);
  const mezo = useRef(null);
  const masik = ertek !== ma && ertek !== tegnap;

  return html`
    <div class="datum-valaszto">
      <div class="chipek">
        <button type="button" class=${'chip' + (ertek === ma ? ' aktiv' : '')} onClick=${() => onValtozas(ma)}>Ma</button>
        <button type="button" class=${'chip' + (ertek === tegnap ? ' aktiv' : '')} onClick=${() => onValtozas(tegnap)}>Tegnap</button>
        <label class=${'chip datum-chip' + (masik ? ' aktiv' : '')}
          onClick=${(e) => {
            // A natív választó megnyitása az egész chipre koppintva.
            if (mezo.current?.showPicker) {
              e.preventDefault();
              try { mezo.current.showPicker(); } catch { mezo.current.focus(); }
            }
          }}>
          <span>${masik ? 'Másik nap ✓' : 'Másik nap'}</span>
          <input
            ref=${mezo}
            type="date"
            value=${ertek}
            max=${napEltolas(ma, 366)}
            aria-label="Másik nap"
            onChange=${(e) => e.currentTarget.value && onValtozas(e.currentTarget.value)}
          />
        </label>
      </div>
      <small class="halvany">${datumSzoveg(ertek)}</small>
    </div>
  `;
}
