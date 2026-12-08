-- Suket Aktif Overhaul: template versioning, super_admin governance, frozen snapshots, PDF + Word output, atomic numbering, and audit trails.

-- 1. Extend letter_templates metadata for versioning & governance
ALTER TABLE public.letter_templates
  ADD COLUMN IF NOT EXISTS letter_type text NOT NULL DEFAULT 'umum',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS uploaded_by_name text NOT NULL DEFAULT '';

-- 2. Template version history table (supports archive immutability & single active default per letter_type)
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

-- 3. Extend student_letters for PDF path, template version snapshot, revision status, issuance mode, reviewer audit & public verification code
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

-- Allow students to revise only when status = 'revision' while protecting system fields
DROP POLICY IF EXISTS "Students revise own revision student letters" ON public.student_letters;
CREATE POLICY "Students revise own revision student letters"
  ON public.student_letters
  FOR UPDATE
  TO authenticated
  USING (user_id = (select auth.uid()) AND status = 'revision')
  WITH CHECK (user_id = (select auth.uid()) AND status IN ('submitted', 'revision'));

-- Extend storage policy so both Word (file_path) and PDF (pdf_path) outputs in student-letter-results are authorized
DROP POLICY IF EXISTS "Owners and admins read service result files" ON storage.objects;
CREATE POLICY "Owners and admins read service result files"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'student-letter-results' AND (
      EXISTS (
        SELECT 1 FROM public.student_letters l
        WHERE (l.file_path = name OR l.pdf_path = name)
          AND (
            l.user_id = (select auth.uid())
            OR (select public.has_role((select auth.uid()), 'admin'))
            OR (select public.has_role((select auth.uid()), 'super_admin'))
          )
      )
      OR EXISTS (
        SELECT 1 FROM public.service_requests r
        WHERE r.result_file_path = name
          AND (
            r.student_id = (select auth.uid())
            OR (select public.has_role((select auth.uid()), 'admin'))
            OR (select public.has_role((select auth.uid()), 'super_admin'))
          )
      )
      OR EXISTS (
        SELECT 1 FROM public.service_catalog_submissions s
        WHERE s.result_file_path = name
          AND (
            s.student_id = (select auth.uid())
            OR (select public.has_role((select auth.uid()), 'admin'))
            OR (select public.has_role((select auth.uid()), 'super_admin'))
          )
      )
    )
  );

-- 4. Update prevent_self_review() to cover revision and completed statuses on student_letters
CREATE OR REPLACE FUNCTION public.prevent_self_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _owner uuid; _decided boolean;
BEGIN
  IF _uid IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'service_requests' OR TG_TABLE_NAME = 'service_catalog_submissions' THEN
    _owner := NEW.student_id; _decided := NEW.status IN ('in_review','revision','approved','rejected');
  ELSIF TG_TABLE_NAME = 'student_letters' THEN
    _owner := NEW.user_id; _decided := NEW.status IN ('in_review','revision','approved','completed','rejected');
  ELSIF TG_TABLE_NAME = 'lecturer_profiles' THEN
    _owner := NEW.user_id; _decided := NEW.status IN ('published','needs_revision');
  ELSIF TG_TABLE_NAME = 'lecturer_academic_entries' THEN
    SELECT p.user_id INTO _owner FROM public.lecturer_profiles p WHERE p.id = NEW.lecturer_id;
    _decided := NEW.status IN ('published','needs_revision');
  END IF;
  IF _decided AND _owner = _uid THEN
    RAISE EXCEPTION 'Pengajuan atau profil milik sendiri harus ditinjau oleh petugas lain.';
  END IF;
  RETURN NEW;
END $$;

-- Protect student_letters privileged columns & used template archives
CREATE OR REPLACE FUNCTION public.protect_student_letter_fields() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NOT ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))) THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.file_path <> '' OR NEW.pdf_path <> '' OR NEW.status <> 'submitted' OR NEW.reviewed_by IS NOT NULL THEN
        RAISE EXCEPTION 'Students cannot issue official letters directly';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.file_path IS DISTINCT FROM OLD.file_path
         OR NEW.pdf_path IS DISTINCT FROM OLD.pdf_path
         OR NEW.letter_number IS DISTINCT FROM OLD.letter_number
         OR NEW.template_id IS DISTINCT FROM OLD.template_id
         OR NEW.template_version IS DISTINCT FROM OLD.template_version
         OR NEW.template_snapshot IS DISTINCT FROM OLD.template_snapshot
         OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
         OR NEW.status NOT IN ('submitted', 'revision') THEN
        RAISE EXCEPTION 'Students cannot alter issued letter results or status';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS protect_student_letter_fields_trigger ON public.student_letters;
