-- Concentré : une seule guilde par personne (après supabase-guildes.sql).
-- À coller une seule fois dans Supabase → SQL Editor → New query → Run.
-- Ne retire personne de ses guildes actuelles : empêche seulement d'entrer dans une deuxième.

-- Demander à rejoindre une guilde (lien d'invitation ou guilde ouverte).
create or replace function public.join_guild(p_gid text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g jsonb; me text := auth.uid()::text; n int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select data into g from public.docs where coll = 'guilds' and id = p_gid;
  -- Lien d'invitation valide, ou guilde ouverte (data.open) : n'importe qui peut demander à rejoindre.
  if g is null then raise exception 'invalid_invite'; end if;
  if not (coalesce(g->>'open', 'false') = 'true' or (coalesce(g->>'invite', '') <> '' and g->>'invite' = coalesce(p_code, ''))) then raise exception 'invalid_invite'; end if;
  if coalesce((g->'members'->>me)::numeric, 0) < 0 then raise exception 'kicked'; end if;
  if coalesce((g->'members'->>me)::numeric, 0) > 0 then return jsonb_build_object('name', g->>'name', 'status', 'member'); end if;
  -- Il faut quitter sa guilde avant de demander à en rejoindre une autre.
  if exists (select 1 from public.docs where coll = 'guilds' and coalesce((data->'members'->>me)::numeric, 0) > 0) then raise exception 'too_many_guilds'; end if;
  select count(*) into n from jsonb_each_text(g->'members') m where m.value::numeric > 0;
  if n >= 20 then raise exception 'guild_full'; end if;
  if not (coalesce(g->'requests', '{}'::jsonb) ? me) then
    if (select count(*) from jsonb_object_keys(coalesce(g->'requests', '{}'::jsonb))) >= 30 then raise exception 'too_many_requests'; end if;
    update public.docs
      set data = jsonb_set(data, '{requests}', coalesce(data->'requests', '{}'::jsonb)
                   || jsonb_build_object(me, (extract(epoch from now()) * 1000)::bigint), true),
          updated_at = now()
      where coll = 'guilds' and id = p_gid;
  end if;
  return jsonb_build_object('name', g->>'name', 'status', 'requested');
end
$$;

-- Accepter ou refuser une demande (n'importe quel membre de la guilde).
create or replace function public.answer_guild_request(p_gid text, p_uid text, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare g jsonb; n int; theirs int;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select data into g from public.docs where coll = 'guilds' and id = p_gid;
  if g is null or coalesce((g->'members'->>(auth.uid()::text))::numeric, 0) <= 0 then raise exception 'not_member'; end if;
  if not (coalesce(g->'requests', '{}'::jsonb) ? p_uid) then return; end if;
  g := jsonb_set(g, '{requests}', (g->'requests') - p_uid, true);
  if p_accept then
    select count(*) into n from jsonb_each_text(g->'members') m where m.value::numeric > 0;
    if n >= 20 then raise exception 'guild_full'; end if;
    select count(*) into theirs from public.docs
      where coll = 'guilds' and coalesce((data->'members'->>p_uid)::numeric, 0) > 0;
    if theirs >= 1 then raise exception 'too_many_guilds'; end if;
    g := jsonb_set(g, array['members', p_uid], to_jsonb((extract(epoch from now()) * 1000)::bigint), true);
  end if;
  update public.docs set data = g, updated_at = now() where coll = 'guilds' and id = p_gid;
end
$$;
