-- ============================================================================
-- Lecturer Direct Publish Policy (Optional SQL if SUPABASE_SERVICE_ROLE_KEY is unset)
-- Allows lecturers to save & publish their own profile and academic entries
-- directly without waiting for admin/super_admin review.
-- ============================================================================

DROP POLICY IF EXISTS "Lecturers create own draft and admins create profiles" ON public.lecturer_profiles;
CREATE POLICY "Lecturers create own draft and admins create profiles"
ON public.lecturer_profiles FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.can_review_lecturers())
  OR (
    (SELECT auth.uid()) = user_id
    AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))
    AND status = ANY (ARRAY['draft','submitted','published'])
    AND reviewed_by IS NULL
  )
);

DROP POLICY IF EXISTS "Lecturers edit own unpublished profiles and admins edit all" ON public.lecturer_profiles;
CREATE POLICY "Lecturers edit own unpublished profiles and admins edit all"
ON public.lecturer_profiles FOR UPDATE TO authenticated
USING (
  (((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer')))
  OR (SELECT public.can_review_lecturers())
)
WITH CHECK (
  (SELECT public.can_review_lecturers())
  OR (
    (SELECT auth.uid()) = user_id
    AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))
    AND status = ANY (ARRAY['draft','submitted','published'])
    AND reviewed_by IS NULL
  )
);

DROP POLICY IF EXISTS "Lecturers create own drafts and admins create entries" ON public.lecturer_academic_entries;
CREATE POLICY "Lecturers create own drafts and admins create entries"
ON public.lecturer_academic_entries FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.can_review_lecturers())
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))
    AND status = ANY (ARRAY['draft','submitted','published'])
    AND reviewed_by IS NULL
    AND EXISTS (
      SELECT 1 FROM public.lecturer_profiles p
      WHERE p.id = lecturer_id AND p.user_id = (SELECT auth.uid())
    )
  )
);

DROP POLICY IF EXISTS "Lecturers edit own unpublished entries and admins edit all" ON public.lecturer_academic_entries;
CREATE POLICY "Lecturers edit own unpublished entries and admins edit all"
ON public.lecturer_academic_entries FOR UPDATE TO authenticated
USING (
  ((SELECT public.has_role((SELECT auth.uid()), 'lecturer'))
    AND EXISTS (
      SELECT 1 FROM public.lecturer_profiles p
      WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())
    ))
  OR (SELECT public.can_review_lecturers())
)
WITH CHECK (
  (SELECT public.can_review_lecturers())
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))
    AND status = ANY (ARRAY['draft','submitted','published'])
    AND reviewed_by IS NULL
    AND EXISTS (
      SELECT 1 FROM public.lecturer_profiles p
      WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())
    )
  )
);
