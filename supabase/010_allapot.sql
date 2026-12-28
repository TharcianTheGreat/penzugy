-- Pénzügyi kezelő – állapotjelző (a Beállítások / Rendszerállapot része)
-- Újra lefuttatható: a függvényt lecseréli.

create or replace function public.allapot() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform penzugy.jogosult();
  return jsonb_build_object(
    'adatbazis', jsonb_build_object('allapot', 'ok', 'verzio', current_setting('server_version')),
    'sema_verzio', (select max(verzio) from penzugy.sema_verzio),
    'szinkron_verzio', (select ertek from penzugy.szinkron_szamlalo),
    'szerver_ido_utc', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    -- A szerveren tárolt mentések: darabszám és a legutóbbi öt (tartalom nélkül).
    'mentesek', (select jsonb_build_object(
                   'darab', count(*),
                   'legutobbi', coalesce(jsonb_agg(l.m) filter (where l.n <= 5), '[]'))
                   from (select jsonb_build_object('id', m.id, 'tipus', m.tipus, 'nap', m.nap,
                                                   'ido', penzugy.ido_ki(m.keszult), 'szerver_verzio', m.szerver_verzio,
                                                   'meret', pg_column_size(m.tartalom)) as m,
                                row_number() over (order by m.keszult desc, m.id desc) as n
                           from penzugy.mentes m) l)
  );
end $$;

-- A Supabase alapból mindenkinek (a belépés nélküli „anon” szerepnek is) futtatási jogot ad a public
-- séma függvényeire. Ezt visszavonjuk: csak belépett felhasználó hívhatja, és a függvény maga is ellenőriz.
revoke execute on function public.allapot() from public, anon;
grant execute on function public.allapot() to authenticated;
