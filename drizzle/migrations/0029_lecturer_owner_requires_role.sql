
DROP POLICY IF EXISTS "Owners reviewers and public readers read academic entries" ON public.lecturer_academic_entries;
CREATE POLICY "Owners reviewers and public readers read academic entries" ON public.lecturer_academic_entries FOR SELECT TO authenticated
USING (((status = 'published') AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.status = 'published' AND p.is_active))
  OR ((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())))
  OR (SELECT public.can_review_lecturers()));

DROP POLICY IF EXISTS "Lecturers delete own entries and admins delete all" ON public.lecturer_academic_entries;
CREATE POLICY "Lecturers delete own entries and admins delete all" ON public.lecturer_academic_entries FOR DELETE TO authenticated
USING (((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())))
  OR (SELECT public.can_review_lecturers()));

DROP POLICY IF EXISTS "Lecturers edit own unpublished entries and admins edit all" ON public.lecturer_academic_entries;
CREATE POLICY "Lecturers edit own unpublished entries and admins edit all" ON public.lecturer_academic_entries FOR UPDATE TO authenticated
USING (((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())))
  OR (SELECT public.can_review_lecturers()))
WITH CHECK ((SELECT public.can_review_lecturers()) OR ((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND status = ANY (ARRAY['draft','submitted']) AND reviewed_by IS NULL AND published_at IS NULL AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid()))));

DROP POLICY IF EXISTS "Owners reviewers and public readers read lecturer profiles" ON public.lecturer_profiles;
CREATE POLICY "Owners reviewers and public readers read lecturer profiles" ON public.lecturer_profiles FOR SELECT TO authenticated
USING (((status = 'published') AND is_active)
  OR (((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer')))
  OR (SELECT public.can_review_lecturers()));

DROP POLICY IF EXISTS "Lecturers edit own unpublished profiles and admins edit all" ON public.lecturer_profiles;
CREATE POLICY "Lecturers edit own unpublished profiles and admins edit all" ON public.lecturer_profiles FOR UPDATE TO authenticated
USING ((((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))) OR (SELECT public.can_review_lecturers()))
WITH CHECK ((SELECT public.can_review_lecturers()) OR (((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND status = ANY (ARRAY['draft','submitted']) AND reviewed_by IS NULL AND published_at IS NULL));

DROP POLICY IF EXISTS "Evidence owners and reviewers read files" ON storage.objects;
CREATE POLICY "Evidence owners and reviewers read files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'lecturer-evidence' AND ((((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))) OR (SELECT public.can_review_lecturers())));

DROP POLICY IF EXISTS "Photo owners and reviewers read uploads" ON storage.objects;
CREATE POLICY "Photo owners and reviewers read uploads" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'lecturer-photos' AND ((((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))) OR (SELECT public.can_review_lecturers())));
