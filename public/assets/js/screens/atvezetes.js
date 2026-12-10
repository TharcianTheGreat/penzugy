// Átvezetés két tárca között (pl. készpénzfelvétel, megtakarításba utalás). Nem kiadás és nem bevétel.
// Útvonalak: #/atvezetes (új), #/atvezetes/<id> (szerkesztés).
import { useEffect, useState } from 'preact/hooks';
import { html } from '../html.js';
import { useTipus } from '../adat.js';
import * as helyi from '../db.js';
import { forint } from '../logic/penz.js';
import { alapTarca, billentyu, datumISO } from '../logic/rogzites.js';
import { Fejlec } from '../components/elrendezes.js';
import { Mezo } from '../components/urlap.js';
import { TarcaValaszto } from '../components/tarca-valaszto.js';
import { SzamBillentyuzet } from '../components/szambillentyuzet.js';
import { DatumValaszto } from '../components/datum-valaszto.js';
import { uzenet } from '../components/uzenet.js';

export function AtvezetesKepernyo({ id }) {
  const atvezetesek = useTipus('atvezetes', { torolttel: true });
  const tarcak = useTipus('tarca', { torolttel: true });
  const tranzakciok = useTipus('tranzakcio');
  if ([atvezetesek, tarcak, tranzakciok].some((x) => x === null)) return html`<div class="kozep halvany">Betöltés…</div>`;
  const meglevo = id ? atvezetesek.find((a) => a.id === id) : null;
  if (id && (!meglevo || meglevo.torolve)) {
    return html`<div class="kepernyo"><${Fejlec} cim="Átvezetés" vissza="#/lista" /><div class="ures">Ez az átvezetés nem található.</div></div>`;
  }
  return html`<${AtvezetesUrlap} key=${id ?? 'uj'} meglevo=${meglevo} tarcak=${tarcak} tranzakciok=${tranzakciok} />`;
}

function AtvezetesUrlap({ meglevo, tarcak, tranzakciok }) {
  const [a, setA] = useState(
    () =>
      meglevo ?? {
        id: crypto.randomUUID(),
        datum: datumISO(new Date()),
        honnan_tarca_id: alapTarca(tranzakciok, tarcak),
        hova_tarca_id: null,
        osszeg: null,
        megjegyzes: '',
      }
  );
  const [billentyuzet, setBillentyuzet] = useState(!meglevo);
  const [mentes, setMentes] = useState(false);
  const mezo = (nev) => (ertek) => setA((e) => ({ ...e, [nev]: ertek }));
  const vissza = '#/lista';

  const hibak = [];
  if (!(a.osszeg > 0)) hibak.push('Add meg az összeget.');
  if (!a.honnan_tarca_id) hibak.push('Válaszd ki, honnan.');
  if (!a.hova_tarca_id) hibak.push('Válaszd ki, hova.');
  if (a.honnan_tarca_id && a.honnan_tarca_id === a.hova_tarca_id) hibak.push('A forrás és a cél nem lehet ugyanaz a tárca.');

  const gomb = (g) => setA((e) => ({ ...e, osszeg: billentyu(e.osszeg, g) }));
  useEffect(() => {
    const fogad = (e) => {
      if (e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) gomb(e.key);
      else if (e.key === 'Backspace') gomb('vissza');
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', fogad);
    return () => removeEventListener('keydown', fogad);
  }, []);

  async function mentesKattintas() {
    if (hibak.length || mentes) return;
    setMentes(true);
    await helyi.mentes('atvezetes', { ...a, megjegyzes: a.megjegyzes?.trim() || null });
    uzenet(`Átvezetés mentve: ${forint(a.osszeg)}`);
    location.hash = vissza;
  }

  async function torles() {
    if (!confirm('Biztosan törlöd ezt az átvezetést?')) return;
    await helyi.torles('atvezetes', a.id);
    uzenet('Átvezetés törölve');
    location.hash = vissza;
  }

  return html`
    <div class="kepernyo rogzites">
      <${Fejlec} cim=${meglevo ? 'Átvezetés szerkesztése' : 'Új átvezetés'}>
        <a href=${vissza} class="gomb">Mégse</a>
        <button type="button" class="gomb fo" disabled=${hibak.length > 0 || mentes} title=${hibak[0] ?? ''}
          onClick=${mentesKattintas}>Mentés</button>
      <//>
      <div class="rogzites-racs">
        <section class="rogz-fej kartya">
          <button type="button" class=${'vegosszeg' + (billentyuzet ? ' aktiv' : '')} onClick=${() => setBillentyuzet(true)}>
            <small>Összeg</small>
            <strong>${a.osszeg === null ? '0 Ft' : forint(a.osszeg)}</strong>
          </button>
          <div class="mezo">
            <span class="mezo-cim">Dátum</span>
            <${DatumValaszto} ertek=${a.datum} onValtozas=${mezo('datum')} />
          </div>
        </section>

        <section class="rogz-jobb">
          <div class="kartya">
            <${Mezo} cim="Honnan">
              <${TarcaValaszto} tarcak=${tarcak} ertek=${a.honnan_tarca_id} onValtozas=${mezo('honnan_tarca_id')} />
            <//>
          </div>
          <div class="kartya">
            <${Mezo} cim="Hova">
              <${TarcaValaszto}
                tarcak=${tarcak.filter((t) => t.id !== a.honnan_tarca_id || t.id === a.hova_tarca_id)}
                ertek=${a.hova_tarca_id}
                onValtozas=${mezo('hova_tarca_id')}
              />
            <//>
          </div>
          <div class="kartya">
            <h2>Megjegyzés</h2>
            <textarea class="megjegyzes" rows="2" maxlength="255" placeholder="pl. készpénzfelvétel"
              value=${a.megjegyzes ?? ''} onInput=${(e) => mezo('megjegyzes')(e.currentTarget.value)}></textarea>
          </div>
          ${hibak.length > 0 && a.osszeg > 0 && html`<ul class="hianyzik">${hibak.map((h) => html`<li>${h}</li>`)}</ul>`}
          ${meglevo && html`<button type="button" class="gomb veszely" onClick=${torles}>Átvezetés törlése</button>`}
        </section>

        <div class=${'rogz-billentyuzet' + (billentyuzet ? '' : ' rejtett')}>
          <div class="billentyuzet-fej">
            <span>Összeg</span>
            <button type="button" class="gomb kicsi" onClick=${() => setBillentyuzet(false)}>Kész</button>
          </div>
          <${SzamBillentyuzet} onGomb=${gomb} />
        </div>
      </div>
    </div>
  `;
}
