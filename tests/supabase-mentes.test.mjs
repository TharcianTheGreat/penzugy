// Mentés, visszatöltés és napi pillanatkép a Supabase-en.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ujAdatbazis, ujFelhasznalo, hivas, mint } from './supabase/kornyezet.mjs';
import { Eszkoz, ido, kategoria, tarca, tranzakcio, cimke, uuid } from './supabase/adatok.mjs';

describe('Supabase: mentés és visszatöltés', () => {
  let db;
  let k;
  let kie;
  const mentes = () => hivas(db, kie, 'mentes_letoltes');
  const visszatoltes = (m) => hivas(db, kie, 'mentes_visszatoltes', m);
  const szamlalo = async () => (await db.query('select ertek from penzugy.szinkron_szamlalo')).rows[0].ertek;
  const taroltMentesek = async () => (await db.query('select tipus, szerver_verzio from penzugy.mentes order by id')).rows;

  beforeEach(async () => {
    db = await ujAdatbazis();
    kie = { felhasznalo: await ujFelhasznalo(db) };
    k = new Eszkoz(db, kie.felhasznalo);
  });

  test('a mentés formája: minden tábla, a törölt rekordok is, a gyerekelemekkel', async () => {
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    const tr = tranzakcio({ osszeg: 700, kategoria_id: kat.id, tarca_id: t.id });
    const torolt = cimke('régi', { torolve: true });
    await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr], ['cimke', torolt]]);
    const m = await mentes();
    assert.equal(m.formatum, 'penzugy-mentes');
    assert.equal(m.formatum_verzio, 1);
    assert.equal(m.sema_verzio, 5);
    assert.equal(m.szerver_verzio, 5);
    assert.match(m.keszult, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.deepEqual(Object.keys(m.adatok), ['bolt', 'tarca', 'cimke', 'atvezetes', 'kategoria', 'csatolmany', 'tranzakcio', 'tarca_csoport'].sort((a, b) => a.length - b.length || a.localeCompare(b)));
    assert.deepEqual(m.darabszam, { tarca: 1, kategoria: 46, cimke: 1, bolt: 0, tarca_csoport: 0, tranzakcio: 1, atvezetes: 0, csatolmany: 0 });
    assert.deepEqual(m.adatok.tarca[0], t);
    assert.equal(m.adatok.cimke[0].torolve, true);
    assert.deepEqual(m.adatok.tranzakcio[0].tetelek.map((x) => x.osszeg), [700]);
    assert.ok(!('szerver_verzio' in m.adatok.tarca[0]));
  });

  test('visszatöltés: minden rekord új verziót kap, ami nincs a mentésben, törölt lesz, az eszköz szinkronnal értesül', async () => {
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    const tr = tranzakcio({ osszeg: 700, kategoria_id: kat.id, tarca_id: t.id });
    const v1 = await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr]]);
    const m = await mentes();
    // A mentés után: egy új tárca és a tranzakció módosítása.
    const kesobbi = tarca('Később');
    await k.szinkron(0, [['tarca', kesobbi], ['tranzakcio', { ...tr, megjegyzes: 'módosítva', modositva: ido(1000) }]]);

    const e = await visszatoltes(m);
    assert.equal(e.darabszam.tarca, 1);
    assert.equal(e.darabszam.kategoria, 46);
    assert.equal(e.torolve, 1, 'a később létrehozott tárca törölt lett');
    assert.equal(e.verzio, await szamlalo());
    assert.ok(Number.isInteger(e.elotte_mentes));

    const { tar } = await k.mindenLetoltese(v1.verzio);
    assert.equal(tar.tarca.get(kesobbi.id).torolve, true);
    assert.equal(tar.tranzakcio.get(tr.id).megjegyzes, null, 'a mentés állapota jött vissza');
    // A visszatöltés a legfrissebb módosítás: a régebbi eszközös szerkesztés nem írja felül.
    const regi = await k.szinkron(0, [['tranzakcio', { ...tr, megjegyzes: 'régi szerkesztés', modositva: ido(-60_000) }]]);
    assert.equal(regi.eredmenyek[0].eredmeny, 'regebbi');

    // A visszatöltés előtti állapot megmaradt.
    const { rows } = await db.query('select tartalom from penzugy.mentes where id = $1', [e.elotte_mentes]);
    assert.equal(rows[0].tartalom.adatok.tarca.length, 2);
  });

  test('A5: visszatöltés üres adatbázisba – a szülő előbb kerül be, a törölt maradványok nem akasztják meg', async () => {
    const fo = kategoria('Élelem', { id: 'ffffffff-0000-4000-8000-000000000001' });
    const al = kategoria('Pékáru', { id: '00000000-0000-4000-8000-000000000002', szulo_id: fo.id });
    const regi = kategoria('Régi', { id: '00000000-0000-4000-8000-000000000003' });
    const regiAl = kategoria('Régi al', { id: '00000000-0000-4000-8000-000000000004', szulo_id: regi.id });
    await k.szinkron(0, [['kategoria', fo], ['kategoria', al], ['kategoria', regi], ['kategoria', regiAl]]);
    await k.szinkron(0, [['kategoria', { ...regiAl, torolve: true, modositva: ido(1000) }]]);
    const mozgatas = await k.szinkron(0, [['kategoria', { ...regi, szulo_id: fo.id, modositva: ido(2000) }]]);
    assert.equal(mozgatas.eredmenyek[0].eredmeny, 'elfogadva');

    const m = await mentes();
    const sajat = new Set([fo.id, al.id, regi.id, regiAl.id]);
    assert.deepEqual(m.adatok.kategoria.filter((x) => sajat.has(x.id)).map((x) => x.nev),
      ['Pékáru', 'Régi', 'Régi al', 'Élelem'], 'a mentésben a szülő a gyerekei után van');

    // Új, üres adatbázis (mint egy új Supabase-projekt).
    db = await ujAdatbazis();
    kie = { felhasznalo: await ujFelhasznalo(db) };
    k = new Eszkoz(db, kie.felhasznalo);
    await visszatoltes(m);
    const { tar } = await k.mindenLetoltese();
    assert.equal(tar.kategoria.get(al.id).szulo_id, fo.id);
    assert.equal(tar.kategoria.get(regi.id).szulo_id, fo.id);
    assert.equal(tar.kategoria.get(regiAl.id).torolve, true);
  });

  test('A5: hibás mentés – érthető hiba, semmi nem változik, biztonsági mentés sem marad', async () => {
    const fo = kategoria('Élelem');
    const al = kategoria('Pékáru', { szulo_id: fo.id });
    await k.szinkron(0, [['kategoria', fo], ['kategoria', al]]);
    const m = await mentes();
    m.adatok.kategoria.push(kategoria('Harmadik szint', { szulo_id: al.id }));
    const elotte = await szamlalo();
    await assert.rejects(visszatoltes(m), /Harmadik szint/);
    assert.equal(await szamlalo(), elotte, 'a számláló nem változott');
    assert.deepEqual((await taroltMentesek()).map((x) => x.tipus), ['napi'], 'nincs felesleges biztonsági mentés');

    m.adatok.kategoria.pop();
    const jo = await visszatoltes(m);
    assert.deepEqual((await taroltMentesek()).map((x) => x.tipus), ['napi', 'visszatoltes_elott']);
    assert.ok(jo.verzio > elotte);
  });

  test('hibás mentésfájlok: érthető üzenet a rekord helyével', async () => {
    const m = await mentes();
    await assert.rejects(visszatoltes({ formatum: 'mas' }), /nem a pénzügyi program mentésfájlja/);
    await assert.rejects(visszatoltes({ ...m, formatum_verzio: 2 }), /Ismeretlen mentésformátum-verzió/);
    await assert.rejects(visszatoltes({ ...m, sema_verzio: 6 }), /újabb változatából/);
    await assert.rejects(visszatoltes({ ...m, adatok: null }), /hiányoznak az adatok/);
    await assert.rejects(visszatoltes({ ...m, adatok: { ...m.adatok, tarca: {} } }), /Hibás lista a mentésben: tarca/);
    const rosszTarca = { ...m, adatok: { ...m.adatok, tarca: [tarca('Jó'), { ...tarca('Rossz'), tipus: 'arany' }] } };
    await assert.rejects(visszatoltes(rosszTarca), /tarca, 2\. rekord: Ismeretlen érték: tipus/);
    const dupla = tarca('Dupla');
    await assert.rejects(visszatoltes({ ...m, adatok: { ...m.adatok, tarca: [dupla, dupla] } }), /tarca, 2\. rekord: Ismétlődő azonosító/);
    const tr = tranzakcio({ osszeg: 5, kategoria_id: uuid(), tarca_id: uuid() });
    await assert.rejects(visszatoltes({ ...m, adatok: { ...m.adatok, tranzakcio: [tr] } }), /tranzakcio, 1\. rekord: Ismeretlen/);
    assert.deepEqual(await taroltMentesek(), []);
  });

  test('a régi, PHP-s program mentése (4-es séma) visszatölthető', async () => {
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    const regiMentes = {
      formatum: 'penzugy-mentes', formatum_verzio: 1, sema_verzio: 4, szerver_verzio: 120, keszult: '2026-12-20T10:00:00Z',
      adatok: {
        tarca: [t], kategoria: [kat], cimke: [], bolt: [], tarca_csoport: [], atvezetes: [], csatolmany: [],
        tranzakcio: [tranzakcio({ osszeg: 1990, kategoria_id: kat.id, tarca_id: t.id })],
      },
      darabszam: { tarca: 1 },
    };
    const e = await visszatoltes(regiMentes);
    assert.equal(e.darabszam.tranzakcio, 1);
    assert.equal(e.torolve, 45, 'az alapkategóriák, amik a régi mentésben nincsenek, törölt lettek');
    const { tar } = await k.mindenLetoltese();
    assert.equal([...tar.tranzakcio.values()][0].vegosszeg, 1990);
  });

  test('csak a jogosult, belépett felhasználó menthet és tölthet vissza', async () => {
    const m = await mentes();
    for (const nev of ['mentes_letoltes', 'mentesek']) {
      await assert.rejects(hivas(db, {}, nev), /permission denied/);
    }
    await assert.rejects(hivas(db, {}, 'mentes_visszatoltes', m), /permission denied/);
    const idegen = await ujFelhasznalo(db, { jogosult: false });
    await assert.rejects(hivas(db, { felhasznalo: idegen }, 'mentes_visszatoltes', m), /nincs hozzáférés/);
    await assert.rejects(hivas(db, { felhasznalo: idegen }, 'mentes_letoltes'), /nincs hozzáférés/);
  });

  test('napi pillanatkép: szinkronkor, ha változott az adat, legfeljebb 10 percenként, 30 nap marad', async () => {
    await k.szinkron(0); // nincs változás az induló állapothoz képest, de még nincs pillanatkép
    assert.deepEqual(await taroltMentesek(), [{ tipus: 'napi', szerver_verzio: 1 }]);
    await k.szinkron(0);
    assert.equal((await taroltMentesek()).length, 1, 'változás nélkül nem készül új');

    await k.szinkron(0, [['tarca', tarca('Bank')]]);
    assert.deepEqual(await taroltMentesek(), [{ tipus: 'napi', szerver_verzio: 1 }], '10 percen belül nem frissül');
    await db.query(`update penzugy.mentes set keszult = now() - interval '11 minutes'`);
    await k.szinkron(0);
    assert.deepEqual(await taroltMentesek(), [{ tipus: 'napi', szerver_verzio: 2 }], 'a mai pillanatkép frissült');

    // Régi napok: a legutóbbi 30 marad meg.
    await db.query(`update penzugy.mentes set nap = nap - 1, szerver_verzio = 0`);
    await db.query(`insert into penzugy.mentes (tipus, nap, szerver_verzio, darabszam, tartalom)
                    select 'napi', current_date - 1 - n, 0, '{}', '{}' from generate_series(1, 35) n`);
    await k.szinkron(0);
    const { rows } = await db.query(`select count(*)::int as n, max(nap) = (now() at time zone 'Europe/Budapest')::date as mai
                                       from penzugy.mentes where tipus = 'napi'`);
    assert.deepEqual(rows[0], { n: 30, mai: true });

    const lista = await hivas(db, kie, 'mentesek');
    assert.equal(lista.length, 30);
    assert.equal(lista[0].szerver_verzio, 2);
    assert.ok(!('tartalom' in lista[0]));
    const allapot = await hivas(db, kie, 'allapot');
    assert.equal(allapot.mentesek.darab, 30);
    assert.equal(allapot.mentesek.legutobbi.length, 5);
  });

  test('R1-14: visszaugrás után a napi pillanatkép nem írja felül a mai, teljesebb mentést', async () => {
    await k.szinkron(0, [['tarca', tarca('Bank')], ['tarca', tarca('Kp')]]);
    assert.deepEqual(await taroltMentesek(), [{ tipus: 'napi', szerver_verzio: 3 }]);
    await db.query(`update penzugy.mentes set keszult = now() - interval '11 minutes'`);
    await db.query('update penzugy.szinkron_szamlalo set ertek = 1');
    await k.szinkron(0);
    assert.deepEqual(await taroltMentesek(), [
      { tipus: 'visszaugras_elott', szerver_verzio: 3 },
      { tipus: 'napi', szerver_verzio: 1 },
    ]);
  });

  test('egy tárolt mentés letölthető és visszatölthető', async () => {
    const t = tarca('Bank');
    await k.szinkron(0, [['tarca', t]]);
    const [{ id }] = (await db.query(`select id from penzugy.mentes where tipus = 'napi'`)).rows;
    await assert.rejects(mint(db, {}, 'select public.mentes_tartalom($1) as t', [id]), /permission denied/);
    await assert.rejects(mint(db, kie, 'select public.mentes_tartalom($1) as t', [id + 1000]), /Nincs ilyen mentés/);
    const m = (await mint(db, kie, 'select public.mentes_tartalom($1) as t', [id])).rows[0].t;
    assert.equal(m.adatok.tarca[0].id, t.id);
    await k.szinkron(0, [['tarca', { ...t, torolve: true, modositva: ido(1000) }]]);
    await visszatoltes(m);
    const { tar } = await k.mindenLetoltese();
    assert.equal(tar.tarca.get(t.id).torolve, false);
  });
});
