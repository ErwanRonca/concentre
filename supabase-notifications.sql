-- Concentré : notifications de fin sur téléphone.
-- À coller une seule fois dans Supabase → SQL Editor → New query → Run, APRÈS avoir créé la fonction « push » (supabase-push/index.ts).
-- Le téléphone dit d'avance ce qui va se terminer et quand ; la base vérifie toutes les 10 secondes et n'appelle la fonction que s'il y a quelque chose à envoyer.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Schéma non exposé : personne ne le lit depuis l'app.
create schema if not exists prive;
revoke all on schema prive from public, anon, authenticated;
create table if not exists prive.push_config (un boolean primary key default true check (un), publique text not null, secret text not null);
insert into prive.push_config (publique, secret)
  values ('BJ1eguMsYCOw3hQj7qfQhWajYMXK5f9MA23lPD5zZcRM28eFqluqpLUA98GpS-QyQZ_l72X9OAVPZTe2B3sIGNk', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (un) do nothing;
create table if not exists prive.push_abonnes (endpoint text primary key, uid uuid not null references auth.users(id) on delete cascade, p256dh text not null, auth text not null, vu timestamptz not null default now());
create index if not exists push_abonnes_uid on prive.push_abonnes (uid);
create table if not exists prive.push_rappels (endpoint text not null references prive.push_abonnes(endpoint) on delete cascade, a timestamptz not null, titre text not null, texte text not null, primary key (endpoint, a));
create index if not exists push_rappels_a on prive.push_rappels (a);

-- La clé publique, si tout est en place : c'est ce qui fait apparaître le réglage dans l'app.
create or replace function public.push_pret() returns text language sql stable security definer set search_path = '' as $$
  select publique from prive.push_config where auth.uid() is not null
$$;

-- Enregistrer cet appareil (cinq au plus par joueur ; seulement les vrais services de notification).
create or replace function public.push_abonne(p_endpoint text, p_p256dh text, p_auth text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
     or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$' or p_auth !~ '^[A-Za-z0-9_-]{16,40}$' then raise exception 'invalid_subscription'; end if;
  delete from prive.push_rappels r using prive.push_abonnes s where r.endpoint = s.endpoint and s.endpoint = p_endpoint and s.uid <> auth.uid();
  insert into prive.push_abonnes (endpoint, uid, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set uid = excluded.uid, p256dh = excluded.p256dh, auth = excluded.auth, vu = now();
  delete from prive.push_abonnes where uid = auth.uid() and endpoint not in (select endpoint from prive.push_abonnes where uid = auth.uid() order by vu desc limit 5);
end $$;

create or replace function public.push_oublie(p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from prive.push_abonnes where endpoint = p_endpoint and uid = auth.uid()
$$;

-- Remplacer les rappels de cet appareil (liste vide : tout annuler).
create or replace function public.push_prevoir(p_endpoint text, p_liste jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from prive.push_abonnes where endpoint = p_endpoint and uid = auth.uid()) then raise exception 'unknown_device'; end if;
  if jsonb_typeof(p_liste) <> 'array' or jsonb_array_length(p_liste) > 20 then raise exception 'invalid_list'; end if;
  delete from prive.push_rappels where endpoint = p_endpoint;
  insert into prive.push_rappels (endpoint, a, titre, texte)
    select p_endpoint, to_timestamp((x->>'a')::numeric / 1000), left(coalesce(x->>'titre', ''), 80), left(coalesce(x->>'texte', ''), 160)
    from jsonb_array_elements(p_liste) x
    where to_timestamp((x->>'a')::numeric / 1000) between now() - interval '1 minute' and now() + interval '24 hours'
    on conflict do nothing;
end $$;

-- Réservé à la fonction « push », qui présente le secret : prend les rappels arrivés à l'heure, une seule fois ; ceux de plus de 5 minutes sont jetés.
create or replace function public.push_a_envoyer(p_secret text) returns table (endpoint text, p256dh text, auth text, titre text, texte text, publique text) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from prive.push_config c where c.secret = p_secret) then raise exception 'forbidden'; end if;
  return query
    with pris as (delete from prive.push_rappels r where r.a <= now() returning r.*)
    select s.endpoint, s.p256dh, s.auth, p.titre, p.texte, c.publique
    from pris p join prive.push_abonnes s on s.endpoint = p.endpoint cross join prive.push_config c
    where p.a > now() - interval '5 minutes';
end $$;
create or replace function public.push_mort(p_secret text, p_endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from prive.push_abonnes s where s.endpoint = p_endpoint and exists (select 1 from prive.push_config c where c.secret = p_secret)
$$;

create or replace function prive.push_reveil() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from prive.push_rappels where a <= now()) then
    perform net.http_post(url := 'https://hujzumazyaomuqrzgoye.supabase.co/functions/v1/push', body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-concentre', (select secret from prive.push_config)));
  end if;
end $$;

revoke execute on function public.push_pret(), public.push_abonne(text, text, text), public.push_oublie(text), public.push_prevoir(text, jsonb) from public, anon;
grant execute on function public.push_pret(), public.push_abonne(text, text, text), public.push_oublie(text), public.push_prevoir(text, jsonb) to authenticated;
revoke execute on function public.push_a_envoyer(text), public.push_mort(text, text) from public, authenticated;
grant execute on function public.push_a_envoyer(text), public.push_mort(text, text) to anon;

select cron.schedule('concentre-push', '10 seconds', 'select prive.push_reveil()');
-- le journal des passages grossirait sans fin : on garde deux jours
select cron.schedule('concentre-push-menage', '17 4 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
