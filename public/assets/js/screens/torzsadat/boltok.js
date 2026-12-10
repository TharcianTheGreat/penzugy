import { html } from '../../html.js';
import { useTipus } from '../../adat.js';
import { kategoriaIkon, kategoriaTeljesNev, nevHiba, nevSzerint, nevUtkozik } from '../../logic/torzsadat.js';
import { Kapcsolo, Mezo, SzovegMezo, UrlapGombok, useUrlap } from '../../components/urlap.js';
import { KategoriaRacs } from '../../components/kategoria-racs.js';
import { TarcaValaszto } from '../../components/tarca-valaszto.js';
import { ListaFej, ListaSor, UrlapBetolto, mentesEsVissza, useArchivaltKapcsolo } from './kozos.js';

const ALAP = '#/torzsadat/boltok';

export function BoltLista({ aktivId }) {
  const boltok = useTipus('bolt');
  const kategoriak = useTipus('kategoria') ?? [];
  const tarcak = useTipus('tarca') ?? [];
  const [archivalt, setArchivalt] = useArchivaltKapcsolo();
  const lathato = nevSzerint((boltok ?? []).filter((b) => archivalt || !b.archivalt));

  return html`
    <${ListaFej} ujHref=${ALAP + '/uj'} ujFelirat="Új bolt" archivalt=${archivalt} setArchivalt=${setArchivalt} />
    ${boltok && !lathato.length && html`<div class="ures">Még nincs bolt. A bolt alapkategóriája és alap tárcája rögzítéskor magától kitöltődik.</div>`}
    <ul class="lista">
      ${lathato.map((b) => {
        const kat = kategoriak.find((k) => k.id === b.alap_kategoria_id);
        const tarca = tarcak.find((t) => t.id === b.alap_tarca_id);
        return html`<${ListaSor}
          href=${ALAP + '/' + b.id}
          aktiv=${b.id === aktivId}
          ikon=${kat ? kategoriaIkon(kat, kategoriak) : '🏪'}
          cim=${b.nev}
          alcim=${[kat && kategoriaTeljesNev(kat, kategoriak), tarca?.nev].filter(Boolean).join(' · ') || null}
          jelzo=${b.archivalt ? 'archivált' : null}
          halvany=${b.archivalt}
        />`;
      })}
    </ul>
  `;
}

export function BoltUrlapKeret({ id }) {
  return html`<${UrlapBetolto}
    tipus="bolt"
    id=${id}
    render=${(rekord, lista) => html`<${BoltUrlap} key=${id ?? 'uj'} rekord=${rekord} lista=${lista} />`}
  />`;
}

function BoltUrlap({ rekord, lista }) {
  const kategoriak = useTipus('kategoria');
  const tarcak = useTipus('tarca');
  const [adat, mezo] = useUrlap(rekord ?? { nev: '', alap_kategoria_id: null, alap_tarca_id: null, archivalt: false });
  const nevHibaUzenet = nevHiba(adat.nev, 100) ?? (nevUtkozik(lista, adat) ? 'Már van ilyen nevű bolt.' : null);

  return html`
    <form class="urlap" onSubmit=${(e) => {
      e.preventDefault();
      if (!nevHibaUzenet) mentesEsVissza('bolt', { ...adat, nev: adat.nev.trim() }, ALAP);
    }}>
      <${SzovegMezo} cim="Név" ertek=${adat.nev} onValtozas=${(v) => mezo('nev', v)} max=${100}
        hiba=${adat.nev ? nevHibaUzenet : null} autoFocus=${!rekord} placeholder="pl. Lidl, MOL, Netflix" />
      <${Mezo} cim="Alapkategória" segitseg="Rögzítéskor az első bontássor ezt kapja, a teljes összeggel.">
        <${KategoriaRacs} kategoriak=${kategoriak} tipus="kiadas" ertek=${adat.alap_kategoria_id}
          onValaszt=${(v) => mezo('alap_kategoria_id', v)} nincsOpcio="Nincs" />
      <//>
      <${Mezo} cim="Alap tárca" segitseg="Rögzítéskor a fizetési sor ezt kapja.">
        <${TarcaValaszto} tarcak=${tarcak} ertek=${adat.alap_tarca_id} onValtozas=${(v) => mezo('alap_tarca_id', v)} nincsOpcio="Nincs" />
      <//>
      ${rekord && html`<${Kapcsolo} cim="Archivált" leiras="Rejtve a boltválasztóból, de a régi tételeknél megmarad."
        ertek=${adat.archivalt} onValtozas=${(v) => mezo('archivalt', v)} />`}
      <${UrlapGombok} megse=${ALAP} mentheto=${!nevHibaUzenet} />
    </form>
  `;
}
