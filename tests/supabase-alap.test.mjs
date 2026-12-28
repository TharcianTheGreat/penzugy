// A Supabase-adatbázis alapjai: a séma lefut, és csak a jogosult, belépett felhasználó éri el az adatokat.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { ujAdatbazis, ujFelhasznalo, hitelesitoApp, mint, hivas } from './supabase/kornyezet.mjs';

describe('Supabase: séma és jogosultság', () => {
  let db;
  before(async () => {
    db = await ujAdatbazis();
  });

  test('a séma lefut, az alapkategóriák és a számláló megvannak', async () => {
    const { rows } = await db.query(`select
      (select count(*)::int from penzugy.kategoria) as kategoriak,
      (select count(*)::int from penzugy.kategoria where szulo_id is not null) as alkategoriak,
      (select ertek from penzugy.szinkron_szamlalo) as szamlalo,
      (select count(*)::int from penzugy.szinkron_szamlalo) as szamlalo_sorok`);
    assert.deepEqual(rows[0], { kategoriak: 45, alkategoriak: 24, szamlalo: 1, szamlalo_sorok: 1 });
  });

  test('a számlálóból nem lehet második sor', async () => {
    await assert.rejects(db.query('insert into penzugy.szinkron_szamlalo (ertek) values (5)'));
  });

  test('belépés nélkül semmi sem érhető el', async () => {
    await assert.rejects(hivas(db, {}, 'allapot'), /permission denied/);
    await assert.rejects(mint(db, {}, 'select * from penzugy.kategoria'), /permission denied/);
  });

  test('belépve sem olvashatók közvetlenül a táblák, csak a függvényeken át', async () => {
    const f = await ujFelhasznalo(db);
    await assert.rejects(mint(db, { felhasznalo: f }, 'select * from penzugy.kategoria'), /permission denied/);
    await assert.rejects(mint(db, { felhasznalo: f }, 'select penzugy.jogosult()'), /permission denied/);
    const a = await hivas(db, { felhasznalo: f }, 'allapot');
    assert.equal(a.adatbazis.allapot, 'ok');
    assert.equal(a.szinkron_verzio, 1);
    assert.match(a.szerver_ido_utc, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  test('egy másik Supabase-felhasználó nem fér hozzá (nincs a jogosultak között)', async () => {
    const idegen = await ujFelhasznalo(db, { jogosult: false });
    await assert.rejects(hivas(db, { felhasznalo: idegen }, 'allapot'), /nincs hozzáférés/);
  });

  test('bekapcsolt hitelesítő appnál csak kétlépcsős munkamenettel (aal2)', async () => {
    const f = await ujFelhasznalo(db);
    // Még meg nem erősített app: nem számít bekapcsoltnak.
    await hitelesitoApp(db, f, 'unverified');
    assert.ok(await hivas(db, { felhasznalo: f, aal: 'aal1' }, 'allapot'));
    await hitelesitoApp(db, f, 'verified');
    await assert.rejects(hivas(db, { felhasznalo: f, aal: 'aal1' }, 'allapot'), /hitelesítő app kódját/);
    assert.ok(await hivas(db, { felhasznalo: f, aal: 'aal2' }, 'allapot'));
  });

  test('a felhasználó törlésével a jogosultsága is megszűnik', async () => {
    const f = await ujFelhasznalo(db);
    await db.query('delete from auth.users where id = $1', [f]);
    const { rows } = await db.query('select count(*)::int as n from penzugy.jogosult_felhasznalo where user_id = $1', [f]);
    assert.equal(rows[0].n, 0);
  });
});
