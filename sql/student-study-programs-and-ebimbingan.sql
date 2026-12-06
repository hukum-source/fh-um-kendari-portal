-- ============================================================================
-- Program Studi (Ilmu Hukum, Magister Hukum, Magister Kenotariatan)
-- & Aktivasi Menu Bimbingan Saya (E-Bimbingan)
-- ============================================================================

-- 1. Lepas batasan unik tunggal per jenjang (S1/S2) agar S2 Magister Hukum
--    dan S2 Magister Kenotariatan dapat tersimpan bersamaan.
ALTER TABLE public.study_programs
  DROP CONSTRAINT IF EXISTS study_programs_degree_key;

CREATE UNIQUE INDEX IF NOT EXISTS study_programs_name_lower_idx
  ON public.study_programs (lower(trim(name)));

-- 2. Pastikan ketiga program studi tersedia dan aktif.
INSERT INTO public.study_programs (id, name, degree, is_active, sort_order)
SELECT '00000000-0000-4000-8000-000000000101'::uuid, 'Ilmu Hukum', 'S1', true, 1
WHERE NOT EXISTS (
  SELECT 1 FROM public.study_programs WHERE lower(trim(name)) = 'ilmu hukum'
);

INSERT INTO public.study_programs (id, name, degree, is_active, sort_order)
SELECT '00000000-0000-4000-8000-000000000102'::uuid, 'Magister Hukum', 'S2', true, 2
WHERE NOT EXISTS (
  SELECT 1 FROM public.study_programs WHERE lower(trim(name)) = 'magister hukum'
);

INSERT INTO public.study_programs (id, name, degree, is_active, sort_order)
SELECT '00000000-0000-4000-8000-000000000103'::uuid, 'Magister Kenotariatan', 'S2', true, 3
WHERE NOT EXISTS (
  SELECT 1 FROM public.study_programs WHERE lower(trim(name)) = 'magister kenotariatan'
);

UPDATE public.study_programs
SET is_active = true
WHERE lower(trim(name)) IN ('ilmu hukum', 'magister hukum', 'magister kenotariatan');

-- 3. Aktifkan menu E-Bimbingan / Bimbingan Saya untuk mahasiswa & dosen.
INSERT INTO public.portal_settings (key, value, is_public)
VALUES ('ebimbingan_activation', '{"enabled": true}'::jsonb, true)
ON CONFLICT (key) DO UPDATE
SET value = '{"enabled": true}'::jsonb,
    is_public = true,
    updated_at = now();
