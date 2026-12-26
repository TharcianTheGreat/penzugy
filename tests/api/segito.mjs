// Az API-tesztek közös segédje: a teszt-adatbázis alaphelyzetbe állítása, a PHP-szerver indítása,
// belépés, kérések és tesztadatok. A tesztek csak akkor futnak, ha van adat-teszt/config.php
// (beállítás: FEJLESZTES.md, „Szerveroldali tesztek”). A valódi adatbázishoz nem nyúlnak.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GYOKER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CONFIG = path.join(GYOKER, 'adat-teszt/config.php');
export const ADAT_MAPPA = path.join(GYOKER, 'adat-teszt');
export const VAN_TESZT_DB = existsSync(CONFIG);

export const PHP = process.env.PHP ?? 'php';
const KORNYEZET = { ...process.env, PENZUGY_CONFIG: CONFIG };

/** Üres teszt-adatbázis a sémával és egy tesztfelhasználóval. */
export function alaphelyzet() {
  const ki = execFileSync(PHP, [path.join(GYOKER, 'tests/api/alaphelyzet.php')], { env: KORNYEZET });
  return JSON.parse(ki.toString().trim().split('\n').pop());
}

/** Közvetlen SQL a teszt-adatbázison (pl. tárhely-oldali visszaállítás szimulálására). */
export function sql(utasitas) {
  const ki = execFileSync(PHP, [path.join(GYOKER, 'tests/api/sql.php'), utasitas], { env: KORNYEZET });
  return JSON.parse(ki.toString());
}

/** Egy PHP-szkript futtatása a tesztkonfigurációval; a kimenete JSON-ként. */
export function phpSzkript(fajl, ...argumentumok) {
  const ki = execFileSync(PHP, [path.join(GYOKER, fajl), ...argumentumok], { env: KORNYEZET });
  return JSON.parse(ki.toString());
}

const varj = (ms) => new Promise((r) => setTimeout(r, ms));

/** A beépített PHP-szerver a public/ mappával, a tesztkonfigurációval. */
export async function szerverInditasa() {
  const port = 8100 + (process.pid % 800);
  const folyamat = spawn(PHP, ['-S', `127.0.0.1:${port}`, '-t', path.join(GYOKER, 'public')], {
    // Több feldolgozó, hogy a párhuzamos kérések tényleg egyszerre fussanak (mint a tárhelyen).
    env: { ...KORNYEZET, PHP_CLI_SERVER_WORKERS: '4' },
    stdio: ['ignore', 'ignore', 'pipe'],
    detached: true, // saját folyamatcsoport: a leállítás a feldolgozókat is viszi
  });
  let naplo = '';
  folyamat.stderr.on('data', (d) => (naplo += d));
  const leallitas = () => {
    try {
      process.kill(-folyamat.pid, 'SIGTERM');
    } catch {
      // már leállt
    }
    folyamat.stderr.destroy();
  };
  const alap = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(alap + '/api/en.php');
      return { alap, leallitas, naplo: () => naplo };
    } catch {
      await varj(100);
    }
  }
  leallitas();
  throw new Error('A PHP-szerver nem indult el: ' + naplo);
}

/** Egy „eszköz”: saját sütivel (eszköztokennel), mint egy tablet vagy egy böngésző. */
export class Kliens {
  constructor(alap) {
    this.alap = alap;
    this.suti = '';
  }

  async keres(utvonal, { metodus = 'GET', adat, urlap, fejlec = {} } = {}) {
    const h = { 'X-Requested-With': 'penzugy', ...fejlec };
    if (this.suti) h.Cookie = this.suti;
    let body;
    if (adat !== undefined) {
      h['Content-Type'] = 'application/json';
      body = JSON.stringify(adat);
    }
    if (urlap) body = urlap;
    const v = await fetch(this.alap + '/api/' + utvonal, { method: metodus, headers: h, body });
    for (const c of v.headers.getSetCookie?.() ?? []) {
      const m = /^penzugy_token=([^;]*)/.exec(c);
      if (m) this.suti = m[1] ? `penzugy_token=${m[1]}` : '';
    }
    const szoveg = await v.text();
    let json = null;
    try {
      json = JSON.parse(szoveg);
    } catch {
      // nem JSON (pl. fájlletöltés)
    }
    return { allapot: v.status, adat: json, szoveg, fejlecek: v.headers };
  }

