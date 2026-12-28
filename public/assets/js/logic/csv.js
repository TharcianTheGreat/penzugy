// CSV-export (Excelhez) a helyi adatokból: soronként egy bontássor, az átvezetések külön sorban.
// Ugyanaz a forma, mint a régi, PHP-s exporté: pontosvesszővel tagolt, UTF-8 BOM-mal, ahogy a magyar
// Excel várja; a képletként értelmezhető szöveg elé aposztróf kerül.

const FEJLEC = ['Dátum', 'Típus', 'Bolt', 'Végösszeg', 'Kategória', 'Alkategória',
  'Bontás összege', 'Bontás megjegyzése', 'Címkék', 'Fizetés', 'Megjegyzés'];

/** Szöveges cella: a képletként értelmezhető kezdőkaraktert az Excel ne futtassa le. */
function szoveg(s) {
  const t = s == null ? '' : String(s);
  return /^[=+\-@\t\r]/.test(t) ? "'" + t : t;
}

/** Egy cella CSV-formában (mint a PHP fputcsv-je: idézőjel, ha elválasztó, idézőjel, szóköz vagy sortörés van benne). */
function cella(ertek) {
  const t = String(ertek);
  return /[;"\s]/.test(t) ? '"' + t.replaceAll('"', '""') + '"' : t;
}

const nevtar = (lista) => new Map(lista.map((x) => [x.id, x]));

/**
 * @param {{tranzakciok, atvezetesek, tarcak, boltok, kategoriak, cimkek}} adatok a helyi tár tartalma
 *   (a törölt törzsadatokkal együtt: egy régi tétel hivatkozhat törölt boltra vagy tárcára)
 * @param {string} [tol] ÉÉÉÉ-HH-NN, elhagyható
 * @param {string} [ig] ÉÉÉÉ-HH-NN, elhagyható
 * @returns {string} a fájl tartalma (BOM-mal)
 */
export function csvKeszites({ tranzakciok, atvezetesek, tarcak, boltok, kategoriak, cimkek }, tol = '', ig = '') {
  const tarca = nevtar(tarcak);
  const bolt = nevtar(boltok);
  const kategoria = nevtar(kategoriak);
  // A törölt címke a tételekről is lekerült, ezért a CSV-ben sem szerepel.
  const cimke = nevtar(cimkek.filter((c) => !c.torolve));
  const benne = (d) => (!tol || d >= tol) && (!ig || d <= ig);

  const sorok = [];
  for (const tr of tranzakciok) {
    if (tr.torolve || !benne(tr.datum)) continue;
    const fizetes = [...(tr.fizetesek ?? [])]
      .sort((a, b) => b.osszeg - a.osszeg || (a.id < b.id ? -1 : 1))
      .map((f) => `${tarca.get(f.tarca_id)?.nev ?? '?'}: ${f.osszeg}`)
      .join(', ');
    const tetelek = [...(tr.tetelek ?? [])].sort((a, b) => a.sorrend - b.sorrend || (a.id < b.id ? -1 : 1));
    for (const t of tetelek) {
      const kat = kategoria.get(t.kategoria_id);
      const szulo = kat?.szulo_id ? kategoria.get(kat.szulo_id) : null;
      sorok.push([tr.datum, tr.letrehozva ?? '', [
        tr.datum,
        tr.tipus === 'kiadas' ? 'kiadás' : 'bevétel',
        szoveg(tr.bolt_id ? (bolt.get(tr.bolt_id)?.nev ?? '?') : ''),
        tr.vegosszeg,
        szoveg(kat?.szulo_id ? (szulo?.nev ?? '?') : (kat?.nev ?? '?')),
        szoveg(kat?.szulo_id ? kat.nev : ''),
        t.osszeg,
        szoveg(t.megjegyzes),
        szoveg((t.cimkek ?? []).filter((id) => cimke.has(id)).map((id) => cimke.get(id).nev).join(', ')),
        szoveg(fizetes),
        szoveg(tr.megjegyzes),
      ]]);
    }
  }
  for (const a of atvezetesek) {
    if (a.torolve || !benne(a.datum)) continue;
    sorok.push([a.datum, a.modositva ?? '', [
      a.datum, 'átvezetés', '', a.osszeg, '', '', a.osszeg, '', '',
      szoveg(`${tarca.get(a.honnan_tarca_id)?.nev ?? '?'} → ${tarca.get(a.hova_tarca_id)?.nev ?? '?'}`),
      szoveg(a.megjegyzes),
    ]]);
  }
  sorok.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0));

  return '\uFEFF' + [FEJLEC, ...sorok.map((s) => s[2])].map((s) => s.map(cella).join(';')).join('\n') + '\n';
}

export function csvFajlnev(tol, ig) {
  return 'penzugy-export' + (tol ? `-${tol}` : '') + (ig ? `-${ig}` : '') + '.csv';
}
