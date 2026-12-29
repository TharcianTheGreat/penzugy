// A közzétételkor (GitHub Actions) elkészíti a public/assets/js/supabase-beallitas.js fájlt a
// SUPABASE_URL és a SUPABASE_KULCS titkokból. A fájl a gitbe nem kerül (.gitignore).
//
// Védőkorlát: csak nyilvános (publishable / anon) kulcsot fogad el. A titkos (secret / service_role)
// kulcs minden szabályt megkerül, ezért ha valaki tévedésből azt adná meg, a közzététel leáll,
// és a kulcs nem kerül ki a weboldalra.
import { writeFileSync } from 'node:fs';

function hiba(uzenet) {
  console.error(`Hiba: ${uzenet}`);
  process.exit(1);
}

const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const kulcs = (process.env.SUPABASE_KULCS ?? '').trim();

if (!url || !kulcs) hiba('hiányzik a SUPABASE_URL vagy a SUPABASE_KULCS titok (GitHub: Settings → Secrets and variables → Actions).');
if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) hiba('a SUPABASE_URL nem egy Supabase-projekt címe (https://….supabase.co).');

if (kulcs.startsWith('sb_secret_')) hiba('a SUPABASE_KULCS titkos (secret) kulcs. Ide a nyilvános (publishable) kulcs kell.');
if (kulcs.startsWith('eyJ')) {
  // Régi, JWT formájú kulcs: a benne lévő szerepnek „anon”-nak kell lennie.
  let szerep;
  try {
    szerep = JSON.parse(Buffer.from(kulcs.split('.')[1], 'base64url').toString()).role;
  } catch {
    hiba('a SUPABASE_KULCS nem olvasható.');
  }
  if (szerep !== 'anon') hiba('a SUPABASE_KULCS nem a nyilvános (anon) kulcs. Ide a nyilvános (publishable) kulcs kell.');
} else if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(kulcs)) {
  hiba('a SUPABASE_KULCS nem nyilvános (publishable) kulcs.');
}

writeFileSync(
  'public/assets/js/supabase-beallitas.js',
  '// A közzétételkor készült (scripts/beallitas-generalas.mjs). Csak nyilvános adat: a projekt címe és a\n' +
    '// nyilvános kulcs. Az adatokat a belépés és az adatbázis szabályai védik.\n' +
    `export const SUPABASE_URL = ${JSON.stringify(url)};\n` +
    `export const SUPABASE_KULCS = ${JSON.stringify(kulcs)};\n`
);
console.log('A supabase-beallitas.js elkészült (nyilvános kulcs).');
