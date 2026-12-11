// A „kész” feltétel: bármely címkére és időszakra szűrve helyes az összeg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aktivSzurokSzama, alapSzuro, hatasosKategoriak, idoszakHatarok, naponkent, szures,
} from '../public/assets/js/logic/szures.js';

const MA = '2026-11-27';

const kategoriak = [
  { id: 'elel', nev: 'Élelmiszer', szulo_id: null, tipus: 'kiadas' },
  { id: 'hazt', nev: 'Háztartás', szulo_id: null, tipus: 'kiadas' },
  { id: 'tiszt', nev: 'Tisztítószer', szulo_id: 'hazt', tipus: 'kiadas' },
  { id: 'drog', nev: 'Drogéria', szulo_id: null, tipus: 'kiadas' },
  { id: 'rezsi', nev: 'Rezsi', szulo_id: null, tipus: 'kiadas' },
  { id: 'aram', nev: 'Áram', szulo_id: 'rezsi', tipus: 'kiadas' },
  { id: 'gaz', nev: 'Gáz', szulo_id: 'rezsi', tipus: 'kiadas' },
  { id: 'fiz', nev: 'Fizetés', szulo_id: null, tipus: 'bevetel' },
];
const cimkek = [{ id: 'gy', nev: 'gyerek' }, { id: 'ny', nev: 'nyaralás' }];
const tarcak = [{ id: 'bank', nev: 'Bankkártya' }, { id: 'kp', nev: 'Készpénz' }, { id: 'szep', nev: 'SZÉP' }];
const boltok = [{ id: 'lidl', nev: 'Lidl' }, { id: 'mol', nev: 'MOL' }];

const tr = (id, datum, tipus, vegosszeg, tetelek, fizetesek, extra = {}) => ({
  id, datum, tipus, vegosszeg, tetelek, fizetesek, letrehozva: datum + 'T10:00:00.000Z', torolve: false, ...extra,
});
const tranzakciok = [
  // A terv példablokkja: 18 450 = 11 250 + 4 200 + 3 000 (#gyerek); 15 000 kártya + 3 450 készpénz
  tr('t1', '2026-11-27', 'kiadas', 18450,
    [{ kategoria_id: 'elel', osszeg: 11250, cimkek: [] }, { kategoria_id: 'hazt', osszeg: 4200, cimkek: [] }, { kategoria_id: 'drog', osszeg: 3000, cimkek: ['gy'] }],
    [{ tarca_id: 'bank', osszeg: 15000 }, { tarca_id: 'kp', osszeg: 3450 }], { bolt_id: 'lidl', megjegyzes: 'heti nagybevásárlás' }),
  tr('t2', '2026-11-03', 'kiadas', 9000,
    [{ kategoria_id: 'elel', osszeg: 5000, cimkek: ['gy', 'ny'] }, { kategoria_id: 'tiszt', osszeg: 4000, cimkek: ['ny'] }],
    [{ tarca_id: 'kp', osszeg: 9000 }], { bolt_id: 'lidl' }),
  tr('t3', '2026-10-31', 'kiadas', 12000,
    [{ kategoria_id: 'aram', osszeg: 12000, cimkek: [] }], [{ tarca_id: 'bank', osszeg: 12000 }]),
  tr('t4', '2026-10-15', 'kiadas', 2500,
    [{ kategoria_id: 'drog', osszeg: 2500, cimkek: ['gy'] }], [{ tarca_id: 'szep', osszeg: 2500 }]),
  tr('t5', '2026-11-10', 'bevetel', 450000,
    [{ kategoria_id: 'fiz', osszeg: 450000, cimkek: [] }], [{ tarca_id: 'bank', osszeg: 450000 }]),
  tr('t6', '2026-11-20', 'kiadas', 99999,
    [{ kategoria_id: 'elel', osszeg: 99999, cimkek: ['gy'] }], [{ tarca_id: 'bank', osszeg: 99999 }], { torolve: true }),
  tr('t7', '2025-12-31', 'kiadas', 7000,
    [{ kategoria_id: 'gaz', osszeg: 7000, cimkek: ['gy'] }], [{ tarca_id: 'bank', osszeg: 7000 }]),
];
const atvezetesek = [
  { id: 'a1', datum: '2026-11-05', honnan_tarca_id: 'bank', hova_tarca_id: 'kp', osszeg: 20000, modositva: '2026-11-05T09:00:00.000Z', torolve: false },
  { id: 'a2', datum: '2026-10-02', honnan_tarca_id: 'kp', hova_tarca_id: 'szep', osszeg: 5000, modositva: '2026-10-02T09:00:00.000Z', torolve: false },
];
const adatok = { tranzakciok, atvezetesek, kategoriak, cimkek, tarcak, boltok };
const sz = (valtozas) => ({ ...alapSzuro(), ...valtozas });
const fut = (valtozas) => szures(adatok, sz(valtozas), MA);
const idk = (e) => e.talalatok.map((t) => t.rekord.id);

