-- Photobooth: events, sessions and one row per person, plus a private photo
-- bucket and a small rate limiter. Safe to run more than once.
--
-- Run this in the Supabase SQL editor. Every table is locked to the server
-- (RLS on, no policies): the booth routes use the service role, and nothing
-- here is readable from a browser.

create table if not exists booth_events (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists booth_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references booth_events(id) on delete set null,
  party_size int not null check (party_size between 1 and 4),
  -- Set by the card reader step on the iPad. The booth never charges here;
  -- this only records that payment happened and the processor's reference.
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'comped')),
  payment_ref text,
  created_at timestamptz not null default now()
);
create index if not exists booth_sessions_event_idx on booth_sessions (event_id, created_at desc);

create table if not exists booth_guests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references booth_sessions(id) on delete cascade,
  position int not null check (position between 1 and 4),
  look_id text,
  color_id text,
  -- "I don't want a style": a plain strip, no try-on, no personal cart.
  no_style boolean not null default false,
  -- Short code in the strip's QR link: qoyl.live/c/<short_code>
  short_code text unique not null,
  -- Paths inside the private booth-photos bucket. Cleared when photos expire.
  photo_path text,
  tryon_path text,
  tryon_status text not null default 'none' check (tryon_status in ('none', 'working', 'done', 'needs_solo', 'failed')),
  photos_expire_at timestamptz not null default (now() + interval '24 hours'),
  photos_deleted_at timestamptz,
  scan_count int not null default 0,
  first_scanned_at timestamptz,
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  style_match_id uuid,
  cart_id uuid,
  created_at timestamptz not null default now(),
  unique (session_id, position)
);
create index if not exists booth_guests_session_idx on booth_guests (session_id);
create index if not exists booth_guests_expiry_idx on booth_guests (photos_expire_at) where photos_deleted_at is null;

alter table booth_events enable row level security;
alter table booth_sessions enable row level security;
alter table booth_guests enable row level security;

-- Private bucket for booth photos and try-on results. Not public: the app
-- reads them with short-lived signed links.
insert into storage.buckets (id, name, public)
values ('booth-photos', 'booth-photos', false)
on conflict (id) do update set public = false;

-- Rate limiter used by the booth routes and the photo analysis and try-on
-- routes. One row per key per time window.
create table if not exists rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);
alter table rate_limits enable row level security;

create or replace function rate_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  h int;
begin
  insert into rate_limits (key, window_start, hits) values (p_key, w, 1)
  on conflict (key, window_start) do update set hits = rate_limits.hits + 1
  returning hits into h;

  -- Cheap cleanup of old windows, about once in a hundred calls.
  if random() < 0.01 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;

  return h <= p_limit;
end;
$$;

revoke all on function rate_limit_hit(text, int, int) from public, anon, authenticated;
grant execute on function rate_limit_hit(text, int, int) to service_role;
