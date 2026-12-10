import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alapTarca, allapotRekordbol, billentyu, datumISO, datumSzoveg, ellenorzes, legutobbiBoltok, maradekkal,
  napEltolas, tranzakcioRekord, ujSor,
} from '../public/assets/js/logic/rogzites.js';

test('maradék: az első sor kapja a különbséget', () => {
  const sorok = [ujSor({ kategoria_id: 'e' }), ujSor({ kategoria_id: 'h', osszeg: 4200 }), ujSor({ kategoria_id: 'd', osszeg: 3000 })];
  const m = maradekkal(18450, sorok);
  assert.deepEqual(m.map((s) => s.osszeg), [11250, 4200, 3000]);
  assert.deepEqual(m.map((s) => s.maradek), [true, false, false]);
  assert.equal(maradekkal(18450, [ujSor()])[0].osszeg, 18450, 'egy sornál a teljes összeg');
  assert.equal(maradekkal(1000, [ujSor(), ujSor({ osszeg: 1500 })])[0].osszeg, -500);
  assert.equal(maradekkal(null, [ujSor(), ujSor({ osszeg: null })])[0].osszeg, 0);
});

test('számbillentyűzet', () => {
  let v = null;
  for (const g of ['1', '8', '4', '5', '0']) v = billentyu(v, g);
  assert.equal(v, 18450);
  assert.equal(billentyu(v, 'vissza'), 1845);
  assert.equal(billentyu(5, 'vissza'), null);
  assert.equal(billentyu(null, 'vissza'), null);
  assert.equal(billentyu(12, '00'), 1200);
  assert.equal(billentyu(null, '0'), 0);
  assert.equal(billentyu(0, '7'), 7, 'vezető nulla eltűnik');
  assert.equal(billentyu(0, '00'), 0);
  assert.equal(billentyu(18450, 'torol'), null);
  assert.equal(billentyu(999999999999, '1'), 999999999999, 'legfeljebb 12 jegy');
  assert.equal(billentyu(99999999999, '00'), 99999999999, 'a 00 sem lépheti túl');
  assert.equal(billentyu(5, 'x'), 5);
});

const alap = (extra = {}) => ({
  tipus: 'kiadas',
  vegosszeg: 18450,
  tetelek: maradekkal(18450, [ujSor({ kategoria_id: 'e' }), ujSor({ kategoria_id: 'h', osszeg: 4200 }), ujSor({ kategoria_id: 'd', osszeg: 3000 })]),
  fizetesek: maradekkal(18450, [ujSor({ tarca_id: 'bank' }), ujSor({ tarca_id: 'kp', osszeg: 3450 })]),
  ...extra,
});

test('ellenőrzés: jó blokk', () => {
  assert.deepEqual(ellenorzes(alap()).hibak, []);
});

test('ellenőrzés: hibák', () => {
  assert.deepEqual(ellenorzes(alap({ vegosszeg: 0 })).hibak, ['Add meg a végösszeget.']);
  const sok = ellenorzes(alap({ tetelek: maradekkal(5000, [ujSor({ kategoria_id: 'e' }), ujSor({ kategoria_id: 'h', osszeg: 6200 })]), vegosszeg: 5000 }));
  assert.match(sok.bontas.hiba.replace(/\s/g, ' '), /1 200 Ft-tal többek/);
  const pont = ellenorzes(alap({ vegosszeg: 4200, tetelek: maradekkal(4200, [ujSor({ kategoria_id: 'e' }), ujSor({ kategoria_id: 'h', osszeg: 4200 })]) }));
  assert.match(pont.bontas.hiba, /nem marad/);
  const nincsKat = ellenorzes(alap({ tetelek: maradekkal(18450, [ujSor({ kategoria_id: null })]) }));
  assert.ok(nincsKat.hibak.some((h) => h.includes('válassz kategóriát')));
  const uresSor = ellenorzes(alap({ tetelek: maradekkal(18450, [ujSor({ kategoria_id: 'e' }), ujSor({ kategoria_id: 'h' })]) }));
  assert.ok(uresSor.hibak.some((h) => h.includes('2. bontássor összege hiányzik')));
  const nincsTarca = ellenorzes(alap({ fizetesek: maradekkal(18450, [ujSor({ tarca_id: null })]) }));
  assert.ok(nincsTarca.hibak.some((h) => h.includes('válassz tárcát')));
  const bevetel = ellenorzes(alap({ tipus: 'bevetel', fizetesek: maradekkal(18450, [ujSor({ tarca_id: null })]) }));
  assert.ok(bevetel.hibak.some((h) => h.includes('érkezési sorhoz')));
});

