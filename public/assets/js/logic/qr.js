// QR-kód készítése szövegből (a kétlépcsős belépés beállításához: a hitelesítő app ezt olvassa be).
// Saját, külső könyvtár nélküli megvalósítás a QR-szabvány (ISO/IEC 18004) szerint: bájtos mód
// (UTF-8), „M” hibajavítási szint (a kód kb. 15%-a sérülhet), 1–15. verzió (legfeljebb 412 bájt).

// Az M szint blokkszerkezete verziónként: [hibajavító bájt blokkonként, [blokkszám, adatbájt], …].
const BLOKKOK = [
  null,
  [10, [1, 16]],
  [16, [1, 28]],
  [26, [1, 44]],
  [18, [2, 32]],
  [24, [2, 43]],
  [16, [4, 27]],
  [18, [4, 31]],
  [22, [2, 38], [2, 39]],
  [22, [3, 36], [2, 37]],
  [26, [4, 43], [1, 44]],
  [30, [1, 50], [4, 51]],
  [22, [6, 36], [2, 37]],
  [22, [8, 37], [1, 38]],
  [24, [4, 40], [5, 41]],
  [24, [5, 41], [5, 42]],
];

// Az igazítójelek középpontjai verziónként (sor és oszlop is).
const IGAZITAS = [
  null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46],
  [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70],
];

const MAX_VERZIO = BLOKKOK.length - 1;

function adatBajtok(verzio) {
  const [, ...csoportok] = BLOKKOK[verzio];
  return csoportok.reduce((s, [db, hossz]) => s + db * hossz, 0);
}

// Reed–Solomon hibajavítás a GF(256) testben (x⁸ + x⁴ + x³ + x² + 1) -----------------------

function gfSzorzas(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsOszto(fok) {
  const eredmeny = new Array(fok).fill(0);
  eredmeny[fok - 1] = 1;
  let gyok = 1;
  for (let i = 0; i < fok; i++) {
    for (let j = 0; j < fok; j++) {
      eredmeny[j] = gfSzorzas(eredmeny[j], gyok);
      if (j + 1 < fok) eredmeny[j] ^= eredmeny[j + 1];
    }
    gyok = gfSzorzas(gyok, 2);
  }
  return eredmeny;
}

function rsMaradek(adat, oszto) {
  const eredmeny = oszto.map(() => 0);
  for (const b of adat) {
    const tenyezo = b ^ eredmeny.shift();
    eredmeny.push(0);
    oszto.forEach((egyutthato, i) => {
      eredmeny[i] ^= gfSzorzas(egyutthato, tenyezo);
    });
  }
  return eredmeny;
}

// Az adatbitek összeállítása -------------------------------------------------------------

function kodszavak(bajtok, verzio) {
  const bitek = [];
  const ir = (ertek, hossz) => {
    for (let i = hossz - 1; i >= 0; i--) bitek.push((ertek >>> i) & 1);
  };
  ir(0b0100, 4); // bájtos mód
  ir(bajtok.length, verzio < 10 ? 8 : 16);
  for (const b of bajtok) ir(b, 8);

  const kapacitas = adatBajtok(verzio) * 8;
  ir(0, Math.min(4, kapacitas - bitek.length)); // lezáró nullák
  while (bitek.length % 8) bitek.push(0);
  const adat = [];
  for (let i = 0; i < bitek.length; i += 8) adat.push(parseInt(bitek.slice(i, i + 8).join(''), 2));
  for (let kitolto = 0xec; adat.length < kapacitas / 8; kitolto ^= 0xec ^ 0x11) adat.push(kitolto);

  // Blokkokra bontás, hibajavító bájtok, majd összefésülés.
  const [hibajavito, ...csoportok] = BLOKKOK[verzio];
  const oszto = rsOszto(hibajavito);
  const blokkok = [];
  let hely = 0;
  for (const [db, hossz] of csoportok) {
    for (let i = 0; i < db; i++) {
      const resz = adat.slice(hely, hely + hossz);
      hely += hossz;
      blokkok.push({ adat: resz, javito: rsMaradek(resz, oszto) });
    }
  }
  const eredmeny = [];
  const leghosszabb = Math.max(...blokkok.map((b) => b.adat.length));
  for (let i = 0; i < leghosszabb; i++) {
    for (const b of blokkok) if (i < b.adat.length) eredmeny.push(b.adat[i]);
  }
  for (let i = 0; i < hibajavito; i++) {
    for (const b of blokkok) eredmeny.push(b.javito[i]);
  }
  return eredmeny;
}

// A mátrix ----------------------------------------------------------------------------------

function uresMatrix(meret) {
  return {
    meret,
    sotet: Array.from({ length: meret }, () => new Array(meret).fill(false)),
    fix: Array.from({ length: meret }, () => new Array(meret).fill(false)),
  };
}

function fixModul(m, x, y, sotet) {
  m.sotet[y][x] = sotet;
  m.fix[y][x] = true;
}

function keresojel(m, cx, cy) {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= m.meret || y >= m.meret) continue;
      const tav = Math.max(Math.abs(dx), Math.abs(dy));
      fixModul(m, x, y, tav !== 2 && tav !== 4);
    }
  }
}

