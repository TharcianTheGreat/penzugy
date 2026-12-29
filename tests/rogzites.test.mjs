import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alapTarca, allapotRekordbol, billentyu, datumISO, datumSzoveg, ellenorzes, legutobbiBoltok, maradekkal,
  napEltolas, szamitas, tranzakcioRekord, ujSor,
} from '../public/assets/js/logic/rogzites.js';

test('fizetés: az első sor kapja a különbséget (maradék)', () => {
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

const urlap = (extra = {}) => ({
  tipus: 'kiadas',
  vegosszeg: 18450,
  tetelek: [ujSor({ kategoria_id: 'e', osszeg: 11250 }), ujSor({ kategoria_id: 'h', osszeg: 4200 }), ujSor({ kategoria_id: 'd', osszeg: 3000 })],
  fizetesek: [ujSor({ tarca_id: 'bank' }), ujSor({ tarca_id: 'kp', osszeg: 3450 })],
  ...extra,
});
const ell = (a) => ellenorzes({ tipus: a.tipus, ...szamitas(a) });

test('bontás: a sorok nem vonnak le egymásból', () => {
  const sz = szamitas(urlap({ tetelek: [ujSor({ kategoria_id: 'e', osszeg: 5000 }), ujSor({ kategoria_id: 'h', osszeg: 2000 })] }));
  assert.deepEqual(sz.tetelek.map((t) => t.osszeg), [5000, 2000], 'a második sor nem módosítja az elsőt');
  assert.equal(sz.bontasOsszeg, 7000);
  assert.equal(sz.elteres, 7000 - 18450);
});

test('bontás: beírt végösszeg nélkül a végösszeg a bontások összege', () => {
  const a = urlap({ vegosszeg: null, tetelek: [ujSor({ kategoria_id: 'e', osszeg: 5000 }), ujSor({ kategoria_id: 'h', osszeg: 2500 })] });
  const sz = szamitas(a);
  assert.equal(sz.vegosszeg, 7500);
  assert.equal(sz.auto, true);
  assert.equal(sz.elteres, 0);
  assert.deepEqual(sz.fizetesek.map((f) => f.osszeg), [4050, 3450], 'a fizetés is ehhez igazodik');
  assert.deepEqual(ell(a).hibak, []);
  const r = tranzakcioRekord(a);
  assert.equal(r.vegosszeg, 7500);
  assert.deepEqual(r.tetelek.map((t) => t.osszeg), [5000, 2500]);
  // Egy sor is elég: annak az összege lesz a végösszeg.
  assert.equal(szamitas(urlap({ vegosszeg: null, tetelek: [ujSor({ kategoria_id: 'e', osszeg: 990 })] })).vegosszeg, 990);
  // Semmi nincs beírva.
  assert.equal(szamitas(urlap({ vegosszeg: null, tetelek: [ujSor(), ujSor()] })).vegosszeg, null);
});

test('bontás: egyetlen, összeg nélküli sor a teljes végösszeget kapja', () => {
  const a = urlap({ tetelek: [ujSor({ kategoria_id: 'e' })], fizetesek: [ujSor({ tarca_id: 'bank' })] });
  const sz = szamitas(a);
  assert.equal(sz.tetelek[0].osszeg, 18450);
  assert.equal(sz.tetelek[0].egesz, true);
  assert.equal(sz.auto, false);
  assert.deepEqual(ell(a).hibak, []);
  assert.equal(tranzakcioRekord(a).tetelek[0].osszeg, 18450);
  assert.equal(tranzakcioRekord(a).tetelek[0].egesz, undefined, 'a belső jelző nem kerül a rekordba');
});

test('ellenőrzés: jó blokk', () => {
  assert.deepEqual(ell(urlap()).hibak, []);
});

test('ellenőrzés: a beírt végösszeg és a bontások eltérése', () => {
  const tobb = ell(urlap({ vegosszeg: 5000, tetelek: [ujSor({ kategoria_id: 'e', osszeg: 3000 }), ujSor({ kategoria_id: 'h', osszeg: 3200 })] }));
  assert.match(tobb.bontas.hiba.replace(/\s/g, ' '), /6 200 Ft: 1 200 Ft-tal több a végösszegnél/);
  const kevesebb = ell(urlap({ vegosszeg: 5000, tetelek: [ujSor({ kategoria_id: 'e', osszeg: 3000 }), ujSor({ kategoria_id: 'h', osszeg: 1500 })] }));
  assert.match(kevesebb.bontas.hiba.replace(/\s/g, ' '), /még 500 Ft hiányzik/);
  assert.ok(kevesebb.hibak.includes(kevesebb.bontas.hiba), 'az eltérés megakadályozza a mentést');
  const egySor = ell(urlap({ vegosszeg: 5000, tetelek: [ujSor({ kategoria_id: 'e', osszeg: 4000 })] }));
  assert.match(egySor.bontas.hiba.replace(/\s/g, ' '), /még 1 000 Ft hiányzik/, 'egy beírt sornál is számít');
});

test('ellenőrzés: hibák', () => {
  assert.deepEqual(ell(urlap({ vegosszeg: null, tetelek: [ujSor({ kategoria_id: 'e' })] })).hibak, ['Add meg a végösszeget vagy a bontások összegét.']);
  assert.deepEqual(ell(urlap({ vegosszeg: 0, tetelek: [ujSor({ kategoria_id: 'e' })] })).hibak, ['Add meg a végösszeget vagy a bontások összegét.']);
  const nincsKat = ell(urlap({ tetelek: [ujSor({ kategoria_id: null })] }));
  assert.ok(nincsKat.hibak.some((h) => h.includes('válassz kategóriát')));
  const uresSor = ell(urlap({ tetelek: [ujSor({ kategoria_id: 'e', osszeg: 18450 }), ujSor({ kategoria_id: 'h' })] }));
  assert.ok(uresSor.hibak.some((h) => h.includes('2. bontássor összege hiányzik')));
  const elsoUres = ell(urlap({ tetelek: [ujSor({ kategoria_id: 'e' }), ujSor({ kategoria_id: 'h', osszeg: 4200 })] }));
  assert.ok(elsoUres.hibak.some((h) => h.includes('1. bontássor összege hiányzik')), 'az első sor sem kap maradékot');
  const nulla = ell(urlap({ tetelek: [ujSor({ kategoria_id: 'e', osszeg: 18450 }), ujSor({ kategoria_id: 'h', osszeg: 0 })] }));
  assert.ok(nulla.hibak.some((h) => h.includes('2. bontássor összege nem lehet 0')));
  const nincsTarca = ell(urlap({ fizetesek: [ujSor({ tarca_id: null })] }));
  assert.ok(nincsTarca.hibak.some((h) => h.includes('válassz tárcát')));
  const bevetel = ell(urlap({ tipus: 'bevetel', fizetesek: [ujSor({ tarca_id: null })] }));
  assert.ok(bevetel.hibak.some((h) => h.includes('érkezési sorhoz')));
  const sokFizetes = ell(urlap({ fizetesek: [ujSor({ tarca_id: 'bank' }), ujSor({ tarca_id: 'kp', osszeg: 20000 })] }));
  assert.match(sokFizetes.fizetes.hiba.replace(/\s/g, ' '), /1 550 Ft-tal többek/);
});

test('rekord és vissza', () => {
  const u = {
    id: 't1', tipus: 'kiadas', datum: '2026-11-27', bolt_id: 'lidl', vegosszeg: 18450, megjegyzes: '  heti  ',
    tetelek: [ujSor({ kategoria_id: 'e', osszeg: 14250, cimkek: ['gy', 'gy'] }), ujSor({ kategoria_id: 'h', osszeg: 4200 })],
    fizetesek: [ujSor({ tarca_id: 'bank' })],
  };
  const r = tranzakcioRekord(u, new Date('2026-11-27T10:00:00Z'));
  assert.equal(r.megjegyzes, 'heti');
  assert.equal(r.letrehozva, '2026-11-27T10:00:00.000Z');
  assert.deepEqual(r.tetelek.map((t) => [t.osszeg, t.sorrend]), [[14250, 0], [4200, 1]]);
  assert.deepEqual(r.tetelek[0].cimkek, ['gy']);
  assert.equal(r.fizetesek[0].osszeg, 18450);
  assert.equal(r.fizetesek[0].maradek, undefined, 'a belső jelző nem kerül a rekordba');

  const ketFizetes = allapotRekordbol({ ...r, fizetesek: [{ id: 'k', tarca_id: 'kp', osszeg: 3450 }, { id: 'b', tarca_id: 'bank', osszeg: 15000 }] });
  assert.deepEqual(ketFizetes.fizetesek.map((f) => f.tarca_id), ['bank', 'kp'], 'a legnagyobb fizetés kerül előre');
  const vissza = allapotRekordbol({ ...r, tetelek: [...r.tetelek].reverse() });
  assert.deepEqual(vissza.tetelek.map((t) => [t.kategoria_id, t.osszeg]), [['e', 14250], ['h', 4200]], 'sorrend szerint, összeggel');
  assert.deepEqual(ell(vissza).hibak, []);
  assert.equal(tranzakcioRekord(vissza).letrehozva, r.letrehozva, 'szerkesztéskor megmarad a létrehozás ideje');

  // Egy bontássoros tételnél a sor összege üres marad, így a végösszeg átírása azt is viszi.
  const egy = allapotRekordbol({ ...r, tetelek: [{ ...r.tetelek[0], osszeg: 18450 }] });
  assert.equal(egy.tetelek[0].osszeg, null);
  assert.equal(tranzakcioRekord({ ...egy, vegosszeg: 20000, fizetesek: [ujSor({ tarca_id: 'bank' })] }).tetelek[0].osszeg, 20000);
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
