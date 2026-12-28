// Belépett eszközök: a munkamenetek listája és a kiléptetés.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ujAdatbazis, ujFelhasznalo, hivas } from './supabase/kornyezet.mjs';

describe('Supabase: belépett eszközök', () => {
  let db;
  let en;
  let tablet;
  let telefon;
  let mac;

  async function munkamenet(felhasznalo, { ua, perce = 0, aal = 'aal1' } = {}) {
    const id = randomUUID();
    await db.query(
      `insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at, user_agent, ip, aal)
       values ($1, $2, now() - interval '3 days', now() - make_interval(mins => $3),
               (now() - make_interval(mins => $3)) at time zone 'utc', $4, '192.0.2.1', $5)`,
      [id, felhasznalo, perce, ua ?? null, aal]);
    return id;
  }
  const kie = (munkamenetId) => ({ felhasznalo: en, munkamenet: munkamenetId });

  beforeEach(async () => {
    db = await ujAdatbazis();
    en = await ujFelhasznalo(db);
    mac = await munkamenet(en, { ua: 'Mozilla/5.0 (Macintosh) Chrome/131', perce: 1 });
    tablet = await munkamenet(en, { ua: 'Mozilla/5.0 (Linux; Android 14) Chrome/131', perce: 30, aal: 'aal2' });
    telefon = await munkamenet(en, { perce: 600 });
  });

  test('lista: csak a saját fiók eszközei, ez az eszköz elöl, utána a legutóbb használt', async () => {
    const masik = await ujFelhasznalo(db);
    await munkamenet(masik, { ua: 'idegen' });
    const lista = await hivas(db, kie(tablet), 'munkamenetek');
    assert.deepEqual(lista.map((m) => m.id), [tablet, mac, telefon]);
    assert.deepEqual(lista.map((m) => m.ez), [true, false, false]);
    assert.equal(lista[0].eszkoz, 'Mozilla/5.0 (Linux; Android 14) Chrome/131');
    assert.equal(lista[0].ketlepcsos, true);
    assert.equal(lista[0].ip, '192.0.2.1');
    assert.equal(lista[2].eszkoz, '');
    assert.match(lista[0].utoljara, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(Date.parse(lista[1].utoljara) > Date.parse(lista[2].utoljara));
  });

  test('kiléptetés: a kiléptetett eszköz azonnal ki van zárva, a többi marad', async () => {
    assert.deepEqual(await hivas(db, kie(mac), 'munkamenet_kileptetes', { id: tablet }), { kileptetve: 1 });
    await assert.rejects(hivas(db, kie(tablet), 'allapot'), /Ezt az eszközt kiléptették/);
    assert.equal((await hivas(db, kie(mac), 'allapot')).adatbazis.allapot, 'ok');
    assert.deepEqual((await hivas(db, kie(mac), 'munkamenetek')).map((m) => m.id), [mac, telefon]);
  });

  test('minden más eszköz kiléptetése; a saját csak a Kilépés gombbal', async () => {
    await assert.rejects(hivas(db, kie(mac), 'munkamenet_kileptetes', { id: mac }), /Kilépés gombbal/);
    assert.deepEqual(await hivas(db, kie(mac), 'munkamenet_kileptetes', { minden_mas: true }), { kileptetve: 2 });
    assert.deepEqual((await hivas(db, kie(mac), 'munkamenetek')).map((m) => m.id), [mac]);
  });

  test('más fiókjának eszköze nem léptethető ki; hibás kérés; belépés nélkül nem megy', async () => {
    const masik = await ujFelhasznalo(db);
    const idegen = await munkamenet(masik);
    assert.deepEqual(await hivas(db, kie(mac), 'munkamenet_kileptetes', { id: idegen }), { kileptetve: 0 });
    assert.equal((await db.query('select count(*)::int n from auth.sessions where id = $1', [idegen])).rows[0].n, 1);
    await assert.rejects(hivas(db, kie(mac), 'munkamenet_kileptetes', { id: 'nem-uuid' }), /Hibás kérés/);
    await assert.rejects(hivas(db, kie(mac), 'munkamenet_kileptetes', {}), /Hibás kérés/);
    await assert.rejects(hivas(db, {}, 'munkamenetek'), /permission denied/);
    await assert.rejects(hivas(db, {}, 'munkamenet_kileptetes', { minden_mas: true }), /permission denied/);
    const nemJogosult = await ujFelhasznalo(db, { jogosult: false });
    await assert.rejects(hivas(db, { felhasznalo: nemJogosult }, 'munkamenetek'), /nincs hozzáférés/);
  });
});
