-- ============================================================================
-- Public Broadcast Policy (Optional SQL if SUPABASE_SERVICE_ROLE_KEY is unset)
-- Allows public visitors (without login) to read published broadcasts targeted
-- at 'public', and allows authenticated users to read published broadcasts
-- targeted at their role or 'public'.
-- ============================================================================

GRANT SELECT ON public.announcements TO anon;

DROP POLICY IF EXISTS "Public read published public broadcasts" ON public.announcements;
CREATE POLICY "Public read published public broadcasts"
ON public.announcements FOR SELECT TO anon, authenticated
USING (
  status = 'published'
  AND 'public' = ANY(audience_roles)
);

DROP POLICY IF EXISTS "Authenticated read role broadcasts" ON public.announcements;
CREATE POLICY "Authenticated read role broadcasts"
ON public.announcements FOR SELECT TO authenticated
USING (
  status = 'published'
  AND EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role::text = ANY(audience_roles)
  )
);
