// Boltválasztó: a legutóbb használt boltok chipként, mellette keresés; ha nincs találat, helyben új bolt.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { legutobbiBoltok } from '../logic/rogzites.js';

const ekezetNelkul = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function BoltValaszto({ boltok, tranzakciok, ertek, onValaszt, onUjBolt }) {
  const [kereses, setKereses] = useState(null); // null = zárva
  const mezo = useRef(null);
  const nyitva = kereses !== null;
  useEffect(() => {
    if (nyitva) mezo.current?.focus();
  }, [nyitva]);
  const valasztott = boltok.find((b) => b.id === ertek);
  let javaslatok = legutobbiBoltok(tranzakciok, boltok, 6);
  if (valasztott && !javaslatok.includes(valasztott)) javaslatok = [valasztott, ...javaslatok.slice(0, 5)];

  const kifejezes = ekezetNelkul(kereses ?? '');
  const talalatok = kifejezes
    ? boltok.filter((b) => !b.torolve && !b.archivalt && ekezetNelkul(b.nev).includes(kifejezes)).slice(0, 12)
    : [];
  const pontos = talalatok.some((b) => ekezetNelkul(b.nev) === kifejezes);

  const valaszt = (b) => {
    onValaszt(b && b.id === ertek ? null : b);
    setKereses(null);
  };

  const chip = (b) => html`
    <button type="button" class=${'chip' + (b.id === ertek ? ' aktiv' : '')} aria-pressed=${b.id === ertek ? 'true' : 'false'}
      onClick=${() => valaszt(b)}>${b.nev}</button>
  `;

  return html`
    <div class="bolt-valaszto">
      <div class="chipek">
        ${javaslatok.map(chip)}
        <button type="button" class=${'chip' + (kereses !== null ? ' aktiv' : '')} onClick=${() => setKereses(kereses === null ? '' : null)}>
          🔍 Keresés
        </button>
      </div>
      ${kereses !== null &&
      html`
        <div class="bolt-kereses">
          <input
            type="search"
            placeholder="Bolt vagy szolgáltatás neve"
            value=${kereses}
            ref=${mezo}
            onInput=${(e) => setKereses(e.currentTarget.value)}
          />
          <div class="chipek">
            ${talalatok.map(chip)}
            ${kifejezes && !pontos &&
            html`<button
              type="button"
              class="chip uj"
              onClick=${async () => {
                const uj = await onUjBolt(kereses.trim().slice(0, 100));
                if (uj) valaszt(uj);
              }}
            >+ „${kereses.trim()}” új boltként</button>`}
          </div>
        </div>
      `}
    </div>
  `;
}
