// Service worker: eltárolja az app fájljait, így a program internet nélkül is elindul.
// Frissítéskor a VERZIO-t a deploy.sh emeli; ettől lesz új gyorsítótár, és a tablet felajánlja az újratöltést.
const VERZIO = 1;
const CACHE = `penzugy-v${VERZIO}`;

// Minden fájl, ami az app indulásához kell. Új fájlnál ide is fel kell venni
// (a tests/sw-lista.test.mjs ellenőrzi).
const FAJLOK = [
  './',
  'index.html',
  'manifest.json',
  'assets/css/app.css',
  'assets/icons/ikon.svg',
  'assets/icons/ikon-192.png',
  'assets/icons/ikon-512.png',
  'assets/icons/ikon-maskable-192.png',
  'assets/icons/ikon-maskable-512.png',
  'assets/lib/preact.module.js',
  'assets/lib/preact-hooks.module.js',
  'assets/lib/htm.module.js',
  'assets/lib/idb.module.js',
  'assets/lib/supabase.js',
  'assets/js/main.js',
  'assets/js/db.js',
  'assets/js/sync.js',
  'assets/js/adat.js',
  'assets/js/html.js',
  'assets/js/api.js',
  'assets/js/supabase.js',
  'assets/js/ketlepcsos.js',
  // Helyben kézzel, a közzétételkor a GitHub titkaiból készül (nincs a gitben).
  'assets/js/supabase-beallitas.js',
  'assets/js/fiok.js',
  'assets/js/helyi.js',
  'assets/js/online.js',
  'assets/js/router.js',
  'assets/js/sw-kliens.js',
  'assets/js/foto.js',
  'assets/js/pin.js',
  'assets/js/mentes.js',
  'assets/js/logic/penz.js',
  'assets/js/logic/torzsadat.js',
  'assets/js/logic/rogzites.js',
  'assets/js/logic/szures.js',
  'assets/js/logic/egyenleg.js',
  'assets/js/logic/eszkoz.js',
  'assets/js/logic/csv.js',
  'assets/js/logic/kimeno.js',
  'assets/js/logic/qr.js',
  'assets/js/components/mentes-zar.js',
  'assets/js/components/ikon.js',
  'assets/js/components/szambillentyuzet.js',
  'assets/js/components/bolt-valaszto.js',
  'assets/js/components/datum-valaszto.js',
  'assets/js/components/uzenet.js',
  'assets/js/components/urlap.js',
  'assets/js/components/kategoria-racs.js',
  'assets/js/components/tarca-valaszto.js',
  'assets/js/components/navigacio.js',
  'assets/js/components/elrendezes.js',
  'assets/js/components/frissites-sav.js',
  'assets/js/components/pin-zar.js',
  'assets/js/components/foto-kep.js',
  'assets/js/screens/belepes.js',
  'assets/js/screens/attekinto.js',
  'assets/js/screens/rogzites.js',
  'assets/js/screens/atvezetes.js',
  'assets/js/screens/lista.js',
  'assets/js/screens/reszletek.js',
  'assets/js/screens/torzsadat.js',
  'assets/js/screens/torzsadat/kozos.js',
  'assets/js/screens/torzsadat/kategoriak.js',
  'assets/js/screens/torzsadat/tarcak.js',
  'assets/js/screens/torzsadat/csoportok.js',
  'assets/js/screens/torzsadat/boltok.js',
  'assets/js/screens/torzsadat/cimkek.js',
  'assets/js/screens/beallitasok.js',
  'assets/js/screens/biztonsag.js',
];

// Fejlesztés közben (localhost) előbb a hálózatot kérdezi, hogy minden mentés azonnal látsszon;
// élesben előbb a gyorsítótárat, így gyenge hálózaton is azonnal indul.
const FEJLESZTES = ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname);

self.addEventListener('install', (esemeny) => {
  esemeny.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: 'reload' → a böngésző HTTP-gyorsítótárát megkerülve a friss fájlok kerülnek be.
      cache.addAll(FAJLOK.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
  // Nincs skipWaiting: az új verzió csak a felhasználó kérésére (AKTIVALAS üzenet) vált át.
});

self.addEventListener('activate', (esemeny) => {
  esemeny.waitUntil(
    (async () => {
      const kulcsok = await caches.keys();
      await Promise.all(
        kulcsok.filter((k) => k.startsWith('penzugy-v') && k !== CACHE).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (esemeny) => {
  if (esemeny.data?.tipus === 'AKTIVALAS') self.skipWaiting();
});

self.addEventListener('fetch', (esemeny) => {
  const keres = esemeny.request;
  if (keres.method !== 'GET') return;
  const url = new URL(keres.url);
  if (url.origin !== self.location.origin) return;
  // Az API mindig a hálózatra megy; az offline adatokat az IndexedDB adja (3. lépés).
  if (url.pathname.includes('/api/')) return;

  // Minden oldalbetöltés az index.html-t kapja (hash alapú útválasztás).
  const cel = keres.mode === 'navigate' ? 'index.html' : keres;
  esemeny.respondWith(FEJLESZTES ? halozatElobb(cel) : gyorsitotarElobb(cel));
});

async function gyorsitotarElobb(keres) {
  const cache = await caches.open(CACHE);
  const talalat = await cache.match(keres);
  if (talalat) return talalat;
  const valasz = await fetch(keres);
  if (valasz.ok) cache.put(keres, valasz.clone());
  return valasz;
}

async function halozatElobb(keres) {
  const cache = await caches.open(CACHE);
  try {
    const valasz = await fetch(keres, { cache: 'no-store' });
    if (valasz.ok) cache.put(keres, valasz.clone());
    return valasz;
  } catch (hiba) {
    const talalat = await cache.match(keres);
    if (talalat) return talalat;
    throw hiba;
  }
}
