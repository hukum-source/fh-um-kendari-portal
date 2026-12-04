create policy "Photo owners and reviewers read uploads"
on storage.objects for select to authenticated
using (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

create policy "Lecturers and reviewers upload profile photos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'lecturer-photos'
  and ((select public.can_review_lecturers()) or ((storage.foldername(name))[1] = ((select auth.uid()))::text and (select public.has_role((select auth.uid()), 'lecturer'))))
);

create policy "Photo owners and reviewers update uploads"
on storage.objects for update to authenticated
using (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())))
with check (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

create policy "Photo owners and reviewers delete uploads"
on storage.objects for delete to authenticated
using (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));