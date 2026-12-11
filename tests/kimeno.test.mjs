// A kimenő sor tiszta függvényei és az API-hívó segéd. Futtatás: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ervenyesValasz, hibasLeiras, kuldesiSorrend } from '../public/assets/js/logic/kimeno.js';
import { api } from '../public/assets/js/api.js';

const tetel = (tipus, sorszam, adat = {}) => ({ kulcs: `${tipus}:${sorszam}`, tipus, sorszam, adat });

test('küldési sorrend: előbb az, amire hivatkoznak', () => {
  // Offline: előbb a tétel mentődött (1), aztán szerkesztéskor egy új bolt (2) és címke (3) került bele.
  const sor = [tetel('tranzakcio', 1), tetel('bolt', 2), tetel('cimke', 3), tetel('tarca', 4)];
  assert.deepEqual(kuldesiSorrend(sor).map((t) => t.tipus), ['tarca', 'cimke', 'bolt', 'tranzakcio']);
});

test('küldési sorrend: főkategória az alkategória előtt, típuson belül a mentés sorrendje', () => {
  const sor = [
    tetel('kategoria', 1, { szulo_id: 'f' }),
    tetel('kategoria', 2, { szulo_id: null }),
    tetel('atvezetes', 3),
    tetel('tranzakcio', 5),
    tetel('tranzakcio', 4),
    tetel('tarca_csoport', 6),
  ];
  assert.deepEqual(kuldesiSorrend(sor).map((t) => t.sorszam), [6, 2, 1, 4, 5, 3]);
  assert.equal(sor[0].sorszam, 1, 'az eredeti tömb nem változik');
});

test('elutasított tétel leírása és címe', () => {
  const t = hibasLeiras('tranzakcio', { id: 'a1', datum: '2026-12-01', vegosszeg: 18450 });
  assert.match(t.szoveg.replace(/\s/g, ' '), /^Tétel: 2026-12-01, 18 450 Ft$/);
  assert.equal(t.cim, '#/rogzites/a1');
  assert.deepEqual(hibasLeiras('bolt', { id: 'b1', nev: 'Pék' }), { szoveg: 'Bolt: Pék', cim: '#/torzsadat/boltok/b1' });
  assert.equal(hibasLeiras('ismeretlen', null).cim, null);
});

test('szinkronválasz ellenőrzése', () => {
  assert.ok(ervenyesValasz({ verzio: 3, valtozasok: {}, tobb: false }, 0));
  assert.ok(ervenyesValasz({ verzio: 3, valtozasok: {}, eredmenyek: [{}, {}] }, 2));
  assert.ok(!ervenyesValasz({ verzio: 3, valtozasok: {}, eredmenyek: [{}] }, 2), 'hiányzó eredmény');
  assert.ok(!ervenyesValasz({ hiba: 'x' }, 0), 'nincs verzió');
  assert.ok(!ervenyesValasz({ verzio: 3, valtozasok: [] }, 0), 'a változások nem tömbként jönnek');
  assert.ok(!ervenyesValasz(null, 0));
});

test('api(): a nem JSON 200-as válasz (pl. wifi-bejelentkező oldal) nem siker, hanem „offline”', async () => {
  const eredeti = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<html>Bejelentkezés a wifire</html>', { status: 200 });
    const v = await api('szinkron.php');
    assert.equal(v.offline, true);
    assert.equal(v.allapot, 0);

    globalThis.fetch = async () => new Response('<html>Bad gateway</html>', { status: 502 });
    const h = await api('szinkron.php');
    assert.equal(h.offline, false);
    assert.equal(h.allapot, 502);
    assert.match(h.adat.hiba, /502/);

    globalThis.fetch = async () => Response.json({ verzio: 1 });
    assert.equal((await api('szinkron.php')).allapot, 200);
  } finally {
    globalThis.fetch = eredeti;
  }
});

test('api(): időkorlát után „offline” (lassú hálózat indításkor)', async () => {
  const eredeti = globalThis.fetch;
  try {
    globalThis.fetch = (url, { signal }) =>
      new Promise((_, elutasit) => signal.addEventListener('abort', () => elutasit(new Error('megszakítva'))));
    const kezdet = Date.now();
    const v = await api('en.php', { idokorlatMs: 50 });
    assert.equal(v.offline, true);
    assert.ok(Date.now() - kezdet < 2000);
  } finally {
    globalThis.fetch = eredeti;
  }
});

import { kovetkezoModositas } from '../public/assets/js/logic/kimeno.js';

test('B6: a módosítási idő a rekord előző idejénél mindig későbbi', () => {
  const most = Date.parse('2026-12-11T10:00:00.000Z');
  assert.equal(kovetkezoModositas(null, most), '2026-12-11T10:00:00.000Z');
  // Az előző mentés egy siető órával történt (3 perccel „később”): az új idő ennél is később legyen.
  assert.equal(kovetkezoModositas('2026-12-11T10:01:00.000Z', most), '2026-12-11T10:01:00.001Z');
  // A nagyon jövőbeli előző időt (pl. egy évvel előre állított óra) nem követi.
  assert.equal(kovetkezoModositas('2027-12-11T10:00:00.000Z', most), '2026-12-11T10:00:00.000Z');
});