test('időszakok', () => {
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'ho' }), MA), { tol: '2026-11-01', ig: '2026-11-30' });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'elozo' }), MA), { tol: '2026-10-01', ig: '2026-10-31' });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'elozo' }), '2026-01-15'), { tol: '2025-12-01', ig: '2025-12-31' });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'ho' }), '2024-02-10'), { tol: '2024-02-01', ig: '2024-02-29' });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'ho' }), '2026-12-05'), { tol: '2026-12-01', ig: '2026-12-31' });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: '30' }), MA), { tol: '2026-10-29', ig: MA });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'ev' }), MA), { tol: '2026-01-01', ig: '2026-12-31' });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'mind' }), MA), { tol: null, ig: null });
  assert.deepEqual(idoszakHatarok(sz({ idoszak: 'egyedi', tol: '2026-10-15', ig: '' }), MA), { tol: '2026-10-15', ig: null });
});

test('alap: e havi tételek, törölt nélkül; összesítés', () => {
  const e = fut({});
  assert.deepEqual(idk(e), ['t1', 't5', 'a1', 't2'], 'dátum szerint csökkenő');
  assert.equal(e.osszesites.kiadas, 18450 + 9000);
  assert.equal(e.osszesites.bevetel, 450000);
  assert.equal(e.osszesites.egyenleg, 450000 - 27450);
  assert.equal(e.osszesites.db, 3);
  assert.equal(e.osszesites.atvezetesDb, 1);
});

test('KÉSZ-FELTÉTEL: címkére és időszakra szűrve a bontássorok összege számít', () => {
  // #gyerek, e hónap: t1 drogéria 3000 + t2 élelmiszer 5000 (a törölt t6 nem)
  assert.equal(fut({ cimkek: ['gy'] }).osszesites.kiadas, 8000);
  // #gyerek, előző hónap: t4 2500
  assert.equal(fut({ cimkek: ['gy'], idoszak: 'elozo' }).osszesites.kiadas, 2500);
  // #gyerek, idei év: 3000 + 5000 + 2500 (a tavalyi t7 nem)
  assert.equal(fut({ cimkek: ['gy'], idoszak: 'ev' }).osszesites.kiadas, 10500);
  // #gyerek, mind: + t7 7000
  assert.equal(fut({ cimkek: ['gy'], idoszak: 'mind' }).osszesites.kiadas, 17500);
  // #nyaralás, e hónap: t2 két sora 5000 + 4000
  assert.equal(fut({ cimkek: ['ny'] }).osszesites.kiadas, 9000);
  // bármelyik a kettőből: a t2 élelmiszer-sora (mindkét címke) csak egyszer számít
  assert.equal(fut({ cimkek: ['gy', 'ny'] }).osszesites.kiadas, 3000 + 5000 + 4000);
  // egyedi időszak, határnapok beleértve
  assert.equal(fut({ cimkek: ['gy'], idoszak: 'egyedi', tol: '2026-10-15', ig: '2026-11-03' }).osszesites.kiadas, 2500 + 5000);
  // a találat mutatja a részösszeget és a teljeset is
  const t1 = fut({ cimkek: ['gy'] }).talalatok.find((t) => t.rekord.id === 't1');
  assert.deepEqual([t1.osszeg, t1.teljes], [3000, 18450]);
});

