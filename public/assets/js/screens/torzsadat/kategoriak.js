import { useState } from 'preact/hooks';
import { html } from '../../html.js';
import { useTipus } from '../../adat.js';
import { kategoriaFa, kovetkezoSorrend, nevHiba, nevUtkozik, rendezes } from '../../logic/torzsadat.js';
import {
  ChipValaszto, IkonValaszto, Kapcsolo, Mezo, SzinValaszto, SzovegMezo, UrlapGombok, useUrlap,
} from '../../components/urlap.js';
import { ListaFej, ListaSor, UrlapBetolto, mentesEsVissza, useArchivaltKapcsolo } from './kozos.js';

const ALAP = '#/torzsadat/kategoriak';
const TIPUSOK = [
  { kulcs: 'kiadas', nev: 'Kiadás' },
  { kulcs: 'bevetel', nev: 'Bevétel' },
];
const korKulcs = (k) => `${k.tipus}|${k.szulo_id ?? ''}`;

export function KategoriaLista({ aktivId, lekerdezes }) {
  const kategoriak = useTipus('kategoria');
  const aktiv = (kategoriak ?? []).find((k) => k.id === aktivId);
  const [tipus, setTipus] = useState(aktiv?.tipus ?? lekerdezes.get('tipus') ?? 'kiadas');
  const [archivalt, setArchivalt] = useArchivaltKapcsolo();
  const fa = kategoriaFa(kategoriak ?? [], { tipus, archivalttal: archivalt });

  return html`
    <${ListaFej} ujHref=${`${ALAP}/uj?tipus=${tipus}`} ujFelirat="Új kategória" archivalt=${archivalt} setArchivalt=${setArchivalt}>
      <${ChipValaszto} opciok=${TIPUSOK} ertek=${tipus} onValtozas=${setTipus} cimke="Kategória típusa" />
    <//>
    ${kategoriak && !fa.length && html`<div class="ures">Nincs ${tipus === 'kiadas' ? 'kiadási' : 'bevételi'} kategória.</div>`}
    <ul class="lista">
      ${fa.map(
        (fo) => html`
          <${ListaSor}
            href=${ALAP + '/' + fo.id}
            aktiv=${fo.id === aktivId}
            ikon=${fo.ikon ?? '🏷️'}
            szin=${fo.szin}
            cim=${fo.nev}
            alcim=${fo.alok.length ? `${fo.alok.length} alkategória` : null}
            jelzo=${fo.archivalt ? 'archivált' : null}
            halvany=${fo.archivalt}
          />
          ${fo.alok.map(
            (al) => html`<${ListaSor}
              href=${ALAP + '/' + al.id}
              aktiv=${al.id === aktivId}
              cim=${al.nev}
              behuzott=${true}
              jelzo=${al.archivalt ? 'archivált' : null}
              halvany=${al.archivalt}
            />`
          )}
        `
      )}
    </ul>
  `;
}

export function KategoriaUrlapKeret({ id, lekerdezes }) {
  return html`<${UrlapBetolto}
    tipus="kategoria"
    id=${id}
    render=${(rekord, lista) => html`<${KategoriaUrlap}
      key=${(id ?? 'uj') + lekerdezes.toString()}
      rekord=${rekord}
      lista=${lista}
      lekerdezes=${lekerdezes}
    />`}
  />`;
}

function KategoriaUrlap({ rekord, lista, lekerdezes }) {
  const kezdoSzulo = lista.find((k) => k.id === lekerdezes.get('szulo') && !k.szulo_id) ?? null;
  const [adat, mezo] = useUrlap(
    rekord ?? {
      nev: '',
      tipus: kezdoSzulo?.tipus ?? (lekerdezes.get('tipus') === 'bevetel' ? 'bevetel' : 'kiadas'),
      szulo_id: kezdoSzulo?.id ?? null,
      ikon: null,
      szin: null,
      archivalt: false,
      sorrend: 0,
    }
  );

  const vannakAlai = Boolean(rekord) && lista.some((k) => k.szulo_id === rekord.id);
  const lehetsegesSzulok = rendezes(
    lista.filter((k) => !k.szulo_id && k.tipus === adat.tipus && k.id !== rekord?.id && (!k.archivalt || k.id === adat.szulo_id))
  );
  const nevHibaUzenet = nevHiba(adat.nev, 60) ?? (nevUtkozik(lista, adat, korKulcs) ? 'Ezen a szinten már van ilyen nevű kategória.' : null);
  const fo = !adat.szulo_id;

  function mentes(e) {
    e.preventDefault();
    if (nevHibaUzenet) return;
    const testverek = lista.filter((k) => korKulcs(k) === korKulcs(adat) && k.id !== rekord?.id);
    const mentendo = {
      ...adat,
      nev: adat.nev.trim(),
      // Alkategóriánál az ikon és a szín a főkategóriáé; a sajátot nem tároljuk.
      ikon: fo ? adat.ikon : null,
      szin: fo ? adat.szin : null,
      sorrend: rekord && korKulcs(rekord) === korKulcs(adat) ? adat.sorrend : kovetkezoSorrend(testverek),
    };
    mentesEsVissza('kategoria', mentendo, ALAP);
  }

  return html`
    <form class="urlap" onSubmit=${mentes}>
      <${SzovegMezo} cim="Név" ertek=${adat.nev} onValtozas=${(v) => mezo('nev', v)} max=${60}
        hiba=${adat.nev ? nevHibaUzenet : null} autoFocus=${!rekord} />
      ${!rekord &&
      html`<${Mezo} cim="Típus">
        <${ChipValaszto} opciok=${TIPUSOK} ertek=${adat.tipus} cimke="Típus"
          onValtozas=${(v) => { mezo('tipus', v); mezo('szulo_id', null); }} />
      <//>`}
      <${Mezo}
        cim="Hová tartozik"
        segitseg=${vannakAlai ? 'Ennek a kategóriának vannak alkategóriái, ezért főkategória marad.' : null}
      >
        ${vannakAlai
          ? html`<p class="halvany">Főkategória</p>`
          : html`<${ChipValaszto}
              opciok=${[{ kulcs: null, nev: 'Főkategória' }, ...lehetsegesSzulok.map((k) => ({ kulcs: k.id, nev: k.nev, ikon: k.ikon }))]}
              ertek=${adat.szulo_id}
              onValtozas=${(v) => mezo('szulo_id', v)}
              cimke="Szülőkategória"
            />`}
      <//>
      ${fo
        ? html`
            <${Mezo} cim="Ikon"><${IkonValaszto} ertek=${adat.ikon} onValtozas=${(v) => mezo('ikon', v)} /><//>
            <${Mezo} cim="Szín"><${SzinValaszto} ertek=${adat.szin} onValtozas=${(v) => mezo('szin', v)} /><//>
          `
        : html`<p class="halvany">Az alkategória a főkategória ikonját és színét használja.</p>`}
      ${rekord && html`<${Kapcsolo} cim="Archivált"
        leiras=${vannakAlai ? 'Az alkategóriái is rejtve lesznek a választókban.' : 'Rejtve a választókból, de a régi tételeknél megmarad.'}
        ertek=${adat.archivalt} onValtozas=${(v) => mezo('archivalt', v)} />`}
      ${rekord && fo && !rekord.archivalt &&
      html`<a class="gomb" href=${`${ALAP}/uj?szulo=${rekord.id}`}>+ Új alkategória ide</a>`}
      <${UrlapGombok} megse=${ALAP} mentheto=${!nevHibaUzenet} />
    </form>
  `;
}
