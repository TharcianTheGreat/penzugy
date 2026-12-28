// A felületen készülő CSV-export (logic/csv.js) és az eszköznév (logic/eszkoz.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvKeszites, csvFajlnev } from '../public/assets/js/logic/csv.js';
import { eszkozNeve } from '../public/assets/js/logic/eszkoz.js';

const tarcak = [{ id: 't1', nev: 'Bank' }, { id: 't2', nev: 'Kp; zseb', torolve: true }];
const boltok = [{ id: 'b1', nev: 'Régi bolt', torolve: true }];
const kategoriak = [
  { id: 'k1', nev: 'Élelmiszer', szulo_id: null },
  { id: 'k2', nev: 'Pékáru', szulo_id: 'k1' },
  { id: 'k3', nev: 'Fizetés', szulo_id: null },
];
const cimkek = [{ id: 'c1', nev: 'nyaralás' }, { id: 'c2', nev: 'törölt', torolve: true }];

function sorai(csv) {
  return csv.replace(/^\uFEFF/, '').trimEnd().split('\n');
}

test('CSV: fejléc, BOM, bontássoronként egy sor, alkategória, fizetés, a törölt címke nélkül', () => {
  const csv = csvKeszites({
    tranzakciok: [{
      id: 'x1', datum: '2026-03-02', letrehozva: '2026-03-02T10:00:00.000Z', tipus: 'kiadas', bolt_id: 'b1',
      vegosszeg: 1500, megjegyzes: '=SUM(A1)',
      tetelek: [
        { id: 'e2', kategoria_id: 'k1', osszeg: 500, megjegyzes: null, sorrend: 1, cimkek: [] },
        { id: 'e1', kategoria_id: 'k2', osszeg: 1000, megjegyzes: 'kifli "friss"', sorrend: 0, cimkek: ['c1', 'c2'] },
      ],
      fizetesek: [{ id: 'f1', tarca_id: 't1', osszeg: 500 }, { id: 'f2', tarca_id: 't2', osszeg: 1000 }],
    }],
    atvezetesek: [], tarcak, boltok, kategoriak, cimkek,
  });
  assert.ok(csv.startsWith('\uFEFF'));
  const s = sorai(csv);
  assert.equal(s[0], 'Dátum;Típus;Bolt;Végösszeg;Kategória;Alkategória;"Bontás összege";"Bontás megjegyzése";Címkék;Fizetés;Megjegyzés');
  assert.equal(s.length, 3);
  assert.equal(s[1], '2026-03-02;kiadás;"Régi bolt";1500;Élelmiszer;Pékáru;1000;"kifli ""friss""";nyaralás;"Kp; zseb: 1000, Bank: 500";\'=SUM(A1)');
  assert.equal(s[2], '2026-03-02;kiadás;"Régi bolt";1500;Élelmiszer;;500;;;"Kp; zseb: 1000, Bank: 500";\'=SUM(A1)');
});

test('CSV: dátumszűrés, átvezetés külön sorban, időrendben; törölt tétel nélkül', () => {
  const adatok = {
    tranzakciok: [
      { id: 'x1', datum: '2026-05-01', letrehozva: 'b', tipus: 'bevetel', bolt_id: null, vegosszeg: 9, megjegyzes: null,
        tetelek: [{ id: 'e', kategoria_id: 'k3', osszeg: 9, sorrend: 0, cimkek: [] }], fizetesek: [] },
      { id: 'x2', datum: '2026-01-01', letrehozva: 'a', tipus: 'kiadas', bolt_id: null, vegosszeg: 1, megjegyzes: null,
        tetelek: [{ id: 'e', kategoria_id: 'k1', osszeg: 1, sorrend: 0, cimkek: [] }], fizetesek: [] },
      { id: 'x3', datum: '2026-04-01', torolve: true, tetelek: [], fizetesek: [] },
    ],
    atvezetesek: [
      { id: 'a1', datum: '2026-04-15', modositva: 'z', osszeg: 300, honnan_tarca_id: 't1', hova_tarca_id: 'nincs', megjegyzes: '-x' },
    ],
    tarcak, boltok, kategoriak, cimkek,
  };
  const minden = sorai(csvKeszites(adatok));
  assert.deepEqual(minden.slice(1).map((s) => s.split(';')[0]), ['2026-01-01', '2026-04-15', '2026-05-01']);
  assert.equal(minden[2], '2026-04-15;átvezetés;;300;;;300;;;"Bank → ?";\'-x');
  assert.equal(minden[3], '2026-05-01;bevétel;;9;Fizetés;;9;;;;');
  const szurt = sorai(csvKeszites(adatok, '2026-02-01', '2026-04-30'));
  assert.deepEqual(szurt.slice(1).map((s) => s.split(';')[1]), ['átvezetés']);
  assert.equal(csvFajlnev('', ''), 'penzugy-export.csv');
  assert.equal(csvFajlnev('2026-01-01', '2026-03-31'), 'penzugy-export-2026-01-01-2026-03-31.csv');
});

test('eszköznév a böngésző azonosítójából', () => {
  assert.equal(eszkozNeve('Mozilla/5.0 (Linux; Android 14; SM-X210) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'), 'Android tablet – Chrome');
  assert.equal(eszkozNeve('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'), 'Android telefon – Chrome');
  assert.equal(eszkozNeve('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'), 'iPhone – Safari');
  assert.equal(eszkozNeve('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'), 'Mac – Chrome');
  assert.equal(eszkozNeve('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0'), 'Windows – Edge');
  assert.equal(eszkozNeve(''), 'Ismeretlen eszköz');
  assert.equal(eszkozNeve(null), 'Ismeretlen eszköz');
});
