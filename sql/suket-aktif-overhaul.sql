-- SQL Reference / Manual Apply Mirror for drizzle/migrations/0058_suket_aktif_overhaul.sql
-- Safe and idempotent to run inside Supabase SQL Editor.

ALTER TABLE public.letter_templates
  ADD COLUMN IF NOT EXISTS letter_type text NOT NULL DEFAULT 'umum',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS uploaded_by_name text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.letter_template_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL,
  letter_type text NOT NULL DEFAULT 'suket_aktif',
  name text NOT NULL,
  file_path text NOT NULL,
  original_filename text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT false,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  uploaded_by_name text NOT NULL DEFAULT '',
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  inspection jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS letter_template_versions_type_ver_idx
  ON public.letter_template_versions(letter_type, version DESC);

CREATE UNIQUE INDEX IF NOT EXISTS letter_template_versions_single_active_idx
  ON public.letter_template_versions(letter_type)
  WHERE is_active = true;

GRANT SELECT ON public.letter_template_versions TO authenticated;
GRANT ALL ON public.letter_template_versions TO service_role;
ALTER TABLE public.letter_template_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super admins manage letter template versions" ON public.letter_template_versions;
CREATE POLICY "Super admins manage letter template versions"
  ON public.letter_template_versions
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Admins read letter template versions" ON public.letter_template_versions;
CREATE POLICY "Admins read letter template versions"
  ON public.letter_template_versions
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.student_letters
  DROP CONSTRAINT IF EXISTS student_letters_status_check;

ALTER TABLE public.student_letters
  ADD CONSTRAINT student_letters_status_check
  CHECK (status IN ('submitted', 'in_review', 'revision', 'approved', 'completed', 'rejected'));

ALTER TABLE public.student_letters
  ADD COLUMN IF NOT EXISTS pdf_path text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS template_version integer,
  ADD COLUMN IF NOT EXISTS template_version_id uuid REFERENCES public.letter_template_versions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS template_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS issuance_mode text NOT NULL DEFAULT 'automatic',
  ADD COLUMN IF NOT EXISTS issued_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_code text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS student_letters_status_created_idx
  ON public.student_letters(status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS student_letters_verification_code_idx
  ON public.student_letters(verification_code)
  WHERE verification_code IS NOT NULL AND verification_code <> '';

DROP POLICY IF EXISTS "Students revise own revision student letters" ON public.student_letters;
CREATE POLICY "Students revise own revision student letters"
  ON public.student_letters
  FOR UPDATE
  TO authenticated
  USING (user_id = (select auth.uid()) AND status = 'revision')
  WITH CHECK (user_id = (select auth.uid()) AND status IN ('submitted', 'revision'));
