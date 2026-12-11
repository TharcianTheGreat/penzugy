// Preact hookok a helyi adatokhoz és a szinkron állapotához.
import { useEffect, useState } from 'preact/hooks';
import * as helyi from './db.js';
import { datumISO } from './logic/rogzites.js';
import { szinkronAllapot, szinkronFigyeles } from './sync.js';

/** Egy típus rekordjai a helyi tárból; magától frissül, ha az adott típus változik. */
export function useTipus(tipus, { torolttel = false } = {}) {
  const [sorok, setSorok] = useState(null);
  useEffect(() => {
    let el = true;
    const betoltes = () => helyi.osszes(tipus, { torolttel }).then((s) => el && setSorok(s));
    betoltes();
    const leiratkozas = helyi.valtozasFigyeles((e) => {
      if (e.tipusok.has(tipus)) betoltes();
    });
    return () => {
      el = false;
      leiratkozas();
    };
  }, [tipus, torolttel]);
  return sorok;
}

/** A kimenő sorban váró kulcsok ("tipus:id"), hogy a felület jelölhesse a fel nem töltött tételeket. */
export function useKimenoKulcsok() {
  const [kulcsok, setKulcsok] = useState(new Set());
  useEffect(() => {
    const betoltes = () => helyi.kimenoLista().then((l) => setKulcsok(new Set(l.map((k) => k.kulcs))));
    betoltes();
    const le1 = helyi.valtozasFigyeles(betoltes);
    const le2 = szinkronFigyeles(betoltes);
    return () => {
      le1();
      le2();
    };
  }, []);
  return kulcsok;
}

export function useSzinkron() {
  const [allapot, setAllapot] = useState(szinkronAllapot);
  useEffect(() => szinkronFigyeles(setAllapot), []);
  return allapot;
}

/** A tranzakcióhoz tartozó, még fel nem töltött fotók (a fotósorból), előnézeti URL-lel. */
export function useVaroFotok(tranzakcioId) {
  const [fotok, setFotok] = useState([]);
  useEffect(() => {
    let el = true;
    let urlek = [];
    const betoltes = async () => {
      const lista = await helyi.fotosorLista(tranzakcioId);
      urlek.forEach((u) => URL.revokeObjectURL(u));
      const uj = lista.map((f) => ({ ...f, url: URL.createObjectURL(f.blob) }));
      urlek = uj.map((f) => f.url);
      if (el) setFotok(uj);
    };
    betoltes();
    const le = helyi.valtozasFigyeles((e) => e.tipusok.has('fotosor') && betoltes());
    return () => {
      el = false;
      le();
      urlek.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [tranzakcioId]);
  return fotok;
}

/**
 * A mai nap (ÉÉÉÉ-HH-NN), ami éjfélkor magától vált. Az előtérbe kerüléskor is frissül, mert
 * alvó tableten az időzítő késhet.
 */
export function useMa() {
  const [ma, setMa] = useState(() => datumISO(new Date()));
  useEffect(() => {
    let idozito;
    const frissites = () => {
      setMa(datumISO(new Date()));
      clearTimeout(idozito);
      const most = new Date();
      const ejfel = new Date(most.getFullYear(), most.getMonth(), most.getDate() + 1);
      idozito = setTimeout(frissites, ejfel - most + 1000);
    };
    frissites();
    const lathatosag = () => {
      if (document.visibilityState === 'visible') frissites();
    };
    document.addEventListener('visibilitychange', lathatosag);
    return () => {
      clearTimeout(idozito);
      document.removeEventListener('visibilitychange', lathatosag);
    };
  }, []);
  return ma;
}
