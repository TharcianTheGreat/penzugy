// A kördiagram számolása (logic/kordiagram.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cikkSzinek, korcikkek } from '../public/assets/js/logic/kordiagram.js';

test('körcikkek: arányok, sorrend, a 0 összegűek nélkül', () => {
  const c = korcikkek([{ id: 'a', osszeg: 300 }, { id: 'b', osszeg: 100 }, { id: 'c', osszeg: 0 }]);
  assert.deepEqual(c.map((x) => [x.id, x.arany]), [['a', 0.75], ['b', 0.25]]);
  // Az első cikk 12 óránál (50, 2) kezdődik, és a nagyobb ívvel (3/4 kör) megy.
  assert.match(c[0].d, /^M50 2A48 48 0 1 1 /);
  assert.match(c[1].d, /A48 48 0 0 1 50 2L50 20A30 30 0 0 0 /, 'a második cikk 12 óránál ér véget');
  assert.ok(c.every((x) => !/NaN|undefined/.test(x.d)));
});

test('körcikkek: egy kategória teljes gyűrű; üres adat', () => {
  const [egy] = korcikkek([{ id: 'a', osszeg: 5 }]);
  assert.equal(egy.arany, 1);
  assert.equal((egy.d.match(/M/g) ?? []).length, 2, 'külső és belső kör');
  assert.ok(!/NaN/.test(egy.d));
  assert.deepEqual(korcikkek([]), []);
  assert.deepEqual(korcikkek([{ id: 'a', osszeg: 0 }]), []);
});

test('színek: a saját szín, különben a tartalékpaletta', () => {
  const sz = cikkSzinek([{ id: 'a', szin: '#16a34a' }, { id: 'b', szin: null }, { id: 'c' }]);
  assert.equal(sz.get('a'), '#16a34a');
  assert.match(sz.get('b'), /^#[0-9a-f]{6}$/);
  assert.notEqual(sz.get('b'), sz.get('c'));
});