test('rekord és vissza', () => {
  const urlap = {
    id: 't1', tipus: 'kiadas', datum: '2026-11-27', bolt_id: 'lidl', vegosszeg: 18450, megjegyzes: '  heti  ',
    tetelek: [ujSor({ kategoria_id: 'e', cimkek: ['gy', 'gy'] }), ujSor({ kategoria_id: 'h', osszeg: 4200 })],
    fizetesek: [ujSor({ tarca_id: 'bank' })],
  };
  const r = tranzakcioRekord(urlap, new Date('2026-11-27T10:00:00Z'));
  assert.equal(r.megjegyzes, 'heti');
  assert.equal(r.letrehozva, '2026-11-27T10:00:00.000Z');
  assert.deepEqual(r.tetelek.map((t) => [t.osszeg, t.sorrend]), [[14250, 0], [4200, 1]]);
  assert.deepEqual(r.tetelek[0].cimkek, ['gy']);
  assert.equal(r.fizetesek[0].osszeg, 18450);
  assert.equal(r.tetelek[0].maradek, undefined, 'a belső jelző nem kerül a rekordba');

  const ketFizetes = allapotRekordbol({ ...r, fizetesek: [{ id: 'k', tarca_id: 'kp', osszeg: 3450 }, { id: 'b', tarca_id: 'bank', osszeg: 15000 }] });
  assert.deepEqual(ketFizetes.fizetesek.map((f) => f.tarca_id), ['bank', 'kp'], 'a legnagyobb fizetés kerül előre');
  const vissza = allapotRekordbol({ ...r, tetelek: [...r.tetelek].reverse() });
  assert.deepEqual(vissza.tetelek.map((t) => t.kategoria_id), ['e', 'h'], 'sorrend szerint');
  assert.equal(maradekkal(vissza.vegosszeg, vissza.tetelek)[0].osszeg, 14250, 'a maradék visszaadja az eredetit');
  assert.equal(tranzakcioRekord(vissza).letrehozva, r.letrehozva, 'szerkesztéskor megmarad a létrehozás ideje');
});

test('dátumok', () => {
  assert.equal(datumISO(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(napEltolas('2026-03-01', -1), '2026-02-28');
  assert.equal(napEltolas('2024-03-01', -1), '2024-02-29');
  assert.equal(napEltolas('2026-12-31', 1), '2027-01-01');
  assert.match(datumSzoveg('2026-11-27'), /nov\. 27\./);
  assert.match(datumSzoveg('2026-11-27'), /péntek/);
});

test('javaslatok: legutóbbi boltok, alap tárca', () => {
  const boltok = [
    { id: 'a', nev: 'Aldi' }, { id: 'l', nev: 'Lidl' }, { id: 's', nev: 'Spar' }, { id: 'm', nev: 'MOL' },
    { id: 'x', nev: 'Archivált', archivalt: true },
  ];
  const tr = [
    { bolt_id: 's', letrehozva: '2026-11-01', fizetesek: [{ tarca_id: 'kp' }] },
    { bolt_id: 'm', letrehozva: '2026-11-03', fizetesek: [{ tarca_id: 'bank' }] },
    { bolt_id: 's', letrehozva: '2026-11-02', fizetesek: [{ tarca_id: 'kp' }] },
    { bolt_id: 'x', letrehozva: '2026-11-04', fizetesek: [{ tarca_id: 'regi' }] },
    { bolt_id: 'l', letrehozva: '2026-11-05', torolve: true },
  ];
  assert.deepEqual(legutobbiBoltok(tr, boltok, 3).map((b) => b.nev), ['MOL', 'Spar', 'Aldi']);
  assert.deepEqual(legutobbiBoltok([], boltok).map((b) => b.nev), ['Aldi', 'Lidl', 'MOL', 'Spar']);

  const tarcak = [{ id: 'bank', sorrend: 20 }, { id: 'kp', sorrend: 10 }, { id: 'regi', archivalt: true }];
  assert.equal(alapTarca(tr, tarcak), 'bank', 'a legutóbbi élő tárca (az archivált kimarad)');
  assert.equal(alapTarca([], tarcak), 'kp', 'különben az első a sorrendben');
  assert.equal(alapTarca([], []), null);
  const vegyes = [{ letrehozva: '2026-11-09', fizetesek: [{ tarca_id: 'kp', osszeg: 3450 }, { tarca_id: 'bank', osszeg: 15000 }] }];
  assert.equal(alapTarca(vegyes, tarcak), 'bank', 'a legnagyobb fizetési sor tárcája, nem az elsőé');
});