  async belepes({ email, jelszo }) {
    const v = await this.keres('belepes.php', { metodus: 'POST', adat: { email, jelszo, eszkoz_nev: 'teszt' } });
    if (v.allapot !== 200) throw new Error('Belépés sikertelen: ' + v.szoveg);
    return v;
  }

  /**
   * Egy szinkronkérés: valtozasok = [[tipus, adat], …] vagy null (csak letöltés).
   * Az adatbazis az az adatbázis-azonosító, amelyet az eszköz ismer (üres: első szinkron).
   */
  szinkron(ota = 0, valtozasok = null, { adatbazis = '' } = {}) {
    if (!valtozasok) {
      return this.keres(`szinkron.php?ota_verzio=${ota}&adatbazis=${encodeURIComponent(adatbazis)}`);
    }
    return this.keres('szinkron.php', {
      metodus: 'POST',
      adat: { ota_verzio: ota, adatbazis, valtozasok: valtozasok.map(([tipus, adat]) => ({ tipus, adat })) },
    });
  }

  /** Teljes letöltés lapozva: {tipus: Map(id → rekord)} és a végső verzió. */
  async mindenLetoltese(ota = 0) {
    const tar = {};
    let verzio = ota;
    for (let i = 0; i < 100; i++) {
      const v = await this.szinkron(verzio);
      if (v.allapot !== 200) throw new Error('Letöltési hiba: ' + v.szoveg);
      for (const [tipus, sorok] of Object.entries(v.adat.valtozasok)) {
        tar[tipus] ??= new Map();
        for (const s of sorok) tar[tipus].set(s.id, s);
      }
      verzio = v.adat.verzio;
      if (!v.adat.tobb) return { tar, verzio, valasz: v.adat };
    }
    throw new Error('Túl sok lap');
  }
}

// Tesztadatok ------------------------------------------------------------------------------

export const uuid = () => crypto.randomUUID();
export const ido = (eltolasMs = 0) => new Date(Date.now() + eltolasMs).toISOString();

export function tarca(nev, extra = {}) {
  return {
    id: uuid(), nev, tipus: 'bankszamla', penznem: 'HUF', nyito_egyenleg: 0, sorrend: 0,
    archivalt: false, modositva: ido(), torolve: false, ...extra,
  };
}

export function kategoria(nev, extra = {}) {
  return {
    id: uuid(), nev, szulo_id: null, tipus: 'kiadas', ikon: null, szin: null, sorrend: 0,
    archivalt: false, modositva: ido(), torolve: false, ...extra,
  };
}

export function bolt(nev, extra = {}) {
  return {
    id: uuid(), nev, alap_kategoria_id: null, alap_tarca_id: null, archivalt: false,
    modositva: ido(), torolve: false, ...extra,
  };
}

export function cimke(nev, extra = {}) {
  return { id: uuid(), nev, szin: null, modositva: ido(), torolve: false, ...extra };
}

export function tranzakcio({ osszeg, kategoria_id, tarca_id, bolt_id = null, cimkek = [], ...extra }) {
  return {
    id: uuid(), tipus: 'kiadas', datum: '2026-12-01', bolt_id, vegosszeg: osszeg, megjegyzes: null,
    letrehozva: ido(), modositva: ido(), torolve: false,
    tetelek: [{ id: uuid(), kategoria_id, osszeg, megjegyzes: null, sorrend: 0, cimkek }],
    fizetesek: [{ id: uuid(), tarca_id, osszeg }],
    ...extra,
  };
}