CREATE TRIGGER protect_student_letter_fields_trigger
  BEFORE INSERT OR UPDATE ON public.student_letters
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_student_letter_fields();

-- Prevent deletion of template versions already referenced by issued student_letters
CREATE OR REPLACE FUNCTION public.prevent_used_template_version_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.is_active THEN
    RAISE EXCEPTION 'Nonaktifkan versi template terlebih dahulu sebelum menghapus.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.student_letters
    WHERE template_version_id = OLD.id
       OR (OLD.template_id IS NOT NULL AND template_id = OLD.template_id)
  ) THEN
    RAISE EXCEPTION 'Template ini sudah digunakan pada arsip surat terbit dan tidak dapat dihapus.';
  END IF;
  RETURN OLD;
END $$;

DROP TRIGGER IF EXISTS prevent_used_template_version_delete_trigger ON public.letter_template_versions;
CREATE TRIGGER prevent_used_template_version_delete_trigger
  BEFORE DELETE ON public.letter_template_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_used_template_version_delete();

-- 5. Audit logging triggers for student_letters and letter_template_versions
CREATE OR REPLACE FUNCTION public.audit_suket_aktif_changes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := coalesce(auth.uid(), CASE WHEN TG_TABLE_NAME = 'student_letters' THEN NEW.user_id ELSE NEW.uploaded_by END);
BEGIN
  IF TG_TABLE_NAME = 'student_letters' THEN
    INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, summary)
    VALUES (
      _uid,
      CASE WHEN TG_OP = 'INSERT' THEN 'suket_created' ELSE 'suket_updated_' || NEW.status END,
      'student_letters',
      NEW.id::text,
      'Surat Keterangan Aktif Kuliah ' || NEW.letter_number || ' (' || NEW.status || ')'
    );
  ELSIF TG_TABLE_NAME = 'letter_template_versions' THEN
    INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, summary)
    VALUES (
      _uid,
      CASE WHEN TG_OP = 'INSERT' THEN 'template_uploaded' ELSE 'template_updated' END,
      'letter_template_versions',
      NEW.id::text,
      'Template Suket v' || NEW.version || ': ' || NEW.name || CASE WHEN NEW.is_active THEN ' [AKTIF]' ELSE ' [NONAKTIF]' END
    );
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS audit_student_letters_trigger ON public.student_letters;
CREATE TRIGGER audit_student_letters_trigger
  AFTER INSERT OR UPDATE ON public.student_letters
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_suket_aktif_changes();

DROP TRIGGER IF EXISTS audit_template_versions_trigger ON public.letter_template_versions;
CREATE TRIGGER audit_template_versions_trigger
  AFTER INSERT OR UPDATE ON public.letter_template_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_suket_aktif_changes();

