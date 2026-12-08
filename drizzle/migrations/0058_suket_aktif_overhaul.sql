-- Overhaul Suket Aktif: template versioning & scoping, student_letters workflow (revision, snapshots, PDF),
-- event history, self-review protection, audit triggers, verification RPC, and atomic outgoing letter numbering.

-- 1. Extend public.letter_templates with category scoping, versioning, active flag, and placeholder diagnostics
ALTER TABLE public.letter_templates
  ADD COLUMN IF NOT EXISTS letter_category text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS version_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS file_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS uploaded_by_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS placeholder_diagnostics jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS letter_templates_category_idx
  ON public.letter_templates (letter_category, version_number DESC);

CREATE UNIQUE INDEX IF NOT EXISTS letter_templates_one_active_suket_idx
  ON public.letter_templates (letter_category)
  WHERE letter_category = 'suket_aktif' AND is_active = true;

-- Tighten RLS on letter_templates: only super_admin can mutate Suket Aktif templates;
-- admin/tendik continue managing general correspondence templates.
DROP POLICY IF EXISTS "Staff manage letter templates select" ON public.letter_templates;
DROP POLICY IF EXISTS "Staff manage letter templates insert" ON public.letter_templates;
DROP POLICY IF EXISTS "Staff manage letter templates update" ON public.letter_templates;
DROP POLICY IF EXISTS "Staff manage letter templates delete" ON public.letter_templates;

CREATE POLICY "Staff read letter templates" ON public.letter_templates
  FOR SELECT TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'super_admin'))
    OR (
      (
        (select public.has_role((select auth.uid()), 'admin'))
        OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
      )
      AND (
        letter_category <> 'suket_aktif'
        OR (select public.has_role((select auth.uid()), 'admin'))
      )
    )
  );

CREATE POLICY "Staff insert letter templates" ON public.letter_templates
  FOR INSERT TO authenticated
  WITH CHECK (
    (select public.has_role((select auth.uid()), 'super_admin'))
    OR (
      letter_category <> 'suket_aktif'
      AND (
        (select public.has_role((select auth.uid()), 'admin'))
        OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
      )
    )
  );

CREATE POLICY "Staff update letter templates" ON public.letter_templates
  FOR UPDATE TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'super_admin'))
    OR (
      letter_category <> 'suket_aktif'
      AND (
        (select public.has_role((select auth.uid()), 'admin'))
        OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
      )
    )
  )
  WITH CHECK (
    (select public.has_role((select auth.uid()), 'super_admin'))
    OR (
      letter_category <> 'suket_aktif'
      AND (
        (select public.has_role((select auth.uid()), 'admin'))
        OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
      )
    )
  );

CREATE POLICY "Staff delete letter templates" ON public.letter_templates
  FOR DELETE TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'super_admin'))
    OR (
      letter_category <> 'suket_aktif'
      AND (
        (select public.has_role((select auth.uid()), 'admin'))
        OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
      )
    )
  );

