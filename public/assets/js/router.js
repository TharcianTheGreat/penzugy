// Hash alapú útválasztás: #/lista/abc?x=1 → { reszek: ['lista', 'abc'], lekerdezes }.
// A hash miatt a szervernek és a service workernek mindig csak az index.html-t kell kiszolgálnia.
import { useEffect, useState } from 'preact/hooks';

export function utvonalOlvasas() {
  const nyers = location.hash.replace(/^#\/?/, '');
  const [ut, lekerdezes = ''] = nyers.split('?');
  const reszek = ut.split('/').filter(Boolean).map((r) => {
    try { return decodeURIComponent(r); } catch { return r; }
  });
  return { reszek, lekerdezes: new URLSearchParams(lekerdezes) };
}

export function useUtvonal() {
  const [utvonal, setUtvonal] = useState(utvonalOlvasas);
  useEffect(() => {
    const figyelo = () => setUtvonal(utvonalOlvasas());
    addEventListener('hashchange', figyelo);
    return () => removeEventListener('hashchange', figyelo);
  }, []);
  return utvonal;
}

/** Link-cím: hivatkozas('lista', id) → '#/lista/<id>' */
export function hivatkozas(...reszek) {
  return '#/' + reszek.filter((r) => r !== undefined && r !== null && r !== '').map(encodeURIComponent).join('/');
}

export function navigal(...reszek) {
  location.hash = hivatkozas(...reszek);
}