function igazitojel(m, cx, cy) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      fixModul(m, cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
}

function formatumBitek(m, maszk) {
  const adat = (0b00 << 3) | maszk; // M szint: 00
  let maradek = adat;
  for (let i = 0; i < 10; i++) maradek = (maradek << 1) ^ ((maradek >>> 9) * 0x537);
  const bitek = ((adat << 10) | maradek) ^ 0x5412;
  const bit = (i) => ((bitek >>> i) & 1) === 1;
  const n = m.meret;
  for (let i = 0; i <= 5; i++) fixModul(m, 8, i, bit(i));
  fixModul(m, 8, 7, bit(6));
  fixModul(m, 8, 8, bit(7));
  fixModul(m, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) fixModul(m, 14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) fixModul(m, n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) fixModul(m, 8, n - 15 + i, bit(i));
  fixModul(m, 8, n - 8, true); // az egyetlen mindig sötét modul
}

function verzioBitek(m, verzio) {
  if (verzio < 7) return;
  let maradek = verzio;
  for (let i = 0; i < 12; i++) maradek = (maradek << 1) ^ ((maradek >>> 11) * 0x1f25);
  const bitek = (verzio << 12) | maradek;
  for (let i = 0; i < 18; i++) {
    const sotet = ((bitek >>> i) & 1) === 1;
    const a = m.meret - 11 + (i % 3);
    const b = Math.floor(i / 3);
    fixModul(m, a, b, sotet);
    fixModul(m, b, a, sotet);
  }
}

function alapMinta(verzio) {
  const m = uresMatrix(verzio * 4 + 17);
  const n = m.meret;
  for (let i = 0; i < n; i++) {
    fixModul(m, 6, i, i % 2 === 0);
    fixModul(m, i, 6, i % 2 === 0);
  }
  keresojel(m, 3, 3);
  keresojel(m, n - 4, 3);
  keresojel(m, 3, n - 4);
  const poz = IGAZITAS[verzio];
  const utolso = poz.length - 1;
  for (let i = 0; i < poz.length; i++) {
    for (let j = 0; j < poz.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === utolso) || (i === utolso && j === 0)) continue;
      igazitojel(m, poz[i], poz[j]);
    }
  }
  formatumBitek(m, 0); // helyfoglalás; a végleges maszkkal később felülíródik
  verzioBitek(m, verzio);
  return m;
}

