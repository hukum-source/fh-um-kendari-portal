-- ============================================================================
-- Read Notification Delete Policy (Optional SQL if SUPABASE_SERVICE_ROLE_KEY is unset)
-- Allows authenticated users to delete only their own notifications that have
-- already been read (read_at IS NOT NULL), supporting single or bulk deletion.
-- ============================================================================

GRANT DELETE ON public.notifications TO authenticated;

DROP POLICY IF EXISTS "Users delete own read notifications" ON public.notifications;
CREATE POLICY "Users delete own read notifications"
ON public.notifications FOR DELETE TO authenticated
USING (
  recipient_id = (select auth.uid())
  AND read_at IS NOT NULL
);
