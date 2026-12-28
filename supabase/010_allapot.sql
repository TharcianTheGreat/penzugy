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
    'szerver_ido_utc', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );
end $$;

-- A Supabase alapból mindenkinek (a belépés nélküli „anon” szerepnek is) futtatási jogot ad a public
-- séma függvényeire. Ezt visszavonjuk: csak belépett felhasználó hívhatja, és a függvény maga is ellenőriz.
revoke execute on function public.allapot() from public, anon;
grant execute on function public.allapot() to authenticated;
