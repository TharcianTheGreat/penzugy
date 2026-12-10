import { html } from '../../html.js';
import { useTipus } from '../../adat.js';
import { nevHiba, nevSzerint, nevUtkozik } from '../../logic/torzsadat.js';
import { Mezo, SzovegMezo, UrlapGombok, useUrlap } from '../../components/urlap.js';
import { TarcaValaszto } from '../../components/tarca-valaszto.js';
import { ListaFej, ListaSor, UrlapBetolto, mentesEsVissza, torlesMegerositessel } from './kozos.js';

const ALAP = '#/torzsadat/csoportok';

export function CsoportLista({ aktivId }) {
  const csoportok = useTipus('tarca_csoport');
  const tarcak = useTipus('tarca') ?? [];
  const nevek = (idk) => idk.map((id) => tarcak.find((t) => t.id === id)?.nev).filter(Boolean).join(', ');
  return html`
    <${ListaFej} ujHref=${ALAP + '/uj'} ujFelirat="Új csoport" />
    <p class="halvany lista-megjegyzes">A „Minden tárca” nézet beépített, ahhoz nem kell csoport.</p>
    ${csoportok && !csoportok.length && html`<div class="ures">Még nincs tárcacsoport. Pl. „Saját” és „Közös háztartás”.</div>`}
    <ul class="lista">
      ${nevSzerint(csoportok ?? []).map(
        (c) => html`<${ListaSor}
          href=${ALAP + '/' + c.id}
          aktiv=${c.id === aktivId}
          ikon="🗂️"
          cim=${c.nev}
          alcim=${c.tagok?.length ? nevek(c.tagok) : 'nincs benne tárca'}
        />`
      )}
    </ul>
  `;
}

export function CsoportUrlapKeret({ id }) {
  return html`<${UrlapBetolto}
    tipus="tarca_csoport"
    id=${id}
    render=${(rekord, lista) => html`<${CsoportUrlap} key=${id ?? 'uj'} rekord=${rekord} lista=${lista} />`}
  />`;
}

function CsoportUrlap({ rekord, lista }) {
  const tarcak = useTipus('tarca');
  const [adat, mezo] = useUrlap(rekord ?? { nev: '', tagok: [] });
  const nevHibaUzenet = nevHiba(adat.nev, 60) ?? (nevUtkozik(lista, adat) ? 'Már van ilyen nevű csoport.' : null);

  return html`
    <form class="urlap" onSubmit=${(e) => {
      e.preventDefault();
      if (!nevHibaUzenet) mentesEsVissza('tarca_csoport', { ...adat, nev: adat.nev.trim() }, ALAP);
    }}>
      <${SzovegMezo} cim="Név" ertek=${adat.nev} onValtozas=${(v) => mezo('nev', v)} max=${60}
        hiba=${adat.nev ? nevHibaUzenet : null} autoFocus=${!rekord} placeholder="pl. Közös háztartás" />
      <${Mezo} cim="Tárcák a csoportban" segitseg="Egy tárca több csoportban is lehet.">
        <${TarcaValaszto} tarcak=${tarcak} ertek=${adat.tagok} onValtozas=${(v) => mezo('tagok', v)} tobbes=${true} />
      <//>
      <${UrlapGombok}
        megse=${ALAP}
        mentheto=${!nevHibaUzenet}
        onTorles=${rekord ? () => torlesMegerositessel('tarca_csoport', rekord, ALAP) : null}
      />
    </form>
  `;
}
