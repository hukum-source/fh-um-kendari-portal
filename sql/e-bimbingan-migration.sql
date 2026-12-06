-- ============================================================================
-- E-Bimbingan Tugas Akhir — Safe Additive Migration
-- Extends existing portal schema without altering or dropping existing tables.
-- ============================================================================

-- 1. Guidance permissions (Dekan authority assigned on existing accounts)
CREATE TABLE IF NOT EXISTS public.guidance_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission_type text NOT NULL CHECK (permission_type IN ('dekan')),
  is_active boolean NOT NULL DEFAULT true,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX IF NOT EXISTS guidance_permissions_user_idx
  ON public.guidance_permissions (user_id, permission_type, is_active);

-- 2. E-Bimbingan settings (document types, numbering, QR NIM privacy)
CREATE TABLE IF NOT EXISTS public.guidance_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_types jsonb NOT NULL DEFAULT '["Proposal","Hasil Penelitian","Skripsi","Tesis","Jurnal","Legal Memorandum"]'::jsonb,
  stage1_report_prefix text NOT NULL DEFAULT 'LAP-B1/FH-UMK',
  stage2_report_prefix text NOT NULL DEFAULT 'LAP-B2/FH-UMK',
  certificate_prefix text NOT NULL DEFAULT 'SK-BIMB/FH-UMK',
  hide_nim_on_qr boolean NOT NULL DEFAULT true,
  max_file_mb integer NOT NULL DEFAULT 20 CHECK (max_file_mb BETWEEN 1 AND 50),
  require_admin_check boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.guidance_settings (id)
SELECT '00000000-0000-4000-8000-00000000eb01'::uuid
WHERE NOT EXISTS (SELECT 1 FROM public.guidance_settings);

-- 3. Guidance projects (references existing profiles.user_id and study_programs.id)
CREATE TABLE IF NOT EXISTS public.guidance_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  study_program_id uuid REFERENCES public.study_programs(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 5 AND 500),
  document_type text NOT NULL CHECK (char_length(trim(document_type)) BETWEEN 2 AND 80),
  academic_year text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'awaiting_assignment' CHECK (
    status IN ('awaiting_assignment', 'stage_1', 'stage_2', 'completed', 'certified', 'archived')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guidance_projects_student_idx ON public.guidance_projects (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS guidance_projects_status_idx ON public.guidance_projects (status, created_at DESC);

-- 4. Dean decisions (penetapan & pergantian pembimbing)
CREATE TABLE IF NOT EXISTS public.dean_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  decision_number text NOT NULL DEFAULT '',
  decision_kind text NOT NULL CHECK (
    decision_kind IN ('assign_both', 'replace_p1', 'replace_p2', 'replace_both')
  ),
  pembimbing_1_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  pembimbing_2_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 3),
  effective_at timestamptz NOT NULL DEFAULT now(),
  repeat_stage integer CHECK (repeat_stage IS NULL OR repeat_stage IN (1, 2)),
  decided_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  executed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at timestamptz,
  approval_status text NOT NULL DEFAULT 'approved' CHECK (
    approval_status IN ('approved', 'executed', 'cancelled')
  ),
  decision_file_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    pembimbing_1_id IS NULL OR pembimbing_2_id IS NULL OR pembimbing_1_id <> pembimbing_2_id
  )
);
CREATE INDEX IF NOT EXISTS dean_decisions_project_idx ON public.dean_decisions (project_id, effective_at DESC);

-- 5. Supervisor assignments (historical rows preserved, never overwritten)
CREATE TABLE IF NOT EXISTS public.supervisor_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  stage_number integer NOT NULL CHECK (stage_number IN (1, 2)),
  lecturer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  decision_id uuid NOT NULL REFERENCES public.dean_decisions(id) ON DELETE RESTRICT,
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supervisor_assignments_project_idx
  ON public.supervisor_assignments (project_id, stage_number, is_active);
CREATE INDEX IF NOT EXISTS supervisor_assignments_lecturer_idx
  ON public.supervisor_assignments (lecturer_id, is_active, effective_from);
CREATE UNIQUE INDEX IF NOT EXISTS supervisor_assignments_active_unique
  ON public.supervisor_assignments (project_id, stage_number)
  WHERE is_active = true;

