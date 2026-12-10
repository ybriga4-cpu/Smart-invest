-- ─────────────────────────────────────────────────────────────────────────────
-- Suivi des demandes clients (prestations, diagnostic, Business analyse)
-- Sécurité : RLS activée SANS aucune politique, et droits retirés à anon et
-- authenticated. Seul le serveur (fonctions Vercel via DATABASE_URL) lit et
-- écrit cette table. Aucune lecture ni écriture directe depuis le navigateur.
-- Données personnelles (loi 09-08) : nom, e-mail, téléphone, description de projet.
-- Définir une durée de conservation (voir le bas du fichier).
-- ─────────────────────────────────────────────────────────────────────────────

create sequence if not exists public.demandes_ref_seq start 1;

create table if not exists public.demandes (
  id               uuid primary key default gen_random_uuid(),
  reference        text not null unique,
  source           text not null default 'prestations'
                   check (source in ('prestations','diagnostic','business_analyse','contact')),
  statut           text not null default 'nouvelle'
                   check (statut in ('nouvelle','qualifiee','devis_envoye','acceptee','en_cours','livree','perdue','annulee')),
  pack             text check (pack is null or pack in ('eligibilite','faisabilite','dossier')),
  profil           text,
  secteur          text,
  montant          text,
  nom              text not null,
  email            text not null,
  telephone        text,
  societe          text,
  projet           text,
  message          text,
  diagnostic       jsonb,
  fiche            jsonb,
  prix_mad         integer check (prix_mad is null or prix_mad >= 0),
  devis_envoye_le  date,
  livre_le         date,
  notes_internes   text,
  historique       jsonb not null default '[]'::jsonb,
  consentement_at  timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists demandes_statut_created_idx on public.demandes (statut, created_at desc);
create index if not exists demandes_email_idx          on public.demandes (lower(email));
create index if not exists demandes_source_idx         on public.demandes (source);

alter table public.demandes enable row level security;
revoke all on table public.demandes from anon, authenticated;
revoke all on sequence public.demandes_ref_seq from anon, authenticated;

-- Conservation : à planifier (exemple, à adapter) :
--   delete from public.demandes where statut in ('perdue','annulee') and updated_at < now() - interval '24 months';
