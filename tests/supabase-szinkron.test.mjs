// A szinkron a Supabase-en: ugyanazok az esetek, mint a PHP-s változat API-tesztjeiben.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ujAdatbazis, ujFelhasznalo } from './supabase/kornyezet.mjs';
import { Eszkoz, bolt, cimke, ido, kategoria, tarca, tranzakcio, uuid } from './supabase/adatok.mjs';

const eredmenyek = (v) => v.eredmenyek.map((e) => e.eredmeny);

describe('Supabase: szinkron', () => {
  let db;
  let k;
  beforeEach(async () => {
    db = await ujAdatbazis();
    k = new Eszkoz(db, await ujFelhasznalo(db));
  });

  test('alap: feltöltés, letöltés, a válasz formája', async () => {
    const t = tarca('Bank');
    const kat = kategoria('Élelem', { szin: '#AABBCC' });
    const tr = tranzakcio({ osszeg: 1500, kategoria_id: kat.id, tarca_id: t.id });
    const v = await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr]]);
    assert.deepEqual(eredmenyek(v), ['elfogadva', 'elfogadva', 'elfogadva']);
    assert.deepEqual(v.eredmenyek.map((e) => e.verzio), [2, 3, 4]);
    assert.equal(v.ujraepites, false);
    assert.equal(v.verzio, 4);
    assert.equal(v.tobb, false);
    assert.match(v.adatbazis, /^[0-9a-f]{8}-[0-9a-f]{4}-/);
    assert.match(v.szerver_ido, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    // Az első szinkron a 45 alapkategóriát is hozza.
    assert.equal(v.valtozasok.kategoria.length, 46);

    const { tar } = await k.mindenLetoltese();
    const le = tar.tranzakcio.get(tr.id);
    assert.deepEqual(le, {
      id: tr.id, tipus: 'kiadas', datum: '2026-12-01', bolt_id: null, vegosszeg: 1500, megjegyzes: null,
      letrehozva: tr.letrehozva, modositva: tr.modositva, torolve: false,
      tetelek: [{ id: tr.tetelek[0].id, kategoria_id: kat.id, osszeg: 1500, megjegyzes: null, sorrend: 0, cimkek: [] }],
      fizetesek: [{ id: tr.fizetesek[0].id, tarca_id: t.id, osszeg: 1500 }],
    });
    assert.deepEqual(tar.tarca.get(t.id), t);
    assert.equal(tar.kategoria.get(kat.id).szin, '#aabbcc', 'a szín kisbetűsre normalizálva');

    // Csak az azóta történt változások jönnek.
    const ujabb = await k.szinkron(v.verzio);
    assert.deepEqual(ujabb.valtozasok, {});
    assert.equal(ujabb.verzio, 4);
    assert.equal('eredmenyek' in ujabb, false);
  });

  test('A1: a később érkező boltra/címkére hivatkozó tétel is bekerül (újrapróbálás a kérés végén)', async () => {
    const t = tarca('Bank');
    const kat = kategoria('Pékáru');
    await k.szinkron(0, [['tarca', t], ['kategoria', kat]]);
    const b = bolt('Pék');
    const c = cimke('reggeli');
    const tr = tranzakcio({ osszeg: 900, kategoria_id: kat.id, tarca_id: t.id, bolt_id: b.id, cimkek: [c.id] });
    const v = await k.szinkron(0, [['tranzakcio', tr], ['bolt', b], ['cimke', c]]);
    assert.deepEqual(eredmenyek(v), ['elfogadva', 'elfogadva', 'elfogadva']);
    assert.ok(v.eredmenyek.every((e) => !('ujraprobalhato' in e)), 'belső jelző nem megy ki');

    // Ami tényleg nem létezik, az hibás marad, de a többit nem akasztja meg.
    const rossz = tranzakcio({ osszeg: 100, kategoria_id: uuid(), tarca_id: t.id });
    const v2 = await k.szinkron(0, [['tranzakcio', rossz], ['cimke', cimke('másik')]]);
    assert.deepEqual(eredmenyek(v2), ['hibas', 'elfogadva']);
    assert.equal(v2.eredmenyek[0].hiba, 'Ismeretlen kategória');
  });

  test('A2: váratlan adatbázishiba → „kesobb”, nem végleges elutasítás, és a többi változás bekerül', async () => {
    await db.exec(`
      create function penzugy.proba_hiba() returns trigger language plpgsql as $$
      begin raise exception 'zárolási időtúllépés (próba)' using errcode = '55P03'; end $$;
      create trigger proba before insert on penzugy.cimke for each row execute function penzugy.proba_hiba();`);
    const v = await k.szinkron(0, [['cimke', cimke('elakad')], ['tarca', tarca('Bank')]]);
    assert.deepEqual(eredmenyek(v), ['kesobb', 'elfogadva']);
    assert.equal(v.eredmenyek[0].hiba, 'Átmeneti szerverhiba');
    // A sikertelen változás nem fogyasztott verziószámot.
    assert.equal(v.eredmenyek[1].verzio, 2);
  });

  test('regebbi: a szerveren újabb van → elutasítva, a szerver változatával együtt', async () => {
    const t = tarca('Bank');
    await k.szinkron(0, [['tarca', t]]);
    await k.szinkron(0, [['tarca', { ...t, nev: 'Új név', modositva: ido(1000) }]]);
    const v = await k.szinkron(0, [['tarca', { ...t, nev: 'Régi szerkesztés' }]]);
    assert.deepEqual(eredmenyek(v), ['regebbi']);
    assert.equal(v.eredmenyek[0].aktualis.nev, 'Új név');
    assert.equal('verzio' in v.eredmenyek[0], false);
    // Ugyanaz az időbélyeg is „regebbi” (ismételt küldés), nem új verzió.
    const ismetles = await k.szinkron(0, [['tarca', t]]);
    assert.deepEqual(eredmenyek(ismetles), ['regebbi']);
  });

  test('mezőellenőrzés: érthető hibaüzenetek, egy hibás rekord nem akasztja meg a többit', async () => {
    const esetek = [
      [['tarca', { ...tarca('X'), nev: '   ' }], 'Hibás hossz: nev (1–60 karakter)'],
      [['tarca', { ...tarca('X'), tipus: 'arany' }], 'Ismeretlen érték: tipus'],
      [['tarca', { ...tarca('X'), nyito_egyenleg: 1.5 }], 'Egész szám kell: nyito_egyenleg'],
      [['tarca', { ...tarca('X'), nyito_egyenleg: 2 ** 53 }], 'Egész szám kell: nyito_egyenleg'],
      [['tarca', { ...tarca('X'), penznem: 'huf' }], 'Hibás pénznem: penznem'],
      [['tarca', { ...tarca('X'), archivalt: 'igen' }], 'Igen/nem érték kell: archivalt'],
      [['tarca', { ...tarca('X'), id: 'nem-uuid' }], 'Hibás azonosító: id'],
      [['tarca', { ...tarca('X'), modositva: '2026-02-30T10:00:00Z' }], 'Hibás időbélyeg: modositva'],
      [['tarca', { ...tarca('X'), modositva: '2026-12-01 10:00:00' }], 'Hibás időbélyeg: modositva'],
      [['kategoria', { ...kategoria('X'), szin: 'piros' }], 'Hibás szín: szin'],
      [['atvezetes', { id: uuid(), datum: '1899-12-31', honnan_tarca_id: uuid(), hova_tarca_id: uuid(), osszeg: 5, modositva: ido() }],
        'Hibás dátum: datum'],
      [['tranzakcio', { ...tranzakcio({ osszeg: 10, kategoria_id: uuid(), tarca_id: uuid() }), vegosszeg: 0 }],
        'Pozitív szám kell: vegosszeg'],
      [['tranzakcio', { ...tranzakcio({ osszeg: 10, kategoria_id: uuid(), tarca_id: uuid() }), tetelek: [] }],
        'Legalább egy bontássor kell (legfeljebb 200)'],
      [['csatolmany', { id: uuid() }], 'Ismeretlen vagy nem feltölthető típus'],
      [['ismeretlen', { id: uuid() }], 'Ismeretlen vagy nem feltölthető típus'],
      [['tarca', null], 'Hiányzó adat'],
      [['tarca', { id: uuid(), nev: 'X', tipus: 'keszpenz' }], 'Hiányzó mező: modositva'],
    ];
    const jo = tarca('Jó');
    const v = await k.szinkron(0, [...esetek.map(([e]) => e), ['tarca', jo]]);
    esetek.forEach(([, hiba], i) => {
      assert.equal(v.eredmenyek[i].eredmeny, 'hibas', `${i}: ${JSON.stringify(v.eredmenyek[i])}`);
      assert.equal(v.eredmenyek[i].hiba, hiba, `${i}. eset`);
    });
    assert.equal(v.eredmenyek.at(-1).eredmeny, 'elfogadva');
    // A hiányzó, nem kötelező mezők alapértéket kapnak, a szöveg széléről a szóköz lekerül.
    const hianyos = { id: uuid(), nev: '  Kp  ', tipus: 'keszpenz', modositva: ido() };
    const v2 = await k.szinkron(0, [['tarca', hianyos]]);
    assert.deepEqual(eredmenyek(v2), ['elfogadva']);
    const { tar } = await k.mindenLetoltese();
    assert.deepEqual(
      (({ nev, penznem, nyito_egyenleg, sorrend, archivalt, torolve }) => ({ nev, penznem, nyito_egyenleg, sorrend, archivalt, torolve }))(tar.tarca.get(hianyos.id)),
      { nev: 'Kp', penznem: 'HUF', nyito_egyenleg: 0, sorrend: 0, archivalt: false, torolve: false }
    );
  });

  test('tranzakció: az összegeknek és a típusnak egyeznie kell, a sorazonosító nem ütközhet', async () => {
    const t = tarca('Bank');
    const kiadas = kategoria('Élelem');
    const bevetel = kategoria('Fizetés', { tipus: 'bevetel' });
    await k.szinkron(0, [['tarca', t], ['kategoria', kiadas], ['kategoria', bevetel]]);

    const elteres = tranzakcio({ osszeg: 100, kategoria_id: kiadas.id, tarca_id: t.id });
    elteres.fizetesek[0].osszeg = 90;
    const rosszTipus = tranzakcio({ osszeg: 100, kategoria_id: bevetel.id, tarca_id: t.id });
    const tobbSor = tranzakcio({ osszeg: 300, kategoria_id: kiadas.id, tarca_id: t.id });
    tobbSor.tetelek = [
      { id: uuid(), kategoria_id: kiadas.id, osszeg: 100, cimkek: [] },
      { id: uuid(), kategoria_id: kiadas.id, osszeg: 200, megjegyzes: ' kenyér ', cimkek: [] },
    ];
    tobbSor.fizetesek = [{ id: uuid(), tarca_id: t.id, osszeg: 300 }];
    const v = await k.szinkron(0, [['tranzakcio', elteres], ['tranzakcio', rosszTipus], ['tranzakcio', tobbSor]]);
    assert.deepEqual(eredmenyek(v), ['hibas', 'hibas', 'elfogadva']);
    assert.equal(v.eredmenyek[0].hiba, 'A fizetések összege nem egyezik a végösszeggel');
    assert.equal(v.eredmenyek[1].hiba, 'A bontássor kategóriájának típusa nem egyezik a tranzakcióéval');
    const { tar } = await k.mindenLetoltese();
    assert.deepEqual(tar.tranzakcio.get(tobbSor.id).tetelek.map((x) => [x.osszeg, x.sorrend, x.megjegyzes]),
      [[100, 0, null], [200, 1, 'kenyér']], 'a hiányzó sorrend a sor helye');

    // Egy másik tranzakció nem használhatja ugyanazt a sorazonosítót.
    const masik = tranzakcio({ osszeg: 100, kategoria_id: kiadas.id, tarca_id: t.id });
    masik.tetelek[0].id = tobbSor.tetelek[0].id;
    const v2 = await k.szinkron(0, [['tranzakcio', masik]]);
    assert.equal(v2.eredmenyek[0].hiba, 'Ütköző sorazonosító');

    // A szerkesztés lecseréli a sorokat (a régiek eltűnnek).
    const szerkesztett = { ...tobbSor, vegosszeg: 50, modositva: ido(1000),
      tetelek: [{ id: uuid(), kategoria_id: kiadas.id, osszeg: 50, cimkek: [] }],
      fizetesek: [{ id: uuid(), tarca_id: t.id, osszeg: 50 }] };
    assert.deepEqual(eredmenyek(await k.szinkron(0, [['tranzakcio', szerkesztett]])), ['elfogadva']);
    const { rows } = await db.query('select count(*)::int as n from penzugy.tranzakcio_tetel where tranzakcio_id = $1', [tobbSor.id]);
    assert.equal(rows[0].n, 1);
  });

  test('tárcacsoport: a tagok ismétlődés nélkül, sorrendben; ismeretlen tárca nem lehet tag', async () => {
    const a = tarca('A');
    const b = tarca('B');
    await k.szinkron(0, [['tarca', a], ['tarca', b]]);
    const cs = { id: uuid(), nev: 'Közös', modositva: ido(), torolve: false, tagok: [b.id, a.id, b.id.toUpperCase()] };
    const rossz = { id: uuid(), nev: 'Rossz', modositva: ido(), tagok: [uuid()] };
    const v = await k.szinkron(0, [['tarca_csoport', cs], ['tarca_csoport', rossz]]);
    assert.deepEqual(eredmenyek(v), ['elfogadva', 'hibas']);
    assert.equal(v.eredmenyek[1].hiba, 'Ismeretlen tárca a csoportban');
    const { tar } = await k.mindenLetoltese();
    assert.deepEqual(tar.tarca_csoport.get(cs.id).tagok, [a.id, b.id].sort());
  });

  test('A5: két szint – alkategóriás főkategória nem tehető más alá, a típus nem változik, a törlés nem akad el', async () => {
    const a = kategoria('Rezsi');
    const b = kategoria('Élelem');
    const c = kategoria('Pékáru', { szulo_id: b.id });
    const v = await k.szinkron(0, [['kategoria', a], ['kategoria', b], ['kategoria', c]]);
    assert.deepEqual(eredmenyek(v), ['elfogadva', 'elfogadva', 'elfogadva']);

    const athelyezes = await k.szinkron(0, [['kategoria', { ...b, szulo_id: a.id, modositva: ido(1000) }]]);
    assert.equal(athelyezes.eredmenyek[0].eredmeny, 'hibas');
    assert.match(athelyezes.eredmenyek[0].hiba, /alkategóriái/);

    const tipusvaltas = await k.szinkron(0, [['kategoria', { ...a, tipus: 'bevetel', modositva: ido(1000) }]]);
    assert.equal(tipusvaltas.eredmenyek[0].eredmeny, 'hibas');
    assert.match(tipusvaltas.eredmenyek[0].hiba, /típusa/);

    const torles = await k.szinkron(0, [['kategoria', { ...c, torolve: true, modositva: ido(2000) }]]);
    assert.equal(torles.eredmenyek[0].eredmeny, 'elfogadva');
    const mozgatas = await k.szinkron(0, [['kategoria', { ...b, szulo_id: a.id, modositva: ido(3000) }]]);
    assert.equal(mozgatas.eredmenyek[0].eredmeny, 'elfogadva', JSON.stringify(mozgatas.eredmenyek));
    const keso = await k.szinkron(0, [['kategoria', { ...c, nev: 'Pék', torolve: true, modositva: ido(4000) }]]);
    assert.equal(keso.eredmenyek[0].eredmeny, 'elfogadva', JSON.stringify(keso.eredmenyek));

    const sajat = await k.szinkron(0, [['kategoria', { ...a, szulo_id: a.id, modositva: ido(5000) }]]);
    assert.equal(sajat.eredmenyek[0].hiba, 'A kategória nem lehet saját maga szülője');
  });

  test('A6: az eszköz előbbre jár a szervernél → új azonosító, a feltöltése feldolgozatlan marad', async () => {
    const v1 = await k.szinkron(0, [['tarca', tarca('Bank')], ['tarca', tarca('Kp')]]);
    const id1 = v1.adatbazis;
    assert.equal(v1.ujraepites, false, 'első szinkron (azonosító nélkül): rendes válasz');
    const v2 = await k.szinkron(v1.verzio, null, { adatbazis: id1 });
    assert.equal(v2.ujraepites, false);
    assert.equal(v2.adatbazis, id1);

    // A szerver adatbázisa egy régebbi állapotra került vissza.
    await db.query('update penzugy.szinkron_szamlalo set ertek = 1');
    const uj = tarca('Új');
    const v3 = await k.szinkron(v1.verzio, [['tarca', uj]], { adatbazis: id1 });
    assert.equal(v3.ujraepites, true);
    assert.notEqual(v3.adatbazis, id1);
    assert.deepEqual(v3.eredmenyek.map((e) => [e.eredmeny, e.id, e.hiba]), [['kesobb', uj.id, 'Teljes újraszinkron szükséges']]);
    const { rows } = await db.query('select count(*)::int as n from penzugy.tarca where id = $1', [uj.id]);
    assert.equal(rows[0].n, 0, 'nem került be');

    // Egy másik eszköz a régi azonosítóval: neki is teljes újraszinkron jár, de újabb azonosító nem kell.
    const masik = await k.szinkron(0, null, { adatbazis: id1 });
    assert.equal(masik.ujraepites, true);
    assert.equal(masik.adatbazis, v3.adatbazis);
    // Az új azonosítóval rendes a válasz, és a visszaküldött adat bekerül.
    const rendes = await k.szinkron(0, [['tarca', uj]], { adatbazis: v3.adatbazis });
    assert.equal(rendes.ujraepites, false);
    assert.deepEqual(eredmenyek(rendes), ['elfogadva']);
  });

  test('B6: a jövőbeli időbélyeget a szerver a saját idejére cseréli, és a régi jövőbeli érték nem nyer', async () => {
    const ev = new Date(Date.now() + 365 * 86400_000).toISOString();
    const t = tarca('Siető óra', { modositva: ev });
    const v = await k.szinkron(0, [['tarca', t]]);
    assert.equal(v.eredmenyek[0].eredmeny, 'elfogadva');
    const { rows } = await db.query('select modositva from penzugy.tarca where id = $1', [t.id]);
    assert.ok(rows[0].modositva.getTime() < Date.now() + 120_000, String(rows[0].modositva));

    await db.query(`update penzugy.tarca set modositva = '2099-01-01 00:00:00+00' where id = $1`, [t.id]);
    const v2 = await k.szinkron(0, [['tarca', { ...t, nev: 'Javított', modositva: new Date().toISOString() }]]);
    assert.equal(v2.eredmenyek[0].eredmeny, 'elfogadva');
    const { rows: r2 } = await db.query('select nev from penzugy.tarca where id = $1', [t.id]);
    assert.equal(r2[0].nev, 'Javított');
  });

  test('lapozás: 500-nál több változás több lapon, kihagyás nélkül', async () => {
    const cimkek = Array.from({ length: 1200 }, (_, i) => cimke(`c${i}`));
    for (let i = 0; i < cimkek.length; i += 500) {
      const v = await k.szinkron(0, cimkek.slice(i, i + 500).map((c) => ['cimke', c]));
      assert.ok(v.eredmenyek.every((e) => e.eredmeny === 'elfogadva'));
    }
    const elso = await k.szinkron(0);
    assert.equal(elso.tobb, true);
    assert.equal(elso.valtozasok.cimke.length, 500);
    const { tar, verzio } = await k.mindenLetoltese();
    assert.equal(tar.cimke.size, 1200);
    assert.equal(tar.kategoria.size, 45);
    assert.equal(verzio, 1201);
  });

  test('hibás kérés: érthető hiba, nem csendes adatvesztés', async () => {
    await assert.rejects(k.szinkron(-1), /Hibás ota_verzio/);
    await assert.rejects(k.szinkron('12a'), /Hibás ota_verzio/);
    await assert.rejects(k.szinkron(0, null, { adatbazis: 'x'.repeat(65) }), /Hibás adatbázis-azonosító/);
    const sok = Array.from({ length: 501 }, () => ['cimke', cimke('x')]);
    await assert.rejects(k.szinkron(0, sok), /legfeljebb 500/);
    const szoveges = await k.szinkron('1');
    assert.equal(szoveges.ujraepites, false, 'a szöveges verziószám is jó');
    assert.equal(szoveges.verzio, 1);
  });
});
