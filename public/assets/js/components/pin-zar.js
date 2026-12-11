// Zárképernyő: a teljes appot letakarja, amíg a PIN-kód nincs megadva. Az app alatta
// megmarad (egy félig kitöltött rögzítés sem vész el), csak nem érhető el.
import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { feloldas, pinEllenorzes, pinHossz, varakozasMs, zarAllapot, zarFigyeles } from '../pin.js';

export function useZar() {
  const [zarolva, setZarolva] = useState(zarAllapot());
  useEffect(() => zarFigyeles(setZarolva), []);
  return zarolva;
}

const GOMBOK = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

function mpSzoveg(ms) {
  const mp = Math.ceil(ms / 1000);
  return mp >= 60 ? `${Math.floor(mp / 60)} perc ${mp % 60} mp` : `${mp} mp`;
}

export function PinZar({ onKilepes }) {
  const hossz = pinHossz() ?? 6;
  const [pin, setPinAllapot] = useState('');
  // A ref mindig az aktuális értéket tartja: gyors egymás utáni gombnyomások se írják felül egymást.
  const pinRef = useRef('');
  const foglalt = useRef(false);
  const setPin = (ertek) => {
    pinRef.current = ertek;
    setPinAllapot(ertek);
  };
  const [hiba, setHiba] = useState('');
  const [ellenoriz, setEllenoriz] = useState(false);
  const [varakozas, setVarakozas] = useState(varakozasMs());
  const [elfelejtett, setElfelejtett] = useState(false);
  const [kilepesHiba, setKilepesHiba] = useState('');
  const [kenyszeritheto, setKenyszeritheto] = useState(false);

  // Visszaszámlálás sok hibás próba után.
  useEffect(() => {
    if (varakozas <= 0) return undefined;
    const t = setInterval(() => setVarakozas(varakozasMs()), 1000);
    return () => clearInterval(t);
  }, [varakozas > 0]);

  async function ellenorzes(kod) {
    foglalt.current = true;
    setEllenoriz(true);
    const eredmeny = await pinEllenorzes(kod);
    foglalt.current = false;
    setEllenoriz(false);
    setPin('');
    if (eredmeny.ok) {
      setHiba('');
      feloldas();
      return;
    }
    navigator.vibrate?.([40, 60, 40]);
    setVarakozas(eredmeny.varakozas ?? 0);
    setHiba('Hibás PIN-kód.');
  }

  function gomb(g) {
    if (foglalt.current || varakozasMs() > 0) return;
    if (g === 'vissza') {
      setPin(pinRef.current.slice(0, -1));
      return;
    }
    setHiba('');
    const uj = (pinRef.current + g).slice(0, hossz);
    setPin(uj);
    if (uj.length === hossz) ellenorzes(uj);
  }

  // Gépen a számbillentyűk is működnek. A lezárt app (pl. a rögzítés számbillentyűzete) ne kapja meg őket.
  useEffect(() => {
    const billentyu = (e) => {
      if (e.target.closest?.('.pin-segitseg')) return;
      e.stopPropagation();
      if (/^\d$/.test(e.key)) gomb(e.key);
      else if (e.key === 'Backspace') gomb('vissza');
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', billentyu, { capture: true });
    return () => removeEventListener('keydown', billentyu, { capture: true });
  });

  async function kilepes(kenyszer = false) {
    if (kenyszer && !confirm('A még fel nem töltött vagy elutasított változások és fotók elvesznek. Kilépsz?')) return;
    setKilepesHiba('');
    const uzenet = await onKilepes({ kenyszer, pinZarbol: true });
    if (uzenet) {
      setKilepesHiba(uzenet);
      // Elfelejtett PIN mellett nincs más kiút: a fel nem töltött adatok árán is ki lehessen lépni.
      setKenyszeritheto(!kenyszer && uzenet.startsWith('Még '));
    }
  }

  return html`
    <div class="pin-zar" role="dialog" aria-modal="true" aria-labelledby="pin-cim">
      <div class="pin-doboz">
        <h1 id="pin-cim">Pénzügyi kezelő</h1>
        <p class="halvany">Add meg a PIN-kódot</p>
        <div class=${'pin-pontok' + (hiba ? ' rossz' : '')} aria-label=${`${pin.length} / ${hossz} számjegy`}>
          ${Array.from({ length: hossz }, (_, i) => html`<span class=${i < pin.length ? 'tele' : ''}></span>`)}
        </div>
        <p class="hiba uzenet" role="alert">
          ${varakozas > 0 ? `Túl sok hibás próba. Várj még ${mpSzoveg(varakozas)}.` : hiba}
        </p>
        <div class="szambillentyuzet pin-billentyuzet" role="group" aria-label="PIN-billentyűzet">
          ${GOMBOK.map((g) => html`<button type="button" class="szam-gomb" onClick=${() => gomb(g)}>${g}</button>`)}
          <span></span>
          <button type="button" class="szam-gomb" onClick=${() => gomb('0')}>0</button>
          <button type="button" class="szam-gomb torles" aria-label="Törlés" onClick=${() => gomb('vissza')}>⌫</button>
        </div>
        ${!elfelejtett &&
        html`<button type="button" class="gomb pin-elfelejtett" onClick=${() => setElfelejtett(true)}>
          Elfelejtettem a PIN-kódot
        </button>`}
        ${elfelejtett &&
        html`<div class="figyelmeztetes pin-segitseg">
          <p>
            A PIN-kód nem állítható vissza. Kilépés után e-mail-címmel és jelszóval újra be tudsz lépni
            (a jelszót kézzel kell beírni, a böngészőben mentett jelszó ilyenkor nem használható),
            és új PIN-kódot adhatsz meg. Az adataid a szerveren megmaradnak; a még fel nem töltött
            tételeket a kilépés előtt feltölti (ehhez internet kell).
          </p>
          <div class="gombsor">
            <button type="button" class="gomb veszely" onClick=${() => kilepes()}>Kilépés</button>
            <button type="button" class="gomb" onClick=${() => setElfelejtett(false)}>Mégse</button>
          </div>
          <p class="hiba uzenet" role="alert">${kilepesHiba}</p>
          ${kenyszeritheto &&
          html`<button type="button" class="gomb veszely" onClick=${() => kilepes(true)}>
            Kilépés mindenképp (a fel nem töltött változások elvesznek)
          </button>`}
        </div>`}
      </div>
    </div>
  `;
}
