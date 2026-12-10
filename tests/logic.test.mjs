// A logic/ mappa tiszta függvényeinek tesztjei. Futtatás: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forint, osszegBeolvasas, tagolt } from '../public/assets/js/logic/penz.js';
import {
  kategoriaFa, kategoriaIkon, kategoriaTeljesNev, kovetkezoSorrend, nevHiba, nevUtkozik, rendezes, tarcaTipus,
} from '../public/assets/js/logic/torzsadat.js';

const NBSP = ' ';

test('forint formázás', () => {
  assert.equal(forint(0), `0${NBSP}Ft`);
  assert.equal(forint(18450).replace(/\s/g, ' '), '18 450 Ft');
  assert.equal(forint(-1500).replace(/\s/g, ' '), '-1 500 Ft');
  assert.equal(forint(1.5), '');
  assert.equal(tagolt(1234567).replace(/\s/g, ' '), '1 234 567');
});

test('összeg beolvasása', () => {
  assert.equal(osszegBeolvasas('18450'), 18450);
  assert.equal(osszegBeolvasas('18 450'), 18450);
  assert.equal(osszegBeolvasas(`18${NBSP}450 Ft`), 18450);
  assert.equal(osszegBeolvasas('18.450'), 18450);
  assert.equal(osszegBeolvasas('0'), 0);
  assert.equal(osszegBeolvasas('-1500'), null, 'negatív alapból nem');
  assert.equal(osszegBeolvasas('-1500', { negativ: true }), -1500);
  assert.equal(osszegBeolvasas('-0', { negativ: true }), 0);
  assert.equal(osszegBeolvasas('12,5'), null, 'tört nem');
  assert.equal(osszegBeolvasas(''), null);
  assert.equal(osszegBeolvasas('abc'), null);
  assert.equal(osszegBeolvasas('9'.repeat(16)), null, 'túl nagy');
});

const K = (id, nev, extra = {}) => ({ id, nev, tipus: 'kiadas', szulo_id: null, sorrend: 0, archivalt: false, torolve: false, ...extra });

test('rendezés: sorrend, majd magyar ábécé', () => {
  const lista = [K('1', 'Zöldség'), K('2', 'Élelmiszer'), K('3', 'Ajándék'), K('4', 'Első', { sorrend: -1 }), K('5', 'Csoki'), K('6', 'Cukor')];
  // A magyar ábécében a „cs” külön betű a „c” után: Cukor < Csoki.
  assert.deepEqual(rendezes(lista).map((k) => k.nev), ['Első', 'Ajándék', 'Cukor', 'Csoki', 'Élelmiszer', 'Zöldség']);
  assert.equal(lista[0].nev, 'Zöldség', 'a bemenet nem változik');
});

test('kategóriafa', () => {
  const kat = [
    K('r', 'Rezsi', { sorrend: 20, ikon: '💡' }),
    K('e', 'Élelmiszer', { sorrend: 10, ikon: '🛒' }),
    K('a', 'Áram', { szulo_id: 'r', sorrend: 2 }),
    K('g', 'Gáz', { szulo_id: 'r', sorrend: 1 }),
    K('x', 'Archivált al', { szulo_id: 'r', archivalt: true }),
    K('t', 'Törölt', { torolve: true }),
    K('b', 'Fizetés', { tipus: 'bevetel' }),
    K('o', 'Árva', { szulo_id: 'nincs' }),
  ];
  const fa = kategoriaFa(kat, { tipus: 'kiadas' });
  assert.deepEqual(fa.map((f) => f.nev), ['Árva', 'Élelmiszer', 'Rezsi']);
  assert.deepEqual(fa[2].alok.map((a) => a.nev), ['Gáz', 'Áram']);
  assert.equal(kategoriaFa(kat, { tipus: 'kiadas', archivalttal: true })[2].alok.length, 3);
  assert.deepEqual(kategoriaFa(kat, { tipus: 'bevetel' }).map((f) => f.nev), ['Fizetés']);
  const archivaltFo = [...kat, K('h', 'Hobbi', { archivalt: true }), K('h1', 'Horgászat', { szulo_id: 'h' })];
  assert.ok(!kategoriaFa(archivaltFo, { tipus: 'kiadas' }).some((f) => f.nev === 'Horgászat'),
    'archivált főkategória alkategóriája nem lesz árva főkategória');
  assert.deepEqual(kategoriaFa(archivaltFo, { tipus: 'kiadas', archivalttal: true }).find((f) => f.id === 'h').alok.map((a) => a.nev), ['Horgászat']);
  assert.equal(kategoriaTeljesNev(kat[2], kat), 'Rezsi › Áram');
  assert.equal(kategoriaIkon(kat[2], kat), '💡', 'alkategória a szülő ikonját kapja');
});

test('név ellenőrzése és ütközése', () => {
  assert.equal(nevHiba('  ', 40), 'Add meg a nevet.');
  assert.match(nevHiba('x'.repeat(41), 40), /40/);
  assert.equal(nevHiba('Lidl', 40), null);

  const lista = [K('1', 'Áram', { szulo_id: 'r' }), K('2', 'Gáz', { szulo_id: 'r' }), K('3', 'Régi', { torolve: true })];
  const kor = (k) => `${k.tipus}|${k.szulo_id ?? ''}`;
  assert.equal(nevUtkozik(lista, { id: 'új', nev: ' áram ', tipus: 'kiadas', szulo_id: 'r' }, kor), true);
  assert.equal(nevUtkozik(lista, { id: '1', nev: 'Áram', tipus: 'kiadas', szulo_id: 'r' }, kor), false, 'saját magával nem');
  assert.equal(nevUtkozik(lista, { id: 'új', nev: 'Áram', tipus: 'kiadas', szulo_id: null }, kor), false, 'más szülő alatt lehet');
  assert.equal(nevUtkozik(lista, { id: 'új', nev: 'Régi', tipus: 'kiadas', szulo_id: null }, kor), false, 'törölttel nem ütközik');
});

test('apróságok', () => {
  assert.equal(kovetkezoSorrend([]), 10);
  assert.equal(kovetkezoSorrend([{ sorrend: 30 }, { sorrend: 10 }]), 40);
  assert.equal(tarcaTipus('szep').nev, 'SZÉP-kártya');
  assert.equal(tarcaTipus('ismeretlen').kulcs, 'egyeb');
});
