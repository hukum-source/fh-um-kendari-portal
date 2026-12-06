CREATE OR REPLACE FUNCTION public.inherit_account_photo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.photo_url IS NULL THEN
    SELECT p.photo_url INTO NEW.photo_url FROM public.profiles p WHERE p.user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.inherit_account_photo() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.sync_linked_profile_photo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.photo_url IS NOT DISTINCT FROM OLD.photo_url THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND NEW.photo_url IS NULL THEN RETURN NEW; END IF;
  IF NEW.photo_url ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|jpeg|png|webp|gif)$' AND split_part(NEW.photo_url, '/', 1) <> NEW.user_id::text THEN
    RAISE EXCEPTION 'Foto privat tidak sesuai dengan pemilik akun.';
  END IF;
  UPDATE public.profiles SET photo_url = NEW.photo_url, updated_at = now() WHERE user_id = NEW.user_id AND photo_url IS DISTINCT FROM NEW.photo_url;
  UPDATE public.lecturer_profiles SET photo_url = NEW.photo_url, updated_at = now() WHERE user_id = NEW.user_id AND photo_url IS DISTINCT FROM NEW.photo_url;
  UPDATE public.tendik_profiles SET photo_url = NEW.photo_url, updated_at = now() WHERE user_id = NEW.user_id AND photo_url IS DISTINCT FROM NEW.photo_url;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_linked_profile_photo() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lecturer_inherit_account_photo BEFORE INSERT ON public.lecturer_profiles FOR EACH ROW EXECUTE FUNCTION public.inherit_account_photo();
CREATE TRIGGER tendik_inherit_account_photo BEFORE INSERT ON public.tendik_profiles FOR EACH ROW EXECUTE FUNCTION public.inherit_account_photo();
CREATE TRIGGER account_sync_photo AFTER INSERT OR UPDATE OF photo_url ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_linked_profile_photo();
CREATE TRIGGER lecturer_sync_photo AFTER INSERT OR UPDATE OF photo_url ON public.lecturer_profiles FOR EACH ROW EXECUTE FUNCTION public.sync_linked_profile_photo();
CREATE TRIGGER tendik_sync_photo AFTER INSERT OR UPDATE OF photo_url ON public.tendik_profiles FOR EACH ROW EXECUTE FUNCTION public.sync_linked_profile_photo();
WITH existing AS (
 SELECT p.user_id, COALESCE(p.photo_url, (SELECT d.photo_url FROM (
   SELECT l.photo_url, l.updated_at FROM public.lecturer_profiles l WHERE l.user_id = p.user_id AND l.photo_url IS NOT NULL
   UNION ALL SELECT t.photo_url, t.updated_at FROM public.tendik_profiles t WHERE t.user_id = p.user_id AND t.photo_url IS NOT NULL
 ) d ORDER BY d.updated_at DESC LIMIT 1)) AS photo_url FROM public.profiles p
)
UPDATE public.profiles p SET photo_url = e.photo_url FROM existing e WHERE p.user_id = e.user_id AND p.photo_url IS DISTINCT FROM e.photo_url;
UPDATE public.lecturer_profiles l SET photo_url = p.photo_url FROM public.profiles p WHERE l.user_id = p.user_id AND l.photo_url IS DISTINCT FROM p.photo_url;
UPDATE public.tendik_profiles t SET photo_url = p.photo_url FROM public.profiles p WHERE t.user_id = p.user_id AND t.photo_url IS DISTINCT FROM p.photo_url;