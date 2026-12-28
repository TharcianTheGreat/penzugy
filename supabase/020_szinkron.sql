-- Pénzügyi kezelő – a szinkron a Supabase-en
-- Újra lefuttatható: minden függvényt lecserél.
--
-- Ugyanaz a logika és ugyanaz a kérés- és válaszforma, mint a PHP-s változat _szinkron.php és
-- szinkron.php fájljában, így a felület szinkronrésze alig változik.
--
-- Szinkronegységek: a tranzakció a bontásaival (tetelek, bennük cimkek) és fizetéseivel együtt,
-- a tárcacsoport a tagjaival együtt utazik; minden más egy rekord.
--
-- Hibakódok a függvényeken belül:
--   ZA001 = hibás adat (a változás érvénytelen, újraküldve sem lesz jó),
--   ZA002 = hiányzó hivatkozott rekord (ha ugyanabban a kérésben később megérkezik, újrapróbálható),
--   ZA003 = a szerveren újabb vagy ugyanaz a változat van („regebbi”, nem hiba).

create or replace function penzugy.adathiba(uzenet text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', uzenet using errcode = 'ZA001';
end $$;

create or replace function penzugy.hivatkozashiba(uzenet text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', uzenet using errcode = 'ZA002';
end $$;

-- Egységenként a mezők és a szabályuk, sorrendben. „?” = lehet null.
create or replace function penzugy.entitasok() returns jsonb
language sql immutable set search_path = '' as $$
  select '{
    "tarca": [["nev","szoveg:1:60"], ["tipus","enum:keszpenz,bankszamla,hitelkartya,megtakaritas,szep,egyeb"],
              ["penznem","penznem"], ["nyito_egyenleg","egesz"], ["sorrend","egesz"], ["archivalt","logikai"]],
    "tarca_csoport": [["nev","szoveg:1:60"]],
    "kategoria": [["nev","szoveg:1:60"], ["szulo_id","uuid?"], ["tipus","enum:kiadas,bevetel"], ["ikon","szoveg?:0:40"],
                  ["szin","szin?"], ["sorrend","egesz"], ["archivalt","logikai"]],
    "bolt": [["nev","szoveg:1:100"], ["alap_kategoria_id","uuid?"], ["alap_tarca_id","uuid?"], ["archivalt","logikai"]],
    "cimke": [["nev","szoveg:1:40"], ["szin","szin?"]],
    "tranzakcio": [["tipus","enum:kiadas,bevetel"], ["datum","datum"], ["bolt_id","uuid?"], ["vegosszeg","pozitiv"],
                   ["megjegyzes","szoveg?:0:2000"], ["letrehozva","ido"]],
    "atvezetes": [["datum","datum"], ["honnan_tarca_id","uuid"], ["hova_tarca_id","uuid"], ["osszeg","pozitiv"],
                  ["megjegyzes","szoveg?:0:255"]],
    "csatolmany": [["tranzakcio_id","uuid"], ["fajlnev","szoveg:1:100"], ["mime","szoveg:1:40"], ["meret","egesz"],
                   ["letrehozva","ido"]]
  }'::jsonb
$$;

-- A típusok a letöltés sorrendjében. A csatolmány csak letölthető: a fotófeltöltés hozza létre.
create or replace function penzugy.tipusok() returns text[]
language sql immutable set search_path = '' as $$
  select array['tarca','tarca_csoport','kategoria','bolt','cimke','tranzakcio','atvezetes','csatolmany']
$$;

-- Időbélyeg a kimenetben: 2026-11-27T10:15:00.123Z (mint a PHP-s változatban).
create or replace function penzugy.ido_ki(t timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(t at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- A szerver ideje, amit a mezők tárolnak (ezredmásodpercre kerekítve, UTC).
create or replace function penzugy.ido_tarolt(t timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(t at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS.MS') || '+00'
$$;

-- Mezőellenőrzés ---------------------------------------------------------------------

-- Egy mező ellenőrzése és normalizálása. Hibánál ZA001. Az eredmény jsonb (a táblába ebből kerül).
create or replace function penzugy.mezo(szabaly text, ertek jsonb, nev text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  reszek text[] := string_to_array(szabaly, ':');
  tipus text := reszek[1];
  lehet_null boolean := right(reszek[1], 1) = '?';
  s text;
  szam numeric;
  m text[];
  jo boolean;
  t timestamptz;
begin
  if lehet_null then
    tipus := left(tipus, -1);
  end if;

  if ertek is null or jsonb_typeof(ertek) = 'null' or (lehet_null and ertek = '""'::jsonb) then
    if lehet_null then
      return 'null'::jsonb;
    end if;
    -- Alapértékek a hiányzó, nem kötelező jellegű mezőkhöz.
    if tipus = 'egesz' then return '0'::jsonb; end if;
    if tipus = 'logikai' then return 'false'::jsonb; end if;
    if tipus = 'penznem' then return '"HUF"'::jsonb; end if;
    perform penzugy.adathiba('Hiányzó mező: ' || nev);
  end if;

  if tipus = 'szoveg' then
    if jsonb_typeof(ertek) <> 'string' then
      perform penzugy.adathiba('Szöveg kell: ' || nev);
    end if;
    s := btrim(ertek #>> '{}', E' \t\n\r\x0B');
    if char_length(s) < reszek[2]::int or char_length(s) > reszek[3]::int then
      perform penzugy.adathiba(format('Hibás hossz: %s (%s–%s karakter)', nev, reszek[2], reszek[3]));
    end if;
    if lehet_null and s = '' then
      return 'null'::jsonb;
    end if;
    return to_jsonb(s);

  elsif tipus = 'enum' then
    if jsonb_typeof(ertek) <> 'string' or not ((ertek #>> '{}') = any (string_to_array(reszek[2], ','))) then
      perform penzugy.adathiba('Ismeretlen érték: ' || nev);
    end if;
    return ertek;

  elsif tipus in ('egesz', 'pozitiv') then
    if jsonb_typeof(ertek) <> 'number' then
      perform penzugy.adathiba('Egész szám kell: ' || nev);
    end if;
    szam := ertek::numeric;
    if scale(szam) <> 0 or abs(szam) > 9007199254740991 then -- JavaScriptben ennél nagyobb egész nem pontos
      perform penzugy.adathiba('Egész szám kell: ' || nev);
    end if;
    if tipus = 'pozitiv' and szam <= 0 then
      perform penzugy.adathiba('Pozitív szám kell: ' || nev);
    end if;
    return to_jsonb(szam);

  elsif tipus = 'logikai' then
    if ertek = 'true'::jsonb or (jsonb_typeof(ertek) = 'number' and ertek::numeric = 1 and scale(ertek::numeric) = 0) then
      return 'true'::jsonb;
    end if;
    if ertek = 'false'::jsonb or (jsonb_typeof(ertek) = 'number' and ertek::numeric = 0 and scale(ertek::numeric) = 0) then
      return 'false'::jsonb;
    end if;
    perform penzugy.adathiba('Igen/nem érték kell: ' || nev);

  elsif tipus = 'uuid' then
    if jsonb_typeof(ertek) <> 'string'
       or (ertek #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform penzugy.adathiba('Hibás azonosító: ' || nev);
    end if;
    return to_jsonb(lower(ertek #>> '{}'));

  elsif tipus = 'szin' then
    if jsonb_typeof(ertek) <> 'string' or (ertek #>> '{}') !~* '^#[0-9a-f]{6}$' then
      perform penzugy.adathiba('Hibás szín: ' || nev);
    end if;
    return to_jsonb(lower(ertek #>> '{}'));

  elsif tipus = 'penznem' then
    if jsonb_typeof(ertek) <> 'string' or (ertek #>> '{}') !~ '^[A-Z]{3}$' then
      perform penzugy.adathiba('Hibás pénznem: ' || nev);
    end if;
    return ertek;

  elsif tipus = 'datum' then
    jo := false;
    if jsonb_typeof(ertek) = 'string' then
      m := regexp_match(ertek #>> '{}', '^(\d{4})-(\d{2})-(\d{2})$');
      if m is not null and m[1]::int between 1900 and 2200 then
        begin
          jo := to_char(make_date(m[1]::int, m[2]::int, m[3]::int), 'YYYY-MM-DD') = (ertek #>> '{}');
        exception when others then
          jo := false;
        end;
      end if;
    end if;
    if not jo then
      perform penzugy.adathiba('Hibás dátum: ' || nev);
    end if;
    return ertek;

  elsif tipus = 'ido' then
    -- ISO 8601 UTC időbélyeg: 2026-11-27T10:15:00.123Z
    t := null;
    if jsonb_typeof(ertek) = 'string' then
      m := regexp_match(ertek #>> '{}', '^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z$');
      if m is not null and m[4]::int <= 23 and m[5]::int <= 59 and m[6]::int <= 59 then
        begin
          t := make_timestamptz(m[1]::int, m[2]::int, m[3]::int, m[4]::int, m[5]::int,
                                (m[6] || coalesce(m[7], ''))::double precision, 'UTC');
        exception when others then
          t := null; -- nem létező nap (pl. február 30.)
        end;
      end if;
    end if;
    if t is null then
      perform penzugy.adathiba('Hibás időbélyeg: ' || nev);
    end if;
    return to_jsonb(penzugy.ido_tarolt(t));
  end if;

  raise exception 'Ismeretlen szabály: %', szabaly;
end $$;

-- Az egység gyerekelemei (tranzakció: tetelek, fizetesek; tárcacsoport: tagok), normalizálva.
create or replace function penzugy.gyerekek_normalizalasa(tipus text, adat jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  tagok jsonb;
  tetelek jsonb;
  fizetesek jsonb;
  norm_tetelek jsonb := '[]';
  norm_fizetesek jsonb := '[]';
  elem jsonb;
  cimkek jsonb;
  norm_cimkek jsonb;
  c jsonb;
  i int;
  idk text[] := '{}';
begin
  if tipus = 'tarca_csoport' then
    tagok := coalesce(nullif(adat -> 'tagok', 'null'::jsonb), '[]');
    if jsonb_typeof(tagok) <> 'array' or jsonb_array_length(tagok) > 200 then
      perform penzugy.adathiba('Hibás taglista');
    end if;
    -- Ismétlődés nélkül, az első előfordulás sorrendjében.
    norm_cimkek := '[]';
    for elem in select value from jsonb_array_elements(tagok) loop
      c := penzugy.mezo('uuid', elem, 'tagok');
      if not norm_cimkek @> jsonb_build_array(c) then
        norm_cimkek := norm_cimkek || jsonb_build_array(c);
      end if;
    end loop;
    return jsonb_build_object('tagok', norm_cimkek);
  end if;

  if tipus = 'tranzakcio' then
    tetelek := adat -> 'tetelek';
    fizetesek := adat -> 'fizetesek';
    if tetelek is null or jsonb_typeof(tetelek) <> 'array' or jsonb_array_length(tetelek) < 1
       or jsonb_array_length(tetelek) > 200 then
      perform penzugy.adathiba('Legalább egy bontássor kell (legfeljebb 200)');
    end if;
    if fizetesek is null or jsonb_typeof(fizetesek) <> 'array' or jsonb_array_length(fizetesek) < 1
       or jsonb_array_length(fizetesek) > 20 then
      perform penzugy.adathiba('Legalább egy fizetési sor kell (legfeljebb 20)');
    end if;

    i := 0;
    for elem in select value from jsonb_array_elements(tetelek) loop
      if jsonb_typeof(elem) <> 'object' then
        perform penzugy.adathiba('Hibás bontássor');
      end if;
      cimkek := coalesce(nullif(elem -> 'cimkek', 'null'::jsonb), '[]');
      if jsonb_typeof(cimkek) <> 'array' or jsonb_array_length(cimkek) > 20 then
        perform penzugy.adathiba('Hibás címkelista');
      end if;
      norm_cimkek := '[]';
      for c in select value from jsonb_array_elements(cimkek) loop
        c := penzugy.mezo('uuid', c, 'tetel.cimkek');
        if not norm_cimkek @> jsonb_build_array(c) then
          norm_cimkek := norm_cimkek || jsonb_build_array(c);
        end if;
      end loop;
      norm_tetelek := norm_tetelek || jsonb_build_array(jsonb_build_object(
        'id', penzugy.mezo('uuid', elem -> 'id', 'tetel.id'),
        'kategoria_id', penzugy.mezo('uuid', elem -> 'kategoria_id', 'tetel.kategoria_id'),
        'osszeg', penzugy.mezo('pozitiv', elem -> 'osszeg', 'tetel.osszeg'),
        'megjegyzes', penzugy.mezo('szoveg?:0:255', elem -> 'megjegyzes', 'tetel.megjegyzes'),
        'sorrend', case when elem ? 'sorrend' then penzugy.mezo('egesz', elem -> 'sorrend', 'tetel.sorrend')
                        else to_jsonb(i) end,
        'cimkek', norm_cimkek
      ));
      i := i + 1;
    end loop;

    for elem in select value from jsonb_array_elements(fizetesek) loop
      if jsonb_typeof(elem) <> 'object' then
        perform penzugy.adathiba('Hibás fizetési sor');
      end if;
      norm_fizetesek := norm_fizetesek || jsonb_build_array(jsonb_build_object(
        'id', penzugy.mezo('uuid', elem -> 'id', 'fizetes.id'),
        'tarca_id', penzugy.mezo('uuid', elem -> 'tarca_id', 'fizetes.tarca_id'),
        'osszeg', penzugy.mezo('pozitiv', elem -> 'osszeg', 'fizetes.osszeg')
      ));
    end loop;

    select array_agg(x ->> 'id') into idk
      from (select value as x from jsonb_array_elements(norm_tetelek)
            union all select value from jsonb_array_elements(norm_fizetesek)) s;
    if cardinality(idk) <> (select count(distinct v) from unnest(idk) v) then
      perform penzugy.adathiba('Ismétlődő sorazonosító');
    end if;
    return jsonb_build_object('tetelek', norm_tetelek, 'fizetesek', norm_fizetesek);
  end if;

  return '{}'::jsonb;
end $$;

-- Egy egység mezőinek ellenőrzése és normalizálása (a szinkron és a mentés visszatöltése is ezt használja).
-- Eredmény: {sor: a fő sor a tábla oszlopaival, gyerekek: …}
create or replace function penzugy.egyseg_beolvasasa(tipus text, adat jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  sor jsonb;
  mezo jsonb;
  jovo_hatar timestamptz := now() + interval '120 seconds'; -- ennyivel járhat előre egy eszköz órája
begin
  if adat is null or jsonb_typeof(adat) <> 'object' then
    perform penzugy.adathiba('Hiányzó adat');
  end if;
  sor := jsonb_build_object('id', penzugy.mezo('uuid', adat -> 'id', 'id'));
  for mezo in select value from jsonb_array_elements(penzugy.entitasok() -> tipus) loop
    sor := sor || jsonb_build_object(mezo ->> 0, penzugy.mezo(mezo ->> 1, adat -> (mezo ->> 0), mezo ->> 0));
  end loop;
  sor := sor || jsonb_build_object(
    'modositva', penzugy.mezo('ido', adat -> 'modositva', 'modositva'),
    'torolve', penzugy.mezo('logikai', coalesce(adat -> 'torolve', 'false'::jsonb), 'torolve')
  );
  -- Egy siető órájú eszköz jövőbeli időbélyege minden későbbi javítást „régebbinek” mutatna:
  -- a tűréshatáron túli jövőbeli időt a szerver mostani idejére cseréljük.
  for mezo in select value from jsonb_array_elements(penzugy.entitasok() -> tipus)
              union all select '["modositva","ido"]'::jsonb loop
    if mezo ->> 1 = 'ido' and (sor ->> (mezo ->> 0))::timestamptz > jovo_hatar then
      sor := sor || jsonb_build_object(mezo ->> 0, penzugy.ido_tarolt(now()));
    end if;
  end loop;
  return jsonb_build_object('sor', sor, 'gyerekek', penzugy.gyerekek_normalizalasa(tipus, adat));
end $$;

-- Hivatkozások és üzleti szabályok --------------------------------------------------------

-- Egy rekord adott oszlopai jsonb-ként, vagy null. A törölt rekordra is lehet hivatkozni.
create or replace function penzugy.rekord(tabla text, id uuid, oszlopok text default 'id') returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  r jsonb;
begin
  execute format('select to_jsonb(x) from (select %s from penzugy.%I where id = $1) x', oszlopok, tabla)
    into r using id;
  return r;
end $$;

create or replace function penzugy.kotelezo_rekord(tabla text, id text, leiras text, oszlopok text default 'id')
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  r jsonb;
begin
  if id is null then
    return null;
  end if;
  r := penzugy.rekord(tabla, id::uuid, oszlopok);
  if r is null then
    perform penzugy.hivatkozashiba('Ismeretlen ' || leiras);
  end if;
  return r;
end $$;

-- Hivatkozások és üzleti szabályok ellenőrzése. Visszatöltéskor a kategóriák szerkezetét nem
-- rekordonként, hanem a végén egyben ellenőrizzük (penzugy.kategoriak_szerkezete_ellenorzes).
create or replace function penzugy.szabalyok_ellenorzese(tipus text, sor jsonb, gy jsonb, visszatoltes boolean default false)
returns void
language plpgsql stable set search_path = '' as $$
declare
  regi jsonb;
  szulo jsonb;
  kat jsonb;
  t jsonb;
  f jsonb;
  c text;
  osszeg_tetel bigint := 0;
  osszeg_fizetes bigint := 0;
begin
  if tipus = 'kategoria' then
    if not visszatoltes then
      -- A régi tételek bontássorai a kategória típusához igazodnak: utólag nem változhat.
      regi := penzugy.rekord('kategoria', (sor ->> 'id')::uuid, 'tipus');
      if regi is not null and regi ->> 'tipus' <> sor ->> 'tipus' then
        perform penzugy.adathiba('A kategória típusa utólag nem módosítható');
      end if;
    end if;
    if sor ->> 'szulo_id' is not null then
      if sor ->> 'szulo_id' = sor ->> 'id' then
        perform penzugy.adathiba('A kategória nem lehet saját maga szülője');
      end if;
      szulo := penzugy.kotelezo_rekord('kategoria', sor ->> 'szulo_id', 'szülőkategória', 'szulo_id, tipus');
      -- Egy törlés ne akadjon el a szerkezeten; visszatöltéskor pedig a végén, egyben ellenőrizzük.
      if visszatoltes or (sor ->> 'torolve')::boolean then
        return;
      end if;
      if szulo ->> 'szulo_id' is not null then
        perform penzugy.adathiba('Alkategória alá nem tehető újabb alkategória');
      end if;
      if szulo ->> 'tipus' <> sor ->> 'tipus' then
        perform penzugy.adathiba('Az alkategória típusa egyezzen a főkategóriáéval');
      end if;
      -- Két szint van: aminek alkategóriái vannak, az nem kerülhet más alá.
      if exists (select 1 from penzugy.kategoria k where k.szulo_id = (sor ->> 'id')::uuid and not k.torolve) then
        perform penzugy.adathiba('Ennek a kategóriának vannak alkategóriái, ezért nem tehető más alá');
      end if;
    end if;

  elsif tipus = 'bolt' then
    perform penzugy.kotelezo_rekord('kategoria', sor ->> 'alap_kategoria_id', 'alapkategória');
    perform penzugy.kotelezo_rekord('tarca', sor ->> 'alap_tarca_id', 'alap tárca');

  elsif tipus = 'tarca_csoport' then
    for c in select value from jsonb_array_elements_text(gy -> 'tagok') loop
      perform penzugy.kotelezo_rekord('tarca', c, 'tárca a csoportban');
    end loop;

  elsif tipus = 'atvezetes' then
    if sor ->> 'honnan_tarca_id' = sor ->> 'hova_tarca_id' then
      perform penzugy.adathiba('Az átvezetés forrása és célja nem lehet ugyanaz a tárca');
    end if;
    perform penzugy.kotelezo_rekord('tarca', sor ->> 'honnan_tarca_id', 'forrástárca');
    perform penzugy.kotelezo_rekord('tarca', sor ->> 'hova_tarca_id', 'céltárca');

  elsif tipus = 'tranzakcio' then
    perform penzugy.kotelezo_rekord('bolt', sor ->> 'bolt_id', 'bolt');
    for t in select value from jsonb_array_elements(gy -> 'tetelek') loop
      kat := penzugy.kotelezo_rekord('kategoria', t ->> 'kategoria_id', 'kategória', 'tipus');
      if kat ->> 'tipus' <> sor ->> 'tipus' then
        perform penzugy.adathiba('A bontássor kategóriájának típusa nem egyezik a tranzakcióéval');
      end if;
      for c in select value from jsonb_array_elements_text(t -> 'cimkek') loop
        perform penzugy.kotelezo_rekord('cimke', c, 'címke');
      end loop;
      osszeg_tetel := osszeg_tetel + (t ->> 'osszeg')::bigint;
    end loop;
    for f in select value from jsonb_array_elements(gy -> 'fizetesek') loop
      perform penzugy.kotelezo_rekord('tarca', f ->> 'tarca_id', 'tárca');
      osszeg_fizetes := osszeg_fizetes + (f ->> 'osszeg')::bigint;
    end loop;
    if osszeg_tetel <> (sor ->> 'vegosszeg')::bigint then
      perform penzugy.adathiba('A bontások összege nem egyezik a végösszeggel');
    end if;
    if osszeg_fizetes <> (sor ->> 'vegosszeg')::bigint then
      perform penzugy.adathiba('A fizetések összege nem egyezik a végösszeggel');
    end if;
    -- A sorazonosítók nem ütközhetnek más tranzakció soraival.
    if exists (select 1 from penzugy.tranzakcio_tetel x
                where x.id in (select (e ->> 'id')::uuid from jsonb_array_elements(gy -> 'tetelek') e)
                  and x.tranzakcio_id <> (sor ->> 'id')::uuid)
       or exists (select 1 from penzugy.tranzakcio_fizetes x
                   where x.id in (select (e ->> 'id')::uuid from jsonb_array_elements(gy -> 'fizetesek') e)
                     and x.tranzakcio_id <> (sor ->> 'id')::uuid) then
      perform penzugy.adathiba('Ütköző sorazonosító');
    end if;
  end if;
end $$;

-- A kategóriák szerkezete egyben (visszatöltés után): két szint, az alkategória a saját típusú,
-- nem törölt főkategória alatt. A törölt kategóriák nem számítanak.
create or replace function penzugy.kategoriak_szerkezete_ellenorzes() returns void
language plpgsql stable set search_path = '' as $$
declare
  nev text;
begin
  select c.nev into nev
    from penzugy.kategoria c join penzugy.kategoria p on p.id = c.szulo_id
   where not c.torolve and (p.szulo_id is not null or p.tipus <> c.tipus or p.torolve)
   limit 1;
  if nev is not null then
    perform penzugy.adathiba(format('kategoria: „%s” rossz helyen van (alkategória alatt, más típus alatt vagy törölt főkategória alatt)', nev));
  end if;
end $$;

-- Mentés -----------------------------------------------------------------------------------

create or replace function penzugy.upsert(tipus text, sor jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  frissites text;
begin
  select string_agg(format('%1$I = excluded.%1$I', a.attname), ', ' order by a.attnum) into frissites
    from pg_attribute a
   where a.attrelid = format('penzugy.%I', tipus)::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname <> 'id';
  execute format('insert into penzugy.%1$I select * from jsonb_populate_record(null::penzugy.%1$I, $1)
                  on conflict (id) do update set %2$s', tipus, frissites)
    using sor;
end $$;

create or replace function penzugy.gyerekek_mentese(tipus text, egyseg_id uuid, gy jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  t jsonb;
begin
  if tipus = 'tarca_csoport' then
    delete from penzugy.tarca_csoport_tag where csoport_id = egyseg_id;
    insert into penzugy.tarca_csoport_tag (csoport_id, tarca_id)
      select egyseg_id, value::uuid from jsonb_array_elements_text(gy -> 'tagok');
  elsif tipus = 'tranzakcio' then
    delete from penzugy.tetel_cimke c using penzugy.tranzakcio_tetel x
     where x.id = c.tetel_id and x.tranzakcio_id = egyseg_id;
    delete from penzugy.tranzakcio_tetel where tranzakcio_id = egyseg_id;
    delete from penzugy.tranzakcio_fizetes where tranzakcio_id = egyseg_id;
    for t in select value from jsonb_array_elements(gy -> 'tetelek') loop
      insert into penzugy.tranzakcio_tetel (id, tranzakcio_id, kategoria_id, osszeg, megjegyzes, sorrend)
        values ((t ->> 'id')::uuid, egyseg_id, (t ->> 'kategoria_id')::uuid, (t ->> 'osszeg')::bigint,
                t ->> 'megjegyzes', (t ->> 'sorrend')::int);
      insert into penzugy.tetel_cimke (tetel_id, cimke_id)
        select (t ->> 'id')::uuid, value::uuid from jsonb_array_elements_text(t -> 'cimkek');
    end loop;
    insert into penzugy.tranzakcio_fizetes (id, tranzakcio_id, tarca_id, osszeg)
      select (e ->> 'id')::uuid, egyseg_id, (e ->> 'tarca_id')::uuid, (e ->> 'osszeg')::bigint
        from jsonb_array_elements(gy -> 'fizetesek') e;
  end if;
end $$;

-- Letöltés ----------------------------------------------------------------------------------

-- Egy tárolt sor a kimenet formájában, a gyerekelemeivel.
create or replace function penzugy.kimenet(tipus text, sor jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  egyseg_id uuid := (sor ->> 'id')::uuid;
  ki jsonb := sor - 'szerver_verzio';
begin
  if ki ? 'modositva' then
    ki := ki || jsonb_build_object('modositva', penzugy.ido_ki((sor ->> 'modositva')::timestamptz));
  end if;
  if ki ? 'letrehozva' then
    ki := ki || jsonb_build_object('letrehozva', penzugy.ido_ki((sor ->> 'letrehozva')::timestamptz));
  end if;
  if tipus = 'tarca_csoport' then
    ki := ki || jsonb_build_object('tagok', coalesce(
      (select jsonb_agg(g.tarca_id order by g.tarca_id) from penzugy.tarca_csoport_tag g where g.csoport_id = egyseg_id),
      '[]'));
  elsif tipus = 'tranzakcio' then
    ki := ki || jsonb_build_object(
      'tetelek', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', x.id, 'kategoria_id', x.kategoria_id, 'osszeg', x.osszeg, 'megjegyzes', x.megjegyzes,
                 'sorrend', x.sorrend,
                 'cimkek', coalesce((select jsonb_agg(c.cimke_id order by c.cimke_id)
                                       from penzugy.tetel_cimke c where c.tetel_id = x.id), '[]'))
               order by x.sorrend, x.id)
          from penzugy.tranzakcio_tetel x where x.tranzakcio_id = egyseg_id), '[]'),
      'fizetesek', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'tarca_id', f.tarca_id, 'osszeg', f.osszeg) order by f.id)
          from penzugy.tranzakcio_fizetes f where f.tranzakcio_id = egyseg_id), '[]'));
  end if;
  return ki;
end $$;

-- Egy egység a szerveren tárolt formájában (gyerekekkel), vagy null.
create or replace function penzugy.aktualis_egyseg(tipus text, id uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  sor jsonb;
begin
  execute format('select to_jsonb(x) from penzugy.%I x where x.id = $1', tipus) into sor using id;
  if sor is null then
    return null;
  end if;
  return penzugy.kimenet(tipus, sor);
end $$;

-- Változások az ota verzió után, legfeljebb felso verzióig. Ha valamelyik táblából egy lapnyinál
-- (500) több jönne, a válasz csak egy közös határverzióig tart, és tobb = true.
create or replace function penzugy.letoltes(ota bigint, felso bigint) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  lapmeret constant int := 500;
  tipus text;
  sorok jsonb;
  db int;
  utolso bigint;
  hatar bigint := felso;
  tobb boolean := false;
  nyers jsonb := '{}';
  valtozasok jsonb := '{}';
  kimenetek jsonb;
begin
  foreach tipus in array penzugy.tipusok() loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) order by x.szerver_verzio), ''[]''), count(*), max(x.szerver_verzio)
         from (select * from penzugy.%I where szerver_verzio > $1 and szerver_verzio <= $2
               order by szerver_verzio limit %s) x', tipus, lapmeret)
      into sorok, db, utolso using ota, felso;
    if db = lapmeret then
      tobb := true;
      hatar := least(hatar, utolso);
    end if;
    nyers := nyers || jsonb_build_object(tipus, sorok);
  end loop;

  foreach tipus in array penzugy.tipusok() loop
    select jsonb_agg(penzugy.kimenet(tipus, s) order by (s ->> 'szerver_verzio')::bigint) into kimenetek
      from jsonb_array_elements(nyers -> tipus) s
     where (s ->> 'szerver_verzio')::bigint <= hatar;
    if kimenetek is not null then
      valtozasok := valtozasok || jsonb_build_object(tipus, kimenetek);
    end if;
  end loop;
  return jsonb_build_object('ujraepites', false, 'valtozasok', valtozasok, 'verzio', greatest(ota, hatar), 'tobb', tobb);
end $$;

-- Változások alkalmazása ----------------------------------------------------------------------

-- Egy beérkező változás alkalmazása, a saját mentési pontjában. Eredmény: elfogadva | regebbi
-- (a szerveren újabb vagy ugyanaz van, nem hiba) | hibas (érvénytelen, újraküldve sem lesz jó) |
-- kesobb (átmeneti szerverhiba: a kliens később újraküldi).
create or replace function penzugy.valtozas_alkalmazasa(valtozas jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  tipus text;
  adat jsonb;
  eredmeny jsonb;
  beolvasott jsonb;
  sor jsonb;
  verzio bigint;
  meglevo timestamptz;
  uzenet text;
begin
  if jsonb_typeof(valtozas) = 'object' then
    if jsonb_typeof(valtozas -> 'tipus') = 'string' then
      tipus := valtozas ->> 'tipus';
    end if;
    adat := valtozas -> 'adat';
  end if;
  eredmeny := jsonb_build_object(
    'tipus', tipus,
    'id', case when jsonb_typeof(adat) = 'object' and jsonb_typeof(adat -> 'id') = 'string' then adat ->> 'id' end);

  begin
    if tipus is null or not (penzugy.entitasok() ? tipus) or tipus = 'csatolmany' then
      perform penzugy.adathiba('Ismeretlen vagy nem feltölthető típus');
    end if;
    beolvasott := penzugy.egyseg_beolvasasa(tipus, adat);
  exception
    when sqlstate 'ZA001' then
      return eredmeny || jsonb_build_object('eredmeny', 'hibas', 'hiba', sqlerrm);
    when others then
      -- Váratlan formájú adat: ez a rekord hibás, de a kérés többi változását nem akasztja meg.
      raise warning '[penzugy] szinkron ellenőrzés: %', sqlerrm;
      return eredmeny || jsonb_build_object('eredmeny', 'hibas', 'hiba', 'Érvénytelen adat');
  end;
  sor := beolvasott -> 'sor';
  eredmeny := eredmeny || jsonb_build_object('id', sor ->> 'id');

  begin
    -- A számláló növelése: minden elfogadott változás új verziószámot kap.
    update penzugy.szinkron_szamlalo set ertek = ertek + 1 returning ertek into verzio;

    execute format('select modositva from penzugy.%I where id = $1 for update', tipus)
      into meglevo using (sor ->> 'id')::uuid;
    -- A korábban eltárolt jövőbeli időbélyeg nem nyerhet: az hibás óra műve volt.
    if meglevo is not null and meglevo >= (sor ->> 'modositva')::timestamptz
       and meglevo <= now() + interval '120 seconds' then
      raise exception 'régebbi' using errcode = 'ZA003';
    end if;

    perform penzugy.szabalyok_ellenorzese(tipus, sor, beolvasott -> 'gyerekek');
    perform penzugy.upsert(tipus, sor || jsonb_build_object('szerver_verzio', verzio));
    perform penzugy.gyerekek_mentese(tipus, (sor ->> 'id')::uuid, beolvasott -> 'gyerekek');
    return eredmeny || jsonb_build_object('eredmeny', 'elfogadva', 'verzio', verzio);
  exception
    when sqlstate 'ZA003' then
      -- A szerver aktuális változata is visszamegy: lehet, hogy a kliens már túl van azon a verzión,
      -- így a letöltésben nem kapná meg, és nála maradna az elutasított szerkesztés.
      return eredmeny || jsonb_build_object('eredmeny', 'regebbi',
                                            'aktualis', penzugy.aktualis_egyseg(tipus, (sor ->> 'id')::uuid));
    when sqlstate 'ZA001' then
      return eredmeny || jsonb_build_object('eredmeny', 'hibas', 'hiba', sqlerrm);
    when sqlstate 'ZA002' then
      return eredmeny || jsonb_build_object('eredmeny', 'hibas', 'hiba', sqlerrm, 'ujraprobalhato', true);
    when others then
      -- Nem az adat a hibás (pl. zárolási időtúllépés): később újra kell próbálni.
      get stacked diagnostics uzenet = message_text;
      raise warning '[penzugy] szinkron mentés: %', uzenet;
      return eredmeny || jsonb_build_object('eredmeny', 'kesobb', 'hiba', 'Átmeneti szerverhiba');
  end;
end $$;

-- Egy kérés összes változása, sorban. Ami egy hiányzó rekordra hivatkozott, az a többi után újra
-- próbálkozik (pl. a tranzakció előbb érkezett, mint az új bolt, amelyre hivatkozik), amíg ez
-- valamelyiknél eredményt hoz.
create or replace function penzugy.valtozasok_alkalmazasa(valtozasok jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  eredmenyek jsonb[] := '{}';
  i int;
  haladt boolean;
  uj jsonb;
begin
  for i in 0 .. jsonb_array_length(valtozasok) - 1 loop
    eredmenyek := eredmenyek || penzugy.valtozas_alkalmazasa(valtozasok -> i);
  end loop;
  loop
    haladt := false;
    for i in 1 .. cardinality(eredmenyek) loop
      if coalesce((eredmenyek[i] ->> 'ujraprobalhato')::boolean, false) then
        uj := penzugy.valtozas_alkalmazasa(valtozasok -> (i - 1));
        eredmenyek[i] := uj;
        if not coalesce((uj ->> 'ujraprobalhato')::boolean, false) then
          haladt := true;
        end if;
      end if;
    end loop;
    exit when not haladt;
  end loop;
  return coalesce((select jsonb_agg(e - 'ujraprobalhato' order by n) from unnest(eredmenyek) with ordinality u(e, n)), '[]');
end $$;

-- A szinkron végpontja -------------------------------------------------------------------------
--
-- Bemenet: {ota_verzio, adatbazis, valtozasok?: [{tipus, adat}, …]}
--   ota_verzio: az eszköz utolsó ismert verziója; adatbazis: az eszköz által ismert adatbázis-azonosító
--   (első szinkronnál üres); valtozasok nélkül csak letöltés.
-- Válasz: {eredmenyek?, valtozasok: {tipus: [rekord, …]}, verzio, tobb, ujraepites, adatbazis, szerver_ido}
--
-- Ha az eszköz más azonosítót ismer, vagy előbbre jár a szervernél (a szerver adatbázisa egy régebbi
-- állapotra került vissza), ujraepites = true: ilyenkor a feltöltött változások feldolgozatlanok maradnak
-- („kesobb”), és az eszköz teljes újraszinkront végez, közben a saját adatait is visszaküldi.
create or replace function public.szinkron(p jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  ota bigint;
  kliens text := '';
  valtozasok jsonb;
  szamlalo bigint;
  azonosito uuid;
  uj_azonosito uuid;
  elobbre boolean;
  valasz jsonb;
begin
  perform penzugy.jogosult();

  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Hibás kérés' using errcode = '22023';
  end if;
  -- ota_verzio: nem negatív egész (számként vagy számjegyekből álló szövegként).
  if p -> 'ota_verzio' is null or jsonb_typeof(p -> 'ota_verzio') = 'null' then
    ota := 0;
  elsif jsonb_typeof(p -> 'ota_verzio') = 'number' and scale((p -> 'ota_verzio')::numeric) = 0
        and (p -> 'ota_verzio')::numeric between 0 and 9223372036854775807 then
    ota := (p -> 'ota_verzio')::numeric;
  elsif jsonb_typeof(p -> 'ota_verzio') = 'string' and (p ->> 'ota_verzio') ~ '^[0-9]{1,18}$' then
    ota := (p ->> 'ota_verzio')::bigint;
  else
    raise exception 'Hibás ota_verzio' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'adatbazis') = 'string' then
    kliens := p ->> 'adatbazis';
    if length(kliens) > 64 then
      raise exception 'Hibás adatbázis-azonosító' using errcode = '22023';
    end if;
  elsif p -> 'adatbazis' is not null and jsonb_typeof(p -> 'adatbazis') <> 'null' then
    raise exception 'Hibás adatbázis-azonosító' using errcode = '22023';
  end if;
  if p ? 'valtozasok' and jsonb_typeof(p -> 'valtozasok') <> 'null' then
    valtozasok := p -> 'valtozasok';
    if jsonb_typeof(valtozasok) <> 'array' or jsonb_array_length(valtozasok) > 500 then
      raise exception 'Hibás változáslista (legfeljebb 500 elem)' using errcode = '22023';
    end if;
  end if;

  -- A számláló sorának zárolása sorba állítja az egyidejű szinkronokat: a verziószámok a véglegesítés
  -- sorrendjében nőnek, és a letöltés egy következetes állapotot lát (közben más nem írhat).
  select s.ertek, s.azonosito into szamlalo, azonosito from penzugy.szinkron_szamlalo s for update;

  -- Még a változások alkalmazása előtt: egy régebbi vagy másik adatbázisra nem szabad úgy írni,
  -- mintha az eszköz ugyanazt látná.
  elobbre := ota > szamlalo;
  if elobbre and (kliens = '' or kliens = azonosito::text) then
    uj_azonosito := gen_random_uuid();
    update penzugy.szinkron_szamlalo set azonosito = uj_azonosito;
    azonosito := uj_azonosito;
    raise log '[penzugy] új adatbázis-azonosító: egy eszköz előbbre jár (számláló: %)', szamlalo;
  end if;

  if elobbre or (kliens <> '' and kliens <> azonosito::text) then
    valasz := jsonb_build_object('ujraepites', true, 'valtozasok', '{}'::jsonb, 'verzio', 0, 'tobb', true);
    if valtozasok is not null then
      valasz := valasz || jsonb_build_object('eredmenyek', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'tipus', case when jsonb_typeof(v -> 'tipus') = 'string' then v ->> 'tipus' end,
                 'id', case when jsonb_typeof(v -> 'adat' -> 'id') = 'string' then v -> 'adat' ->> 'id' end,
                 'eredmeny', 'kesobb',
                 'hiba', 'Teljes újraszinkron szükséges') order by n)
          from jsonb_array_elements(valtozasok) with ordinality e(v, n)), '[]'));
    end if;
  else
    if valtozasok is not null then
      valasz := jsonb_build_object('eredmenyek', penzugy.valtozasok_alkalmazasa(valtozasok));
    else
      valasz := '{}';
    end if;
    select s.ertek into szamlalo from penzugy.szinkron_szamlalo s;
    valasz := valasz || penzugy.letoltes(ota, szamlalo);
    -- Napi pillanatkép (ha az adat változott, legfeljebb 10 percenként). Hiba esetén csak naplóz:
    -- a szinkront sosem akasztja meg.
    begin
      perform penzugy.napi_mentes();
    exception when others then
      raise warning '[penzugy] napi mentés: %', sqlerrm;
    end;
  end if;

  return valasz || jsonb_build_object(
    'adatbazis', azonosito,
    'szerver_ido', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
end $$;

-- Jogok ---------------------------------------------------------------------------------------

-- A belső függvények csak a fenti végponton át futnak.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as nev from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'penzugy' loop
    execute format('revoke all on function %s from public', f.nev);
  end loop;
end $$;

revoke execute on function public.szinkron(jsonb) from public, anon;
grant execute on function public.szinkron(jsonb) to authenticated;
