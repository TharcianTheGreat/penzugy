-- Pénzügyi kezelő – blokkfotók a Supabase Storage-ban
-- Újra lefuttatható.
--
-- A fotók egy privát tárolóba (csatolmanyok) kerülnek, <azonosító>.<kiterjesztés> néven. A menete:
--   1. a felület feltölti a fájlt a Storage-ba (supabase.storage.from('csatolmanyok').upload);
--      ugyanazzal a névvel ismételt feltöltés „már létezik” hibát ad, ez nem baj;
--   2. utána a csatolmany_rogzitese() függvénnyel bejegyzi az adatbázisba. Innentől a többi eszköz
--      a szinkronnal értesül róla, és a fájlt a Storage-ból tölti le.
-- A tárolóhoz csak a jogosult (és ha be van kapcsolva, kétlépcsősen belépett) felhasználó fér hozzá.

-- A tároló: privát, legfeljebb 5 MB, csak JPEG, PNG vagy WebP.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('csatolmanyok', 'csatolmanyok', false, 5 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

create or replace function penzugy.foto_mime_kiterjesztes() returns jsonb
language sql immutable set search_path = '' as $$
  select '{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}'::jsonb
$$;

-- A tároló szabályai ezt hívják: igaz, ha a felhasználó jogosult (penzugy.jogosult() nem dob hibát).
-- A szabályok a felhasználó nevében futnak, ezért ezt az egy függvényt futtathatja.
create or replace function penzugy.foto_jogosult() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform penzugy.jogosult();
  return true;
exception when sqlstate '42501' then
  return false;
end $$;

-- Törölhető-e egy fájl: csak az, amelyiket nem jegyeztek be (egy félbemaradt feltöltés maradéka, vagy
-- egy azóta törölt tétel fotója, amit a felület eldob). A bejegyzett fotók nem törölhetők.
create or replace function penzugy.foto_arva(nev text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from penzugy.csatolmany c where c.fajlnev = nev)
$$;

grant usage on schema penzugy to authenticated;

drop policy if exists "penzugy: fotó megtekintése" on storage.objects;
drop policy if exists "penzugy: fotó feltöltése" on storage.objects;
drop policy if exists "penzugy: be nem jegyzett fotó törlése" on storage.objects;

create policy "penzugy: fotó megtekintése" on storage.objects for select to authenticated
  using (bucket_id = 'csatolmanyok' and penzugy.foto_jogosult());

create policy "penzugy: fotó feltöltése" on storage.objects for insert to authenticated
  with check (bucket_id = 'csatolmanyok' and penzugy.foto_jogosult()
              and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$');

create policy "penzugy: be nem jegyzett fotó törlése" on storage.objects for delete to authenticated
  using (bucket_id = 'csatolmanyok' and penzugy.foto_jogosult() and penzugy.foto_arva(name));

-- Egy feltöltött fotó bejegyzése. Bemenet: {id, tranzakcio_id, letrehozva}.
-- Válasz (mindig 200, a felület a „kod” alapján dönt, ahogy eddig a csatolmany.php válaszánál):
--   {ok: true, csatolmany}                      bejegyezve, vagy már korábban be volt jegyezve;
--   {hiba, kod: 'nincs_fajl'}                   a fájl még nincs a tárolóban (újra kell tölteni);
--   {hiba, kod: 'ismeretlen_tranzakcio'}        a tétel még nincs a szerveren (később újra);
--   {hiba, kod: 'torolt_tranzakcio'}            a tételt törölték (a fotó eldobható);
--   {hiba, kod: 'hibas'}                        hibás adat (végleges).
create or replace function public.csatolmany_rogzitese(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  azon uuid;
  tranzakcio uuid;
  letrehozva text;
  fajl record;
  tetel record;
  verzio bigint;
  sor jsonb;
begin
  perform penzugy.jogosult();
  begin
    if p is null or jsonb_typeof(p) <> 'object' then
      perform penzugy.adathiba('Hibás kérés');
    end if;
    azon := (penzugy.mezo('uuid', p -> 'id', 'id') #>> '{}')::uuid;
    tranzakcio := (penzugy.mezo('uuid', p -> 'tranzakcio_id', 'tranzakcio_id') #>> '{}')::uuid;
    letrehozva := penzugy.mezo('ido', p -> 'letrehozva', 'letrehozva') #>> '{}';
  exception when sqlstate 'ZA001' then
    return jsonb_build_object('hiba', sqlerrm, 'kod', 'hibas');
  end;

  -- A számláló zárolása: a bejegyzés így sorban következik a szinkronokkal és a visszatöltéssel.
  select s.ertek into verzio from penzugy.szinkron_szamlalo s for update;

  select to_jsonb(c) into sor from penzugy.csatolmany c where c.id = azon;
  if sor is not null then
    return jsonb_build_object('ok', true, 'csatolmany', penzugy.kimenet('csatolmany', sor));
  end if;

  select o.name, o.metadata into fajl from storage.objects o
   where o.bucket_id = 'csatolmanyok' and o.name in (azon || '.jpg', azon || '.png', azon || '.webp')
   order by o.created_at limit 1;
  if not found then
    return jsonb_build_object('hiba', 'A fotó még nincs feltöltve', 'kod', 'nincs_fajl');
  end if;
  if not penzugy.foto_mime_kiterjesztes() ? coalesce(fajl.metadata ->> 'mimetype', '') then
    return jsonb_build_object('hiba', 'Csak JPEG, PNG vagy WebP kép tölthető fel', 'kod', 'hibas');
  end if;

  select t.torolve into tetel from penzugy.tranzakcio t where t.id = tranzakcio;
  if not found then
    return jsonb_build_object('hiba', 'Ismeretlen tranzakció (még nincs a szerveren)', 'kod', 'ismeretlen_tranzakcio');
  end if;
  if tetel.torolve then
    return jsonb_build_object('hiba', 'A tranzakciót törölték', 'kod', 'torolt_tranzakcio');
  end if;

  verzio := verzio + 1;
  update penzugy.szinkron_szamlalo set ertek = verzio;
  insert into penzugy.csatolmany (id, tranzakcio_id, fajlnev, mime, meret, letrehozva, modositva, szerver_verzio, torolve)
    values (azon, tranzakcio, fajl.name, fajl.metadata ->> 'mimetype',
            coalesce((fajl.metadata ->> 'size')::int, 0), letrehozva::timestamptz, now(), verzio, false)
    returning to_jsonb(csatolmany.*) into sor;
  return jsonb_build_object('ok', true, 'csatolmany', penzugy.kimenet('csatolmany', sor));
end $$;

-- Jogok ---------------------------------------------------------------------------------------

revoke all on function penzugy.foto_mime_kiterjesztes() from public;
revoke all on function penzugy.foto_jogosult() from public;
revoke all on function penzugy.foto_arva(text) from public;
grant execute on function penzugy.foto_jogosult() to authenticated;
grant execute on function penzugy.foto_arva(text) to authenticated;

revoke execute on function public.csatolmany_rogzitese(jsonb) from public, anon;
grant execute on function public.csatolmany_rogzitese(jsonb) to authenticated;
