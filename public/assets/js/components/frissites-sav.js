import { useEffect, useState } from 'preact/hooks';
import { html } from '../html.js';
import { frissitesAlkalmazasa, frissitesFigyeles } from '../sw-kliens.js';

export function FrissitesSav() {
  const [van, setVan] = useState(false);
  const [folyamatban, setFolyamatban] = useState(false);
  useEffect(() => frissitesFigyeles(setVan), []);

  if (!van) return null;
  return html`
    <div class="frissites-sav" role="status">
      <span>Új verzió érhető el.</span>
      <button
        type="button"
        class="gomb fo"
        disabled=${folyamatban}
        onClick=${() => {
          setFolyamatban(true);
          frissitesAlkalmazasa();
        }}
      >
        ${folyamatban ? 'Frissítés…' : 'Újratöltés'}
      </button>
    </div>
  `;
}