test('kategóriaszűrés: főkategória az alkategóriákkal, szűkítés alkategóriára', () => {
  assert.deepEqual([...hatasosKategoriak(['rezsi'], kategoriak)].sort(), ['aram', 'gaz', 'rezsi']);
  assert.deepEqual([...hatasosKategoriak(['rezsi', 'aram'], kategoriak)].sort(), ['aram']);
  assert.equal(hatasosKategoriak([], kategoriak), null);
  assert.equal(fut({ kategoriak: ['hazt'] }).osszesites.kiadas, 4200 + 4000, 'Háztartás + Tisztítószer');
  assert.equal(fut({ kategoriak: ['rezsi'], idoszak: 'mind' }).osszesites.kiadas, 12000 + 7000);
  assert.equal(fut({ kategoriak: ['rezsi', 'gaz'], idoszak: 'mind' }).osszesites.kiadas, 7000);
  assert.equal(fut({ kategoriak: ['elel'], cimkek: ['gy'] }).osszesites.kiadas, 5000, 'kategória ÉS címke');
});

test('tárcaszűrés: a fizetési sorok összege; átvezetés nettó', () => {
  const kp = fut({ tarcak: ['kp'] });
  assert.equal(kp.osszesites.kiadas, 3450 + 9000, 't1 készpénzes része + t2');
  assert.equal(kp.osszesites.atvezetesNetto, 20000, 'bankból készpénzbe: +20 000');
  assert.equal(fut({ tarcak: ['bank'] }).osszesites.atvezetesNetto, -20000);
  assert.equal(fut({ tarcak: ['bank', 'kp'] }).osszesites.atvezetesNetto, 0, 'két kiválasztott tárca között semleges');
  // tárca + kategória: a tárca csak kiválaszt, az összeg a bontásból jön
  assert.equal(fut({ tarcak: ['kp'], kategoriak: ['drog'] }).osszesites.kiadas, 3000);
});

test('típus, bolt, szöveg, összeghatár', () => {
  assert.deepEqual(idk(fut({ tipus: 'bevetel' })), ['t5']);
  assert.deepEqual(idk(fut({ tipus: 'atvezetes', idoszak: 'mind' })), ['a1', 'a2']);
  assert.deepEqual(idk(fut({ boltok: ['lidl'] })), ['t1', 't2'], 'boltszűrésnél nincs átvezetés');
  assert.deepEqual(idk(fut({ szoveg: 'NAGYBEVASARLAS' })), ['t1'], 'ékezet- és kisbetűfüggetlen');
  assert.deepEqual(idk(fut({ szoveg: 'lidl gyerek' })), ['t1', 't2'], 'minden szónak egyeznie kell');
  assert.deepEqual(idk(fut({ szoveg: 'készpénz', idoszak: 'mind' })), ['t1', 'a1', 't2', 'a2']);
  assert.deepEqual(idk(fut({ osszegTol: 10000 })), ['t1', 't5', 'a1']);
  assert.deepEqual(idk(fut({ osszegTol: 3000, osszegIg: 3000, cimkek: ['gy'] })), ['t1'], 'a részösszegre');
});

test('jelvény és napi csoportosítás', () => {
  assert.equal(aktivSzurokSzama(alapSzuro()), 0);
  assert.equal(aktivSzurokSzama(sz({ idoszak: 'ev', cimkek: ['gy'], szoveg: ' x ', osszegIg: 5 })), 4);
  const napok = naponkent(fut({ idoszak: 'mind' }).talalatok);
  assert.equal(napok[0].datum, '2026-11-27');
  assert.equal(napok[0].napiOsszeg, -18450);
  assert.equal(napok.find((n) => n.datum === '2026-11-05').napiOsszeg, 0, 'az átvezetés nem számít a napi összegbe');
});

// --- B csoport (2026-12-11) -----------------------------------------------------------------
import {
  kategoriaSzuroValtas, rejtettValasztasok, tipusSzuroValtas,
} from '../public/assets/js/logic/szures.js';

