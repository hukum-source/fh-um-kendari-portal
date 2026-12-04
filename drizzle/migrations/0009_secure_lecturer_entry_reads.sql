create policy "Public reads published academic entries"
on public.lecturer_academic_entries for select to anon
using (status = 'published' and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.status = 'published' and p.is_active));

create policy "Owners reviewers and public readers read academic entries"
on public.lecturer_academic_entries for select to authenticated
using (
  (status = 'published' and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.status = 'published' and p.is_active))
  or exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid()))
  or (select public.can_review_lecturers())
);