-- 6. Guidance stages (Stage 1 & Stage 2 with cycle support)
CREATE TABLE IF NOT EXISTS public.guidance_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  stage_number integer NOT NULL CHECK (stage_number IN (1, 2)),
  cycle integer NOT NULL DEFAULT 1 CHECK (cycle >= 1),
  status text NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'in_progress', 'validated')),
  started_at timestamptz,
  validated_at timestamptz,
  validated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, stage_number, cycle)
);
CREATE INDEX IF NOT EXISTS guidance_stages_project_idx ON public.guidance_stages (project_id, stage_number, cycle DESC);

-- 7. Guidance documents & immutable versions
CREATE TABLE IF NOT EXISTS public.guidance_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  stage_number integer NOT NULL CHECK (stage_number IN (1, 2)),
  cycle integer NOT NULL DEFAULT 1,
  category text NOT NULL DEFAULT 'naskah',
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 300),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guidance_documents_project_idx ON public.guidance_documents (project_id, stage_number, created_at DESC);

CREATE TABLE IF NOT EXISTS public.guidance_document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.guidance_documents(id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number >= 1),
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer NOT NULL CHECK (file_size > 0),
  mime_type text NOT NULL,
  note text NOT NULL DEFAULT '',
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version_number)
);
CREATE INDEX IF NOT EXISTS guidance_doc_versions_doc_idx ON public.guidance_document_versions (document_id, version_number DESC);

-- 8. PDF annotations & student replies (bound to specific version_id)
CREATE TABLE IF NOT EXISTS public.document_annotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.guidance_document_versions(id) ON DELETE CASCADE,
  page_number integer NOT NULL CHECK (page_number >= 1),
  selected_text text NOT NULL CHECK (char_length(trim(selected_text)) >= 1),
  rects jsonb NOT NULL DEFAULT '[]'::jsonb,
  highlight_color text NOT NULL DEFAULT '#fde047',
  comment text NOT NULL CHECK (char_length(trim(comment)) >= 1),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  author_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS document_annotations_version_idx ON public.document_annotations (version_id, page_number, created_at);

CREATE TABLE IF NOT EXISTS public.annotation_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  annotation_id uuid NOT NULL REFERENCES public.document_annotations(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  author_name text NOT NULL DEFAULT '',
  body text NOT NULL CHECK (char_length(trim(body)) >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS annotation_replies_ann_idx ON public.annotation_replies (annotation_id, created_at);

-- 9. Consultation sessions & stage validations (atomic & immutable)
CREATE TABLE IF NOT EXISTS public.guidance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  stage_number integer NOT NULL CHECK (stage_number IN (1, 2)),
  cycle integer NOT NULL DEFAULT 1,
  session_date timestamptz NOT NULL DEFAULT now(),
  topic text NOT NULL CHECK (char_length(trim(topic)) BETWEEN 2 AND 400),
  notes text NOT NULL DEFAULT '',
  document_version_id uuid REFERENCES public.guidance_document_versions(id) ON DELETE SET NULL,
  recorded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guidance_sessions_project_idx ON public.guidance_sessions (project_id, stage_number, session_date DESC);

CREATE TABLE IF NOT EXISTS public.guidance_validations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  stage_number integer NOT NULL CHECK (stage_number IN (1, 2)),
  cycle integer NOT NULL DEFAULT 1,
  lecturer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  assignment_id uuid REFERENCES public.supervisor_assignments(id) ON DELETE RESTRICT,
  result text NOT NULL DEFAULT 'approved' CHECK (result IN ('approved')),
  summary text NOT NULL DEFAULT '',
  validated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, stage_number, cycle)
);

-- 10. Stage-isolated chat rooms, messages & attachments
CREATE TABLE IF NOT EXISTS public.guidance_chat_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  stage_number integer NOT NULL CHECK (stage_number IN (1, 2)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, stage_number)
);

