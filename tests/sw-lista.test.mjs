// Ellenőrzi, hogy a service worker fájllistája (sw.js FAJLOK) pontosan a public/ app-fájljait tartalmazza.
// Futtatás a projektmappából: ./tesztek.sh
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));

function swFajlok() {
  const forras = readFileSync(join(PUBLIC, 'sw.js'), 'utf8');
  const talalat = /const FAJLOK = (\[[\s\S]*?\]);/.exec(forras);
  assert.ok(talalat, 'Az sw.js-ben nincs FAJLOK lista');
  return new Function(`return ${talalat[1]}`)();
}

function bejaras(mappa) {
  return readdirSync(mappa).flatMap((nev) => {
    const ut = join(mappa, nev);
    return statSync(ut).isDirectory() ? bejaras(ut) : [ut];
  });
}

// Ami nem kell az app futásához, ezért nem kerül a gyorsítótárba.
const KIHAGYVA = [/\.LICENSE$/, /\.txt$/, /\.DS_Store$/];
// A közzétételkor készül (a GitHub titkaiból), ezért a gitben nincs; helyben kézzel van.
const GENERALT = ['assets/js/supabase-beallitas.js'];

test('minden app-fájl szerepel az sw.js listájában', () => {
  const lista = new Set(swFajlok());
  const fajlok = [
    'index.html',
    'manifest.json',
    ...bejaras(join(PUBLIC, 'assets')).map((f) => relative(PUBLIC, f).split(sep).join('/')),
  ].filter((f) => !KIHAGYVA.some((minta) => minta.test(f)));

  const hianyzik = fajlok.filter((f) => !lista.has(f));
  assert.deepEqual(hianyzik, [], 'Ezek hiányoznak az sw.js FAJLOK listájából');
});

test('az sw.js listájában nincs nem létező fájl', () => {
  const nemLetezik = swFajlok().filter((f) => f !== './' && !GENERALT.includes(f) && !existsSync(join(PUBLIC, f)));
  assert.deepEqual(nemLetezik, [], 'Ezek a fájlok nem léteznek');
});

test('a manifest ikonjai léteznek', () => {
  const manifest = JSON.parse(readFileSync(join(PUBLIC, 'manifest.json'), 'utf8'));
  const ikonok = [...manifest.icons, ...manifest.shortcuts.flatMap((s) => s.icons ?? [])].map((i) => i.src);
  const hianyzik = ikonok.filter((src) => !existsSync(join(PUBLIC, src)));
  assert.deepEqual(hianyzik, []);
});
