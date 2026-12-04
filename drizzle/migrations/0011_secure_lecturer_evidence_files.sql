create policy "Evidence owners and reviewers read files"
on storage.objects for select to authenticated
using (bucket_id = 'lecturer-evidence' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

create policy "Lecturers upload own evidence"
on storage.objects for insert to authenticated
with check (bucket_id = 'lecturer-evidence' and (storage.foldername(name))[1] = ((select auth.uid()))::text and (select public.has_role((select auth.uid()), 'lecturer')));

create policy "Evidence owners and reviewers delete files"
on storage.objects for delete to authenticated
using (bucket_id = 'lecturer-evidence' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));