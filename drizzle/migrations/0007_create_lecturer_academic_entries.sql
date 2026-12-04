create table public.lecturer_academic_entries (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.lecturer_profiles(id) on delete cascade,
  category text not null check (category in ('research','community_service','books','journals','awards','certifications','intellectual_property','external_education')),
  title text not null,
  year integer check (year > 0),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  public_url text,
  evidence_path text,
  status text not null default 'draft' check (status in ('draft','submitted','published','needs_revision')),
  review_note text not null default '',
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.lecturer_academic_entries to anon;
grant select, insert, update, delete on public.lecturer_academic_entries to authenticated;
grant all on public.lecturer_academic_entries to service_role;
alter table public.lecturer_academic_entries enable row level security;
create index lecturer_entries_review_idx on public.lecturer_academic_entries (lecturer_id, category, status, year desc);
create index lecturer_entries_submitted_idx on public.lecturer_academic_entries (status, submitted_at);
create index lecturer_entries_reviewer_idx on public.lecturer_academic_entries (reviewed_by);
create index lecturer_profiles_program_idx on public.lecturer_profiles (study_program_id);
create index lecturer_profiles_reviewer_idx on public.lecturer_profiles (reviewed_by);