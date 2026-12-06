-- ============================================================================
-- E-Bimbingan Tugas Akhir — Security Hardening & Enhancements (Idempotent)
-- Jalankan setelah /sql/e-bimbingan-migration.sql di Supabase SQL Editor.
-- ============================================================================

-- 1. Helper: apakah dua pengguna terhubung pada proyek bimbingan yang sama
CREATE OR REPLACE FUNCTION public.shares_guidance_project(_actor_id uuid, _target_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.guidance_projects gp
    WHERE (
      gp.student_id = _actor_id
      AND EXISTS (
        SELECT 1 FROM public.supervisor_assignments sa
        WHERE sa.project_id = gp.id
          AND sa.lecturer_id = _target_id
          AND sa.is_active = true
      )
    ) OR (
      gp.student_id = _target_id
      AND EXISTS (
        SELECT 1 FROM public.supervisor_assignments sa
        WHERE sa.project_id = gp.id
          AND sa.lecturer_id = _actor_id
          AND sa.is_active = true
      )
    )
  );
$$;

-- 2. Security-definer notification delivery for E-Bimbingan participants
CREATE OR REPLACE FUNCTION public.notify_guidance_users(
  _recipient_ids uuid[],
  _title text,
  _body text,
  _href text DEFAULT '/dashboard?menu=ebimbingan',
  _notification_type text DEFAULT 'ebimbingan'
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  is_privileged boolean;
  rec uuid;
  inserted_count integer := 0;
BEGIN
  IF caller_id IS NULL THEN
    RETURN 0;
  END IF;

  is_privileged := public.has_role(caller_id, 'super_admin') OR public.is_guidance_dean(caller_id);

  FOREACH rec IN ARRAY COALESCE(_recipient_ids, ARRAY[]::uuid[]) LOOP
    IF rec IS NULL OR rec = caller_id THEN
      CONTINUE;
    END IF;
    IF is_privileged OR public.shares_guidance_project(caller_id, rec) THEN
      INSERT INTO public.notifications (recipient_id, title, body, href, notification_type)
      VALUES (
        rec,
        left(COALESCE(_title, 'Notifikasi E-Bimbingan'), 180),
        left(COALESCE(_body, ''), 1000),
        COALESCE(NULLIF(trim(_href), ''), '/dashboard?menu=ebimbingan'),
        COALESCE(NULLIF(trim(_notification_type), ''), 'ebimbingan')
      );
      inserted_count := inserted_count + 1;
    END IF;
  END LOOP;

  RETURN inserted_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notify_guidance_users(uuid[], text, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.notify_guidance_users(uuid[], text, text, text, text) TO authenticated, service_role;

-- 3. Tighten document_annotations UPDATE policy (student owner or active stage supervisor only, unlocked stage)
DROP POLICY IF EXISTS "Supervisors or student resolve annotations" ON public.document_annotations;
CREATE POLICY "Active participants resolve annotations" ON public.document_annotations
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.guidance_document_versions v
      JOIN public.guidance_documents d ON d.id = v.document_id
      JOIN public.guidance_projects gp ON gp.id = d.project_id
      WHERE v.id = version_id
        AND public.guidance_stage_unlocked(d.project_id, d.stage_number)
        AND (
          gp.student_id = auth.uid()
          OR public.is_active_guidance_supervisor(auth.uid(), d.project_id, d.stage_number)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.guidance_document_versions v
      JOIN public.guidance_documents d ON d.id = v.document_id
      JOIN public.guidance_projects gp ON gp.id = d.project_id
      WHERE v.id = version_id
        AND public.guidance_stage_unlocked(d.project_id, d.stage_number)
        AND (
          gp.student_id = auth.uid()
          OR public.is_active_guidance_supervisor(auth.uid(), d.project_id, d.stage_number)
        )
    )
  );

-- 4. Tighten annotation_replies INSERT policy (student owner or active stage supervisor only)
DROP POLICY IF EXISTS "Participants reply to annotations" ON public.annotation_replies;
CREATE POLICY "Active participants reply to annotations" ON public.annotation_replies
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.document_annotations a
      JOIN public.guidance_document_versions v ON v.id = a.version_id
      JOIN public.guidance_documents d ON d.id = v.document_id
      JOIN public.guidance_projects gp ON gp.id = d.project_id
      WHERE a.id = annotation_id
        AND public.guidance_stage_unlocked(d.project_id, d.stage_number)
        AND (
          gp.student_id = auth.uid()
          OR public.is_active_guidance_supervisor(auth.uid(), d.project_id, d.stage_number)
        )
    )
  );

-- 5. Allow active chat participants to update message read receipts (read_by)
DROP POLICY IF EXISTS "Active participants mark chat messages read" ON public.guidance_messages;
CREATE POLICY "Active participants mark chat messages read" ON public.guidance_messages
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.guidance_chat_rooms r
      JOIN public.guidance_projects gp ON gp.id = r.project_id
      WHERE r.id = room_id
        AND (
          gp.student_id = auth.uid()
          OR public.is_active_guidance_supervisor(auth.uid(), r.project_id, r.stage_number)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.guidance_chat_rooms r
      JOIN public.guidance_projects gp ON gp.id = r.project_id
      WHERE r.id = room_id
        AND (
          gp.student_id = auth.uid()
          OR public.is_active_guidance_supervisor(auth.uid(), r.project_id, r.stage_number)
        )
    )
  );

-- 6. Tighten guidance_stages mutations (Dean, Super Admin, or active supervisor validating stage)
DROP POLICY IF EXISTS "Participants manage stages" ON public.guidance_stages;
CREATE POLICY "Dean admin or active supervisor manages stages" ON public.guidance_stages
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
    OR public.is_active_guidance_supervisor(auth.uid(), project_id, 1)
    OR public.is_active_guidance_supervisor(auth.uid(), project_id, stage_number)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
    OR public.is_active_guidance_supervisor(auth.uid(), project_id, 1)
    OR public.is_active_guidance_supervisor(auth.uid(), project_id, stage_number)
  );

-- 7. Tighten guidance_attachments SELECT policy to authenticated participants
DROP POLICY IF EXISTS "Participants read attachments" ON public.guidance_attachments;
CREATE POLICY "Participants read own or project attachments" ON public.guidance_attachments
  FOR SELECT TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
  );
