// Blokkfotók a Supabase Storage-ban: a tároló szabályai és a bejegyzés.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ujAdatbazis, ujFelhasznalo, hitelesitoApp, hivas, mint, feltoltes } from './supabase/kornyezet.mjs';
import { Eszkoz, ido, kategoria, tarca, tranzakcio, uuid } from './supabase/adatok.mjs';

describe('Supabase: blokkfotók', () => {
  let db;
  let kie;
  let k;
  let tr;
  const rogzites = (adat, ki = kie) => hivas(db, ki, 'csatolmany_rogzitese', adat);
  const fajlok = async () => (await db.query(`select name from storage.objects order by name`)).rows.map((r) => r.name);

  beforeEach(async () => {
    db = await ujAdatbazis();
    kie = { felhasznalo: await ujFelhasznalo(db) };
    k = new Eszkoz(db, kie.felhasznalo);
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    tr = tranzakcio({ osszeg: 990, kategoria_id: kat.id, tarca_id: t.id });
    await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr]]);
  });

  test('a tároló privát, legfeljebb 5 MB, csak kép', async () => {
    const { rows } = await db.query(`select * from storage.buckets where id = 'csatolmanyok'`);
    assert.equal(rows[0].public, false);
    assert.equal(Number(rows[0].file_size_limit), 5 * 1024 * 1024);
    assert.deepEqual(rows[0].allowed_mime_types, ['image/jpeg', 'image/png', 'image/webp']);
  });

  test('feltöltés és bejegyzés: a fotó szinkronnal megy a többi eszközre; ismételve sem duplázódik', async () => {
    const id = uuid();
    await feltoltes(db, kie, id + '.jpg', { meret: 54321 });
    const letrehozva = ido(-5000);
    const e = await rogzites({ id, tranzakcio_id: tr.id, letrehozva });
    assert.equal(e.ok, true);
    assert.deepEqual(Object.keys(e.csatolmany).sort(),
      ['fajlnev', 'id', 'letrehozva', 'meret', 'mime', 'modositva', 'torolve', 'tranzakcio_id']);
    assert.equal(e.csatolmany.fajlnev, id + '.jpg');
    assert.equal(e.csatolmany.mime, 'image/jpeg');
    assert.equal(e.csatolmany.meret, 54321);
    assert.equal(e.csatolmany.letrehozva, letrehozva);
    assert.equal(e.csatolmany.torolve, false);

    const ujra = await rogzites({ id, tranzakcio_id: tr.id, letrehozva });
    assert.deepEqual(ujra, e, 'az ismételt bejegyzés ugyanazt adja');

    const masik = new Eszkoz(db, kie.felhasznalo);
    const { tar } = await masik.mindenLetoltese();
    assert.deepEqual(tar.csatolmany.get(id), e.csatolmany);
    assert.equal(tar.csatolmany.size, 1);
  });

  test('a felület a „kod” alapján dönt: nincs fájl, ismeretlen vagy törölt tétel, hibás adat', async () => {
    const id = uuid();
    assert.deepEqual(await rogzites({ id, tranzakcio_id: tr.id, letrehozva: ido() }),
      { hiba: 'A fotó még nincs feltöltve', kod: 'nincs_fajl' });

    await feltoltes(db, kie, id + '.png', { mime: 'image/png' });
    assert.equal((await rogzites({ id, tranzakcio_id: uuid(), letrehozva: ido() })).kod, 'ismeretlen_tranzakcio');

    await k.szinkron(0, [['tranzakcio', { ...tr, torolve: true, modositva: ido(1000) }]]);
    assert.deepEqual(await rogzites({ id, tranzakcio_id: tr.id, letrehozva: ido() }),
      { hiba: 'A tranzakciót törölték', kod: 'torolt_tranzakcio' });

    assert.deepEqual(await rogzites({ id: 'nem-uuid', tranzakcio_id: tr.id, letrehozva: ido() }),
      { hiba: 'Hibás azonosító: id', kod: 'hibas' });
    assert.equal((await rogzites({ id, tranzakcio_id: tr.id, letrehozva: 'tegnap' })).kod, 'hibas');
    assert.equal((await rogzites(null)).kod, 'hibas');

    const szoveg = uuid();
    await feltoltes(db, kie, szoveg + '.jpg', { mime: 'text/plain' });
    assert.deepEqual(await rogzites({ id: szoveg, tranzakcio_id: uuid(), letrehozva: ido() }),
      { hiba: 'Csak JPEG, PNG vagy WebP kép tölthető fel', kod: 'hibas' });

    const { rows } = await db.query('select count(*)::int as n from penzugy.csatolmany');
    assert.equal(rows[0].n, 0, 'egyik sem került be');
  });

  test('a tárolóhoz csak a jogosult, belépett felhasználó fér hozzá', async () => {
    const id = uuid();
    await assert.rejects(feltoltes(db, {}, id + '.jpg'), /row-level security|permission denied/);
    const idegen = await ujFelhasznalo(db, { jogosult: false });
    await assert.rejects(feltoltes(db, { felhasznalo: idegen }, id + '.jpg'), /row-level security/);
    await assert.rejects(feltoltes(db, kie, 'masik-mappa/' + id + '.jpg'), /row-level security/, 'csak a megadott névforma');
    await assert.rejects(feltoltes(db, kie, id + '.exe'), /row-level security/);
    await assert.rejects(rogzites({ id, tranzakcio_id: tr.id, letrehozva: ido() }, {}), /permission denied/);
    await assert.rejects(rogzites({ id, tranzakcio_id: tr.id, letrehozva: ido() }, { felhasznalo: idegen }), /nincs hozzáférés/);

    await feltoltes(db, kie, id + '.jpg');
    const lat = async (ki) => (await mint(db, ki, `select name from storage.objects where bucket_id = 'csatolmanyok'`)).rows.length;
    assert.equal(await lat(kie), 1);
    assert.equal(await lat({}), 0);
    assert.equal(await lat({ felhasznalo: idegen }), 0);

    // Bekapcsolt hitelesítő app mellett csak a kétlépcsős belépés után.
    await hitelesitoApp(db, kie.felhasznalo);
    assert.equal(await lat(kie), 0);
    await assert.rejects(feltoltes(db, kie, uuid() + '.jpg'), /row-level security/);
    assert.equal(await lat({ ...kie, aal: 'aal2' }), 1);
    await feltoltes(db, { ...kie, aal: 'aal2' }, uuid() + '.jpg');
  });

  test('csak a be nem jegyzett fájl törölhető (félbemaradt feltöltés, törölt tétel fotója)', async () => {
    const bejegyzett = uuid();
    const arva = uuid();
    await feltoltes(db, kie, bejegyzett + '.jpg');
    await feltoltes(db, kie, arva + '.jpg');
    await rogzites({ id: bejegyzett, tranzakcio_id: tr.id, letrehozva: ido() });
    const torles = (nev, ki = kie) => mint(db, ki, `delete from storage.objects where name = $1`, [nev]);
    await torles(bejegyzett + '.jpg');
    await torles(arva + '.jpg', {});
    assert.deepEqual(await fajlok(), [bejegyzett + '.jpg', arva + '.jpg'].sort(), 'a bejegyzett és a vendég által törölt marad');
    await torles(arva + '.jpg');
    assert.deepEqual(await fajlok(), [bejegyzett + '.jpg']);
  });

  test('a fotó bejegyzése nem tölthető fel a szinkronnal, de a mentés tartalmazza', async () => {
    const id = uuid();
    const sajat = { id, tranzakcio_id: tr.id, fajlnev: id + '.jpg', mime: 'image/jpeg', meret: 1, letrehozva: ido(), modositva: ido(), torolve: false };
    const v = await k.szinkron(0, [['csatolmany', sajat]]);
    assert.equal(v.eredmenyek[0].eredmeny, 'hibas');

    await feltoltes(db, kie, id + '.jpg');
    const { csatolmany } = await rogzites({ id, tranzakcio_id: tr.id, letrehozva: ido() });
    const m = await hivas(db, kie, 'mentes_letoltes');
    assert.deepEqual(m.adatok.csatolmany, [csatolmany]);
    await hivas(db, kie, 'mentes_visszatoltes', m);
    const { tar } = await k.mindenLetoltese();
    assert.equal(tar.csatolmany.get(id).torolve, false);
    assert.equal(tar.csatolmany.get(id).fajlnev, id + '.jpg');
  });
});