-- 6. Atomic advisory-lock sequential number allocator on outgoing_letter_numbering
CREATE OR REPLACE FUNCTION public.allocate_next_letter_number(_scheme_id text, _now timestamptz DEFAULT now())
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _schemes jsonb;
  _idx int;
  _scheme jsonb;
  _pattern text;
  _code text;
  _unit text;
  _problem text;
  _echelon text;
  _reset_period text;
  _last_period text;
  _period_key text;
  _next_num int;
  _start_num int;
  _seq int;
  _wita timestamp;
  _year int;
  _month int;
  _roman text;
  _candidate text;
  _digits int;
  _padded text;
  _exists boolean;
  _romans text[] := ARRAY['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('outgoing_letter_numbering:' || coalesce(_scheme_id, '')));

  SELECT value INTO _schemes FROM public.portal_settings WHERE key = 'outgoing_letter_numbering' FOR UPDATE;
  IF _schemes IS NULL OR jsonb_typeof(_schemes) <> 'array' THEN
    RETURN NULL;
  END IF;

  SELECT i - 1, elem INTO _idx, _scheme
  FROM jsonb_array_elements(_schemes) WITH ORDINALITY AS t(elem, i)
  WHERE elem->>'id' = _scheme_id
  LIMIT 1;

  IF _scheme IS NULL OR coalesce((_scheme->>'is_active')::boolean, true) = false THEN
    RETURN NULL;
  END IF;

  _wita := _now AT TIME ZONE 'Asia/Makassar';
  _year := EXTRACT(YEAR FROM _wita)::int;
  _month := EXTRACT(MONTH FROM _wita)::int;
  _roman := _romans[GREATEST(1, LEAST(12, _month))];
  _reset_period := coalesce(_scheme->>'reset_period', 'yearly');
  _last_period := coalesce(_scheme->>'last_period_key', '');

  IF _reset_period = 'monthly' THEN
    _period_key := _year::text || '-' || lpad(_month::text, 2, '0');
  ELSIF _reset_period = 'yearly' THEN
    _period_key := _year::text;
  ELSE
    _period_key := 'all';
  END IF;

  _next_num := GREATEST(1, coalesce((_scheme->>'next_number')::int, 1));
  _start_num := GREATEST(1, coalesce((_scheme->>'start_number')::int, 1));
  IF _reset_period <> 'never' AND _last_period <> '' AND _last_period <> _period_key THEN
    _seq := _start_num;
  ELSE
    _seq := GREATEST(_next_num, _start_num);
  END IF;

  _pattern := coalesce(_scheme->>'pattern', '{NO:3}/{KODE}/{UNIT}/{TAHUN}');
  _code := coalesce(_scheme->>'code', 'SK');
  _echelon := coalesce(nullif(_scheme->>'echelon_code', ''), '1');
  _problem := coalesce(nullif(_scheme->>'problem_code', ''), 'B');
  _unit := replace(coalesce(_scheme->>'unit_code', 'II.3.AU-{ESELON}/FH'), '{ESELON}', _echelon);

  FOR _attempt IN 1..5000 LOOP
    _digits := coalesce((regexp_match(_pattern, '\{NO:(\d+)\}'))[1]::int, 3);
    _padded := lpad(_seq::text, GREATEST(1, LEAST(8, _digits)), '0');
    _candidate := _pattern;
    _candidate := regexp_replace(_candidate, '\{NO(?::\d+)?\}', _padded, 'g');
    _candidate := replace(_candidate, '{KODE}', _code);
    _candidate := replace(_candidate, '{UNIT}', _unit);
    _candidate := replace(_candidate, '{MASALAH}', _problem);
    _candidate := replace(_candidate, '{ESELON}', _echelon);
    _candidate := replace(_candidate, '{BULAN}', lpad(_month::text, 2, '0'));
    _candidate := replace(_candidate, '{ROMAWI}', _roman);
    _candidate := replace(_candidate, '{TAHUN}', _year::text);

    SELECT EXISTS (
      SELECT 1 FROM public.letters
      WHERE direction = 'outgoing' AND lower(regexp_replace(btrim(letter_number), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(_candidate), '\s+', ' ', 'g'))
      UNION ALL
      SELECT 1 FROM public.student_letters
      WHERE lower(regexp_replace(btrim(letter_number), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(_candidate), '\s+', ' ', 'g'))
    ) INTO _exists;

    IF NOT _exists THEN
      _scheme := jsonb_set(_scheme, '{next_number}', to_jsonb(_seq + 1));
      _scheme := jsonb_set(_scheme, '{last_period_key}', to_jsonb(_period_key));
      _schemes := jsonb_set(_schemes, ARRAY[_idx::text], _scheme);
      UPDATE public.portal_settings
      SET value = _schemes, updated_at = now()
      WHERE key = 'outgoing_letter_numbering';
      RETURN _candidate;
    END IF;
    _seq := _seq + 1;
  END LOOP;

  RETURN NULL;
END $$;

REVOKE EXECUTE ON FUNCTION public.allocate_next_letter_number(text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_next_letter_number(text, timestamptz) TO service_role;
