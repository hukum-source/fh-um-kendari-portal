alter policy "Lecturers create own draft and admins create profiles"
on public.lecturer_profiles
with check (
  (select public.can_review_lecturers())
  or ((select auth.uid()) = user_id and (select public.has_role((select auth.uid()), 'lecturer')) and status in ('draft','submitted') and reviewed_by is null and published_at is null)
);

alter policy "Lecturers create own drafts and admins create entries"
on public.lecturer_academic_entries
with check (
  (select public.can_review_lecturers())
  or (status in ('draft','submitted') and reviewed_by is null and published_at is null and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())))
);