CREATE TABLE IF NOT EXISTS public.guidance_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.guidance_chat_rooms(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  sender_name text NOT NULL DEFAULT '',
  sender_role_label text NOT NULL DEFAULT '',
  assignment_id uuid REFERENCES public.supervisor_assignments(id) ON DELETE SET NULL,
  body text NOT NULL DEFAULT '',
  attachment_path text,
  attachment_name text,
  read_by jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guidance_messages_room_idx ON public.guidance_messages (room_id, created_at);

CREATE TABLE IF NOT EXISTS public.guidance_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_type text NOT NULL CHECK (parent_type IN ('message', 'decision', 'document')),
  parent_id uuid NOT NULL,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_size integer NOT NULL CHECK (file_size > 0),
  mime_type text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 11. Reports, completion certificates, 3-party manual signature confirmations & QR verification
CREATE TABLE IF NOT EXISTS public.guidance_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.guidance_projects(id) ON DELETE CASCADE,
  report_type text NOT NULL CHECK (report_type IN ('stage_1', 'stage_2', 'completion_certificate')),
  stage_number integer CHECK (stage_number IS NULL OR stage_number IN (1, 2)),
  cycle integer,
  document_number text NOT NULL UNIQUE,
  verification_code text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'pending_signatures', 'scanned', 'valid', 'revoked')
  ),
  draft_file_path text,
  signed_file_path text,
  admin_note text NOT NULL DEFAULT '',
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guidance_reports_project_idx ON public.guidance_reports (project_id, report_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.guidance_report_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.guidance_reports(id) ON DELETE CASCADE,
  party_role text NOT NULL CHECK (party_role IN ('pembimbing_1', 'pembimbing_2', 'dekan')),
  signer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  signer_name text NOT NULL DEFAULT '',
  confirmed boolean NOT NULL DEFAULT false,
  confirmed_at timestamptz,
  note text NOT NULL DEFAULT '',
  UNIQUE (report_id, party_role)
);

-- 12. Security helper functions
CREATE OR REPLACE FUNCTION public.is_guidance_dean(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.guidance_permissions gp
    WHERE gp.user_id = _user_id
      AND gp.permission_type = 'dekan'
      AND gp.is_active = true
      AND gp.valid_from <= now()
      AND (gp.valid_until IS NULL OR gp.valid_until >= now())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_guidance_supervisor(_user_id uuid, _project_id uuid, _stage integer DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.supervisor_assignments sa
    WHERE sa.project_id = _project_id
      AND sa.lecturer_id = _user_id
      AND (_stage IS NULL OR sa.stage_number = _stage)
      AND sa.effective_from <= now()
      AND (sa.is_active = true OR sa.effective_to IS NOT NULL)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_guidance_supervisor(_user_id uuid, _project_id uuid, _stage integer)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.supervisor_assignments sa
    WHERE sa.project_id = _project_id
      AND sa.lecturer_id = _user_id
      AND sa.stage_number = _stage
      AND sa.is_active = true
      AND sa.effective_from <= now()
      AND (sa.effective_to IS NULL OR sa.effective_to >= now())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_guidance_participant(_user_id uuid, _project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    public.has_role(_user_id, 'super_admin')
    OR public.is_guidance_dean(_user_id)
    OR EXISTS (
      SELECT 1 FROM public.guidance_projects gp
      WHERE gp.id = _project_id AND gp.student_id = _user_id
    )
    OR public.is_guidance_supervisor(_user_id, _project_id, NULL)
  );
$$;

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

-- 13. Public QR verification RPC (no login required, returns restricted metadata only)
CREATE OR REPLACE FUNCTION public.verify_guidance_report(_code text)
RETURNS TABLE (
  document_number text,
  report_type text,
  student_name text,
  student_nim text,
  study_program text,
  thesis_title text,
  pembimbing_1_name text,
  pembimbing_2_name text,
  status text,
  issued_at timestamptz,
  verified_at timestamptz,
  signatures jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hide_nim boolean := true;
BEGIN
  SELECT COALESCE(gs.hide_nim_on_qr, true) INTO hide_nim FROM public.guidance_settings gs LIMIT 1;
  RETURN QUERY
  SELECT
    gr.document_number,
    gr.report_type,
    COALESCE(gr.snapshot->>'student_name', '-'),
    CASE WHEN hide_nim THEN NULL ELSE gr.snapshot->>'student_nim' END,
    COALESCE(gr.snapshot->>'study_program', '-'),
    COALESCE(gr.snapshot->>'title', '-'),
    COALESCE(gr.snapshot->>'pembimbing_1_name', '-'),
    COALESCE(gr.snapshot->>'pembimbing_2_name', '-'),
    gr.status,
    gr.issued_at,
    gr.verified_at,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'party_role', sig.party_role,
          'signer_name', sig.signer_name,
          'confirmed', sig.confirmed,
          'confirmed_at', sig.confirmed_at
        )
        ORDER BY sig.party_role
      )
      FROM public.guidance_report_signatures sig
      WHERE sig.report_id = gr.id
    ), '[]'::jsonb)
  FROM public.guidance_reports gr
  WHERE gr.verification_code = lower(_code)
    AND gr.status IN ('valid', 'revoked', 'pending_signatures', 'scanned')
  LIMIT 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_guidance_report(text) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_guidance_report(text) TO anon, authenticated, service_role;

