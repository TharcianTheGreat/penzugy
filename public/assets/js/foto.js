// Blokkfotó előkészítése: a tableten kicsinyítjük (hosszabbik oldal legfeljebb 1600 px), JPEG-be.
// Így a feltöltés gyors, és a tárhely korlátja (gyakran 2 MB) sem gond.

const MAX_OLDAL = 1600;
const MINOSEG = 0.85;

async function betoltes(fajl) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(fajl, { imageOrientation: 'from-image' });
    } catch {
      // régebbi böngésző vagy ismeretlen formátum: lent a tartalék út
    }
  }
  const url = URL.createObjectURL(fajl);
  try {
    const kep = new Image();
    kep.src = url;
    await kep.decode();
    return kep;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** @returns {Promise<{blob: Blob, mime: string}>} */
export async function fotoElokeszites(fajl) {
  const kep = await betoltes(fajl);
  const szelesseg = kep.width;
  const magassag = kep.height;
  const arany = Math.min(1, MAX_OLDAL / Math.max(szelesseg, magassag));
  const vaszon = document.createElement('canvas');
  vaszon.width = Math.round(szelesseg * arany);
  vaszon.height = Math.round(magassag * arany);
  const ctx = vaszon.getContext('2d');
  ctx.fillStyle = '#fff'; // átlátszó PNG-nél fehér háttér
  ctx.fillRect(0, 0, vaszon.width, vaszon.height);
  ctx.drawImage(kep, 0, 0, vaszon.width, vaszon.height);
  kep.close?.();
  const blob = await new Promise((ok, hiba) =>
    vaszon.toBlob((b) => (b ? ok(b) : hiba(new Error('A kép nem alakítható át'))), 'image/jpeg', MINOSEG)
  );
  return { blob, mime: 'image/jpeg' };
}
