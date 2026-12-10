// A service worker regisztrálása és a frissítés felajánlása.
// Új verziónál nem vált csendben: a felület sávot mutat, és csak a felhasználó kérésére tölt újra,
// hogy egy félig kitöltött űrlap ne vesszen el.

let varakozo = null;
const figyelok = new Set();

function jelez(worker) {
  varakozo = worker;
  figyelok.forEach((f) => f(true));
}

/** Feliratkozás: a függvény true-t kap, ha új verzió vár aktiválásra. Leiratkozót ad vissza. */
export function frissitesFigyeles(f) {
  figyelok.add(f);
  if (varakozo) f(true);
  return () => figyelok.delete(f);
}

let regisztracio = null;

export function frissitesAlkalmazasa() {
  // A legfrissebb várakozó verzió kapja az üzenetet (közben újabb is települhetett).
  const worker = regisztracio?.waiting ?? varakozo;
  if (!worker) {
    location.reload();
    return;
  }
  worker.postMessage({ tipus: 'AKTIVALAS' });
  // Ha a vezérlőváltás valamiért elmaradna, a sáv ne ragadjon „Frissítés…” állapotban.
  setTimeout(() => location.reload(), 4000);
}

export async function swRegisztracio() {
  if (!('serviceWorker' in navigator)) return;

  // Csak akkor töltünk újra vezérlőváltáskor, ha már korábban is volt service worker:
  // az első telepítéskor felesleges lenne.
  const voltVezerlo = Boolean(navigator.serviceWorker.controller);
  let ujratoltve = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!voltVezerlo || ujratoltve) return;
    ujratoltve = true;
    location.reload();
  });

  let reg;
  try {
    reg = await navigator.serviceWorker.register('sw.js');
    regisztracio = reg;
  } catch (e) {
    console.warn('A service worker nem regisztrálható:', e);
    return;
  }

  if (reg.waiting && navigator.serviceWorker.controller) jelez(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const uj = reg.installing;
    uj?.addEventListener('statechange', () => {
      if (uj.state === 'installed' && navigator.serviceWorker.controller) jelez(uj);
    });
  });

  // Amikor az app újra előtérbe kerül, megnézi, van-e új verzió.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {});
  });
}

/** A gyorsítótár neve alapján a futó programverzió (pl. 3), vagy null. */
export async function programVerzio() {
  try {
    const kulcsok = await caches.keys();
    const szamok = kulcsok
      .map((k) => /^penzugy-v(\d+)$/.exec(k)?.[1])
      .filter(Boolean)
      .map(Number);
    return szamok.length ? Math.max(...szamok) : null;
  } catch {
    return null;
  }
}
