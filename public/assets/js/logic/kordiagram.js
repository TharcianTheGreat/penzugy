// Kördiagram (gyűrű) számolása SVG-hez: minden kategória egy körcikk, a méret az összeg aránya.
// Tiszta függvények, DOM nélkül (node --test). A rajz egy 100×100-as négyzetben van (viewBox).

// Szín azoknak a kategóriáknak, amelyeknek nincs saját színe (pl. „Ismeretlen kategória”).
const TARTALEK_SZINEK = ['#64748b', '#0ea5e9', '#f97316', '#84cc16', '#a855f7', '#14b8a6', '#ef4444', '#eab308'];

/** Kategóriánként a megjelenítési szín: a sajátja, ha van, különben a tartalékpaletta sorban. */
export function cikkSzinek(lista) {
  let i = 0;
  return new Map(lista.map((k) => [k.id, k.szin ?? TARTALEK_SZINEK[i++ % TARTALEK_SZINEK.length]]));
}

const kerekit = (x) => Math.round(x * 1000) / 1000;
const pont = (cx, cy, r, szog) => `${kerekit(cx + r * Math.cos(szog))} ${kerekit(cy + r * Math.sin(szog))}`;

/**
 * A körcikkek SVG-útvonala. A rajz 12 óránál kezdődik, és az óramutató járásával megy.
 * @param {{id, osszeg}[]} lista a kategóriák (a 0 és a negatív összegűek kimaradnak)
 * @returns {{id, arany, d}[]} arany: 0–1; d: az SVG <path> útvonala (fill-rule="evenodd" kell hozzá)
 */
export function korcikkek(lista, { r = 48, belso = 30, cx = 50, cy = 50 } = {}) {
  const pozitiv = lista.filter((k) => k.osszeg > 0);
  const osszes = pozitiv.reduce((s, k) => s + k.osszeg, 0);
  if (!(osszes > 0)) return [];
  let szog = -Math.PI / 2;
  return pozitiv.map((k) => {
    const arany = k.osszeg / osszes;
    const kezd = szog;
    const veg = szog + arany * 2 * Math.PI;
    szog = veg;
    let d;
    if (pozitiv.length === 1) {
      // Teljes gyűrű: egyetlen ívvel nem rajzolható, ezért két félkör kívül és belül.
      const fel = kezd + Math.PI;
      d = `M${pont(cx, cy, r, kezd)}A${r} ${r} 0 1 1 ${pont(cx, cy, r, fel)}A${r} ${r} 0 1 1 ${pont(cx, cy, r, kezd)}Z`
        + `M${pont(cx, cy, belso, kezd)}A${belso} ${belso} 0 1 0 ${pont(cx, cy, belso, fel)}A${belso} ${belso} 0 1 0 ${pont(cx, cy, belso, kezd)}Z`;
    } else {
      const nagy = veg - kezd > Math.PI ? 1 : 0;
      d = `M${pont(cx, cy, r, kezd)}A${r} ${r} 0 ${nagy} 1 ${pont(cx, cy, r, veg)}`
        + `L${pont(cx, cy, belso, veg)}A${belso} ${belso} 0 ${nagy} 0 ${pont(cx, cy, belso, kezd)}Z`;
    }
    return { id: k.id, arany, d };
  });
}
