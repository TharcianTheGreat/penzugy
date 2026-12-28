-- Pénzügyi kezelő – belépett eszközök (a Supabase munkamenetei)
-- Újra lefuttatható.
--
-- Minden belépés egy munkamenet az auth.sessions táblában. Egy elveszett eszköz munkamenetének
-- törlésével az eszköz kilép: a belépését nem tudja megújítani, és a penzugy.jogosult() már a
-- következő kérésénél elutasítja.

-- A fiók munkamenetei, a legutóbb használt elöl. Az eszközt a böngésző azonosítója írja le.
create or replace function public.munkamenetek() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  felhasznalo uuid := penzugy.jogosult();
  sajat uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id,
             'eszkoz', coalesce(m.user_agent, ''),
             'ip', coalesce(host(m.ip), ''),
             'letrehozva', penzugy.ido_ki(m.created_at),
             'utoljara', penzugy.ido_ki(m.utoljara),
             'ketlepcsos', m.aal::text = 'aal2',
             'ez', m.id = sajat)
           order by m.id = sajat desc, m.utoljara desc)
      from (select s.*, greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc') as utoljara
              from auth.sessions s
             where s.user_id = felhasznalo and (s.not_after is null or s.not_after > now())) m), '[]');
end $$;

-- Kiléptetés. Bemenet: {id} egy eszközhöz, vagy {minden_mas: true} az összes többihez.
-- A saját munkamenet így nem léptethető ki (arra a Kilépés gomb való). Válasz: {kileptetve: db}.
create or replace function public.munkamenet_kileptetes(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  felhasznalo uuid := penzugy.jogosult();
  sajat uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  db int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Hibás kérés' using errcode = '22023';
  end if;
  if p -> 'minden_mas' = 'true'::jsonb then
    delete from auth.sessions s where s.user_id = felhasznalo and s.id is distinct from sajat;
  elsif jsonb_typeof(p -> 'id') = 'string' and (p ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if (p ->> 'id')::uuid = sajat then
      raise exception 'Ezt az eszközt a Kilépés gombbal léptetheted ki.' using errcode = '22023';
    end if;
    delete from auth.sessions s where s.user_id = felhasznalo and s.id = (p ->> 'id')::uuid;
  else
    raise exception 'Hibás kérés' using errcode = '22023';
  end if;
  get diagnostics db = row_count;
  return jsonb_build_object('kileptetve', db);
end $$;

revoke execute on function public.munkamenetek() from public, anon;
revoke execute on function public.munkamenet_kileptetes(jsonb) from public, anon;
grant execute on function public.munkamenetek() to authenticated;
grant execute on function public.munkamenet_kileptetes(jsonb) to authenticated;