-- 14. Grants & RLS Policies
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.guidance_permissions,
  public.guidance_settings,
  public.guidance_projects,
  public.dean_decisions,
  public.supervisor_assignments,
  public.guidance_stages,
  public.guidance_documents,
  public.guidance_document_versions,
  public.document_annotations,
  public.annotation_replies,
  public.guidance_sessions,
  public.guidance_validations,
  public.guidance_chat_rooms,
  public.guidance_messages,
  public.guidance_attachments,
  public.guidance_reports,
  public.guidance_report_signatures
TO authenticated;

ALTER TABLE public.guidance_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dean_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supervisor_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annotation_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_validations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guidance_report_signatures ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Read own or admin guidance permissions" ON public.guidance_permissions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin') OR public.is_guidance_dean(auth.uid()));

CREATE POLICY "Super admin manages guidance permissions" ON public.guidance_permissions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Participants read guidance settings" ON public.guidance_settings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Super admin updates guidance settings" ON public.guidance_settings
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Participants read guidance projects" ON public.guidance_projects
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), id));

CREATE POLICY "Students create own guidance project" ON public.guidance_projects
  FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() AND public.has_role(auth.uid(), 'student'));

CREATE POLICY "Authorized update guidance projects" ON public.guidance_projects
  FOR UPDATE TO authenticated
  USING (public.is_guidance_participant(auth.uid(), id))
  WITH CHECK (public.is_guidance_participant(auth.uid(), id));

CREATE POLICY "Participants read dean decisions" ON public.dean_decisions
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Dean creates dean decisions" ON public.dean_decisions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_guidance_dean(auth.uid()) AND decided_by = auth.uid());

CREATE POLICY "Dean or Super Admin executes dean decisions" ON public.dean_decisions
  FOR UPDATE TO authenticated
  USING (public.is_guidance_dean(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.is_guidance_dean(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Participants read supervisor assignments" ON public.supervisor_assignments
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Dean or Super Admin writes supervisor assignments" ON public.supervisor_assignments
  FOR ALL TO authenticated
  USING (public.is_guidance_dean(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.is_guidance_dean(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Participants read stages" ON public.guidance_stages
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Participants manage stages" ON public.guidance_stages
  FOR ALL TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id))
  WITH CHECK (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Participants read documents" ON public.guidance_documents
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Students insert documents in unlocked stage" ON public.guidance_documents
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.guidance_projects gp WHERE gp.id = project_id AND gp.student_id = auth.uid())
    AND public.guidance_stage_unlocked(project_id, stage_number)
  );

CREATE POLICY "Participants read document versions" ON public.guidance_document_versions
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.guidance_documents d WHERE d.id = document_id AND public.is_guidance_participant(auth.uid(), d.project_id)));

CREATE POLICY "Students append immutable document versions" ON public.guidance_document_versions
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.guidance_documents d
      JOIN public.guidance_projects gp ON gp.id = d.project_id
      WHERE d.id = document_id AND gp.student_id = auth.uid()
        AND public.guidance_stage_unlocked(gp.id, d.stage_number)
    )
  );

CREATE POLICY "Participants read annotations" ON public.document_annotations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.guidance_document_versions v
      JOIN public.guidance_documents d ON d.id = v.document_id
      WHERE v.id = version_id AND public.is_guidance_participant(auth.uid(), d.project_id)
    )
  );

