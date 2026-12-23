-- ─────────────────────────────────────────────────────────────────────────────
-- Questions posées à l'assistant : limite d'usage et connaissance des besoins.
-- Une ligne par question. Sécurité : RLS activée SANS politique, droits retirés à
-- anon et authenticated. Seul le serveur (DATABASE_URL) lit et écrit cette table.
-- Données personnelles (loi 09-08) : question, e-mail facultatif. L'adresse IP n'est
-- jamais enregistrée : seule une empreinte qui change chaque jour l'est.
-- Conservation : 12 mois, purge faite par api/_lib/assistantQuota.js.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.assistant_questions (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  niveau        text not null check (niveau in ('visiteur','email','compte','client','equipe')),
  visiteur      uuid,
  user_id       uuid,
  email         text,
  ip_jour       text,
  conversation  uuid not null,
  page          text,
  question      text not null,
  reponse       text,
  action        text,
  jetons_entree integer,
  jetons_sortie integer
);
create index if not exists assistant_questions_date_idx on public.assistant_questions (created_at desc);
create index if not exists assistant_questions_visiteur_idx on public.assistant_questions (visiteur, created_at);
create index if not exists assistant_questions_user_idx on public.assistant_questions (user_id, created_at);
create index if not exists assistant_questions_email_idx on public.assistant_questions (email, created_at);
create index if not exists assistant_questions_ip_idx on public.assistant_questions (ip_jour);
create index if not exists assistant_questions_conv_idx on public.assistant_questions (conversation, created_at);

alter table public.assistant_questions enable row level security;
revoke all on public.assistant_questions from anon, authenticated;
