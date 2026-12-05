CREATE OR REPLACE FUNCTION public.ensure_tendik_role_profile(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  account_name text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'tendik') THEN
    RETURN;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tendik-profile:' || _user_id::text, 0));
  IF EXISTS (SELECT 1 FROM public.tendik_profiles WHERE user_id = _user_id) THEN
    RETURN;
  END IF;
  SELECT left(coalesce(nullif(btrim(display_name), ''), 'Tenaga Kependidikan'), 200)
  INTO account_name FROM public.profiles WHERE user_id = _user_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  INSERT INTO public.tendik_profiles (user_id, slug, full_name, is_published)
  VALUES (_user_id, 'tendik-' || _user_id::text, account_name, true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.ensure_tendik_role_profile(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_tendik_role_profile(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_tendik_profile_from_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.ensure_tendik_role_profile(NEW.user_id);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_tendik_profile_from_account() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_tendik_profile_from_account() TO service_role;

CREATE TRIGGER user_roles_create_tendik_profile
AFTER INSERT OR UPDATE OF user_id, role ON public.user_roles
FOR EACH ROW WHEN (NEW.role = 'tendik')
EXECUTE FUNCTION public.create_tendik_profile_from_account();

CREATE TRIGGER profiles_create_tendik_profile
AFTER INSERT ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.create_tendik_profile_from_account();

SELECT public.ensure_tendik_role_profile(user_id)
FROM public.user_roles WHERE role = 'tendik';