-- Internal correspondence workspace for Admin, Tendik, and Super Admin.
ALTER TABLE public.letters
  ADD COLUMN direction text NOT NULL DEFAULT 'outgoing' CHECK (direction IN ('incoming','outgoing')),
  ADD COLUMN document_url text NOT NULL DEFAULT '',
  ADD COLUMN disposition_note text NOT NULL DEFAULT '',
  ADD COLUMN received_at timestamptz;

ALTER TABLE public.letters
  ADD CONSTRAINT letters_document_url_https_check CHECK (document_url = '' OR document_url ~ '^https://');

ALTER TABLE public.letters DROP CONSTRAINT IF EXISTS letters_status_check;
ALTER TABLE public.letters
  ADD CONSTRAINT letters_status_check CHECK (
    status IN ('draft','received','processed','dispositioned','approved','rejected','completed','issued','revoked')
  );

DROP POLICY IF EXISTS "Admins read letters" ON public.letters;
DROP POLICY IF EXISTS "Admins create letters" ON public.letters;
DROP POLICY IF EXISTS "Admins update letters" ON public.letters;
DROP POLICY IF EXISTS "Admins delete letters" ON public.letters;

CREATE POLICY "Staff read internal letters" ON public.letters FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create internal letters" ON public.letters FOR INSERT TO authenticated
WITH CHECK (
  created_by = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);
CREATE POLICY "Staff update internal letters" ON public.letters FOR UPDATE TO authenticated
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
CREATE POLICY "Staff delete internal letters" ON public.letters FOR DELETE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);

CREATE TABLE public.letter_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_id uuid NOT NULL REFERENCES public.letters(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','updated','status')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX letter_events_letter_idx ON public.letter_events (letter_id, created_at DESC);
GRANT SELECT, INSERT ON public.letter_events TO authenticated;
GRANT ALL ON public.letter_events TO service_role;
ALTER TABLE public.letter_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read letter events" ON public.letter_events FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create letter events" ON public.letter_events FOR INSERT TO authenticated
WITH CHECK (
  actor_id = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);

CREATE OR REPLACE FUNCTION public.notify_internal_letter_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  event_title text;
  event_body text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    event_title := CASE WHEN NEW.direction = 'incoming' THEN 'Surat masuk baru' ELSE 'Surat keluar baru' END;
    event_body := NEW.letter_number || ' — ' || NEW.subject;
  ELSE
    event_title := 'Pembaruan surat: ' || NEW.letter_number;
    event_body := NEW.subject || ' — status: ' || NEW.status;
    IF NEW.disposition_note <> OLD.disposition_note AND NEW.disposition_note <> '' THEN
      event_body := event_body || ' — disposisi: ' || left(NEW.disposition_note, 250);
    END IF;
  END IF;

  INSERT INTO public.notifications (recipient_id, notification_type, title, body, href)
  SELECT DISTINCT ur.user_id, 'letter', event_title, left(event_body, 500), '/dashboard'
  FROM public.user_roles ur
  WHERE ur.role::text = ANY(ARRAY['admin','super_admin','tendik']::text[]);

  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_internal_letter_activity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER letters_notify_staff_insert
AFTER INSERT ON public.letters
FOR EACH ROW EXECUTE FUNCTION public.notify_internal_letter_activity();
CREATE TRIGGER letters_notify_staff_update
AFTER UPDATE OF status, disposition_note ON public.letters
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.disposition_note IS DISTINCT FROM NEW.disposition_note)
EXECUTE FUNCTION public.notify_internal_letter_activity();
