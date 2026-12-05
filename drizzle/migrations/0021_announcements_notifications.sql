-- Internal announcement broadcasting and per-user notification inbox.
CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 180),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 12000),
  audience_roles text[] NOT NULL DEFAULT ARRAY['student','lecturer','tendik','admin','super_admin']::text[],
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  published_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX announcements_status_published_idx ON public.announcements (status, published_at DESC);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  announcement_id uuid REFERENCES public.announcements(id) ON DELETE SET NULL,
  notification_type text NOT NULL DEFAULT 'announcement',
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 180),
  body text NOT NULL DEFAULT '',
  href text NOT NULL DEFAULT '/dashboard',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipient_id, announcement_id)
);
CREATE INDEX notifications_recipient_unread_idx ON public.notifications (recipient_id, read_at, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.announcements, public.notifications TO service_role;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read announcements" ON public.announcements FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create announcements" ON public.announcements FOR INSERT TO authenticated
WITH CHECK (
  created_by = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);
CREATE POLICY "Staff update announcements" ON public.announcements FOR UPDATE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
)
WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff delete announcements" ON public.announcements FOR DELETE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);

CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT TO authenticated
USING (recipient_id = (select auth.uid()));
CREATE POLICY "Users mark own notifications read" ON public.notifications FOR UPDATE TO authenticated
USING (recipient_id = (select auth.uid()))
WITH CHECK (recipient_id = (select auth.uid()));
-- No client INSERT/DELETE policy: notifications are created only by the trusted trigger.

CREATE OR REPLACE FUNCTION public.deliver_announcement_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    INSERT INTO public.notifications (recipient_id, announcement_id, notification_type, title, body, href)
    SELECT DISTINCT ur.user_id, NEW.id, 'announcement', NEW.title, left(NEW.body, 500), '/dashboard'
    FROM public.user_roles ur
    WHERE ur.role::text = ANY(NEW.audience_roles)
    ON CONFLICT (recipient_id, announcement_id) DO NOTHING;
    NEW.published_at := COALESCE(NEW.published_at, now());
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.deliver_announcement_notifications() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER announcements_deliver_notifications
BEFORE INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.deliver_announcement_notifications();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;
