import { html } from '../../html.js';
import { useKimenoKulcsok, useTipus } from '../../adat.js';
import { nevHiba, nevSzerint, nevUtkozik } from '../../logic/torzsadat.js';
import { Mezo, SzinValaszto, SzovegMezo, UrlapGombok, useUrlap } from '../../components/urlap.js';
import { ListaFej, ListaSor, UrlapBetolto, mentesEsVissza, torlesMegerositessel } from './kozos.js';

const ALAP = '#/torzsadat/cimkek';

export function CimkeLista({ aktivId }) {
  const cimkek = useTipus('cimke');
  const kimeno = useKimenoKulcsok();
  return html`
    <${ListaFej} ujHref=${ALAP + '/uj'} ujFelirat="Új címke" />
    ${cimkek && !cimkek.length && html`<div class="ures">Még nincs címke. Pl. #gyerek, #nyaralás, #ajándék.</div>`}
    <ul class="lista">
      ${nevSzerint(cimkek ?? []).map(
        (c) => html`<${ListaSor}
          href=${ALAP + '/' + c.id}
          aktiv=${c.id === aktivId}
          szin=${c.szin ?? 'var(--halvany)'}
          cim=${'#' + c.nev}
          jelzo=${kimeno.has('cimke:' + c.id) ? 'feltöltésre vár' : null}
        />`
      )}
    </ul>
  `;
}

export function CimkeUrlapKeret({ id }) {
  return html`<${UrlapBetolto}
    tipus="cimke"
    id=${id}
    render=${(rekord, lista) => html`<${CimkeUrlap} key=${id ?? 'uj'} rekord=${rekord} lista=${lista} />`}
  />`;
}

function CimkeUrlap({ rekord, lista }) {
  const [adat, mezo] = useUrlap(rekord ?? { nev: '', szin: null });
  // A # jel csak megjelenítés; a névben nem tároljuk.
  const nev = adat.nev.replace(/^#+/, '');
  const nevHibaUzenet = nevHiba(nev, 40) ?? (nevUtkozik(lista, { ...adat, nev }) ? 'Már van ilyen címke.' : null);

  return html`
    <form class="urlap" onSubmit=${(e) => {
      e.preventDefault();
      if (!nevHibaUzenet) mentesEsVissza('cimke', { ...adat, nev: nev.trim() }, ALAP);
    }}>
      <${SzovegMezo} cim="Név" ertek=${adat.nev} onValtozas=${(v) => mezo('nev', v)} max=${41}
        hiba=${adat.nev ? nevHibaUzenet : null} autoFocus=${!rekord} placeholder="pl. gyerek" />
      <${Mezo} cim="Szín"><${SzinValaszto} ertek=${adat.szin} onValtozas=${(v) => mezo('szin', v)} /><//>
      <${UrlapGombok}
        megse=${ALAP}
        mentheto=${!nevHibaUzenet}
        onTorles=${rekord
          ? () => torlesMegerositessel('cimke', rekord, ALAP, `Biztosan törlöd a(z) #${rekord.nev} címkét? A tételekről is lekerül.`)
          : null}
      />
    </form>
  `;
}
