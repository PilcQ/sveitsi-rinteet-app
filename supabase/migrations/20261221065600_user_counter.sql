-- Ajettu Supabase-projektiin sveitsi-rinteet-app (ucdpjogkfwougtswreta) 21.12.2026.
-- Suuntaa-antava käyttäjämäärä: satunnainen laitetunniste ja päivä. Ei IP-osoitteita.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.visits (
  device uuid not null,
  day date not null,
  primary key (day, device)
);
alter table private.visits enable row level security;
revoke all on private.visits from public, anon, authenticated;

-- Kirjaa laitteen käynnin tälle päivälle ja palauttaa 7 päivän eri laitteiden määrän.
create or replace function public.record_visit(device uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Helsinki')::date;
  n integer;
begin
  insert into private.visits (device, day) values (record_visit.device, today)
  on conflict do nothing;
  -- Vanhat rivit pois: taulussa on vain laskemiseen tarvittava viikko.
  delete from private.visits where day < today - 7;
  select count(distinct v.device) into n from private.visits v where v.day > today - 7;
  return n;
end;
$$;

-- Pelkkä lukumäärä, ei tunnisteita.
create or replace function public.weekly_users()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct v.device)::integer from private.visits v
  where v.day > (now() at time zone 'Europe/Helsinki')::date - 7;
$$;

revoke all on function public.record_visit(uuid) from public;
revoke all on function public.weekly_users() from public;
grant execute on function public.record_visit(uuid) to anon, authenticated;
grant execute on function public.weekly_users() to anon, authenticated;
