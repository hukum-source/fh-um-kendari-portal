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

-- 8. Tighten guidance_projects UPDATE policy (student only while awaiting_assignment; Dean/Super Admin/active stage supervisor)
DROP POLICY IF EXISTS "Authorized update guidance projects" ON public.guidance_projects;
CREATE POLICY "Authorized update guidance projects" ON public.guidance_projects
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
    OR (student_id = auth.uid() AND status = 'awaiting_assignment')
    OR public.is_active_guidance_supervisor(auth.uid(), id, 1)
    OR public.is_active_guidance_supervisor(auth.uid(), id, 2)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
    OR (student_id = auth.uid() AND status = 'awaiting_assignment')
    OR public.is_active_guidance_supervisor(auth.uid(), id, 1)
    OR public.is_active_guidance_supervisor(auth.uid(), id, 2)
  );

-- 9. Tighten guidance_reports INSERT/UPDATE/DELETE policies
DROP POLICY IF EXISTS "Authorized manage guidance reports" ON public.guidance_reports;
CREATE POLICY "Authorized insert guidance reports" ON public.guidance_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
    OR (
      report_type IN ('stage_1', 'stage_2')
      AND stage_number IS NOT NULL
      AND public.is_active_guidance_supervisor(auth.uid(), project_id, stage_number)
    )
    OR (
      report_type = 'completion_certificate'
      AND status = 'draft'
      AND EXISTS (
        SELECT 1 FROM public.guidance_projects gp
        WHERE gp.id = project_id AND gp.student_id = auth.uid()
      )
    )
  );

CREATE POLICY "Admin or Dean updates guidance reports" ON public.guidance_reports
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
  );

CREATE POLICY "Super admin deletes guidance reports" ON public.guidance_reports
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- 10. Atomic document sequence allocation RPC to avoid numbering races
CREATE OR REPLACE FUNCTION public.allocate_guidance_sequence_number(
  _kind text,
  _prefix text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  seq_field text;
  tpl jsonb;
  seq_num integer := 1;
  pad_len integer := 3;
  clean_prefix text;
  ym text;
  candidate text;
  attempts integer := 0;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  IF _kind = 'stage_1' THEN
    seq_field := 'next_stage1_seq';
  ELSIF _kind = 'stage_2' THEN
    seq_field := 'next_stage2_seq';
  ELSIF _kind = 'certificate' THEN
    seq_field := 'next_certificate_seq';
  ELSE
    RAISE EXCEPTION 'Jenis penomoran tidak valid.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ebimbingan_seq_' || _kind));

  SELECT value INTO tpl
  FROM public.portal_settings
  WHERE key = 'ebimbingan_templates';

  IF tpl IS NULL THEN
    tpl := '{}'::jsonb;
  END IF;

  BEGIN
    seq_num := GREATEST(1, COALESCE((tpl->>seq_field)::integer, 1));
  EXCEPTION WHEN OTHERS THEN
    seq_num := 1;
  END;

  BEGIN
    pad_len := LEAST(6, GREATEST(2, COALESCE((tpl->>'number_padding')::integer, 3)));
  EXCEPTION WHEN OTHERS THEN
    pad_len := 3;
  END;

  clean_prefix := regexp_replace(COALESCE(NULLIF(trim(_prefix), ''), 'EBIMB/FH-UMK'), '/+$', '');
  ym := to_char(now() AT TIME ZONE 'UTC', 'YYYYMM');

  LOOP
    candidate := clean_prefix || '/' || ym || '/' || lpad(seq_num::text, pad_len, '0');
    IF NOT EXISTS (
      SELECT 1 FROM public.guidance_reports gr WHERE gr.document_number = candidate
    ) THEN
      EXIT;
    END IF;
    seq_num := seq_num + 1;
    attempts := attempts + 1;
    IF attempts >= 200 THEN
      candidate := candidate || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4));
      EXIT;
    END IF;
  END LOOP;

  tpl := jsonb_set(tpl, ARRAY[seq_field], to_jsonb(seq_num + 1), true);

  INSERT INTO public.portal_settings (key, value, is_public)
  VALUES ('ebimbingan_templates', tpl, false)
  ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value,
      updated_at = now();

  RETURN candidate;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.allocate_guidance_sequence_number(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.allocate_guidance_sequence_number(text, text) TO authenticated, service_role;

-- 11. Fix guidance_stage_unlocked so repeat_stage (new cycle) cleanly locks Stage 2 until Stage 1's latest cycle is validated
CREATE OR REPLACE FUNCTION public.guidance_stage_unlocked(_project_id uuid, _stage integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _stage = 1 THEN COALESCE((
      SELECT gs.status IN ('in_progress', 'validated')
      FROM public.guidance_stages gs
      WHERE gs.project_id = _project_id AND gs.stage_number = 1
      ORDER BY gs.cycle DESC
      LIMIT 1
    ), false)
    WHEN _stage = 2 THEN COALESCE((
      SELECT gs1.status = 'validated'
      FROM public.guidance_stages gs1
      WHERE gs1.project_id = _project_id AND gs1.stage_number = 1
      ORDER BY gs1.cycle DESC
      LIMIT 1
    ), false) AND COALESCE((
      SELECT gs2.status IN ('in_progress', 'validated')
      FROM public.guidance_stages gs2
      WHERE gs2.project_id = _project_id AND gs2.stage_number = 2
      ORDER BY gs2.cycle DESC
      LIMIT 1
    ), false)
    ELSE false
  END;
$$;

-- 12. Tighten guidance_report_signatures RLS (prevent student self-insert/confirmation)
DROP POLICY IF EXISTS "Authorized insert or confirm report signatures" ON public.guidance_report_signatures;
DROP POLICY IF EXISTS "Admin or Dean inserts report signatures" ON public.guidance_report_signatures;
DROP POLICY IF EXISTS "Signer or Super Admin confirms report signatures" ON public.guidance_report_signatures;
DROP POLICY IF EXISTS "Super Admin deletes report signatures" ON public.guidance_report_signatures;

CREATE POLICY "Admin or Dean inserts report signatures" ON public.guidance_report_signatures
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.is_guidance_dean(auth.uid())
  );

CREATE POLICY "Signer or Super Admin confirms report signatures" ON public.guidance_report_signatures
  FOR UPDATE TO authenticated
  USING (
    signer_user_id = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin')
  )
  WITH CHECK (
    signer_user_id = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin')
  );

CREATE POLICY "Super Admin deletes report signatures" ON public.guidance_report_signatures
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));
