-- Initial schema (1/3): tables, constraints, index and RLS enablement.
-- Enumerations are text + check (not Postgres enums) so they are easy to migrate.
-- Cancelling a registration is a DELETE; there is no 'cancelled' status.
-- RLS is enabled in this file so no table is ever exposed without it.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  role text not null default 'user'
    constraint profiles_role_check check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    constraint activities_kind_check check (kind in ('class', 'event')),
  schedule_type text not null
    constraint activities_schedule_type_check
    check (schedule_type in ('fixed', 'sporadic')),
  title text not null,
  description text,
  location text,
  schedule_text text,
  starts_at timestamptz,
  ends_at timestamptz,
  -- null = unlimited slots
  max_slots int constraint activities_max_slots_check check (max_slots > 0),
  cover_url text,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  constraint activities_fixed_schedule_check check (
    schedule_type <> 'fixed'
    or (schedule_text is not null and btrim(schedule_text) <> '')
  ),
  constraint activities_sporadic_schedule_check check (
    schedule_type <> 'sporadic' or starts_at is not null
  ),
  -- Only enforced when both are set (ends_at >= null evaluates to null, which passes).
  constraint activities_ends_after_starts_check check (
    ends_at is null or ends_at >= starts_at
  )
);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  activity_id uuid not null references public.activities (id) on delete cascade,
  -- No default: the set_registration_status trigger always assigns it.
  status text not null
    constraint registrations_status_check
    check (status in ('confirmed', 'waitlist')),
  created_at timestamptz not null default now(),
  constraint registrations_user_activity_key unique (user_id, activity_id)
);

create index registrations_activity_status_created_idx
  on public.registrations (activity_id, status, created_at);

create table public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  category text,
  cover_url text,
  file_url text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.activities enable row level security;
alter table public.registrations enable row level security;
alter table public.books enable row level security;
