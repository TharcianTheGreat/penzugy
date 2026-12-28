-- Pénzügyi kezelő – mentés, visszatöltés és napi pillanatkép a Supabase-en
-- Újra lefuttatható.
--
-- A mentés formátuma ugyanaz, mint a PHP-s változatban (penzugy-mentes, 1. formátumverzió), így a régi
-- program letöltött mentése ide visszatölthető, és fordítva.
--
-- A mentés minden adattáblát tartalmaz, a törölt rekordokat is (egy régi tétel hivatkozhat törölt boltra
-- vagy tárcára). Fiókadatot nem, és a blokkfotók fájljait sem (azok a Storage-ban vannak).
--
-- A napi pillanatképek és a visszatöltés előtti biztonsági mentések a penzugy.mentes táblába kerülnek.
-- Ez a hibás szinkron vagy egy elhamarkodott törlés ellen véd; a Supabase-projekt elvesztése ellen
-- a felületről letöltött mentés véd (a Beállítások 7 nap után figyelmeztet).

create table if not exists penzugy.mentes (
  id bigint generated always as identity primary key,
  tipus text not null check (tipus in ('napi', 'visszatoltes_elott', 'visszaugras_elott')),
  nap date not null, -- a budapesti idő szerinti nap
  keszult timestamptz not null default now(),
  szerver_verzio bigint not null,
  darabszam jsonb not null,
  tartalom jsonb not null
);
create unique index if not exists mentes_napi_egyedi on penzugy.mentes (nap) where tipus = 'napi';
alter table penzugy.mentes enable row level security;
revoke all on penzugy.mentes from public;

-- Visszatöltési sorrend: előbb amire hivatkoznak, utána ami hivatkozik.
create or replace function penzugy.mentes_sorrend() returns text[]
language sql immutable set search_path = '' as $$
  select array['tarca','kategoria','cimke','bolt','tarca_csoport','tranzakcio','atvezetes','csatolmany']
$$;

create or replace function penzugy.budapesti_nap() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Budapest')::date
$$;

-- A teljes adatállomány egy mentés formájában. A hívó gondoskodik a következetes állapotról
-- (a számláló sorának zárolásával), így közben nem csúszhat be változás.
create or replace function penzugy.mentes_keszitese() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  tipus text;
  lista jsonb;
  adatok jsonb := '{}';
  darabszam jsonb := '{}';
begin
  foreach tipus in array penzugy.mentes_sorrend() loop
    execute format('select coalesce(jsonb_agg(penzugy.kimenet(%L, to_jsonb(x)) order by x.id), ''[]'') from penzugy.%I x',
                   tipus, tipus)
      into lista;
    adatok := adatok || jsonb_build_object(tipus, lista);
    darabszam := darabszam || jsonb_build_object(tipus, jsonb_array_length(lista));
  end loop;
  return jsonb_build_object(
    'formatum', 'penzugy-mentes',
    'formatum_verzio', 1,
    'sema_verzio', (select max(verzio) from penzugy.sema_verzio),
    'szerver_verzio', (select ertek from penzugy.szinkron_szamlalo),
    'keszult', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'adatok', adatok,
    'darabszam', darabszam);
end $$;

-- Egy mentés eltárolása a penzugy.mentes táblába. Az azonosítóját adja vissza.
create or replace function penzugy.mentes_tarolasa(mentes_tipus text) returns bigint
language plpgsql set search_path = '' as $$
declare
  m jsonb := penzugy.mentes_keszitese();
  uj bigint;
begin
  insert into penzugy.mentes (tipus, nap, szerver_verzio, darabszam, tartalom)
    values (mentes_tipus, penzugy.budapesti_nap(), (m ->> 'szerver_verzio')::bigint, m -> 'darabszam', m)
    returning id into uj;
  return uj;
end $$;

