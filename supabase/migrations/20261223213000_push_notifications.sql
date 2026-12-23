-- Ajettu Supabase-projektiin sveitsi-rinteet-app (ucdpjogkfwougtswreta) 23.12.2026.
-- Ilmoitukset uusista rinteistä ja hisseistä. Tilauksesta tallennetaan vain selaimen antama osoite.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table private.push_subscriptions (
  endpoint text primary key,
  created_at timestamptz not null default now()
);
-- Yksi rivi: ajastuksen tunniste, avainpari (funktio luo sen) ja viimeksi nähdyt määrät.
create table private.push_config (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  vapid_private jsonb,
  vapid_public text,
  lifts integer,
  slopes integer,
  checked_at timestamptz
);
insert into private.push_config default values;
alter table private.push_subscriptions enable row level security;
alter table private.push_config enable row level security;
revoke all on private.push_subscriptions, private.push_config from public, anon, authenticated;

-- Tallentaa tilauksen. Vain tunnettujen ilmoituspalvelujen osoitteet kelpaavat, jotta palvelin ei kutsu muita.
create function public.save_push(endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if length(save_push.endpoint) > 1000 or save_push.endpoint !~
    '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[^\s]+$'
  then
    raise exception 'invalid endpoint' using errcode = '22023';
  end if;
  if (select count(*) from private.push_subscriptions) >= 5000 then
    raise exception 'too many subscriptions' using errcode = '53400';
  end if;
  insert into private.push_subscriptions (endpoint) values (save_push.endpoint) on conflict do nothing;
end;
$$;

-- Osoite on salainen ja vain tilaajan tiedossa, joten sen tunteminen riittää poistamiseen.
create function public.delete_push(endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_subscriptions s where s.endpoint = delete_push.endpoint;
$$;

revoke all on function public.save_push(text), public.delete_push(text) from public;
grant execute on function public.save_push(text), public.delete_push(text) to anon, authenticated;

-- Klo 7–22 Suomen aikaa kesällä ja talvella (cron käyttää UTC-aikaa, funktio tarkistaa kellon).
select cron.schedule('push-rinteet', '*/5 4-19 * * *', $$
  select net.http_post(
    url := 'https://ucdpjogkfwougtswreta.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select secret from private.push_config)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$$);
-- Ajojen loki siivotaan, jotta se ei kasva rajatta.
select cron.schedule('push-siivous', '30 1 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