CREATE POLICY "Active stage supervisor creates annotations" ON public.document_annotations
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.guidance_document_versions v
      JOIN public.guidance_documents d ON d.id = v.document_id
      WHERE v.id = version_id
        AND public.guidance_stage_unlocked(d.project_id, d.stage_number)
        AND public.is_active_guidance_supervisor(auth.uid(), d.project_id, d.stage_number)
    )
  );

CREATE POLICY "Supervisors or student resolve annotations" ON public.document_annotations
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.guidance_document_versions v
      JOIN public.guidance_documents d ON d.id = v.document_id
      WHERE v.id = version_id AND public.is_guidance_participant(auth.uid(), d.project_id)
    )
  );

CREATE POLICY "Participants read annotation replies" ON public.annotation_replies
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.document_annotations a
      JOIN public.guidance_document_versions v ON v.id = a.version_id
      JOIN public.guidance_documents d ON d.id = v.document_id
      WHERE a.id = annotation_id AND public.is_guidance_participant(auth.uid(), d.project_id)
    )
  );

CREATE POLICY "Participants reply to annotations" ON public.annotation_replies
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.document_annotations a
      JOIN public.guidance_document_versions v ON v.id = a.version_id
      JOIN public.guidance_documents d ON d.id = v.document_id
      WHERE a.id = annotation_id AND public.is_guidance_participant(auth.uid(), d.project_id)
    )
  );

CREATE POLICY "Participants read sessions" ON public.guidance_sessions
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Active supervisor records sessions" ON public.guidance_sessions
  FOR INSERT TO authenticated
  WITH CHECK (
    recorded_by = auth.uid()
    AND public.guidance_stage_unlocked(project_id, stage_number)
    AND public.is_active_guidance_supervisor(auth.uid(), project_id, stage_number)
  );

CREATE POLICY "Participants read validations" ON public.guidance_validations
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Active supervisor inserts stage validation" ON public.guidance_validations
  FOR INSERT TO authenticated
  WITH CHECK (
    lecturer_id = auth.uid()
    AND public.guidance_stage_unlocked(project_id, stage_number)
    AND public.is_active_guidance_supervisor(auth.uid(), project_id, stage_number)
  );

CREATE POLICY "Participants read chat rooms" ON public.guidance_chat_rooms
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Participants create chat rooms" ON public.guidance_chat_rooms
  FOR INSERT TO authenticated
  WITH CHECK (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Participants read chat messages" ON public.guidance_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.guidance_chat_rooms r
      WHERE r.id = room_id AND public.is_guidance_participant(auth.uid(), r.project_id)
    )
  );

CREATE POLICY "Student or active supervisor sends chat messages in unlocked stage" ON public.guidance_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.guidance_chat_rooms r
      JOIN public.guidance_projects gp ON gp.id = r.project_id
      WHERE r.id = room_id
        AND public.guidance_stage_unlocked(r.project_id, r.stage_number)
        AND (
          gp.student_id = auth.uid()
          OR public.is_active_guidance_supervisor(auth.uid(), r.project_id, r.stage_number)
        )
    )
  );

CREATE POLICY "Participants read attachments" ON public.guidance_attachments
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Participants insert attachments" ON public.guidance_attachments
  FOR INSERT TO authenticated WITH CHECK (uploaded_by = auth.uid());

CREATE POLICY "Participants read guidance reports" ON public.guidance_reports
  FOR SELECT TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Authorized manage guidance reports" ON public.guidance_reports
  FOR ALL TO authenticated
  USING (public.is_guidance_participant(auth.uid(), project_id))
  WITH CHECK (public.is_guidance_participant(auth.uid(), project_id));

CREATE POLICY "Participants read report signatures" ON public.guidance_report_signatures
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.guidance_reports gr
      WHERE gr.id = report_id AND public.is_guidance_participant(auth.uid(), gr.project_id)
    )
  );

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

-- 15. Private storage bucket for E-Bimbingan documents
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'guidance-files',
  'guidance-files',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Guidance participants read guidance-files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'guidance-files'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_guidance_participant(auth.uid(), ((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "Guidance participants upload guidance-files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'guidance-files'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_guidance_participant(auth.uid(), ((storage.foldername(name))[1])::uuid)
  );

-- 16. Enable Supabase Realtime for chat messages
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'guidance_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.guidance_messages;
    END IF;
  END IF;
END $$;
