// Tesztadatok és egy kis „kliens” a Supabase-függvények hívásához (a felület kéréseinek formájában).
import { randomUUID } from 'node:crypto';
import { hivas } from './kornyezet.mjs';

export const uuid = () => randomUUID();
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

/** Egy belépett eszköz, ahogy a felület hívja a szinkront. */
export class Eszkoz {
  constructor(db, felhasznalo, aal = 'aal1') {
    this.db = db;
    this.kie = { felhasznalo, aal };
  }

  /** valtozasok = [[tipus, adat], …] vagy null (csak letöltés). */
  szinkron(ota = 0, valtozasok = null, { adatbazis = '' } = {}) {
    const keres = { ota_verzio: ota, adatbazis };
    if (valtozasok) keres.valtozasok = valtozasok.map(([tipus, adat]) => ({ tipus, adat }));
    return hivas(this.db, this.kie, 'szinkron', keres);
  }

  /** Teljes letöltés lapozva: {tipus: Map(id → rekord)} és a végső verzió. */
  async mindenLetoltese(ota = 0) {
    const tar = {};
    let verzio = ota;
    for (let i = 0; i < 100; i++) {
      const v = await this.szinkron(verzio);
      for (const [tipus, sorok] of Object.entries(v.valtozasok)) {
        tar[tipus] ??= new Map();
        for (const s of sorok) tar[tipus].set(s.id, s);
      }
      verzio = v.verzio;
      if (!v.tobb) return { tar, verzio, valasz: v };
    }
    throw new Error('Túl sok lap');
  }
}
