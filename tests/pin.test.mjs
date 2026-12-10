// PIN-zár: hash, beállítás, ellenőrzés és a sok hibás próba utáni várakozás.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Egyszerű localStorage a Node-hoz (a böngészőben ez a valódi).
const tar = new Map();
globalThis.localStorage = {
  getItem: (k) => (tar.has(k) ? tar.get(k) : null),
  setItem: (k, v) => tar.set(k, String(v)),
  removeItem: (k) => tar.delete(k),
};

const pin = await import('../public/assets/js/pin.js');

test('formátum: 4–6 számjegy', () => {
  assert.ok(pin.pinFormatumOk('1234'));
  assert.ok(pin.pinFormatumOk('123456'));
  assert.ok(!pin.pinFormatumOk('123'));
  assert.ok(!pin.pinFormatumOk('1234567'));
  assert.ok(!pin.pinFormatumOk('12a4'));
});

test('a hash sózott: ugyanaz a PIN más sóval más hasht ad', async () => {
  const a = await pin.pinHash('1234', btoa('aaaaaaaaaaaaaaaa'), 1000);
  const b = await pin.pinHash('1234', btoa('bbbbbbbbbbbbbbbb'), 1000);
  assert.equal(a, await pin.pinHash('1234', btoa('aaaaaaaaaaaaaaaa'), 1000));
  assert.notEqual(a, b);
});

test('beállítás, ellenőrzés, a PIN maga nem tárolódik', async () => {
  await pin.pinBeallitas('2580');
  assert.ok(pin.pinBeallitva());
  assert.equal(pin.pinHossz(), 4);
  assert.ok(![...tar.values()].some((v) => v.includes('2580')));
  assert.deepEqual(await pin.pinEllenorzes('2580'), { ok: true });
  assert.equal((await pin.pinEllenorzes('0000')).ok, false);
});

test('5 hibás próba után várni kell, és közben a jó PIN sem enged be', async () => {
  await pin.pinBeallitas('2580');
  for (let i = 0; i < 4; i++) assert.equal((await pin.pinEllenorzes('1111')).varakozas, 0);
  const otodik = await pin.pinEllenorzes('1111');
  assert.equal(otodik.ok, false);
  assert.ok(otodik.varakozas >= 29_000);
  assert.equal((await pin.pinEllenorzes('2580')).ok, false);
  assert.ok(pin.varakozasMs() > 0);
});

test('kikapcsolás után nincs zár', async () => {
  await pin.pinBeallitas('2580');
  pin.zarolas();
  assert.ok(pin.zarAllapot());
  pin.pinTorles();
  assert.ok(!pin.pinBeallitva());
  assert.ok(!pin.zarAllapot());
});