-- Restrict Suket Aktif storage folder (suket-aktif/*) mutations in letter-templates bucket to super_admin
DROP POLICY IF EXISTS "Staff upload letter template files" ON storage.objects;
DROP POLICY IF EXISTS "Staff delete letter template files" ON storage.objects;

CREATE POLICY "Staff upload letter template files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'letter-templates'
    AND (
      (select public.has_role((select auth.uid()), 'super_admin'))
      OR (
        name NOT LIKE 'suket-aktif/%'
        AND (
          (select public.has_role((select auth.uid()), 'admin'))
          OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
        )
      )
    )
  );

CREATE POLICY "Staff delete letter template files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'letter-templates'
    AND (
      (select public.has_role((select auth.uid()), 'super_admin'))
      OR (
        name NOT LIKE 'suket-aktif/%'
        AND (
          (select public.has_role((select auth.uid()), 'admin'))
          OR (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))
        )
      )
    )
  );

-- 2. Extend public.student_letters for full Suket Aktif lifecycle & immutable snapshots
ALTER TABLE public.student_letters
  ADD COLUMN IF NOT EXISTS request_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS issuance_mode text NOT NULL DEFAULT 'automatic' CHECK (issuance_mode IN ('automatic', 'admin_verification')),
  ADD COLUMN IF NOT EXISTS template_version integer,
  ADD COLUMN IF NOT EXISTS template_file_path text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pdf_file_path text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS semester text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS academic_year text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS student_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS signer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS attachment_path text,
  ADD COLUMN IF NOT EXISTS verification_code text NOT NULL DEFAULT lower(replace(gen_random_uuid()::text, '-', '')),
  ADD COLUMN IF NOT EXISTS issued_at timestamptz,
  ADD COLUMN IF NOT EXISTS issued_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS student_letters_status_created_idx
  ON public.student_letters (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS student_letters_verification_code_idx
  ON public.student_letters (verification_code)
  WHERE verification_code <> '';

-- Replace status CHECK constraint on student_letters to support 'revision'
DO $$
DECLARE c_name text;
BEGIN
  FOR c_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'student_letters'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.student_letters DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.student_letters
  ADD CONSTRAINT student_letters_status_check
  CHECK (status IN ('submitted', 'in_review', 'revision', 'approved', 'rejected'));

-- Update storage SELECT policy on student-letter-results to include pdf_file_path and attachment_path
DROP POLICY IF EXISTS "Owners and admins read service result files" ON storage.objects;
CREATE POLICY "Owners and admins read service result files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'student-letter-results'
    AND (
      EXISTS (
        SELECT 1 FROM public.student_letters l
        WHERE (l.file_path = name OR l.pdf_file_path = name OR l.attachment_path = name)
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

-- 3. Timeline / activity history per student letter
CREATE TABLE IF NOT EXISTS public.student_letter_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_id uuid NOT NULL REFERENCES public.student_letters(id) ON DELETE CASCADE,
  actor_id uuid,
  actor_name text NOT NULL DEFAULT '',
  status text NOT NULL,
  note text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_letter_events_letter_created_idx
  ON public.student_letter_events (letter_id, created_at ASC);

GRANT SELECT ON public.student_letter_events TO authenticated;
GRANT ALL ON public.student_letter_events TO service_role;
ALTER TABLE public.student_letter_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners and admins read student letter events" ON public.student_letter_events;
CREATE POLICY "Owners and admins read student letter events" ON public.student_letter_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.student_letters l
      WHERE l.id = letter_id
        AND (
          l.user_id = (select auth.uid())
          OR (select public.has_role((select auth.uid()), 'admin'))
          OR (select public.has_role((select auth.uid()), 'super_admin'))
        )
    )
  );

-- 4. Update self-review trigger to also block self-revision on student_letters
CREATE OR REPLACE FUNCTION public.prevent_self_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _owner uuid; _decided boolean;
BEGIN
  IF _uid IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'service_requests' OR TG_TABLE_NAME = 'service_catalog_submissions' THEN
    _owner := NEW.student_id; _decided := NEW.status IN ('in_review','revision','approved','rejected');
  ELSIF TG_TABLE_NAME = 'student_letters' THEN
    _owner := NEW.user_id; _decided := NEW.status IN ('in_review','revision','approved','rejected');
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

-- Attach audit triggers to student_letters and letter_templates
DROP TRIGGER IF EXISTS student_letters_audit ON public.student_letters;
CREATE TRIGGER student_letters_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.student_letters
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

DROP TRIGGER IF EXISTS letter_templates_audit ON public.letter_templates;
CREATE TRIGGER letter_templates_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.letter_templates
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

-- 5. Extend public.verify_letter so QR/verification codes on issued Suket Aktif also verify publicly
CREATE OR REPLACE FUNCTION public.verify_letter(_code text)
RETURNS TABLE (
  letter_number text,
  letter_type text,
  subject text,
  recipient_name text,
  signer_name text,
  signer_title text,
  issued_at timestamptz,
  status text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT letter_number, letter_type, subject, recipient_name, signer_name, signer_title, issued_at, status
  FROM public.letters
  WHERE code = _code AND status IN ('issued','revoked')
  UNION ALL
  SELECT
    sl.letter_number,
    coalesce(nullif(sl.answers->>'jenis_surat', ''), 'Surat Keterangan Aktif Kuliah') AS letter_type,
    coalesce(nullif(sl.answers->>'perihal', ''), 'Surat Keterangan Aktif Kuliah') AS subject,
    coalesce(nullif(sl.student_snapshot->>'nama', ''), nullif(sl.answers->>'nama_mahasiswa', ''), '') AS recipient_name,
    coalesce(nullif(sl.signer_snapshot->>'name', ''), nullif(sl.answers->>'penandatangan', ''), '') AS signer_name,
    coalesce(nullif(sl.signer_snapshot->>'title', ''), nullif(sl.answers->>'jabatan_penandatangan', ''), '') AS signer_title,
    coalesce(sl.issued_at, sl.created_at) AS issued_at,
    'issued'::text AS status
  FROM public.student_letters sl
  WHERE sl.verification_code = _code AND sl.status = 'approved'
  LIMIT 1
$$;

-- 6. Atomic concurrency-safe outgoing letter numbering RPC
CREATE OR REPLACE FUNCTION public.allocate_outgoing_letter_number(
  _scheme_id text,
  _actor_id uuid DEFAULT NULL,
  _problem_code text DEFAULT NULL,
  _echelon_code text DEFAULT NULL,
  _now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _schemes jsonb;
  _scheme jsonb;
  _idx int;
  _found_idx int;
  _found boolean := false;
  _reset_period text;
  _last_period text;
  _period_key text;
  _wita timestamp;
  _year text;
  _month int;
  _roman_months text[] := ARRAY['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
  _seq int;
  _pattern text;
  _code text;
  _unit text;
  _echelon text;
  _problem text;
  _candidate text;
  _norm text;
  _width int;
  _no_token text;
  _guard int := 0;
  _exists boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('outgoing_letter_numbering'));

  SELECT value INTO _schemes
  FROM public.portal_settings
  WHERE key = 'outgoing_letter_numbering'
  FOR UPDATE;

  IF _schemes IS NULL OR jsonb_typeof(_schemes) <> 'array' OR jsonb_array_length(_schemes) = 0 THEN
    RAISE EXCEPTION 'Pengaturan skema penomoran surat keluar belum tersedia.';
  END IF;

  FOR _idx IN 0 .. jsonb_array_length(_schemes) - 1 LOOP
    IF (_schemes->_idx->>'id') = _scheme_id THEN
      _scheme := _schemes->_idx;
      _found_idx := _idx;
      _found := true;
      EXIT;
    END IF;
  END LOOP;

  IF NOT _found THEN
    RAISE EXCEPTION 'Jenis penomoran surat keluar tidak ditemukan.';
  END IF;

  IF coalesce((_scheme->>'is_active')::boolean, true) = false THEN
    RAISE EXCEPTION 'Jenis penomoran yang dipilih sedang nonaktif.';
  END IF;

  _wita := _now AT TIME ZONE 'Asia/Makassar';
  _year := to_char(_wita, 'YYYY');
  _month := EXTRACT(MONTH FROM _wita)::int;
  _reset_period := coalesce(_scheme->>'reset_period', 'yearly');
  _last_period := coalesce(_scheme->>'last_period_key', '');

  IF _reset_period = 'monthly' THEN
    _period_key := _year || '-' || lpad(_month::text, 2, '0');
  ELSIF _reset_period = 'never' THEN
    _period_key := '';
  ELSE
    _period_key := _year;
  END IF;

  IF _reset_period <> 'never' AND _last_period <> '' AND _last_period <> _period_key THEN
    _seq := 1;
  ELSE
    _seq := greatest(1, coalesce((_scheme->>'next_number')::int, 1));
  END IF;

  _pattern := coalesce(_scheme->>'pattern', '{NO:3}/{KODE}/{UNIT}/{MASALAH}/{TAHUN}');
  _code := btrim(coalesce(_scheme->>'code', ''));
  _echelon := coalesce(nullif(btrim(_problem_code), ''), ''); -- temp cleared below
  _echelon := coalesce(nullif(btrim(_echelon_code), ''), nullif(btrim(_scheme->>'echelon_code'), ''), '1');
  _problem := coalesce(nullif(btrim(_problem_code), ''), nullif(btrim(_scheme->>'problem_code'), ''), 'A');
  _unit := replace(btrim(coalesce(_scheme->>'unit_code', 'II.3.AU-{ESELON}/FH')), '{ESELON}', _echelon);

  LOOP
    _candidate := _pattern;
    _no_token := substring(_candidate FROM '\{NO(?::\d+)?\}');
    IF _no_token IS NOT NULL THEN
      IF _no_token ~ ':\d+' THEN
        _width := least(8, greatest(1, substring(_no_token FROM ':(\d+)')::int));
      ELSE
        _width := 1;
      END IF;
      _candidate := regexp_replace(_candidate, '\{NO(?::\d+)?\}', lpad(_seq::text, _width, '0'), 'g');
    END IF;
    _candidate := replace(_candidate, '{KODE}', _code);
    _candidate := replace(_candidate, '{UNIT}', _unit);
    _candidate := replace(_candidate, '{ESELON}', _echelon);
    _candidate := replace(_candidate, '{MASALAH}', _problem);
    _candidate := replace(_candidate, '{BULAN}', lpad(_month::text, 2, '0'));
    _candidate := replace(_candidate, '{ROMAWI_BULAN}', coalesce(_roman_months[_month], 'I'));
    _candidate := replace(_candidate, '{TAHUN}', _year);

    _norm := lower(btrim(regexp_replace(_candidate, '\s+', ' ', 'g')));

    SELECT EXISTS (
      SELECT 1 FROM public.letters
      WHERE direction = 'outgoing'
        AND lower(btrim(regexp_replace(letter_number, '\s+', ' ', 'g'))) = _norm
      UNION ALL
      SELECT 1 FROM public.student_letters
      WHERE lower(btrim(regexp_replace(letter_number, '\s+', ' ', 'g'))) = _norm
    ) INTO _exists;

    EXIT WHEN NOT _exists OR _guard >= 5000;
    _seq := _seq + 1;
    _guard := _guard + 1;
  END LOOP;

  IF _exists THEN
    RAISE EXCEPTION 'Tidak dapat menentukan nomor surat unik secara otomatis.';
  END IF;

  _scheme := jsonb_set(_scheme, '{next_number}', to_jsonb(_seq + 1), true);
  _scheme := jsonb_set(_scheme, '{last_period_key}', to_jsonb(_period_key), true);
  _schemes := jsonb_set(_schemes, ARRAY[_found_idx::text], _scheme, false);

  UPDATE public.portal_settings
  SET value = _schemes,
      updated_by = coalesce(_actor_id, updated_by),
      updated_at = now()
  WHERE key = 'outgoing_letter_numbering';

  RETURN jsonb_build_object(
    'letter_number', _candidate,
    'sequence_number', _seq,
    'letter_type', coalesce(_scheme->>'letter_type', ''),
    'scheme', _scheme
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.allocate_outgoing_letter_number(text, uuid, text, text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_outgoing_letter_number(text, uuid, text, text, timestamptz) TO service_role;
