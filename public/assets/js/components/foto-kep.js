// Egy szerveren tárolt blokkfotó (Supabase Storage, privát tároló). A képet egy rövid ideig érvényes,
// aláírt címen kéri le; a cím nem nyitható meg belépés nélkül, és egy óra múlva lejár.
import { useEffect, useState } from 'preact/hooks';
import { html } from '../html.js';
import { FOTO_TAROLO, ugyfel } from '../supabase.js';

const ERVENYES_MP = 3600;
const cimek = new Map(); // fajlnev → { cim, lejar }

async function fotoCime(fajlnev) {
  const tarolt = cimek.get(fajlnev);
  if (tarolt && tarolt.lejar > Date.now() + 60_000) return tarolt.cim;
  const sb = await ugyfel();
  const { data, error } = await sb.storage.from(FOTO_TAROLO).createSignedUrl(fajlnev, ERVENYES_MP);
  if (error) throw error;
  cimek.set(fajlnev, { cim: data.signedUrl, lejar: Date.now() + ERVENYES_MP * 1000 });
  return data.signedUrl;
}

export function FotoKep({ csatolmany, nagy = false }) {
  const [cim, setCim] = useState(null);
  const [hiba, setHiba] = useState(false);
  useEffect(() => {
    let el = true;
    setHiba(false);
    fotoCime(csatolmany.fajlnev).then(
      (c) => el && setCim(c),
      () => el && setHiba(true)
    );
    return () => {
      el = false;
    };
  }, [csatolmany.fajlnev]);

  const osztaly = nagy ? 'foto nagy' : 'foto';
  if (hiba) return html`<span class=${osztaly + ' var'}><small>A fotó most nem tölthető be (internet kell hozzá).</small></span>`;
  if (!cim) return html`<span class=${osztaly + ' var'}><small>Betöltés…</small></span>`;
  return html`<a class=${osztaly} href=${cim} target="_blank" rel="noopener">
    <img src=${cim} alt="Blokkfotó" loading="lazy" /></a>`;
}
