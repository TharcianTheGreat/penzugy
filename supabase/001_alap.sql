-- Pénzügyi kezelő – adatbázis a Supabase-en (1. verzió)
--
-- A Supabase SQL-szerkesztőjében egyben lefuttatható (új, üres projekten).
-- A táblák a „penzugy” sémába kerülnek, amit a Supabase nem tesz ki a webes felületre (API): a program
-- csak a public séma függvényein át éri el az adatokat, és azokat is csak egy jogosult, belépett felhasználó.
-- A mezők és a szabályok ugyanazok, mint a PHP-s változat sql/001–003 fájljaiban.

create schema if not exists penzugy;
revoke all on schema penzugy from public;

-- Segédtáblák ---------------------------------------------------------

create table penzugy.sema_verzio (
  verzio int primary key,
  alkalmazva timestamptz not null default now()
);

-- Egyetlen sor: a szinkron verziószámlálója és az adatbázis véletlen azonosítója.
create table penzugy.szinkron_szamlalo (
  egy boolean primary key default true check (egy),
  ertek bigint not null default 0,
  azonosito uuid not null default gen_random_uuid()
);

-- Kik léphetnek be a programba. A Supabase-fiók önmagában nem elég: a felhasználó azonosítóját
-- ide is be kell írni (lásd FEJLESZTES.md).
create table penzugy.jogosult_felhasznalo (
  user_id uuid primary key references auth.users (id) on delete cascade,
  megjegyzes text
);

-- Törzsadatok -----------------------------------------------------------

