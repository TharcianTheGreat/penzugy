import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aranyosan, csoportReszek, csoportTarcai, haviKategoriank, honapEltolas, honapHatarai, honapSzoveg, tarcaEgyenlegek,
} from '../public/assets/js/logic/egyenleg.js';

const tarcak = [
  { id: 'bank', nev: 'Bank', nyito_egyenleg: 150000 },
  { id: 'kp', nev: 'Készpénz', nyito_egyenleg: 20000 },
  { id: 'hitel', nev: 'Hitelkártya', nyito_egyenleg: -45000 },
  { id: 'regi', nev: 'Törölt', nyito_egyenleg: 999, torolve: true },
];
const kategoriak = [
  { id: 'elel', nev: 'Élelmiszer', szulo_id: null, ikon: '🛒', szin: '#16a34a' },
  { id: 'hazt', nev: 'Háztartás', szulo_id: null, ikon: '🧽' },
  { id: 'tiszt', nev: 'Tisztítószer', szulo_id: 'hazt' },
  { id: 'drog', nev: 'Drogéria', szulo_id: null, ikon: '🧴' },
  { id: 'fiz', nev: 'Fizetés', szulo_id: null },
];
const tr = (id, datum, tipus, tetelek, fizetesek, extra = {}) => ({
  id, datum, tipus, vegosszeg: tetelek.reduce((s, t) => s + t.osszeg, 0), tetelek, fizetesek, torolve: false, ...extra,
});
const tranzakciok = [
  tr('t1', '2026-11-27', 'kiadas',
    [{ kategoria_id: 'elel', osszeg: 11250 }, { kategoria_id: 'hazt', osszeg: 4200 }, { kategoria_id: 'drog', osszeg: 3000 }],
    [{ tarca_id: 'bank', osszeg: 15000 }, { tarca_id: 'kp', osszeg: 3450 }]),
  tr('t2', '2026-11-03', 'kiadas',
    [{ kategoria_id: 'elel', osszeg: 5000 }, { kategoria_id: 'tiszt', osszeg: 4000 }], [{ tarca_id: 'kp', osszeg: 9000 }]),
  tr('t3', '2026-11-10', 'bevetel', [{ kategoria_id: 'fiz', osszeg: 450000 }], [{ tarca_id: 'bank', osszeg: 450000 }]),
  tr('t4', '2026-11-12', 'kiadas', [{ kategoria_id: 'drog', osszeg: 8000 }], [{ tarca_id: 'hitel', osszeg: 8000 }]),
  tr('t5', '2026-10-20', 'kiadas', [{ kategoria_id: 'elel', osszeg: 7000 }], [{ tarca_id: 'bank', osszeg: 7000 }]),
  tr('t6', '2026-11-15', 'kiadas', [{ kategoria_id: 'elel', osszeg: 99999 }], [{ tarca_id: 'bank', osszeg: 99999 }], { torolve: true }),
  tr('t7', '2026-12-05', 'kiadas', [{ kategoria_id: 'elel', osszeg: 1000 }], [{ tarca_id: 'bank', osszeg: 1000 }]),
];
const atvezetesek = [
  { id: 'a1', datum: '2026-11-05', honnan_tarca_id: 'bank', hova_tarca_id: 'kp', osszeg: 20000 },
  { id: 'a2', datum: '2026-11-20', honnan_tarca_id: 'bank', hova_tarca_id: 'hitel', osszeg: 8000 }, // hitelkártya-törlesztés
  { id: 'a3', datum: '2026-11-21', honnan_tarca_id: 'kp', hova_tarca_id: 'bank', osszeg: 500, torolve: true },
];
const MA = '2026-11-27';

