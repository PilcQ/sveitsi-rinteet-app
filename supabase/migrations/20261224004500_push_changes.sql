-- Supabase-projekti sveitsi-rinteet-app (ucdpjogkfwougtswreta). Ajetaan ennen push-funktion julkaisua.
-- Viimeisin muutos, josta puhelin tekee ilmoituksen tekstin. Tieto on julkinen, tilauksia se ei kerro.
alter table private.push_config add column event jsonb;

create function public.latest_push()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select c.event from private.push_config c;
$$;
revoke all on function public.latest_push() from public;
grant execute on function public.latest_push() to anon, authenticated;
