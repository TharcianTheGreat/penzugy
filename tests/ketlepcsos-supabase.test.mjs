// A kétlépcsős belépés felületi logikája (public/assets/js/ketlepcsos.js) a Supabase hitelesítő-app
// kezelésének (auth.mfa) utánzatával. Az utánzat a Supabase szabályait követi: a meg nem erősített
// beállítás nem számít, a név egyedi, a 6 jegyű kód a beállításkor kapott „titok” alapján jó.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as k from '../public/assets/js/ketlepcsos.js';

class MfaUtanzat {
  constructor() {
    this.faktorok = [];
    this.hivasok = [];
    this.halozat = true;
    this.sorszam = 0;
  }
  kodja(id) {
    return this.faktorok.find((f) => f.id === id)?.kod;
  }
  halozatiHiba() {
    return { error: Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 }) };
  }
  async listFactors() {
    this.hivasok.push('list');
    if (!this.halozat) return { data: null, ...this.halozatiHiba() };
    const all = this.faktorok.map(({ kod, ...f }) => f);
    return { data: { all, totp: all.filter((f) => f.status === 'verified') }, error: null };
  }
  async enroll({ factorType, friendlyName, issuer }) {
    this.hivasok.push(`enroll:${friendlyName}:${issuer}`);
    if (!this.halozat) return { data: null, ...this.halozatiHiba() };
    if (this.faktorok.some((f) => f.friendly_name === friendlyName)) {
      return { data: null, error: { status: 422, code: 'mfa_factor_name_conflict', message: `A factor with the friendly name "${friendlyName}" for this user already exists` } };
    }
    const id = `f${++this.sorszam}`;
    const kod = String(100000 + this.sorszam);
    this.faktorok.push({ id, factor_type: factorType, friendly_name: friendlyName, status: 'unverified', created_at: '2026-12-29T10:00:00Z', kod });
    return { data: { id, type: 'totp', totp: { uri: `otpauth://totp/${issuer}:a@b.hu?secret=TITOK${id}&issuer=${issuer}`, secret: `TITOK${id}` } }, error: null };
  }
  async challengeAndVerify({ factorId, code }) {
    this.hivasok.push(`verify:${factorId}`);
    if (!this.halozat) return { data: null, ...this.halozatiHiba() };
    const f = this.faktorok.find((x) => x.id === factorId);
    if (!f || f.kod !== code) return { data: null, error: { status: 422, code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' } };
    f.status = 'verified';
    return { data: {}, error: null };
  }
  async unenroll({ factorId }) {
    this.hivasok.push(`unenroll:${factorId}`);
    this.faktorok = this.faktorok.filter((f) => f.id !== factorId);
    return { data: { id: factorId }, error: null };
  }
}

describe('Kétlépcsős belépés (Supabase hitelesítő appok)', () => {
  let m;
  beforeEach(() => {
    m = new MfaUtanzat();
  });

  test('bekapcsolás: QR-adat, megerősítés a kóddal; a félbehagyott beállítás nem számít', async () => {
    assert.deepEqual(await k.hitelesitoAppok(m), { aktiv: [], felbehagyott: [] });
    const b = await k.inditas(m, '  Saját telefon ');
    assert.match(b.uri, /^otpauth:\/\/totp\/Penzugy:/);
    assert.equal(b.titok, 'TITOKf1');
    assert.ok(m.hivasok.includes('enroll:Saját telefon:Penzugy'), 'a név levágva, a kiadó Penzugy');
    assert.equal((await k.hitelesitoAppok(m)).aktiv.length, 0, 'megerősítés nélkül még nincs bekapcsolva');

    await assert.rejects(k.megerosites(m, b.faktorId, '12345'), /6 jegyű/);
    await assert.rejects(k.megerosites(m, b.faktorId, '000000'), /Hibás vagy lejárt kód/);
    await k.megerosites(m, b.faktorId, m.kodja(b.faktorId));
    const { aktiv } = await k.hitelesitoAppok(m);
    assert.deepEqual(aktiv.map((f) => f.friendly_name), ['Saját telefon']);
    assert.ok(!('kod' in aktiv[0]));
  });

  test('új indításkor a félbehagyott beállítás törlődik, így ugyanaz a név újra használható', async () => {
    const elso = await k.inditas(m, 'Telefon');
    const masodik = await k.inditas(m, 'Telefon');
    assert.ok(m.hivasok.includes(`unenroll:${elso.faktorId}`));
    assert.equal(m.faktorok.length, 1);
    await k.megerosites(m, masodik.faktorId, m.kodja(masodik.faktorId));
    await k.megszakitas(m, 'nincs-ilyen'); // nem dob hibát
  });

  test('második telefon: a név nem ütközhet, mindkettő aktív', async () => {
    const a = await k.inditas(m, 'Saját telefon');
    await k.megerosites(m, a.faktorId, m.kodja(a.faktorId));
    await assert.rejects(k.inditas(m, 'Saját telefon'), /Ilyen nevű hitelesítő app már van/);
    await assert.rejects(k.inditas(m, '   '), /Adj nevet/);
    await assert.rejects(k.inditas(m, 'x'.repeat(41)), /legfeljebb 40/);
    const b = await k.inditas(m, 'Régi telefon');
    await k.megerosites(m, b.faktorId, m.kodja(b.faktorId));
    assert.equal((await k.hitelesitoAppok(m)).aktiv.length, 2);
  });

  test('eltávolítás csak friss kóddal, bármelyik telefonéval; az utolsóval kikapcsol', async () => {
    const a = await k.inditas(m, 'A');
    await k.megerosites(m, a.faktorId, m.kodja(a.faktorId));
    const b = await k.inditas(m, 'B');
    await k.megerosites(m, b.faktorId, m.kodja(b.faktorId));

    await assert.rejects(k.eltavolitas(m, a.faktorId, '999999'), /Hibás vagy lejárt kód/);
    assert.equal((await k.hitelesitoAppok(m)).aktiv.length, 2, 'hibás kóddal semmi nem törlődött');
    await k.eltavolitas(m, a.faktorId, m.kodja(b.faktorId)); // a másik telefon kódja is jó
    assert.deepEqual((await k.hitelesitoAppok(m)).aktiv.map((f) => f.friendly_name), ['B']);
    await assert.rejects(k.eltavolitas(m, a.faktorId, m.kodja(b.faktorId)), /már nincs a fiókban/);
    await k.eltavolitas(m, b.faktorId, m.kodja(b.faktorId));
    assert.deepEqual((await k.hitelesitoAppok(m)).aktiv, []);
  });

  test('internet nélkül érthető üzenet', async () => {
    m.halozat = false;
    await assert.rejects(k.hitelesitoAppok(m), /internetkapcsolat kell/);
    await assert.rejects(k.inditas(m, 'Telefon'), /internetkapcsolat kell/);
    assert.equal(k.kodHibauzenet({ name: 'AuthRetryableFetchError', status: 0, message: 'x' }), 'Ehhez internetkapcsolat kell.');
    assert.match(k.kodHibauzenet({ status: 429, message: 'Request rate limit reached' }), /Túl sok próbálkozás/);
  });
});
