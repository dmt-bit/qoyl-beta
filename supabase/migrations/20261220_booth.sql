-- Style Match Photo Booth, Phase 1.
-- REVIEW BEFORE RUNNING. Run on the dev project first; never on production
-- without Daily's go-ahead.
--
-- Every booth table has RLS on and NO policies, so the anon/auth keys can't
-- read or write them. Only the server (service role) touches booth data.

-- Profiles created at the booth are marked so they can be told apart.
alter table hair_profiles add column if not exists source text;

-- One row per booth deployment (pop-up week, party, conference). Links to
-- the existing events table when there is one.
create table if not exists booth_events (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events(id) on delete set null,
  name text not null,
  host text,
  date date,
  frame_set_id text default 'signature',
  price integer default 500,             -- cents
  mode text not null default 'FREE' check (mode in ('PAID', 'FREE')),
  host_sharing_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists booth_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references booth_events(id) on delete set null,
  kiosk_id text not null,
  email text not null,
  -- Set when the email had no account (new booth profile), or after the
  -- guest claims an existing account through the emailed link.
  profile_id uuid references hair_profiles(id) on delete set null,
  pending_claim boolean not null default false,
  mode text not null check (mode in ('PAID', 'FREE')),
  status text not null default 'started',
  chosen_style_id text,
  chosen_style_name text,
  intake jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz not null
);
create index if not exists booth_sessions_email_idx on booth_sessions (email);

create table if not exists booth_consents (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references booth_sessions(id) on delete cascade,
  consent_version text not null,
  a1 boolean not null,
  a2 boolean not null default false,
  b boolean not null default false,
  c boolean not null default false,
  is_minor boolean not null default false,
  guardian_name text,
  guardian_relationship text,
  signature_name text,                   -- street mode: typed full name as electronic signature
  consented_at timestamptz not null default now(),
  constraint minor_needs_guardian check (not is_minor or (guardian_name is not null and guardian_relationship is not null)),
  constraint no_social_for_minors check (not (is_minor and b))
);

create table if not exists booth_media (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_sessions(id) on delete cascade,
  kind text not null check (kind in ('raw_frame', 'strip', 'generated_frame')),
  storage_path text not null,
  frame_index integer,                   -- which shot (0-3); null for the strip
  provider text,                         -- styled photos: which try-on provider made it
  generation_ms integer,                 -- styled photos: how long it took (latency telemetry)
  created_at timestamptz not null default now(),
  delete_after timestamptz not null
);
create index if not exists booth_media_expiry_idx on booth_media (delete_after);

create table if not exists booth_payments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references booth_sessions(id) on delete cascade,
  provider text not null,
  amount integer not null,
  status text not null,
  external_ref text,
  created_at timestamptz not null default now()
);

-- Async work (email delivery, Style Match). unique(session_id, kind) means
-- retries and offline re-syncs can't create a second job.
create table if not exists booth_jobs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_sessions(id) on delete cascade,
  kind text not null check (kind in ('deliver_email', 'style_match')),
  status text not null default 'queued',
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  unique (session_id, kind)
);

-- Emails are written here. They're only sent when BOOTH_SEND_EMAILS is on.
create table if not exists booth_outbox (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references booth_sessions(id) on delete cascade,
  to_email text not null,
  subject text not null,
  html text not null,
  text text not null,
  kind text not null,
  created_at timestamptz not null default now()
);

-- Links for the guest. Only the hash is stored.
--   view:  QR on the printed strip. Shows that guest's result only.
--   claim: emailed link. Proves the guest owns the email, so it may attach
--          the session to an existing account.
create table if not exists booth_claims (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_sessions(id) on delete cascade,
  purpose text not null check (purpose in ('view', 'claim')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  claimed_at timestamptz
);

create table if not exists booth_idempotency (
  key text primary key,
  response jsonb not null,
  created_at timestamptz not null default now()
);

-- Links a booth session to the Style Match it generated (Phase 2 / flag a2).
create table if not exists style_match_jobs (
  id uuid primary key default gen_random_uuid(),
  booth_session_id uuid not null references booth_sessions(id) on delete cascade,
  style_match_id uuid references style_matches(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Street mode: the QR the photographer shows. The guest signs up on their
-- own phone through it, once, within a few minutes.
create table if not exists booth_street_invites (
  id uuid primary key default gen_random_uuid(),
  kiosk_id text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  session_id uuid references booth_sessions(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table booth_street_invites enable row level security;
alter table booth_events      enable row level security;
alter table booth_sessions    enable row level security;
alter table booth_consents    enable row level security;
alter table booth_media       enable row level security;
alter table booth_payments    enable row level security;
alter table booth_jobs        enable row level security;
alter table booth_outbox      enable row level security;
alter table booth_claims      enable row level security;
alter table booth_idempotency enable row level security;
alter table style_match_jobs  enable row level security;

-- Private bucket: no public URLs, signed URLs only.
insert into storage.buckets (id, name, public)
values ('booth-media', 'booth-media', false)
on conflict (id) do update set public = false;
