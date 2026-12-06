CREATE OR REPLACE FUNCTION public.prevent_self_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _owner uuid; _decided boolean;
BEGIN
  IF _uid IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'service_requests' OR TG_TABLE_NAME = 'service_catalog_submissions' THEN
    _owner := NEW.student_id; _decided := NEW.status IN ('in_review','revision','approved','rejected');
  ELSIF TG_TABLE_NAME = 'student_letters' THEN
    _owner := NEW.user_id; _decided := NEW.status IN ('in_review','approved','rejected');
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
REVOKE EXECUTE ON FUNCTION public.prevent_self_review() FROM public, anon, authenticated;

CREATE TRIGGER prevent_self_review_service_requests BEFORE UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION public.prevent_self_review();
CREATE TRIGGER prevent_self_review_catalog_submissions BEFORE UPDATE ON public.service_catalog_submissions FOR EACH ROW EXECUTE FUNCTION public.prevent_self_review();
CREATE TRIGGER prevent_self_review_student_letters BEFORE UPDATE ON public.student_letters FOR EACH ROW EXECUTE FUNCTION public.prevent_self_review();
CREATE TRIGGER prevent_self_review_lecturer_profiles BEFORE UPDATE ON public.lecturer_profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_self_review();
CREATE TRIGGER prevent_self_review_academic_entries BEFORE UPDATE ON public.lecturer_academic_entries FOR EACH ROW EXECUTE FUNCTION public.prevent_self_review();

CREATE OR REPLACE FUNCTION public.prevent_self_published_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _owner uuid;
BEGIN
  IF _uid IS NULL OR NEW.status NOT IN ('published','needs_revision') THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'lecturer_profiles' THEN _owner := NEW.user_id;
  ELSE SELECT p.user_id INTO _owner FROM public.lecturer_profiles p WHERE p.id = NEW.lecturer_id; END IF;
  IF _owner = _uid THEN RAISE EXCEPTION 'Profil milik sendiri harus ditinjau oleh petugas lain.'; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.prevent_self_published_insert() FROM public, anon, authenticated;
CREATE TRIGGER prevent_self_publish_lecturer_profiles BEFORE INSERT ON public.lecturer_profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_self_published_insert();
CREATE TRIGGER prevent_self_publish_academic_entries BEFORE INSERT ON public.lecturer_academic_entries FOR EACH ROW EXECUTE FUNCTION public.prevent_self_published_insert();

CREATE OR REPLACE FUNCTION public.backup_table_columns(_table text) RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(column_name::text ORDER BY ordinal_position), '{}') FROM information_schema.columns WHERE table_schema = 'public' AND table_name = _table
$$;
REVOKE EXECUTE ON FUNCTION public.backup_table_columns(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_table_columns(text) TO service_role;