create table penzugy.tarca (
  id uuid primary key,
  nev text not null,
  tipus text not null check (tipus in ('keszpenz','bankszamla','hitelkartya','megtakaritas','szep','egyeb')),
  penznem char(3) not null default 'HUF',
  nyito_egyenleg bigint not null default 0,
  sorrend int not null default 0,
  archivalt boolean not null default false,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.tarca (szerver_verzio);

create table penzugy.tarca_csoport (
  id uuid primary key,
  nev text not null,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.tarca_csoport (szerver_verzio);

create table penzugy.tarca_csoport_tag (
  csoport_id uuid not null,
  tarca_id uuid not null,
  primary key (csoport_id, tarca_id)
);

create table penzugy.kategoria (
  id uuid primary key,
  nev text not null,
  szulo_id uuid,
  tipus text not null check (tipus in ('kiadas','bevetel')),
  ikon text,
  szin char(7),
  sorrend int not null default 0,
  archivalt boolean not null default false,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.kategoria (szerver_verzio);
create index on penzugy.kategoria (szulo_id);

create table penzugy.bolt (
  id uuid primary key,
  nev text not null,
  alap_kategoria_id uuid,
  alap_tarca_id uuid,
  archivalt boolean not null default false,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.bolt (szerver_verzio);

create table penzugy.cimke (
  id uuid primary key,
  nev text not null,
  szin char(7),
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.cimke (szerver_verzio);

-- Tranzakciók -----------------------------------------------------------

create table penzugy.tranzakcio (
  id uuid primary key,
  tipus text not null check (tipus in ('kiadas','bevetel')),
  datum date not null,
  bolt_id uuid,
  vegosszeg bigint not null,
  megjegyzes text,
  letrehozva timestamptz(3) not null,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.tranzakcio (datum);
create index on penzugy.tranzakcio (szerver_verzio);

create table penzugy.tranzakcio_tetel (
  id uuid primary key,
  tranzakcio_id uuid not null,
  kategoria_id uuid not null,
  osszeg bigint not null,
  megjegyzes text,
  sorrend int not null default 0
);
create index on penzugy.tranzakcio_tetel (tranzakcio_id);
create index on penzugy.tranzakcio_tetel (kategoria_id);

create table penzugy.tetel_cimke (
  tetel_id uuid not null,
  cimke_id uuid not null,
  primary key (tetel_id, cimke_id)
);

create table penzugy.tranzakcio_fizetes (
  id uuid primary key,
  tranzakcio_id uuid not null,
  tarca_id uuid not null,
  osszeg bigint not null
);
create index on penzugy.tranzakcio_fizetes (tranzakcio_id);
create index on penzugy.tranzakcio_fizetes (tarca_id);

create table penzugy.atvezetes (
  id uuid primary key,
  datum date not null,
  honnan_tarca_id uuid not null,
  hova_tarca_id uuid not null,
  osszeg bigint not null,
  megjegyzes text,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.atvezetes (szerver_verzio);

create table penzugy.csatolmany (
  id uuid primary key,
  tranzakcio_id uuid not null,
  fajlnev text not null,
  mime text not null,
  meret int not null,
  letrehozva timestamptz(3) not null,
  modositva timestamptz(3) not null,
  szerver_verzio bigint not null,
  torolve boolean not null default false
);
create index on penzugy.csatolmany (tranzakcio_id);
create index on penzugy.csatolmany (szerver_verzio);

-- Védelem ------------------------------------------------------------------
-- Minden táblán sorszintű védelem, szabály nélkül: közvetlenül senki sem olvashatja vagy írhatja,
-- csak a lenti (security definer) függvények. Ez akkor is véd, ha a séma egyszer mégis kikerülne az API-ra.

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'penzugy' loop
    execute format('alter table penzugy.%I enable row level security', t.tablename);
    execute format('revoke all on penzugy.%I from public', t.tablename);
  end loop;
end $$;

-- Ellenőrzi, hogy a hívó jogosult-e. Minden public függvény ezzel kezdődik.
--  - Be kell lépni, és a felhasználónak szerepelnie kell a jogosult_felhasznalo táblában.
--  - Ha a felhasználónak van megerősített hitelesítő appja, a munkamenetnek kétlépcsősnek kell lennie (aal2).
create or replace function penzugy.jogosult() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  felhasznalo uuid := auth.uid();
begin
  if felhasznalo is null
     or not exists (select 1 from penzugy.jogosult_felhasznalo j where j.user_id = felhasznalo) then
    raise exception 'Ehhez a fiókhoz nincs hozzáférés.' using errcode = '42501';
  end if;
  -- Egy kiléptetett eszköz (törölt munkamenet) azonnal kizárva, nem csak a belépése lejártakor.
  if auth.jwt() ->> 'session_id' is not null
     and not exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid) then
    raise exception 'Ezt az eszközt kiléptették. Lépj be újra.' using errcode = '42501', hint = 'kileptetve';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = felhasznalo and f.status = 'verified') then
    raise exception 'Add meg a hitelesítő app kódját.' using errcode = '42501', hint = 'aal2';
  end if;
  return felhasznalo;
end $$;
revoke all on function penzugy.jogosult() from public;

-- Kezdőértékek ----------------------------------------------------------

insert into penzugy.szinkron_szamlalo (ertek) values (1);

-- Alapkategóriák (mint a PHP-s változat sql/002 fájljában). A módosítás ideje szándékosan
-- 2000-01-01: így bármelyik eszközön végzett szerkesztés erősebb az alapértéknél. Mind az 1. verzió.
insert into penzugy.kategoria (id, nev, szulo_id, tipus, ikon, szin, sorrend, archivalt, modositva, szerver_verzio, torolve) values
  ('1a1174bf-4d17-4290-9759-b8b126084f5a', 'Élelmiszer', null, 'kiadas', '🛒', '#16a34a', 10, false, '2000-01-01 00:00:00+00', 1, false),
  ('d098136e-3093-4040-bc13-68be0ca34923', 'Háztartás', null, 'kiadas', '🧽', '#0891b2', 20, false, '2000-01-01 00:00:00+00', 1, false),
  ('7c0ba16d-28a1-4455-93e6-41b472e3f989', 'Tisztítószer', 'd098136e-3093-4040-bc13-68be0ca34923', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('f26b3ecc-0504-4632-be9b-5781ba27c060', 'Háztartási eszköz', 'd098136e-3093-4040-bc13-68be0ca34923', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('c09437a0-4b09-4469-9af5-250f92faa8f9', 'Drogéria', null, 'kiadas', '🧴', '#db2777', 30, false, '2000-01-01 00:00:00+00', 1, false),
  ('9bbbea6d-7e19-4d5d-b28d-0a2d53ee45bb', 'Tisztálkodás', 'c09437a0-4b09-4469-9af5-250f92faa8f9', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('2f1926fe-60e3-4145-8993-358836a6dbab', 'Kozmetikum', 'c09437a0-4b09-4469-9af5-250f92faa8f9', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('e9247916-ba94-47a5-8111-137f1afe6f63', 'Lakhatás', null, 'kiadas', '🏠', '#7c3aed', 40, false, '2000-01-01 00:00:00+00', 1, false),
  ('3b5968da-319c-46a2-a19c-9cb98d2398b6', 'Lakbér, hiteltörlesztés', 'e9247916-ba94-47a5-8111-137f1afe6f63', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('b6d0cba9-f876-4f6b-8cd2-fbd422b4aaa9', 'Közös költség', 'e9247916-ba94-47a5-8111-137f1afe6f63', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('654d9e4d-c3c8-4e71-a8f3-4d1698d2cac6', 'Karbantartás', 'e9247916-ba94-47a5-8111-137f1afe6f63', 'kiadas', null, null, 3, false, '2000-01-01 00:00:00+00', 1, false),
  ('af6394e8-8d52-4a29-940b-b68bce3279aa', 'Rezsi', null, 'kiadas', '💡', '#ca8a04', 50, false, '2000-01-01 00:00:00+00', 1, false),
  ('59464b8e-cbad-40b3-a453-75c0e6bdfd94', 'Áram', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('a6601f21-3345-46d6-8a2c-e83f36ebec5a', 'Gáz', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('106eb5a9-52e9-4979-9c8a-71c0f52ee0b7', 'Víz', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', null, null, 3, false, '2000-01-01 00:00:00+00', 1, false),
  ('383d58f0-fdab-4433-a3a2-dbbc03a6adcf', 'Internet, TV', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', null, null, 4, false, '2000-01-01 00:00:00+00', 1, false),
  ('1d4134ae-9d93-47ca-a5ce-33d6c2fe29c7', 'Telefon', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', null, null, 5, false, '2000-01-01 00:00:00+00', 1, false),
  ('850d6511-46ab-491a-bb38-ceb0c056b4a2', 'Közlekedés', null, 'kiadas', '🚗', '#2563eb', 60, false, '2000-01-01 00:00:00+00', 1, false),
  ('24a63669-f3eb-4f43-bca7-9c976c002de6', 'Üzemanyag', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('0b129c47-804a-408f-96ab-c950a2aaa5cc', 'Tömegközlekedés', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('dd9a00bc-bf98-4f94-aa3b-5519d886dc79', 'Parkolás, útdíj', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', null, null, 3, false, '2000-01-01 00:00:00+00', 1, false),
  ('871ac22c-090a-4774-a788-5d2405e47b25', 'Szerviz', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', null, null, 4, false, '2000-01-01 00:00:00+00', 1, false),
  ('a235d5fb-7702-4f02-8c4d-438c326515dc', 'Étterem, kávé', null, 'kiadas', '🍽️', '#ea580c', 70, false, '2000-01-01 00:00:00+00', 1, false),
  ('e90c18a4-1b8e-4a09-b7c5-caa797296340', 'Egészség', null, 'kiadas', '💊', '#dc2626', 80, false, '2000-01-01 00:00:00+00', 1, false),
  ('d9cd29ce-1b7c-4e18-91b6-48412729f6aa', 'Gyógyszer', 'e90c18a4-1b8e-4a09-b7c5-caa797296340', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('6d76a04f-3a00-4a34-a3e3-1602666140a4', 'Orvos', 'e90c18a4-1b8e-4a09-b7c5-caa797296340', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('5beab09f-e336-4c99-b283-ee885780ae2a', 'Ruházat', null, 'kiadas', '👕', '#9333ea', 90, false, '2000-01-01 00:00:00+00', 1, false),
  ('88c584ab-bdf6-4712-8faa-0afef3f510a5', 'Gyerek', null, 'kiadas', '🧸', '#d97706', 100, false, '2000-01-01 00:00:00+00', 1, false),
  ('605b9a57-7a7c-485e-af18-7c4010c9cd39', 'Iskola, óvoda', '88c584ab-bdf6-4712-8faa-0afef3f510a5', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('8154c8f9-382d-4757-8913-44122b4a17ef', 'Játék', '88c584ab-bdf6-4712-8faa-0afef3f510a5', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('1b4267f8-5a3e-4bd3-8ade-34415c6d4d34', 'Különóra', '88c584ab-bdf6-4712-8faa-0afef3f510a5', 'kiadas', null, null, 3, false, '2000-01-01 00:00:00+00', 1, false),
  ('cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'Szórakozás', null, 'kiadas', '🎬', '#e11d48', 110, false, '2000-01-01 00:00:00+00', 1, false),
  ('e5ac11fc-f33a-44c2-a3e5-52ad55b51df5', 'Előfizetések', 'cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'kiadas', null, null, 1, false, '2000-01-01 00:00:00+00', 1, false),
  ('cba01ff7-4d1c-4b27-b0e4-73d7351f1777', 'Hobbi', 'cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'kiadas', null, null, 2, false, '2000-01-01 00:00:00+00', 1, false),
  ('95a97f91-b9e6-41fc-a99d-63bc907983d4', 'Kultúra', 'cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'kiadas', null, null, 3, false, '2000-01-01 00:00:00+00', 1, false),
  ('2aa2d79e-1974-4a23-aba3-10c038209df5', 'Utazás', null, 'kiadas', '✈️', '#0d9488', 120, false, '2000-01-01 00:00:00+00', 1, false),
  ('ef05471c-e496-4875-8583-062eb1785031', 'Ajándék', null, 'kiadas', '🎁', '#be185d', 130, false, '2000-01-01 00:00:00+00', 1, false),
  ('6ec99974-aa4b-4423-9f5f-6a4ae3d4fee4', 'Biztosítás', null, 'kiadas', '🛡️', '#475569', 140, false, '2000-01-01 00:00:00+00', 1, false),
  ('918dc610-f13a-43e2-9720-55cc00df91ca', 'Háziállat', null, 'kiadas', '🐾', '#a16207', 150, false, '2000-01-01 00:00:00+00', 1, false),
  ('11f29597-013f-4358-a3f7-fde8074b0652', 'Egyéb kiadás', null, 'kiadas', '📦', '#64748b', 160, false, '2000-01-01 00:00:00+00', 1, false),
  ('b66cc4ef-185a-44dc-90f1-f505c386c8ea', 'Fizetés', null, 'bevetel', '💼', '#15803d', 10, false, '2000-01-01 00:00:00+00', 1, false),
  ('591594fe-8b29-4594-bd56-b1f716a8fb76', 'Mellékes jövedelem', null, 'bevetel', '🧾', '#0f766e', 20, false, '2000-01-01 00:00:00+00', 1, false),
  ('e9ad8011-d29d-463e-88ef-99c287bbef33', 'Támogatás', null, 'bevetel', '👪', '#0369a1', 30, false, '2000-01-01 00:00:00+00', 1, false),
  ('5305b763-ad50-4e38-983d-0ace418dfff1', 'Kamat, hozam', null, 'bevetel', '📈', '#4d7c0f', 40, false, '2000-01-01 00:00:00+00', 1, false),
  ('1a9b18b4-7508-4907-94ce-b49c911ae3da', 'Egyéb bevétel', null, 'bevetel', '💰', '#65a30d', 50, false, '2000-01-01 00:00:00+00', 1, false);

-- A sémaverziók a PHP-s változat számozását folytatják (ott 1–4 volt), így a régi program mentése
-- visszatölthető ide (a visszatöltés csak a nála újabb sémájú mentést utasítja el).
insert into penzugy.sema_verzio (verzio) values (5);
