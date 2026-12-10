import { useState } from 'preact/hooks';
import { html } from '../html.js';
import { alapEszkozNev, belepes } from '../fiok.js';

export function BelepesKepernyo({ onBelepve, hibauzenet }) {
  const [email, setEmail] = useState('');
  const [jelszo, setJelszo] = useState('');
  const [eszkoz, setEszkoz] = useState(alapEszkozNev);
  const [uzenet, setUzenet] = useState('');
  const [kuldes, setKuldes] = useState(false);

  async function bekuldes(e) {
    e.preventDefault();
    setUzenet('');
    setKuldes(true);
    const eredmeny = await belepes(email, jelszo, eszkoz);
    setKuldes(false);
    if (eredmeny.ok) {
      setJelszo('');
      onBelepve(eredmeny.email);
    } else {
      setUzenet(eredmeny.uzenet);
    }
  }

  return html`
    <main class="belepes">
      <form class="kartya belepes-kartya" onSubmit=${bekuldes} novalidate>
        <img src="assets/icons/ikon.svg" alt="" width="64" height="64" />
        <h1>Pénzügyi kezelő</h1>
        ${hibauzenet && html`<p class="hiba">${hibauzenet}</p>`}
        <label class="mezo">
          <span>E-mail-cím</span>
          <input type="email" autocomplete="username" required value=${email}
            onInput=${(e) => setEmail(e.currentTarget.value)} />
        </label>
        <label class="mezo">
          <span>Jelszó</span>
          <input type="password" autocomplete="current-password" required value=${jelszo}
            onInput=${(e) => setJelszo(e.currentTarget.value)} />
        </label>
        <label class="mezo">
          <span>Eszköz neve</span>
          <input type="text" maxlength="60" value=${eszkoz}
            onInput=${(e) => setEszkoz(e.currentTarget.value)} />
        </label>
        <button type="submit" class="gomb fo teljes" disabled=${kuldes}>
          ${kuldes ? 'Belépés…' : 'Belépés'}
        </button>
        <p class="hiba uzenet" role="alert">${uzenet}</p>
      </form>
    </main>
  `;
}