-- Napi pillanatkép, a szinkron végén hívva (a számláló zárolása alatt): ha az adat változott az utolsó
-- pillanatkép óta, a mai elkészül vagy frissül, legfeljebb 10 percenként. A legutóbbi 30 nap marad meg.
create or replace function penzugy.napi_mentes() returns void
language plpgsql set search_path = '' as $$
declare
  jelenlegi bigint := (select ertek from penzugy.szinkron_szamlalo);
  ma date := penzugy.budapesti_nap();
  utolso record;
  mai record;
begin
  select m.szerver_verzio, m.keszult into utolso from penzugy.mentes m where m.tipus = 'napi' order by m.nap desc limit 1;
  if found and utolso.szerver_verzio = jelenlegi then
    return; -- semmi nem változott
  end if;

  select m.id, m.szerver_verzio, m.keszult into mai from penzugy.mentes m where m.tipus = 'napi' and m.nap = ma;
  if found then
    if mai.szerver_verzio > jelenlegi then
      -- Visszaugrott a számláló (az adatbázis egy régebbi állapotra került vissza): a mai pillanatkép a
      -- korábbi, teljesebb állapotot őrzi. Nem írjuk felül, hanem megtartjuk (a takarítás sem törli).
      update penzugy.mentes set tipus = 'visszaugras_elott' where id = mai.id;
      raise log '[penzugy] a számláló visszaugrott (% → %), a mai pillanatkép megőrizve', mai.szerver_verzio, jelenlegi;
    elsif now() - mai.keszult < interval '10 minutes' then
      return; -- ma már volt mentés az elmúlt percekben
    else
      delete from penzugy.mentes where id = mai.id;
    end if;
  end if;

  perform penzugy.mentes_tarolasa('napi');
  delete from penzugy.mentes where tipus = 'napi'
    and id not in (select id from penzugy.mentes where tipus = 'napi' order by nap desc limit 30);
end $$;

-- A visszatöltendő kategóriák sorrendje: minden szülő a gyerekei előtt, ha benne van a mentésben.
-- Ami után nem lehet a szülőjét elhelyezni (hiányzik vagy kör), a végére kerül.
-- Bemenet és kimenet: [{i, sor, gyerekek}, …]
create or replace function penzugy.kategoriak_szulo_elott(lista jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  kesz text[] := '{}';
  eredmeny jsonb := '[]';
  maradek jsonb;
  elem jsonb;
  szulo text;
begin
  loop
    exit when jsonb_array_length(lista) = 0;
    maradek := '[]';
    for elem in select value from jsonb_array_elements(lista) loop
      szulo := elem -> 'sor' ->> 'szulo_id';
      if szulo is null or szulo = any (kesz) then
        eredmeny := eredmeny || jsonb_build_array(elem);
        kesz := kesz || (elem -> 'sor' ->> 'id');
      else
        maradek := maradek || jsonb_build_array(elem);
      end if;
    end loop;
    if jsonb_array_length(maradek) = jsonb_array_length(lista) then
      return eredmeny || maradek;
    end if;
    lista := maradek;
  end loop;
  return eredmeny;
end $$;

-- A végpontok ------------------------------------------------------------------------------------

-- A teljes mentés letöltése (a felület fájlként menti el).
create or replace function public.mentes_letoltes() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform penzugy.jogosult();
  -- Amíg a mentés készül, nem írhat más: minden szinkron a számláló zárolásával kezdődik.
  perform 1 from penzugy.szinkron_szamlalo for share;
  return penzugy.mentes_keszitese();
end $$;

-- A szerveren tárolt mentések listája (a legújabb elöl), tartalom nélkül.
create or replace function public.mentesek() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform penzugy.jogosult();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'tipus', m.tipus, 'nap', m.nap, 'ido', penzugy.ido_ki(m.keszult),
             'szerver_verzio', m.szerver_verzio, 'darabszam', m.darabszam, 'meret', pg_column_size(m.tartalom))
           order by m.keszult desc, m.id desc)
      from penzugy.mentes m), '[]');
