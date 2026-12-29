// A kétlépcsős belépés QR-kódja (a kódokat a Supabase számolja és ellenőrzi). Futtatás: ./tesztek.sh
// A QR-kódokat a fejlesztéskor a macOS beépített QR-olvasójával is beolvastuk (1–15. verzió).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix, qrSvgUtvonal } from '../public/assets/js/logic/qr.js';


/** A formátuminformáció kiolvasása a bal felső keresőjel mellől (ahová a qr.js írja). */
function formatumBitek(m) {
  const bit = (x, y) => (m[y][x] ? 1 : 0);
  const bitek = [];
  for (let i = 0; i <= 5; i++) bitek[i] = bit(8, i);
  bitek[6] = bit(8, 7);
  bitek[7] = bit(8, 8);
  bitek[8] = bit(7, 8);
  for (let i = 9; i < 15; i++) bitek[i] = bit(14 - i, 8);
  return bitek.reduce((s, b, i) => s | (b << i), 0) ^ 0x5412;
}

test('QR: méret, keresőjelek és érvényes formátuminformáció (M szint) minden verzióban', () => {
  const hosszak = [1, 20, 40, 70, 100, 120, 150, 180, 220, 260, 300, 330, 360, 400, 412];
  let elozoMeret = 0;
  for (const hossz of hosszak) {
    const m = qrMatrix('x'.repeat(hossz));
    const n = m.length;
    assert.equal((n - 17) % 4, 0, `négyzetes, szabványos méret (${hossz} bájt)`);
    assert.ok(n >= elozoMeret, 'hosszabb szövegnél nem lesz kisebb');
    elozoMeret = n;
    // A három keresőjel közepe sötét, a gyűrűje világos.
    for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
      assert.equal(m[y][x], true);
      assert.equal(m[y - 2][x], false);
      assert.equal(m[y - 3][x], true);
    }
    // Időzítő sáv: váltakozó modulok.
    for (let i = 8; i < n - 8; i++) assert.equal(m[6][i], i % 2 === 0);
    // A formátumbitek egy érvényes BCH-kódszót adnak, M szinttel (felső két bit 00).
    const f = formatumBitek(m);
    let maradek = f >> 10;
    for (let i = 0; i < 10; i++) maradek = (maradek << 1) ^ ((maradek >>> 9) * 0x537);
    assert.equal((f >> 10 << 10) | maradek, f, 'a formátumbitek hibajavító része egyezik');
    assert.equal(f >> 13, 0b00, 'M hibajavítási szint');
  }
  assert.equal(qrMatrix('a').length, 21, 'rövid szöveg: 1. verzió');
  assert.throws(() => qrMatrix('x'.repeat(413)), /túl hosszú/);
});

test('QR: az SVG-útvonal a csendes zónával együtt méretezett', () => {
  const { d, meret } = qrSvgUtvonal('otpauth://totp/Penzugy:a%40b.hu?secret=JBSWY3DPEHPK3PXP&issuer=Penzugy');
  assert.ok(meret > 29);
  assert.match(d, /^M\d+ \d+h1v1h-1z/);
  assert.ok(!/NaN|undefined/.test(d));
});