test('B7: a lapozás határán kettévágott nap összege a teljes napé', () => {
  const sok = Array.from({ length: 151 }, (_, i) =>
    tr('s' + i, '2026-11-20', 'kiadas', 100, [{ kategoria_id: 'elel', osszeg: 100, cimkek: [] }], [{ tarca_id: 'kp', osszeg: 100 }]));
  const { talalatok } = szures({ tranzakciok: sok, kategoriak, cimkek, tarcak, boltok }, alapSzuro(), MA);
  const napok = naponkent(talalatok, 150);
  assert.equal(napok.length, 1);
  assert.equal(napok[0].talalatok.length, 150);
  assert.equal(napok[0].napiOsszeg, -15100);
});

test('B7: a limit utáni napok nem jelennek meg', () => {
  const { talalatok } = szures({ tranzakciok, kategoriak, cimkek, tarcak, boltok }, { ...alapSzuro(), idoszak: 'mind' }, MA);
  const napok = naponkent(talalatok, 1);
  assert.equal(napok.length, 1);
  assert.equal(napok[0].talalatok.length, 1);
});

test('B3: főkategória kivételekor az alkategóriái is kikerülnek', () => {
  assert.deepEqual(kategoriaSzuroValtas(['rezsi', 'aram', 'elel'], ['aram', 'elel'], kategoriak), ['elel']);
  assert.deepEqual(kategoriaSzuroValtas(['rezsi'], ['rezsi', 'aram'], kategoriak), ['rezsi', 'aram']);
});

test('B3: típusváltáskor a másik típus kategóriái kikerülnek', () => {
  const sz = { ...alapSzuro(), kategoriak: ['elel', 'fiz'] };
  assert.deepEqual(tipusSzuroValtas(sz, 'bevetel', kategoriak).kategoriak, ['fiz']);
  assert.deepEqual(tipusSzuroValtas(sz, 'kiadas', kategoriak).kategoriak, ['elel']);
  assert.deepEqual(tipusSzuroValtas(sz, 'atvezetes', kategoriak).kategoriak, []);
  assert.deepEqual(tipusSzuroValtas(sz, 'mind', kategoriak).kategoriak, ['elel', 'fiz']);
});

test('B3: a panelen nem látható kiválasztások listája', () => {
  const sz = { ...alapSzuro(), kategoriak: ['elel', 'aram'], cimkek: ['torolt'] };
  const lathato = { kategoriak: new Set(['elel', 'rezsi']), cimkek: new Set(['gy']), tarcak: new Set(), boltok: new Set() };
  const rejtett = rejtettValasztasok(sz, lathato, { kategoriak, cimkek: [...cimkek, { id: 'torolt', nev: 'régi', torolve: true }] });
  assert.deepEqual(rejtett.map((r) => [r.mezo, r.id, r.nev]), [['kategoriak', 'aram', 'Áram'], ['cimkek', 'torolt', '#régi']]);
});

test('B4: törölt címkével nem lehet rákeresni', () => {
  const toroltCimkek = [{ id: 'gy', nev: 'gyerek', torolve: true }, { id: 'ny', nev: 'nyaralás' }];
  const sz = { ...alapSzuro(), idoszak: 'mind', szoveg: 'gyerek' };
  assert.equal(szures({ tranzakciok, kategoriak, cimkek: toroltCimkek, tarcak, boltok }, sz, MA).talalatok.length, 0);
  assert.ok(szures({ tranzakciok, kategoriak, cimkek, tarcak, boltok }, sz, MA).talalatok.length > 0);
});

test('B2: arányos tárcarész – a lista összege egyezik az áttekintő kártyájával', () => {
  // t1: 18 450, ebből 15 000 bankkártyával; az Élelmiszer (11 250) bankkártyás része arányosan 9 146.
  const sz = { ...alapSzuro(), idoszak: 'ho', tipus: 'kiadas', kategoriak: ['elel'], tarcak: ['bank'], aranyos: true };
  const { talalatok, osszesites } = szures({ tranzakciok, kategoriak, cimkek, tarcak, boltok }, sz, MA);
  assert.deepEqual(talalatok.map((t) => t.rekord.id), ['t1']);
  assert.equal(osszesites.kiadas, Math.round((11250 * 15000) / 18450));
  // Arányos mód nélkül a tárca csak kiválaszt, a teljes bontássor számít.
  const teljes = szures({ tranzakciok, kategoriak, cimkek, tarcak, boltok }, { ...sz, aranyos: false }, MA);
  assert.equal(teljes.osszesites.kiadas, 11250);
});
