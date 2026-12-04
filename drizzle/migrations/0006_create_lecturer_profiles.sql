create table public.lecturer_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(user_id) on delete cascade,
  study_program_id uuid references public.study_programs(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  full_name text not null,
  academic_rank text not null default '',
  expertise text not null default '',
  nidn text,
  biography text not null default '',
  photo_url text,
  scopus_url text,
  google_scholar_url text,
  sinta_url text,
  orcid_url text,
  is_active boolean not null default true,
  status text not null default 'draft' check (status in ('draft','submitted','published','needs_revision')),
  review_note text not null default '',
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.lecturer_profiles to anon;
grant select, insert, update, delete on public.lecturer_profiles to authenticated;
grant all on public.lecturer_profiles to service_role;
alter table public.lecturer_profiles enable row level security;
create index lecturer_profiles_status_idx on public.lecturer_profiles (status, is_active, full_name);