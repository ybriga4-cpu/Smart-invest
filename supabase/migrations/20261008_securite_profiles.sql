-- ════════════════════════════════════════════════════════════════════════════
-- Smart-Invest.ia — Verrouillage des colonnes d'abonnement de public.profiles
-- À exécuter UNE FOIS dans Supabase → SQL Editor (projet de production
-- fcqqvlzzqqptenrculsy). Idempotent : peut être relancé sans risque.
--
-- FAILLE CORRIGÉE : le navigateur met à jour sa propre ligne de profiles
-- (lib/auth.js). Si la règle RLS d'UPDATE autorise « id = auth.uid() » sans
-- restriction de colonnes, n'importe quel utilisateur peut exécuter dans la
-- console de son navigateur :
--     supabase.from('profiles').update({ plan: 'premium' }).eq('id', monId)
-- et obtenir l'accès Premium — y compris aux routes IA payées par vous.
--
-- CORRECTIF : un trigger refuse toute modification des colonnes de
-- facturation par un utilisateur connecté (rôle "authenticated"/"anon").
-- Restent autorisés : le SQL Editor / le tableau de bord Supabase, les
-- fonctions utilisant la clé service_role, et le trigger d'inscription.
-- ════════════════════════════════════════════════════════════════════════════

-- 0) DIAGNOSTIC (lecture seule) — à lancer d'abord pour voir l'état actuel.
--    Si une policy UPDATE a "qual" = (auth.uid() = id) sans "with_check"
--    restrictif, la faille est ouverte.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'profiles'
order by cmd;

select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

-- 1) RLS activée (sans effet si déjà le cas).
alter table public.profiles enable row level security;

-- 2) Fonction de garde (SECURITY INVOKER volontairement : current_user doit
--    refléter le rôle réel de l'appelant).
create or replace function public.si_protect_profile_billing()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  protected_cols constant text[] := array[
    'plan', 'is_trial', 'trial_end', 'plan_start', 'plan_end',
    'billing_cycle', 'stripe_customer_id', 'stripe_subscription_id',
    'role', 'is_admin', 'ai_quota', 'ai_messages_quota'
  ];
  -- nullif(…, '') : ces paramètres valent '' (et non NULL) hors requête API,
  -- ce qui ferait échouer le cast ::jsonb dans le SQL Editor.
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                            nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role');
  old_j jsonb;
  new_j jsonb := to_jsonb(new);
  c text;
begin
  -- Appels de confiance : service_role, ou rôle base de données qui n'est pas
  -- un utilisateur final (postgres / SQL Editor, supabase_auth_admin…).
  if jwt_role = 'service_role' or current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Un utilisateur qui crée sa ligne démarre toujours en gratuit, sans essai.
    if new_j ? 'plan'     then new := jsonb_populate_record(new, jsonb_build_object('plan', 'gratuit')); end if;
    if new_j ? 'is_trial' then new := jsonb_populate_record(new, jsonb_build_object('is_trial', false)); end if;
    if new_j ? 'role'     then new := jsonb_populate_record(new, jsonb_build_object('role', null)); end if;
    if new_j ? 'is_admin' then new := jsonb_populate_record(new, jsonb_build_object('is_admin', false)); end if;
    return new;
  end if;

  old_j := to_jsonb(old);
  foreach c in array protected_cols loop
    if old_j ? c and (new_j -> c) is distinct from (old_j -> c) then
      raise exception 'Modification de la colonne % interdite depuis le client', c
        using errcode = '42501';
    end if;
  end loop;

  -- Interdit aussi de « déplacer » sa ligne sur un autre identifiant.
  if (new_j -> 'id') is distinct from (old_j -> 'id') then
    raise exception 'Modification de l''identifiant interdite' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists si_protect_profile_billing on public.profiles;
create trigger si_protect_profile_billing
  before insert or update on public.profiles
  for each row execute function public.si_protect_profile_billing();

-- 3) La fonction de garde n'a pas à être appelable via l'API REST.
revoke all on function public.si_protect_profile_billing() from public, anon, authenticated;

-- 4) VÉRIFICATION — en se faisant passer pour un utilisateur connecté :
--    (remplacez l'UUID par celui d'un compte de test)
-- begin;
--   set local role authenticated;
--   select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000000"}', true);
--   update public.profiles set plan = 'premium' where id = '00000000-0000-0000-0000-000000000000';
--   -- attendu : ERROR  Modification de la colonne plan interdite depuis le client
-- rollback;