function adatElhelyezes(m, adat) {
  const n = m.meret;
  let i = 0;
  for (let jobb = n - 1; jobb >= 1; jobb -= 2) {
    if (jobb === 6) jobb = 5; // az időzítő oszlopot kihagyjuk
    for (let fuggo = 0; fuggo < n; fuggo++) {
      for (let j = 0; j < 2; j++) {
        const x = jobb - j;
        const felfele = ((jobb + 1) & 2) === 0;
        const y = felfele ? n - 1 - fuggo : fuggo;
        if (!m.fix[y][x] && i < adat.length * 8) {
          m.sotet[y][x] = ((adat[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }
}

const MASZKOK = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function maszkolas(m, maszk) {
  for (let y = 0; y < m.meret; y++) {
    for (let x = 0; x < m.meret; x++) {
      if (!m.fix[y][x] && MASZKOK[maszk](x, y)) m.sotet[y][x] = !m.sotet[y][x];
    }
  }
}

/** A szabvány büntetőpontjai: a legkevesebb pontot kapó maszk olvasható a legjobban. */
function buntetes(m) {
  const n = m.meret;
  const s = m.sotet;
  let pont = 0;
  const sorok = [];
  for (let i = 0; i < n; i++) {
    sorok.push(s[i]);
    sorok.push(s.map((sor) => sor[i]));
  }
  const keresoMinta = [1, 0, 1, 1, 1, 0, 1];
  for (const sor of sorok) {
    // 1. öt vagy több azonos színű modul egymás után
    let hossz = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && sor[i] === sor[i - 1]) {
        hossz++;
      } else {
        if (hossz >= 5) pont += 3 + (hossz - 5);
        hossz = 1;
      }
    }
    // 3. keresőjelre hasonlító minta, egyik oldalán négy világos modullal
    for (let i = 0; i + 7 <= n; i++) {
      if (!keresoMinta.every((v, k) => sor[i + k] === (v === 1))) continue;
      const elotte = i >= 4 && [1, 2, 3, 4].every((k) => !sor[i - k]);
      const utana = i + 11 <= n && [7, 8, 9, 10].every((k) => !sor[i + k]);
      if (elotte || utana) pont += 40;
    }
  }
  // 2. 2×2-es azonos színű négyzetek
  for (let y = 0; y + 1 < n; y++) {
    for (let x = 0; x + 1 < n; x++) {
      const c = s[y][x];
      if (c === s[y][x + 1] && c === s[y + 1][x] && c === s[y + 1][x + 1]) pont += 3;
    }
  }
  // 4. a sötét modulok aránya mennyire tér el az 50%-tól
  const sotet = s.reduce((db, sor) => db + sor.filter(Boolean).length, 0);
  pont += Math.floor(Math.abs((sotet * 100) / (n * n) - 50) / 5) * 10;
  return pont;
}

/**
 * A QR-kód modulmátrixa (sotet[y][x] === true: sötét modul), csendes zóna nélkül.
 * Hibát dob, ha a szöveg túl hosszú.
 */
export function qrMatrix(szoveg) {
  const bajtok = Array.from(new TextEncoder().encode(szoveg));
  let verzio = 1;
  while (verzio <= MAX_VERZIO && 4 + (verzio < 10 ? 8 : 16) + bajtok.length * 8 > adatBajtok(verzio) * 8) verzio++;
  if (verzio > MAX_VERZIO) throw new Error('A szöveg túl hosszú a QR-kódhoz.');

  const adat = kodszavak(bajtok, verzio);
  let legjobb = null;
  let legjobbPont = Infinity;
  for (let maszk = 0; maszk < MASZKOK.length; maszk++) {
    const m = alapMinta(verzio);
    adatElhelyezes(m, adat);
    maszkolas(m, maszk);
    formatumBitek(m, maszk);
    const pont = buntetes(m);
    if (pont < legjobbPont) {
      legjobb = m;
      legjobbPont = pont;
    }
  }
  return legjobb.sotet;
}

/** SVG-útvonal (path d) a sötét modulokhoz, 4 modulnyi csendes zónával; meret: a teljes oldal. */
export function qrSvgUtvonal(szoveg) {
  const sotet = qrMatrix(szoveg);
  const zona = 4;
  let d = '';
  sotet.forEach((sor, y) => {
    sor.forEach((s, x) => {
      if (s) d += `M${x + zona} ${y + zona}h1v1h-1z`;
    });
  });
  return { d, meret: sotet.length + 2 * zona };
}
