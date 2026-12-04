create policy "Lecturers create own drafts and admins create entries"
on public.lecturer_academic_entries for insert to authenticated
with check (
  (select public.can_review_lecturers())
  or (status = 'draft' and reviewed_by is null and published_at is null and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())))
);

create policy "Lecturers edit own unpublished entries and admins edit all"
on public.lecturer_academic_entries for update to authenticated
using (exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())) or (select public.can_review_lecturers()))
with check (
  (select public.can_review_lecturers())
  or (status in ('draft','submitted') and reviewed_by is null and published_at is null and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())))
);

create policy "Lecturers delete own entries and admins delete all"
on public.lecturer_academic_entries for delete to authenticated
using (exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())) or (select public.can_review_lecturers()));