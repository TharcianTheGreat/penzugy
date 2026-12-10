// Ikonos kategóriarács: egy koppintás a főkategóriára; ha vannak alkategóriái, alatta megjelennek
// chipként, és a főkategória maga is választható ("általános"). Az 5. lépés rögzítő képernyője is ezt használja.
import { useEffect, useState } from 'preact/hooks';
import { html } from '../html.js';
import { kategoriaFa } from '../logic/torzsadat.js';

export function KategoriaRacs({ kategoriak, tipus, ertek, onValaszt, nincsOpcio = null }) {
  const fa = kategoriaFa(kategoriak ?? [], { tipus });
  const valasztott = (kategoriak ?? []).find((k) => k.id === ertek);
  const valasztottFoId = valasztott ? (valasztott.szulo_id ?? valasztott.id) : null;
  const [nyitott, setNyitott] = useState(valasztottFoId);
  useEffect(() => setNyitott(valasztottFoId), [valasztottFoId]);

  const nyitottFo = fa.find((f) => f.id === nyitott);

  function foKattintas(fo) {
    if (fo.alok.length) {
      setNyitott(nyitott === fo.id ? null : fo.id);
      if (valasztottFoId !== fo.id) onValaszt(fo.id);
    } else {
      setNyitott(null);
      onValaszt(fo.id);
    }
  }

  return html`
    <div class="kategoria-racs" role="radiogroup" aria-label="Kategória">
      ${nincsOpcio &&
      html`<button type="button" role="radio" class=${'kat-csempe' + (!ertek ? ' aktiv' : '')}
        aria-checked=${!ertek ? 'true' : 'false'} onClick=${() => { setNyitott(null); onValaszt(null); }}>
        <span class="kat-ikon">–</span><span class="kat-nev">${nincsOpcio}</span>
      </button>`}
      ${fa.map(
        (fo) => html`
          <button
            type="button"
            role="radio"
            class=${'kat-csempe' + (valasztottFoId === fo.id ? ' aktiv' : '')}
            aria-checked=${valasztottFoId === fo.id ? 'true' : 'false'}
            aria-expanded=${fo.alok.length ? String(nyitott === fo.id) : undefined}
            style=${{ '--kat-szin': fo.szin ?? 'var(--halvany)' }}
            onClick=${() => foKattintas(fo)}
          >
            <span class="kat-ikon">${fo.ikon ?? '🏷️'}</span>
            <span class="kat-nev">${fo.nev}</span>
            ${fo.alok.length > 0 && html`<span class="kat-alszam">${fo.alok.length}</span>`}
          </button>
        `
      )}
    </div>
    ${nyitottFo &&
    html`
      <div class="alkategoriak" aria-label=${nyitottFo.nev + ' alkategóriái'}>
        <button type="button" class=${'chip' + (ertek === nyitottFo.id ? ' aktiv' : '')} onClick=${() => onValaszt(nyitottFo.id)}>
          ${nyitottFo.nev} (általános)
        </button>
        ${nyitottFo.alok.map(
          (al) => html`
            <button type="button" class=${'chip' + (ertek === al.id ? ' aktiv' : '')} onClick=${() => onValaszt(al.id)}>
              ${al.nev}
            </button>
          `
        )}
      </div>
    `}
  `;
}
