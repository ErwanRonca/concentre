-- Concentré : une seule guilde par personne (après supabase-guildes.sql).
-- À coller une seule fois dans Supabase → SQL Editor → New query → Run.
-- Ne retire personne de ses guildes actuelles : empêche seulement d'entrer dans une deuxième.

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
