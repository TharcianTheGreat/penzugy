// Szerveroldali (API-) tesztek egy külön teszt-adatbázison. Futtatás: ./tesztek.sh
// Ha nincs adat-teszt/config.php, kimaradnak (beállítás: FEJLESZTES.md, „Szerveroldali tesztek”).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHmac } from 'node:crypto';
import {
  ADAT_MAPPA, CONFIG, GYOKER, Kliens, PHP, VAN_TESZT_DB, alaphelyzet, bolt, cimke, ido, kategoria, phpSzkript, sql, szerverInditasa, tarca,
  tranzakcio, uuid,
} from './segito.mjs';

const biztonsagiMentesek = () =>
  readdirSync(path.join(ADAT_MAPPA, 'mentesek')).filter((f) => f.startsWith('penzugy-visszatoltes-elott-'));

/** A napi mentés a szinkronválasz elküldése után készül: megvárjuk, amíg a fájl(ok) megjelennek. */
async function mentesreVar(mappa, feltetel, ms = 5000) {
  for (let t = 0; t < ms; t += 50) {
    const talalat = existsSync(mappa) ? readdirSync(mappa).filter(feltetel) : [];
    if (talalat.length && !existsSync(path.join(mappa, talalat[0] + '.tmp'))) return talalat;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
}

/**
 * A szerver az állapotfájlt (utolso.json) a mentésfájl elkészülte UTÁN véglegesíti, ezért a fájl
 * megjelenése még nem jelenti, hogy a mentés lezárult. Megvárjuk a végleges állapotot: van benne
 * verziószám, és már nincs „folyamatban” jelzés. Időtúllépésnél null.
 */
async function mentesAllapotraVar(mappa, ms = 5000) {
  for (let t = 0; t < ms; t += 50) {
    try {
      const allapot = JSON.parse(readFileSync(path.join(mappa, 'utolso.json'), 'utf8'));
      if (Number.isInteger(allapot.verzio) && allapot.folyamatban === undefined) return allapot;
    } catch {
      // még nincs meg, vagy éppen íródik (ilyenkor egy pillanatra üres)
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return null;
}

function base32Bajtok(szoveg) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bitek = '';
  for (const c of szoveg) bitek += abc.indexOf(c).toString(2).padStart(5, '0');
  const ki = [];
  for (let i = 0; i + 8 <= bitek.length; i += 8) ki.push(parseInt(bitek.slice(i, i + 8), 2));
  return Buffer.from(ki);
}

/** A hitelesítő app kódja, ahogy a telefon számolja (a szerver kódjától függetlenül). */
function appKod(titok, eltolas = 0) {
  const lepes = Math.floor(Date.now() / 30_000) + eltolas;
  const uzenet = Buffer.alloc(8);
  uzenet.writeBigUInt64BE(BigInt(lepes));
  const h = createHmac('sha1', base32Bajtok(titok)).update(uzenet).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Egy kód, ami most biztosan nem érvényes. */
function rosszKod(titok) {
  const jok = [-2, -1, 0, 1, 2].map((e) => appKod(titok, e));
  for (let n = 0; ; n++) {
    const k = String(n).padStart(6, '0');
    if (!jok.includes(k)) return k;
  }
}

describe('API', { skip: VAN_TESZT_DB ? false : 'nincs adat-teszt/config.php' }, () => {
  let szerver;
  let fiok;

  before(async () => {
    fiok = alaphelyzet();
    szerver = await szerverInditasa();
  });
  after(() => szerver?.leallitas());

  /** Friss adatbázis és egy belépett eszköz. */
  async function ujEszkoz({ alaphelyzetbe = true } = {}) {
    if (alaphelyzetbe) alaphelyzet();
    const k = new Kliens(szerver.alap);
    await k.belepes(fiok);
    return k;
  }

  test('alap: belépés, feltöltés, letöltés', async () => {
    const k = await ujEszkoz();
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    const tr = tranzakcio({ osszeg: 1500, kategoria_id: kat.id, tarca_id: t.id });
    const v = await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr]]);
    assert.equal(v.allapot, 200, v.szoveg);
    assert.deepEqual(v.adat.eredmenyek.map((e) => e.eredmeny), ['elfogadva', 'elfogadva', 'elfogadva']);
    const { tar } = await k.mindenLetoltese();
    assert.equal(tar.tranzakcio.get(tr.id).vegosszeg, 1500);
  });

  test('A1: a később érkező boltra/címkére hivatkozó tétel is bekerül (újrapróbálás a kérés végén)', async () => {
    const k = await ujEszkoz();
    const t = tarca('Bank');
    const kat = kategoria('Pékáru');
    await k.szinkron(0, [['tarca', t], ['kategoria', kat]]);
    // Offline sorrend: a tétel korábban mentődött, a bolt és a címke csak a szerkesztésekor jött létre.
    const b = bolt('Pék');
    const c = cimke('reggeli');
    const tr = tranzakcio({ osszeg: 900, kategoria_id: kat.id, tarca_id: t.id, bolt_id: b.id, cimkek: [c.id] });
    const v = await k.szinkron(0, [['tranzakcio', tr], ['bolt', b], ['cimke', c]]);
    assert.equal(v.allapot, 200, v.szoveg);
    assert.deepEqual(v.adat.eredmenyek.map((e) => e.eredmeny), ['elfogadva', 'elfogadva', 'elfogadva']);
    assert.ok(v.adat.eredmenyek.every((e) => !('ujraprobalhato' in e)), 'belső jelző nem megy ki');

    // Ami tényleg nem létezik, az hibás marad, de a többit nem akasztja meg.
    const rossz = tranzakcio({ osszeg: 100, kategoria_id: uuid(), tarca_id: t.id });
    const v2 = await k.szinkron(0, [['tranzakcio', rossz], ['cimke', cimke('másik')]]);
    assert.deepEqual(v2.adat.eredmenyek.map((e) => e.eredmeny), ['hibas', 'elfogadva']);
    assert.equal(v2.adat.eredmenyek[0].hiba, 'Ismeretlen kategória');
  });

  test('A2: átmeneti szerverhiba (zárolási időtúllépés) → „kesobb”, nem végleges elutasítás', () => {
    const e = phpSzkript('tests/api/atmeneti.php');
    assert.equal(e.eredmeny, 'kesobb');
  });
  // Egy 1×1 képpontos PNG a fotófeltöltés tesztjeihez.
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  function fotoUrlap(id, tranzakcioId) {
    const u = new FormData();
    u.append('id', id);
    u.append('tranzakcio_id', tranzakcioId);
    u.append('letrehozva', new Date().toISOString());
    u.append('fajl', new Blob([PNG], { type: 'image/png' }), id + '.png');
    return u;
  }

  test('A4: fotó törölt vagy még ismeretlen tételhez → 409 a megkülönböztető kóddal', async () => {
    const k = await ujEszkoz();
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    const tr = tranzakcio({ osszeg: 500, kategoria_id: kat.id, tarca_id: t.id });
    await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr]]);

    const ismeretlen = await k.keres('csatolmany.php', { metodus: 'POST', urlap: fotoUrlap(uuid(), uuid()) });
    assert.equal(ismeretlen.allapot, 409);
    assert.equal(ismeretlen.adat.kod, 'ismeretlen_tranzakcio');

    await k.szinkron(0, [['tranzakcio', { ...tr, torolve: true, modositva: new Date(Date.now() + 1000).toISOString() }]]);
    const torolt = await k.keres('csatolmany.php', { metodus: 'POST', urlap: fotoUrlap(uuid(), tr.id) });
    assert.equal(torolt.allapot, 409);
    assert.equal(torolt.adat.kod, 'torolt_tranzakcio');
  });

  test('R1-3: ugyanaz a fotó két párhuzamos feltöltésben: mindkettő siker, a fájl megmarad', async () => {
    const k = await ujEszkoz();
    const t = tarca('Bank');
    const kat = kategoria('Élelem');
    const tr = tranzakcio({ osszeg: 500, kategoria_id: kat.id, tarca_id: t.id });
    await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['tranzakcio', tr]]);
    const fotoId = uuid();
    const valaszok = await Promise.all(
      [1, 2, 3].map(() => k.keres('csatolmany.php', { metodus: 'POST', urlap: fotoUrlap(fotoId, tr.id) }))
    );
    for (const v of valaszok) {
      assert.equal(v.allapot, 200, v.szoveg);
      assert.equal(v.adat.csatolmany.id, fotoId);
    }
    const kep = await k.keres('csatolmany.php?id=' + fotoId);
    assert.equal(kep.allapot, 200, 'a fotó letölthető');
    assert.equal(sql(`SELECT COUNT(*) AS db FROM csatolmany WHERE id = '${fotoId}'`)[0].db, 1);
  });
  test('A5: két szint – alkategóriás főkategória nem tehető más alá, a típus nem változik, a törlés nem akad el', async () => {
    const k = await ujEszkoz();
    const a = kategoria('Rezsi');
    const b = kategoria('Élelem');
    const c = kategoria('Pékáru', { szulo_id: b.id });
    const v = await k.szinkron(0, [['kategoria', a], ['kategoria', b], ['kategoria', c]]);
    assert.deepEqual(v.adat.eredmenyek.map((e) => e.eredmeny), ['elfogadva', 'elfogadva', 'elfogadva']);

    // B-nek élő alkategóriája van (C): A alá téve három szint lenne.
    const athelyezes = await k.szinkron(0, [['kategoria', { ...b, szulo_id: a.id, modositva: ido(1000) }]]);
    assert.equal(athelyezes.adat.eredmenyek[0].eredmeny, 'hibas');
    assert.match(athelyezes.adat.eredmenyek[0].hiba, /alkategóriái/);

    const tipusvaltas = await k.szinkron(0, [['kategoria', { ...a, tipus: 'bevetel', modositva: ido(1000) }]]);
    assert.equal(tipusvaltas.adat.eredmenyek[0].eredmeny, 'hibas');
    assert.match(tipusvaltas.adat.eredmenyek[0].hiba, /típusa/);

    // C törlése után B áthelyezhető, és egy másik eszköz későbbi törlése C-re ekkor sem akad el.
    const torles = await k.szinkron(0, [['kategoria', { ...c, torolve: true, modositva: ido(2000) }]]);
    assert.equal(torles.adat.eredmenyek[0].eredmeny, 'elfogadva');
    const mozgatas = await k.szinkron(0, [['kategoria', { ...b, szulo_id: a.id, modositva: ido(3000) }]]);
    assert.equal(mozgatas.adat.eredmenyek[0].eredmeny, 'elfogadva', mozgatas.szoveg);
    const keso = await k.szinkron(0, [['kategoria', { ...c, nev: 'Pék', torolve: true, modositva: ido(4000) }]]);
    assert.equal(keso.adat.eredmenyek[0].eredmeny, 'elfogadva', keso.szoveg);
  });

  test('A5: visszatöltés üres adatbázisba – a szülő előbb kerül be, a törölt maradványok nem akasztják meg', async () => {
    const k = await ujEszkoz();
    // Az azonosítók miatt a mentésben (azonosító szerint rendezve) az alkategóriák a szülőjük elé kerülnek.
    const fo = kategoria('Élelem', { id: 'ffffffff-0000-4000-8000-000000000001' });
    const al = kategoria('Pékáru', { id: '00000000-0000-4000-8000-000000000002', szulo_id: fo.id });
    const regi = kategoria('Régi', { id: '00000000-0000-4000-8000-000000000003' });
    const regiAl = kategoria('Régi al', { id: '00000000-0000-4000-8000-000000000004', szulo_id: regi.id });
    await k.szinkron(0, [['kategoria', fo], ['kategoria', al], ['kategoria', regi], ['kategoria', regiAl]]);
    // „Régi al” törlése után „Régi” alkategória lett: a mentésben egy törölt, háromszintű maradvány van.
    await k.szinkron(0, [['kategoria', { ...regiAl, torolve: true, modositva: ido(1000) }]]);
    const mozgatas = await k.szinkron(0, [['kategoria', { ...regi, szulo_id: fo.id, modositva: ido(2000) }]]);
    assert.equal(mozgatas.adat.eredmenyek[0].eredmeny, 'elfogadva', mozgatas.szoveg);

    const mentes = await k.keres('mentes.php');
    assert.equal(mentes.allapot, 200);
    const sajat = new Set([fo.id, al.id, regi.id, regiAl.id]);
    assert.deepEqual(
      mentes.adat.adatok.kategoria.filter((x) => sajat.has(x.id)).map((x) => x.nev),
      ['Pékáru', 'Régi', 'Régi al', 'Élelem'],
      'a mentésben a szülő a gyerekei után van'
    );

    const uj = await ujEszkoz(); // üres adatbázis, mint egy új tárhelyen
    const v = await uj.keres('mentes.php', { metodus: 'POST', adat: mentes.adat });
    assert.equal(v.allapot, 200, v.szoveg);
    const { tar } = await uj.mindenLetoltese();
    assert.equal(tar.kategoria.get(al.id).szulo_id, fo.id);
    assert.equal(tar.kategoria.get(regi.id).szulo_id, fo.id);
    assert.equal(tar.kategoria.get(regiAl.id).torolve, true);
  });

  test('A5: hibás mentés visszatöltése – semmi nem változik, és nem marad felesleges biztonsági mentés', async () => {
    const k = await ujEszkoz();
    const fo = kategoria('Élelem');
    const al = kategoria('Pékáru', { szulo_id: fo.id });
    await k.szinkron(0, [['kategoria', fo], ['kategoria', al]]);
    const mentes = (await k.keres('mentes.php')).adat;
    // Kézzel elrontott mentés: egy élő kategória egy alkategória alatt (három szint).
    mentes.adatok.kategoria.push(kategoria('Harmadik szint', { szulo_id: al.id }));
    const elotte = sql('SELECT ertek FROM szinkron_szamlalo')[0].ertek;

    const v = await k.keres('mentes.php', { metodus: 'POST', adat: mentes });
    assert.equal(v.allapot, 422, v.szoveg);
    assert.match(v.adat.hiba, /Harmadik szint/);
    assert.equal(sql('SELECT ertek FROM szinkron_szamlalo')[0].ertek, elotte, 'a számláló nem változott');
    assert.deepEqual(biztonsagiMentesek(), []);

    mentes.adatok.kategoria.pop();
    const jo = await k.keres('mentes.php', { metodus: 'POST', adat: mentes });
    assert.equal(jo.allapot, 200, jo.szoveg);
    assert.deepEqual(biztonsagiMentesek(), [jo.adat.elotte_mentes]);
  });
  test('A6: a tárhely régebbi adatbázist tölt vissza → új azonosító, teljes újraszinkron', async () => {
    const k = await ujEszkoz();
    const t = tarca('Bank');
    const v1 = await k.szinkron(0, [['tarca', t]]);
    const id1 = v1.adat.adatbazis;
    assert.match(id1, /^[0-9a-f]{8}-[0-9a-f]{4}-/);
    assert.equal(v1.adat.ujraepites, false, 'első szinkron (azonosító nélkül): rendes válasz');
    const v2 = await k.szinkron(v1.adat.verzio, null, { adatbazis: id1 });
    assert.equal(v2.adat.ujraepites, false);
    assert.equal(v2.adat.adatbazis, id1);

    // A tárhely egy régebbi adatbázist tölt vissza: a számláló a mappában feljegyzett csúcs alá esik,
    // és a tárca elveszett. Még az az eszköz is észreveszi, amelyik a visszaugrás pontja előtt jár.
    sql('UPDATE szinkron_szamlalo SET ertek = 1');
    sql(`DELETE FROM tarca WHERE id = '${t.id}'`);
    const v3 = await k.szinkron(0, null, { adatbazis: id1 });
    assert.equal(v3.adat.ujraepites, true);
    const id2 = v3.adat.adatbazis;
    assert.notEqual(id2, id1);

    // Az eszköz az új azonosítóval visszaküldi, ami nála van: a tárca visszakerül.
    const v4 = await k.szinkron(0, [['tarca', t]], { adatbazis: id2 });
    assert.equal(v4.adat.ujraepites, false);
    assert.equal(v4.adat.adatbazis, id2);
    assert.equal(v4.adat.eredmenyek[0].eredmeny, 'elfogadva');
  });

  test('A6: az eszköz előbbre jár a szervernél → a feltöltése feldolgozatlan marad', async () => {
    const k = await ujEszkoz();
    const v1 = await k.szinkron(0, [['tarca', tarca('Bank')], ['tarca', tarca('Kp')]]);
    const id1 = v1.adat.adatbazis;
    // A tárhely az adatmappát is visszaállította (a csúcsfájllal együtt): csak az eszköz tudja, hogy előbbre járt.
    unlinkSync(path.join(ADAT_MAPPA, 'szinkron-csucs.json'));
    sql('UPDATE szinkron_szamlalo SET ertek = 1');
    const uj = tarca('Új');
    const v2 = await k.szinkron(v1.adat.verzio, [['tarca', uj]], { adatbazis: id1 });
    assert.equal(v2.allapot, 200, v2.szoveg);
    assert.equal(v2.adat.ujraepites, true);
    assert.notEqual(v2.adat.adatbazis, id1);
    assert.deepEqual(v2.adat.eredmenyek.map((e) => [e.eredmeny, e.id]), [['kesobb', uj.id]]);
    assert.equal(sql(`SELECT COUNT(*) AS db FROM tarca WHERE id = '${uj.id}'`)[0].db, 0, 'nem került be');

    // Egy másik eszköz a régi azonosítóval: neki is teljes újraszinkron jár, de újabb azonosító nem kell.
    const masik = await k.szinkron(0, null, { adatbazis: id1 });
    assert.equal(masik.adat.ujraepites, true);
    assert.equal(masik.adat.adatbazis, v2.adat.adatbazis);
    // Az új azonosítóval rendes a válasz.
    const rendes = await k.szinkron(0, null, { adatbazis: v2.adat.adatbazis });
    assert.equal(rendes.adat.ujraepites, false);
  });

  test('R1-14: visszaugrás után a napi mentés nem írja felül a mai, teljesebb mentést', async () => {
    const k = await ujEszkoz();
    await k.szinkron(0, [['tarca', tarca('Bank')]]); // ez elkészíti a mai mentést (a válasz után)
    const mappa = path.join(ADAT_MAPPA, 'mentesek');
    const mai = await mentesreVar(mappa, (f) => /^penzugy-\d{4}-\d{2}-\d{2}\.json(\.gz)?$/.test(f));
    assert.equal(mai.length, 1);
    // A 10 perces szünet kikapcsolása, majd visszaugrás. Előbb megvárjuk, hogy a szerver lezárja
    // a mentést, különben a végleges állapot kiírása felülírná az alábbi módosítást.
    const allapot = await mentesAllapotraVar(mappa);
    assert.ok(allapot, 'a mentés állapota végleges');
    writeFileSync(path.join(mappa, 'utolso.json'), JSON.stringify({ ...allapot, ido: 0 }));
    sql('UPDATE szinkron_szamlalo SET ertek = 1');
    await k.szinkron(0);
    await mentesreVar(mappa, (f) => f.startsWith('penzugy-visszaugras-elott-'));
    await mentesreVar(mappa, (f) => f === mai[0]); // a mai fájl újra elkészül az új állapottal
    const fajlok = readdirSync(mappa);
    assert.equal(fajlok.filter((f) => f.startsWith('penzugy-visszaugras-elott-')).length, 1, fajlok.join(', '));
    assert.ok(fajlok.includes(mai[0]), 'a mai fájl az új állapottal újra elkészült');
  });
  test('B6: a jövőbeli időbélyeget a szerver a saját idejére cseréli, és a régi jövőbeli érték nem nyer', async () => {
    const k = await ujEszkoz();
    const ev = new Date(Date.now() + 365 * 86400_000).toISOString();
    const t = tarca('Siető óra', { modositva: ev });
    const v = await k.szinkron(0, [['tarca', t]]);
    assert.equal(v.adat.eredmenyek[0].eredmeny, 'elfogadva');
    const [tarolt] = sql(`SELECT modositva FROM tarca WHERE id = '${t.id}'`);
    assert.ok(Date.parse(tarolt.modositva.replace(' ', 'T') + 'Z') < Date.now() + 120_000, tarolt.modositva);

    // A javítás előtti állapot: a szerveren jövőbeli idő maradt. A helyes órájú javítás felülírja.
    sql(`UPDATE tarca SET modositva = '2099-01-01 00:00:00.000' WHERE id = '${t.id}'`);
    const v2 = await k.szinkron(0, [['tarca', { ...t, nev: 'Javított', modositva: new Date().toISOString() }]]);
    assert.equal(v2.adat.eredmenyek[0].eredmeny, 'elfogadva');
    assert.equal(sql(`SELECT nev FROM tarca WHERE id = '${t.id}'`)[0].nev, 'Javított');
  });

  test('B4: a CSV-ben nem szerepel a törölt címke', async () => {
    const k = await ujEszkoz();
    const t = tarca('Bank');
    const kat = kategoria('Játék');
    const elo = cimke('marad');
    const torolt = cimke('torlendo');
    const tr = tranzakcio({ osszeg: 500, kategoria_id: kat.id, tarca_id: t.id, cimkek: [elo.id, torolt.id] });
    await k.szinkron(0, [['tarca', t], ['kategoria', kat], ['cimke', elo], ['cimke', torolt], ['tranzakcio', tr]]);
    await k.szinkron(0, [['cimke', { ...torolt, torolve: true, modositva: new Date().toISOString() }]]);
    const csv = await k.keres('export.php');
    assert.equal(csv.allapot, 200);
    assert.match(csv.szoveg, /marad/);
    assert.doesNotMatch(csv.szoveg, /torlendo/);
  });
  test('D2: a böngészőbe beírt API-cím (az app fejléce nélkül) nem ad ki adatot', async () => {
    const k = await ujEszkoz();
    for (const utvonal of ['mentes.php', 'szinkron.php?ota_verzio=0', 'export.php', 'en.php', 'eszkozok.php']) {
      const v = await fetch(`${szerver.alap}/api/${utvonal}`, { headers: { Cookie: k.suti } });
      assert.equal(v.status, 403, utvonal);
      assert.match(await v.text(), /csak az appból/);
    }
    // Az app fejlécével megy.
    assert.equal((await k.keres('mentes.php')).allapot, 200);
  });

  test('D1: eszközlista, egy eszköz és minden más eszköz kiléptetése', async () => {
    const tablet = await ujEszkoz();
    const telefon = await ujEszkoz({ alaphelyzetbe: false });
    const gep = await ujEszkoz({ alaphelyzetbe: false });
    const lista = (await tablet.keres('eszkozok.php')).adat.eszkozok;
    assert.equal(lista.length, 3);
    assert.equal(lista.filter((e) => e.ez).length, 1);

    // A saját eszköz nem léptethető ki innen (arra a Kilépés gomb való).
    const sajat = lista.find((e) => e.ez);
    assert.equal((await tablet.keres('eszkozok.php', { metodus: 'POST', adat: { id: sajat.id } })).allapot, 400);

    const telefonId = (await telefon.keres('eszkozok.php')).adat.eszkozok.find((e) => e.ez).id;
    const v = await tablet.keres('eszkozok.php', { metodus: 'POST', adat: { id: telefonId } });
    assert.equal(v.adat.kileptetve, 1);
    assert.equal((await telefon.keres('en.php')).allapot, 401);
    assert.equal((await gep.keres('en.php')).allapot, 200);

    const v2 = await tablet.keres('eszkozok.php', { metodus: 'POST', adat: { mindenMas: true } });
    assert.equal(v2.adat.kileptetve, 1);
    assert.equal((await gep.keres('en.php')).allapot, 401);
    assert.equal((await tablet.keres('en.php')).allapot, 200);
  });

  test('D1: jelszócsere után minden eszköz kilép', async () => {
    const tablet = await ujEszkoz();
    const ujJelszo = 'uj-teszt-jelszo-456';
    const ki = execFileSync(PHP, [path.join(GYOKER, 'bin/felhasznalo.php'), fiok.email], {
      env: { ...process.env, PENZUGY_CONFIG: CONFIG },
      input: `${ujJelszo}\n${ujJelszo}\n`,
    }).toString();
    assert.match(ki, /1 eszköz kiléptetve/);
    assert.equal((await tablet.keres('en.php')).allapot, 401);
    const ujra = new Kliens(szerver.alap);
    await ujra.belepes({ email: fiok.email, jelszo: ujJelszo });
    assert.equal((await ujra.keres('en.php')).allapot, 200);
    fiok = alaphelyzet(); // a többi teszt az eredeti jelszóval lép be
  });

  test('D3: webgyökéren belüli adatmappánál a program létrehozza a tiltó .htaccess-t', () => {
    const htaccess = path.join(ADAT_MAPPA, '.htaccess');
    const index = path.join(ADAT_MAPPA, 'index.html');
    // Mindig tiszta lappal: egy korábbi futásból megmaradt fájl mellé a program nem írna újat,
    // és a teszt a régi tartalmat ellenőrizné. (Az adat-teszt mappa csak a teszteké.)
    const torles = () => {
      for (const f of [htaccess, index]) {
        try {
          unlinkSync(f);
        } catch {
          // nincs ilyen fájl
        }
      }
    };
    torles();
    try {
      // Parancssorból (webgyökér nélkül) a program nem ír védőfájlokat az adatmappába.
      const nelkul = phpSzkript('tests/api/webgyoker.php', 'gyoker-nelkul');
      assert.equal(nelkul.webgyokerben, false);
      assert.equal(nelkul.htaccess, null);
      assert.equal(nelkul.index, false);
      // Webgyökéren belül viszont létrehozza őket.
      const e = phpSzkript('tests/api/webgyoker.php');
      assert.equal(e.webgyokerben, true);
      assert.match(e.htaccess, /Require all denied/);
      assert.match(e.htaccess, /Deny from all/);
      assert.equal(e.index, true);
    } finally {
      torles();
    }
  });
  test('E1: a napi mentés a válasz után, darabonként készül, és érvényes, tömörített JSON', async () => {
    const k = await ujEszkoz();
    const mappa = path.join(ADAT_MAPPA, 'mentesek');
    const v = await k.szinkron(0, [['tarca', tarca('Bank')], ['tarca', tarca('Készpénz')]]);
    assert.equal(v.allapot, 200);
    assert.equal(v.adat.eredmenyek.length, 2);
    const [nev] = await mentesreVar(mappa, (f) => /^penzugy-\d{4}-\d{2}-\d{2}\.json(\.gz)?$/.test(f));
    assert.ok(nev, 'elkészült a napi mentés');
    const nyers = readFileSync(path.join(mappa, nev));
    const mentes = JSON.parse((nev.endsWith('.gz') ? gunzipSync(nyers) : nyers).toString());
    assert.equal(mentes.formatum, 'penzugy-mentes');
    assert.equal(mentes.darabszam.tarca, 2);
    assert.deepEqual(mentes.adatok.tarca.map((t) => t.nev).sort(), ['Bank', 'Készpénz']);
    assert.equal(mentes.darabszam.kategoria, mentes.adatok.kategoria.length);
    assert.ok(await mentesAllapotraVar(mappa), 'a mentés lezárult: az állapotfájlban nem maradt „folyamatban” jelzés');
  });

  test('E1: letöltött mentés pontos mérettel, és tömörítve visszatölthető', async () => {
    const k = await ujEszkoz();
    await k.szinkron(0, [['tarca', tarca('Bank')]]);
    const le = await k.keres('mentes.php');
    assert.equal(le.allapot, 200);
    assert.equal(Number(le.fejlecek.get('content-length')), Buffer.byteLength(le.szoveg));
    const mentes = JSON.parse(le.szoveg);
    assert.equal(mentes.darabszam.tarca, 1);

    // Közben új tárca jön, amit a visszatöltés töröltnek jelöl.
    await k.szinkron(0, [['tarca', tarca('Később')]]);
    const fej = { 'X-Requested-With': 'penzugy', 'Content-Type': 'application/json', Cookie: k.suti };
    const vissza = await fetch(`${szerver.alap}/api/mentes.php`, {
      method: 'POST',
      headers: { ...fej, 'X-Tomorites': 'gzip' },
      body: gzipSync(Buffer.from(le.szoveg)),
    });
    const eredmeny = await vissza.json();
    assert.equal(vissza.status, 200, JSON.stringify(eredmeny));
    assert.equal(eredmeny.darabszam.tarca, 1);
    assert.equal(eredmeny.torolve, 1);

    const serult = await fetch(`${szerver.alap}/api/mentes.php`, {
      method: 'POST',
      headers: { ...fej, 'X-Tomorites': 'gzip' },
      body: 'nem gzip',
    });
    assert.equal(serult.status, 400);
  });

  // Kétlépcsős belépés ------------------------------------------------------------------------

  const ketlepcsos = (k, adat) => k.keres('ketlepcsos.php', { metodus: 'POST', adat });
  const belepesKoddal = (k, kod) =>
    k.keres('belepes.php', { metodus: 'POST', adat: { email: fiok.email, jelszo: fiok.jelszo, eszkoz_nev: 'teszt', kod } });

  async function bekapcsolas(k) {
    const ind = await ketlepcsos(k, { muvelet: 'inditas', jelszo: fiok.jelszo });
    assert.equal(ind.allapot, 200, ind.szoveg);
    const elsoKod = appKod(ind.adat.titok);
    const meg = await ketlepcsos(k, { muvelet: 'megerosites', kod: elsoKod });
    assert.equal(meg.allapot, 200, meg.szoveg);
    return { titok: ind.adat.titok, kodok: meg.adat.tartalekkodok, elsoKod };
  }

  test('2FA: bekapcsolás, belépés kóddal; ugyanaz a kód és tartalékkód csak egyszer jó', async () => {
    const tablet = await ujEszkoz();
    assert.deepEqual((await tablet.keres('ketlepcsos.php')).adat, { aktiv: false, tartalek_maradt: 0 });

    // Hibás jelszóra 403 (nem 401: az app attól kiléptetné az eszközt), és az eszköz belépve marad.
    assert.equal((await ketlepcsos(tablet, { muvelet: 'inditas', jelszo: 'rossz-jelszo' })).allapot, 403);
    assert.equal((await tablet.keres('en.php')).allapot, 200);

    const ind = await ketlepcsos(tablet, { muvelet: 'inditas', jelszo: fiok.jelszo });
    assert.match(ind.adat.titok, /^[A-Z2-7]{32}$/);
    assert.ok(ind.adat.uri.startsWith('otpauth://totp/Penzugy'));
    assert.ok(ind.adat.uri.includes('secret=' + ind.adat.titok));
    // Megerősítés előtt a titok még nem él: kód nélkül is be lehet lépni.
    await new Kliens(szerver.alap).belepes(fiok);

    assert.equal((await ketlepcsos(tablet, { muvelet: 'megerosites', kod: rosszKod(ind.adat.titok) })).allapot, 403);
    const elsoKod = appKod(ind.adat.titok);
    const meg = await ketlepcsos(tablet, { muvelet: 'megerosites', kod: elsoKod });
    assert.equal(meg.allapot, 200, meg.szoveg);
    const kodok = meg.adat.tartalekkodok;
    assert.equal(kodok.length, 10);
    for (const k of kodok) assert.match(k, /^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$/);
    assert.deepEqual((await tablet.keres('ketlepcsos.php')).adat, { aktiv: true, tartalek_maradt: 10 });
    // A szerver a tartalékkódokat csak hash-elve tárolja.
    const tarolt = sql('SELECT kod_hash FROM tartalek_kod');
    assert.ok(tarolt.every((sor) => /^[0-9a-f]{64}$/.test(sor.kod_hash) && !kodok.includes(sor.kod_hash)));

    // Új eszköz: a jelszó után kód kell, addig nincs belépés (süti sem).
    const telefon = new Kliens(szerver.alap);
    let v = await belepesKoddal(telefon, undefined);
    assert.equal(v.allapot, 401);
    assert.equal(v.adat.kell_kod, true);
    assert.equal(telefon.suti, '');
    // A bekapcsoláskor beírt kód már nem jó (nem lehet újra felhasználni).
    v = await belepesKoddal(telefon, elsoKod);
    assert.equal(v.allapot, 401);
    assert.equal(v.adat.kell_kod, true);
    v = await belepesKoddal(telefon, appKod(ind.adat.titok, 1));
    assert.equal(v.allapot, 200, v.szoveg);
    assert.equal(v.adat.tartalek_maradt, undefined);
    assert.equal((await telefon.keres('en.php')).allapot, 200);

    // Tartalékkód: nagybetűvel, szóközzel is jó, de csak egyszer.
    const gep = new Kliens(szerver.alap);
    v = await belepesKoddal(gep, kodok[0].toUpperCase().replace('-', ' '));
    assert.equal(v.allapot, 200, v.szoveg);
    assert.equal(v.adat.tartalek_maradt, 9);
    assert.equal((await belepesKoddal(new Kliens(szerver.alap), kodok[0])).allapot, 401);

    // Új tartalékkódok: a régiek érvénytelenek lesznek.
    const uj = await ketlepcsos(tablet, { muvelet: 'uj_tartalek', jelszo: fiok.jelszo });
    assert.equal(uj.adat.tartalekkodok.length, 10);
    assert.equal((await belepesKoddal(new Kliens(szerver.alap), kodok[1])).allapot, 401);
    assert.equal((await belepesKoddal(new Kliens(szerver.alap), uj.adat.tartalekkodok[1])).allapot, 200);

    // A már belépett eszközök belépve maradnak.
    assert.equal((await tablet.keres('en.php')).allapot, 200);
  });

  test('2FA: hibás kódok után zárolás; a napi korlát a 15 perces ablakon túl is él', async () => {
    const tablet = await ujEszkoz();
    const { titok } = await bekapcsolas(tablet);
    for (let i = 0; i < 5; i++) {
      assert.equal((await belepesKoddal(new Kliens(szerver.alap), rosszKod(titok))).allapot, 401);
    }
    // Ötödik hiba után a helyes kód sem jó egy ideig.
    let v = await belepesKoddal(new Kliens(szerver.alap), appKod(titok, 1));
    assert.equal(v.allapot, 429);
    assert.ok(Number(v.fejlecek.get('retry-after')) > 0);

    // Két órával korábbi hibák: a 15 perces zár már nem él, de naponta legfeljebb 20 hibás kód lehet.
    // (A korábbi sikeres belépés még korábbra kerül: az előtte lévő hibák nem számítanának.)
    sql('UPDATE belepes_probalkozas SET idopont = UTC_TIMESTAMP() - INTERVAL 3 HOUR WHERE sikeres = 1');
    sql('UPDATE belepes_probalkozas SET idopont = UTC_TIMESTAMP() - INTERVAL 2 HOUR WHERE sikeres = 0');
    const ertekek = Array.from({ length: 15 }, () => `('${fiok.email}', '10.0.0.9', UTC_TIMESTAMP() - INTERVAL 2 HOUR, 0, 1)`);
    sql(`INSERT INTO belepes_probalkozas (email, ip, idopont, sikeres, kod_hiba) VALUES ${ertekek.join(', ')}`);
    v = await belepesKoddal(new Kliens(szerver.alap), appKod(titok, 1));
    assert.equal(v.allapot, 429);
    assert.match(v.adat.hiba, /óra múlva/);

    // Egy nap után újra lehet.
    sql('UPDATE belepes_probalkozas SET idopont = UTC_TIMESTAMP() - INTERVAL 25 HOUR');
    v = await belepesKoddal(new Kliens(szerver.alap), appKod(titok, 1));
    assert.equal(v.allapot, 200, v.szoveg);
  });

  test('2FA: kikapcsolás jelszóval és kóddal, és vészkikapcsolás parancssorból', async () => {
    const tablet = await ujEszkoz();
    const { kodok } = await bekapcsolas(tablet);
    assert.equal((await ketlepcsos(tablet, { muvelet: 'kikapcsolas', jelszo: fiok.jelszo, kod: 'rossz' })).allapot, 403);
    assert.equal((await ketlepcsos(tablet, { muvelet: 'kikapcsolas', jelszo: 'rossz-jelszo', kod: kodok[0] })).allapot, 403);
    const ki = await ketlepcsos(tablet, { muvelet: 'kikapcsolas', jelszo: fiok.jelszo, kod: kodok[0] });
    assert.equal(ki.allapot, 200, ki.szoveg);
    assert.deepEqual((await tablet.keres('ketlepcsos.php')).adat, { aktiv: false, tartalek_maradt: 0 });
    assert.equal(sql('SELECT COUNT(*) AS db FROM tartalek_kod')[0].db, 0);
    await new Kliens(szerver.alap).belepes(fiok);

    // Ha a telefon és a tartalékkódok is elvesztek: parancssorból (vagy SQL-lel) kikapcsolható.
    await bekapcsolas(tablet);
    await assert.rejects(new Kliens(szerver.alap).belepes(fiok));
    const kimenet = execFileSync(PHP, [path.join(GYOKER, 'bin/felhasznalo.php'), fiok.email, '--ketlepcsos-ki'], {
      env: { ...process.env, PENZUGY_CONFIG: CONFIG },
    }).toString();
    assert.match(kimenet, /kikapcsolva/);
    await new Kliens(szerver.alap).belepes(fiok);
  });

  test('2FA: frissítetlen adatbázis (sql/004 nélkül) → érthető 503-as hiba', async () => {
    await ujEszkoz();
    sql('ALTER TABLE felhasznalo DROP COLUMN totp_aktiv');
    const v = await belepesKoddal(new Kliens(szerver.alap), undefined);
    assert.equal(v.allapot, 503);
    assert.match(v.adat.hiba, /004_ketlepcsos/);
    fiok = alaphelyzet();
  });
});
