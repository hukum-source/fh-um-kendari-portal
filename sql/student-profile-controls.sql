-- ============================================================================
-- Student Profile Direct Edit & Admin/Super Admin Identity Controls
-- 1. Students can edit their own personal profile fields directly (username,
--    study_program_id, photo_url, bio) without review, but cannot alter
--    display_name, nim, nidn, or nim_verified.
-- 2. Admin and Super Admin can update student display_name, nim, and
--    nim_verified directly (even when SUPABASE_SERVICE_ROLE_KEY is unset).
-- ============================================================================

GRANT UPDATE (nim, nim_verified) ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.protect_student_official_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  is_staff_admin boolean := false;
  is_non_student boolean := false;
BEGIN
  IF current_user = 'service_role' OR caller_id IS NULL THEN
    RETURN NEW;
  END IF;

  is_staff_admin :=
    public.has_role(caller_id, 'admin'::public.app_role)
    OR public.has_role(caller_id, 'super_admin'::public.app_role);

  IF is_staff_admin THEN
    RETURN NEW;
  END IF;

  IF NEW.nim IS DISTINCT FROM OLD.nim
     OR NEW.nim_verified IS DISTINCT FROM OLD.nim_verified
     OR NEW.nidn IS DISTINCT FROM OLD.nidn THEN
    RAISE EXCEPTION 'NIM dan status verifikasi hanya dapat diubah oleh Admin atau Super Admin.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = caller_id
      AND ur.role::text IN ('super_admin', 'admin', 'lecturer', 'tendik')
  ) INTO is_non_student;

  IF NOT is_non_student AND NEW.display_name IS DISTINCT FROM OLD.display_name THEN
    RAISE EXCEPTION 'Nama lengkap mahasiswa hanya dapat diubah oleh Admin atau Super Admin.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_student_identity ON public.profiles;
CREATE TRIGGER profiles_protect_student_identity
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.protect_student_official_identity();
