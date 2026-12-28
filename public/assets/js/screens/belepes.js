import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from '../html.js';
import { belepes } from '../fiok.js';
import { helyiIr, helyiOlvas } from '../helyi.js';

/** Igaz, ha a mezőt a böngésző töltötte ki (mentett jelszóból), és azóta nem írtak bele. */
function automatikusanKitoltott(mezo) {
  for (const valaszto of [':autofill', ':-webkit-autofill']) {
    try {
      if (mezo?.matches(valaszto)) return true;
    } catch {
      // a böngésző nem ismeri ezt a választót
    }
  }
  return false;
}

export function BelepesKepernyo({ onBelepve, hibauzenet }) {
  const [email, setEmail] = useState('');
  const [jelszo, setJelszo] = useState('');
  const [uzenet, setUzenet] = useState('');
  const [kuldes, setKuldes] = useState(false);
  // Kétlépcsős belépésnél a jelszó után a hitelesítő app kódja következik.
  const [kodLepes, setKodLepes] = useState(false);
  const [kod, setKod] = useState('');
  const kodRef = useRef(null);
  const kezziJelszo = Boolean(helyiOlvas('kezziJelszo', false));

  useEffect(() => {
    if (kodLepes) kodRef.current?.focus();
  }, [kodLepes]);

  function visszaAJelszohoz() {
    setKodLepes(false);
    setKod('');
    setUzenet('');
  }

  async function bekuldes(e) {
    e.preventDefault();
    setUzenet('');
    if (!kodLepes && kezziJelszo && automatikusanKitoltott(e.currentTarget.querySelector('input[type=password]'))) {
      setUzenet('Az elfelejtett PIN-kód után a jelszót kézzel kell beírni, a mentett jelszó nem használható.');
      return;
    }
    if (kodLepes && !kod.trim()) {
      setUzenet('Írd be a hitelesítő app 6 jegyű kódját.');
      return;
    }
    setKuldes(true);
    const eredmeny = await belepes(email, jelszo, kodLepes ? kod.trim() : '');
    setKuldes(false);
    if (eredmeny.ok) {
      setJelszo('');
      setKod('');
      helyiIr('kezziJelszo', null);
      onBelepve(eredmeny.email);
      return;
    }
    if (eredmeny.kellKod) {
      // Az első kérésnél ez csak azt jelzi, hogy jöhet a kód; hibás kódnál a hibaüzenet is látszik.
      setUzenet(kodLepes ? eredmeny.uzenet : '');
      setKodLepes(true);
      setKod('');
      return;
    }
    setUzenet(eredmeny.uzenet);
  }

  return html`
    <main class="belepes">
      <form class="kartya belepes-kartya" onSubmit=${bekuldes} novalidate>
        <img src="assets/icons/ikon.svg" alt="" width="64" height="64" />
        <h1>Pénzügyi kezelő</h1>
        ${hibauzenet && html`<p class="hiba">${hibauzenet}</p>`}
        ${kezziJelszo &&
        html`<p class="figyelmeztetes">Az elfelejtett PIN-kód miatt most a jelszót kézzel kell beírnod.</p>`}
        ${!kodLepes &&
        html`
          <label class="mezo">
            <span>E-mail-cím</span>
            <input type="email" autocomplete="username" required value=${email}
              onInput=${(e) => setEmail(e.currentTarget.value)} />
          </label>
          <label class="mezo">
            <span>Jelszó</span>
            <input type="password" autocomplete=${kezziJelszo ? 'off' : 'current-password'} required value=${jelszo}
              onInput=${(e) => setJelszo(e.currentTarget.value)} />
          </label>
        `}
        ${kodLepes &&
        html`
          <p class="halvany">
            Nyisd meg a hitelesítő appot a telefonodon, és írd be a <strong>Penzugy</strong> alatt látható 6 jegyű
            kódot. Ha két telefont is beállítottál, bármelyik kódja jó.
          </p>
          <label class="mezo">
            <span>Hitelesítő kód</span>
            <input
              ref=${kodRef}
              class="kod-mezo"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              autocapitalize="off"
              spellcheck="false"
              maxlength="6"
              value=${kod}
              onInput=${(e) => setKod(e.currentTarget.value.replace(/\D/g, ''))}
            />
          </label>
        `}
        <button type="submit" class="gomb fo teljes" disabled=${kuldes}>
          ${kuldes ? 'Belépés…' : 'Belépés'}
        </button>
        ${kodLepes &&
        html`<div class="gombsor kozepre">
          <button type="button" class="gomb kicsi" disabled=${kuldes} onClick=${visszaAJelszohoz}>Vissza</button>
        </div>`}
        <p class="hiba uzenet" role="alert">${uzenet}</p>
      </form>
    </main>
  `;
}