test('tárcaegyenlegek', () => {
  const e = tarcaEgyenlegek({ tarcak, tranzakciok, atvezetesek }, MA);
  // bank: 150 000 − 15 000 + 450 000 − 7 000 − 20 000 − 8 000 = 550 000; a decemberi 1 000 jövőbeli
  assert.deepEqual(e.get('bank'), { egyenleg: 550000, jovobeli: -1000 });
  // kp: 20 000 − 3 450 − 9 000 + 20 000 = 27 550
  assert.equal(e.get('kp').egyenleg, 27550);
  // hitel: −45 000 − 8 000 + 8 000 = −45 000 (a törlesztés visszahozza)
  assert.equal(e.get('hitel').egyenleg, -45000);
  assert.equal(e.has('regi'), false, 'törölt tárca nincs');
  const mindig = tarcaEgyenlegek({ tarcak, tranzakciok, atvezetesek }, null);
  assert.equal(mindig.get('bank').egyenleg, 549000, 'dátumhatár nélkül a jövőbeli is beleszámít');
});

test('csoport tárcái', () => {
  assert.deepEqual(csoportTarcai(null, tarcak).map((t) => t.id), ['bank', 'kp', 'hitel']);
  assert.deepEqual(csoportTarcai({ tagok: ['kp', 'regi'] }, tarcak).map((t) => t.id), ['kp']);
});

test('hónapok', () => {
  assert.equal(honapEltolas('2026-01', -1), '2025-12');
  assert.equal(honapEltolas('2026-12', 1), '2027-01');
  assert.deepEqual(honapHatarai('2024-02'), { tol: '2024-02-01', ig: '2024-02-29' });
  assert.match(honapSzoveg('2026-11'), /2026\. november/);
});

test('arányos szétosztás: a részek összege pontos', () => {
  assert.deepEqual(aranyosan(15000, [11250, 4200, 3000]), [9146, 3415, 2439]);
  assert.equal(aranyosan(15000, [11250, 4200, 3000]).reduce((s, x) => s + x, 0), 15000);
  assert.deepEqual(aranyosan(10, [1, 1, 1]), [4, 3, 3]);
  assert.deepEqual(aranyosan(0, [5, 5]), [0, 0]);
  assert.deepEqual(aranyosan(7, [0, 0]), [0, 0]);
  for (let i = 0; i < 200; i++) {
    const sulyok = Array.from({ length: 1 + (i % 5) }, (_, j) => ((i * 37 + j * 101) % 9000) + 1);
    const egesz = (i * 7919) % 50000;
    assert.equal(aranyosan(egesz, sulyok).reduce((s, x) => s + x, 0), egesz);
  }
  const t1 = tranzakciok[0];
  assert.deepEqual(csoportReszek(t1, null), [11250, 4200, 3000]);
  assert.deepEqual(csoportReszek(t1, new Set(['bank', 'kp'])), [11250, 4200, 3000], 'teljes egészében a csoportból');
  assert.deepEqual(csoportReszek(t1, new Set(['hitel'])), [0, 0, 0]);
  assert.equal(csoportReszek(t1, new Set(['kp'])).reduce((s, x) => s + x, 0), 3450);
});

test('havi költés kategóriánként', () => {
  const nov = haviKategoriank({ tranzakciok, kategoriak }, '2026-11');
  assert.equal(nov.osszesen, 18450 + 9000 + 8000, 'a törölt, a bevétel és a más hónapok nélkül');
  assert.deepEqual(nov.kategoriak.map((k) => [k.nev, k.osszeg]), [['Élelmiszer', 16250], ['Drogéria', 11000], ['Háztartás', 8200]]);
  const hazt = nov.kategoriak.find((k) => k.id === 'hazt');
  assert.deepEqual(hazt.alok.map((a) => [a.nev, a.osszeg]), [['Háztartás (általános)', 4200], ['Tisztítószer', 4000]]);
  assert.equal(haviKategoriank({ tranzakciok, kategoriak }, '2026-11', { tipus: 'bevetel' }).osszesen, 450000);
  assert.equal(haviKategoriank({ tranzakciok, kategoriak }, '2026-10').osszesen, 7000);

  // Csak a készpénzből fizetett rész: t1-ből 3 450 (arányosan), t2 teljesen
  const kp = haviKategoriank({ tranzakciok, kategoriak }, '2026-11', { tarcaHalmaz: new Set(['kp']) });
  assert.equal(kp.osszesen, 3450 + 9000);
  assert.equal(kp.kategoriak.reduce((s, k) => s + k.osszeg, 0), kp.osszesen, 'a kategóriák összege egyezik a teljessel');
});
