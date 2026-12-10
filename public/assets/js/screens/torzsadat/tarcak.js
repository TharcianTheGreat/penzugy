import { html } from '../../html.js';
import { useTipus } from '../../adat.js';
import { forint } from '../../logic/penz.js';
import { tarcaEgyenlegek } from '../../logic/egyenleg.js';
import { datumISO } from '../../logic/rogzites.js';
import { TARCA_TIPUSOK, kovetkezoSorrend, nevHiba, nevUtkozik, rendezes, tarcaTipus } from '../../logic/torzsadat.js';
import { ChipValaszto, Kapcsolo, Mezo, OsszegMezo, SzovegMezo, UrlapGombok, useUrlap } from '../../components/urlap.js';
import { ListaFej, ListaSor, UrlapBetolto, mentesEsVissza, useArchivaltKapcsolo } from './kozos.js';

const ALAP = '#/torzsadat/tarcak';

export function TarcaLista({ aktivId }) {
  const tarcak = useTipus('tarca');
  const tranzakciok = useTipus('tranzakcio') ?? [];
  const atvezetesek = useTipus('atvezetes') ?? [];
  const [archivalt, setArchivalt] = useArchivaltKapcsolo();
  const lathato = rendezes((tarcak ?? []).filter((t) => archivalt || !t.archivalt));
  const egyenlegek = tarcaEgyenlegek({ tarcak: tarcak ?? [], tranzakciok, atvezetesek }, datumISO(new Date()));
  return html`
    <${ListaFej} ujHref=${ALAP + '/uj'} ujFelirat="Új tárca" archivalt=${archivalt} setArchivalt=${setArchivalt} />
    ${tarcak && !lathato.length && html`<div class="ures">Még nincs tárca. Hozz létre egyet, pl. „Készpénz” vagy „Bankkártya”.</div>`}
    <ul class="lista">
      ${lathato.map(
        (t) => html`<${ListaSor}
          href=${ALAP + '/' + t.id}
          aktiv=${t.id === aktivId}
          ikon=${tarcaTipus(t.tipus).ikon}
          cim=${t.nev}
          alcim=${[tarcaTipus(t.tipus).nev, 'egyenleg: ' + forint(egyenlegek.get(t.id)?.egyenleg ?? t.nyito_egyenleg)].join(' · ')}
          jelzo=${t.archivalt ? 'archivált' : null}
          halvany=${t.archivalt}
        />`
      )}
    </ul>
  `;
}

export function TarcaUrlapKeret({ id }) {
  return html`<${UrlapBetolto}
    tipus="tarca"
    id=${id}
    render=${(rekord, lista) => html`<${TarcaUrlap} key=${id ?? 'uj'} rekord=${rekord} lista=${lista} />`}
  />`;
}

function TarcaUrlap({ rekord, lista }) {
  const [adat, mezo] = useUrlap(
    rekord ?? { nev: '', tipus: 'bankszamla', penznem: 'HUF', nyito_egyenleg: 0, archivalt: false, sorrend: kovetkezoSorrend(lista) }
  );
  const nevHibaUzenet = nevHiba(adat.nev, 60) ?? (nevUtkozik(lista, adat) ? 'Már van ilyen nevű tárca.' : null);
  const osszegHiba = adat.nyito_egyenleg === null ? 'Egész forintösszeget adj meg.' : null;
  const mentheto = !nevHibaUzenet && !osszegHiba;

  return html`
    <form class="urlap" onSubmit=${(e) => {
      e.preventDefault();
      if (mentheto) mentesEsVissza('tarca', { ...adat, nev: adat.nev.trim() }, ALAP);
    }}>
      <${SzovegMezo} cim="Név" ertek=${adat.nev} onValtozas=${(v) => mezo('nev', v)} max=${60}
        hiba=${adat.nev ? nevHibaUzenet : null} autoFocus=${!rekord} placeholder="pl. OTP bankkártya" />
      <${Mezo} cim="Típus">
        <${ChipValaszto}
          opciok=${TARCA_TIPUSOK.map((t) => ({ kulcs: t.kulcs, nev: t.nev, ikon: t.ikon }))}
          ertek=${adat.tipus}
          onValtozas=${(v) => mezo('tipus', v)}
          cimke="Tárca típusa"
        />
      <//>
      <${OsszegMezo}
        cim="Nyitó egyenleg"
        ertek=${adat.nyito_egyenleg}
        onValtozas=${(v) => mezo('nyito_egyenleg', v)}
        negativ=${true}
        hiba=${osszegHiba}
        segitseg=${adat.tipus === 'hitelkartya'
          ? 'Hitelkártyánál a tartozás negatív szám (pl. -45 000).'
          : 'Az egyenleg a rögzítés kezdetén. Később ehhez adódnak a bevételek és vonódnak le a kiadások.'}
      />
      ${rekord && html`<${Kapcsolo} cim="Archivált" leiras="Rejtve a választókból, de a régi tételeknél megmarad."
        ertek=${adat.archivalt} onValtozas=${(v) => mezo('archivalt', v)} />`}
      <${UrlapGombok} megse=${ALAP} mentheto=${mentheto} />
    </form>
  `;
}
