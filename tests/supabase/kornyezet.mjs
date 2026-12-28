// A Supabase-adatbázis tesztkörnyezete: valódi Postgres (PGlite) a memóriában, a Supabase
// belépésének (auth séma) egyszerű utánzatával. Így a supabase/*.sql fájlok és a függvények
// hálózat és Supabase-fiók nélkül, a Macen és a GitHubon is ugyanúgy tesztelhetők.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const GYOKER = fileURLToPath(new URL('../..', import.meta.url));

// A Supabase-ben eleve meglévő részek, amelyekre a mi SQL-fájljaink építenek. Csak annyi, amennyit
// használunk; a nevek és a viselkedés a Supabase-éval egyezik (auth.uid(), auth.jwt(), szerepek,
// és hogy a public sémában létrehozott függvényt alapból mindenki futtathatja).
const SUPABASE_ALAP = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key,
  email text
);
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  factor_type text not null default 'totp',
  status text not null,
  friendly_name text,
  created_at timestamptz not null default now()
);
create table auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  refreshed_at timestamp,
  user_agent text,
  ip inet,
  aal text,
  not_after timestamptz
);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

-- A Storage a fájlok adatait ezekben a táblákban tartja. A feltöltést a Storage a belépett
-- felhasználó nevében, sorszintű védelem mellett szúrja be (ezt utánozza a tesztek feltoltes() segédje).
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz default now()
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
`;

/** Az összes supabase/*.sql fájl, sorszám szerint. */
export function sqlFajlok() {
  const mappa = join(GYOKER, 'supabase');
  return readdirSync(mappa)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort()
    .map((f) => ({ nev: f, sql: readFileSync(join(mappa, f), 'utf8') }));
}

/**
 * Új, üres adatbázis a Supabase-alapokkal és az összes SQL-fájllal.
 * @returns {Promise<PGlite>}
 */
export async function ujAdatbazis() {
  const db = new PGlite();
  await db.exec(SUPABASE_ALAP);
  for (const { nev, sql } of sqlFajlok()) {
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`${nev}: ${e.message}`);
    }
  }
  return db;
}

/** Új Supabase-felhasználó; jogosult = true esetén be is kerül a jogosult_felhasznalo táblába. */
export async function ujFelhasznalo(db, { jogosult = true, email } = {}) {
  const id = randomUUID();
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email ?? `${id}@example.test`]);
  if (jogosult) {
    await db.query('insert into penzugy.jogosult_felhasznalo (user_id) values ($1)', [id]);
  }
  return id;
}

/** Megerősített hitelesítő app a felhasználónak (mintha bekapcsolta volna a kétlépcsős belépést). */
export async function hitelesitoApp(db, userId, status = 'verified') {
  await db.query('insert into auth.mfa_factors (user_id, status) values ($1, $2)', [userId, status]);
}

/**
 * Egy lekérdezés úgy, ahogy a felületről érkezne: anon vagy authenticated szerepben, a belépett
 * felhasználó adataival (JWT). felhasznalo: null = nincs belépve.
 */
export async function mint(db, { felhasznalo = null, aal = 'aal1', munkamenet } = {}, sql, parameterek = []) {
  const szerep = felhasznalo ? 'authenticated' : 'anon';
  const claims = felhasznalo
    ? { sub: felhasznalo, role: 'authenticated', aal, session_id: munkamenet ?? null }
    : { role: 'anon' };
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
    await tx.exec(`set local role ${szerep}`);
    return tx.query(sql, parameterek);
  });
}

/** Egy public függvény hívása JSON-paraméterrel, a felület nevében. Az eredmény a függvény értéke. */
export async function hivas(db, kie, fuggveny, adat) {
  const sql = adat === undefined ? `select public.${fuggveny}() as e` : `select public.${fuggveny}($1::jsonb) as e`;
  const { rows } = await mint(db, kie, sql, adat === undefined ? [] : [JSON.stringify(adat)]);
  return rows[0].e;
}

/**
 * Egy fájl feltöltése a Storage-ba úgy, ahogy a Storage teszi: a belépett felhasználó nevében, a
 * storage.objects sorszintű védelme mellett. (A fájl tartalma itt nem kell, csak az adatai.)
 */
export async function feltoltes(db, kie, nev, { mime = 'image/jpeg', meret = 1234, tarolo = 'csatolmanyok' } = {}) {
  return mint(db, kie,
    `insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, auth.uid(), $3::jsonb)`,
    [tarolo, nev, JSON.stringify({ mimetype: mime, size: meret })]);
}