end $$;

-- Egy tárolt mentés tartalma (letöltéshez vagy visszatöltéshez).
create or replace function public.mentes_tartalom(mentes_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t jsonb;
begin
  perform penzugy.jogosult();
  select m.tartalom into t from penzugy.mentes m where m.id = mentes_id;
  if t is null then
    raise exception 'Nincs ilyen mentés.' using errcode = 'ZA001';
  end if;
  return t;
end $$;

-- Egy mentés visszatöltése. Egyetlen tranzakció: bármilyen hibánál semmi nem változik (a biztonsági
-- mentés sem marad meg). Előtte a jelenlegi állapotról biztonsági mentés készül.
-- Minden rekord új verziószámot kap, és ami a mentésben nincs, törölt lesz: így az eszközök a szokásos
-- szinkronnal kapják meg a visszaállított állapotot.
-- Válasz: {darabszam, torolve, verzio, elotte_mentes}
-- A Supabase a belépett felhasználó kéréseit 8 másodperc után leállítja; sok ezer tranzakció
-- visszatöltése ennél tovább tarthat. A függvényhez írt időkorlátot a PostgREST a hívás előtt beállítja.
create or replace function public.mentes_visszatoltes(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '120s' as $$
declare
  adatok jsonb;
  tipus text;
  sorok jsonb;
  elemek jsonb;
  sorrend jsonb := '{}';
  elem jsonb;
  beolvasott jsonb;
  sor jsonb;
  idk text[];
  i int;
  verzio bigint;
  most text := penzugy.ido_tarolt(now());
  elotte bigint;
  darabszam jsonb := '{}';
  torolt int := 0;
  megtartott text[];
  torlendo uuid;
  uzenet text;
begin
  perform penzugy.jogosult();

  if p is null or jsonb_typeof(p) <> 'object' or p ->> 'formatum' is distinct from 'penzugy-mentes' then
    perform penzugy.adathiba('Ez nem a pénzügyi program mentésfájlja');
  end if;
  if p -> 'formatum_verzio' is distinct from '1'::jsonb then
    perform penzugy.adathiba('Ismeretlen mentésformátum-verzió');
  end if;
  if jsonb_typeof(p -> 'sema_verzio') <> 'number' or scale((p -> 'sema_verzio')::numeric) <> 0
     or (p -> 'sema_verzio')::numeric > (select max(v.verzio) from penzugy.sema_verzio v) then
    perform penzugy.adathiba('A mentés a program egy újabb változatából való; előbb frissítsd a szervert');
  end if;
  adatok := p -> 'adatok';
  if adatok is null or jsonb_typeof(adatok) <> 'object' then
    perform penzugy.adathiba('A mentésből hiányoznak az adatok');
  end if;

  -- 1. Minden rekord mezőinek ellenőrzése, mielőtt bármihez nyúlnánk.
  foreach tipus in array penzugy.mentes_sorrend() loop
    sorok := coalesce(adatok -> tipus, '[]');
    if jsonb_typeof(sorok) <> 'array' then
      perform penzugy.adathiba('Hibás lista a mentésben: ' || tipus);
    end if;
    elemek := '[]';
    idk := '{}';
    for i in 0 .. jsonb_array_length(sorok) - 1 loop
      begin
        beolvasott := penzugy.egyseg_beolvasasa(tipus, sorok -> i);
        if (beolvasott -> 'sor' ->> 'id') = any (idk) then
          perform penzugy.adathiba('Ismétlődő azonosító');
        end if;
      exception when sqlstate 'ZA001' then
        get stacked diagnostics uzenet = message_text;
        perform penzugy.adathiba(format('%s, %s. rekord: %s', tipus, i + 1, uzenet));
      end;
      idk := idk || (beolvasott -> 'sor' ->> 'id');
      elemek := elemek || jsonb_build_array(jsonb_build_object('i', i, 'sor', beolvasott -> 'sor', 'gyerekek', beolvasott -> 'gyerekek'));
    end loop;
    if tipus = 'kategoria' then
      elemek := penzugy.kategoriak_szulo_elott(elemek);
    end if;
    sorrend := sorrend || jsonb_build_object(tipus, elemek);
  end loop;

  -- A számláló zárolása: amíg a visszatöltés tart, más nem írhat.
  select s.ertek into verzio from penzugy.szinkron_szamlalo s for update;

  -- 2. Biztonsági mentés a mostani állapotról, már a zár alatt.
  elotte := penzugy.mentes_tarolasa('visszatoltes_elott');

  -- 3. Beírás. Ami a mentésben nincs, törölt lesz (az eszközök a szinkronnal értesülnek róla).
  foreach tipus in array penzugy.mentes_sorrend() loop
    megtartott := '{}';
    for elem in select value from jsonb_array_elements(sorrend -> tipus) loop
      sor := elem -> 'sor';
      -- A törölt rekordoknál elég a mezők ellenőrzése: a régi, azóta átrendezett adatok ne tegyék
      -- visszatölthetetlenné a mentést.
      if not (sor ->> 'torolve')::boolean then
        begin
          perform penzugy.szabalyok_ellenorzese(tipus, sor, elem -> 'gyerekek', true);
        exception when sqlstate 'ZA001' or sqlstate 'ZA002' then
          get stacked diagnostics uzenet = message_text;
          perform penzugy.adathiba(format('%s, %s. rekord: %s', tipus, (elem ->> 'i')::int + 1, uzenet));
        end;
      end if;
      -- A visszatöltés a legfrissebb módosítás: egy régebbi eszközös szerkesztés ne írja felül.
      verzio := verzio + 1;
      perform penzugy.upsert(tipus, sor || jsonb_build_object('modositva', most, 'szerver_verzio', verzio));
      perform penzugy.gyerekek_mentese(tipus, (sor ->> 'id')::uuid, elem -> 'gyerekek');
      megtartott := megtartott || (sor ->> 'id');
    end loop;
    darabszam := darabszam || jsonb_build_object(tipus, cardinality(megtartott));

    for torlendo in execute format('select id from penzugy.%I where not torolve and not (id::text = any ($1)) order by id', tipus)
                    using megtartott loop
      verzio := verzio + 1;
      execute format('update penzugy.%I set torolve = true, modositva = $1::timestamptz, szerver_verzio = $2 where id = $3', tipus)
        using most, verzio, torlendo;
      torolt := torolt + 1;
    end loop;
    if tipus = 'kategoria' then
      perform penzugy.kategoriak_szerkezete_ellenorzes();
    end if;
  end loop;

  update penzugy.szinkron_szamlalo set ertek = verzio;
  -- A visszatöltés előtti biztonsági mentésekből a legutóbbi 5 marad meg.
  delete from penzugy.mentes d where d.tipus = 'visszatoltes_elott'
    and d.id not in (select m.id from penzugy.mentes m where m.tipus = 'visszatoltes_elott' order by m.id desc limit 5);

  return jsonb_build_object('darabszam', darabszam, 'torolve', torolt, 'verzio', verzio, 'elotte_mentes', elotte);
end $$;

-- Jogok ---------------------------------------------------------------------------------------

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as nev from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'penzugy' loop
    execute format('revoke all on function %s from public', f.nev);
  end loop;
end $$;

revoke execute on function public.mentes_letoltes() from public, anon;
revoke execute on function public.mentesek() from public, anon;
revoke execute on function public.mentes_tartalom(bigint) from public, anon;
revoke execute on function public.mentes_visszatoltes(jsonb) from public, anon;
grant execute on function public.mentes_letoltes() to authenticated;
grant execute on function public.mentesek() to authenticated;
grant execute on function public.mentes_tartalom(bigint) to authenticated;
grant execute on function public.mentes_visszatoltes(jsonb) to authenticated;
