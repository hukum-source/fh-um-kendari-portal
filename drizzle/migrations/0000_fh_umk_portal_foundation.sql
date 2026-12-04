CREATE TYPE public.app_role AS ENUM ('super_admin', 'admin', 'lecturer', 'student');

CREATE TABLE public.study_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  degree text NOT NULL CHECK (degree IN ('S1', 'S2')),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (degree)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_programs TO authenticated;
GRANT SELECT ON public.study_programs TO anon;
GRANT ALL ON public.study_programs TO service_role;
ALTER TABLE public.study_programs ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  username text,
  nim text,
  nidn text,
  study_program_id uuid REFERENCES public.study_programs(id) ON DELETE SET NULL,
  photo_url text,
  bio text NOT NULL DEFAULT '',
  nim_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX profiles_username_lower_idx ON public.profiles (lower(username)) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX profiles_nim_upper_idx ON public.profiles (upper(nim)) WHERE nim IS NOT NULL;
CREATE UNIQUE INDEX profiles_nidn_upper_idx ON public.profiles (upper(nidn)) WHERE nidn IS NOT NULL;
CREATE INDEX profiles_study_program_id_idx ON public.profiles (study_program_id);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE INDEX user_roles_user_id_idx ON public.user_roles (user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE TABLE public.navigation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES public.navigation_items(id) ON DELETE RESTRICT,
  label text NOT NULL,
  target_type text NOT NULL DEFAULT 'submenu' CHECK (target_type IN ('submenu', 'page', 'internal', 'external', 'service', 'module')),
  target_url text,
  page_slug text,
  is_visible boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (target_type = 'submenu' OR target_url IS NOT NULL)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.navigation_items TO authenticated;
GRANT SELECT ON public.navigation_items TO anon;
GRANT ALL ON public.navigation_items TO service_role;
ALTER TABLE public.navigation_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX navigation_items_parent_order_idx ON public.navigation_items (parent_id, sort_order, label);

CREATE OR REPLACE FUNCTION public.prevent_navigation_cycles()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  creates_cycle boolean;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A navigation item cannot be its own parent';
  END IF;

  WITH RECURSIVE descendants(id) AS (
    SELECT id FROM public.navigation_items WHERE parent_id = NEW.id
    UNION ALL
    SELECT item.id FROM public.navigation_items item
    JOIN descendants ON item.parent_id = descendants.id
  )
  SELECT EXISTS (SELECT 1 FROM descendants WHERE id = NEW.parent_id) INTO creates_cycle;

  IF creates_cycle THEN
    RAISE EXCEPTION 'A navigation item cannot be moved beneath its descendant';
  END IF;

  RETURN NEW;
END;
$$;
CREATE TRIGGER navigation_items_prevent_cycles
BEFORE INSERT OR UPDATE OF parent_id ON public.navigation_items
FOR EACH ROW EXECUTE FUNCTION public.prevent_navigation_cycles();

CREATE TABLE public.cms_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  summary text NOT NULL DEFAULT '',
  cover_image_url text,
  body text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_by uuid,
  updated_by uuid,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cms_pages TO authenticated;
GRANT SELECT ON public.cms_pages TO anon;
GRANT ALL ON public.cms_pages TO service_role;
ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;
CREATE INDEX cms_pages_status_published_at_idx ON public.cms_pages (status, published_at DESC);

CREATE TABLE public.portal_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_public boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.portal_settings TO authenticated;
GRANT SELECT ON public.portal_settings TO anon;
GRANT ALL ON public.portal_settings TO service_role;
ALTER TABLE public.portal_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.login_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  identifier_hash text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.login_attempts TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.login_attempts_id_seq TO service_role;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX login_attempts_identifier_time_idx ON public.login_attempts (identifier_hash, attempted_at DESC);

CREATE OR REPLACE FUNCTION public.allow_login_attempt(_identifier_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_attempts integer;
BEGIN
  IF _identifier_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(_identifier_hash));
  DELETE FROM public.login_attempts WHERE attempted_at < now() - interval '24 hours';
  SELECT count(*) INTO recent_attempts
  FROM public.login_attempts
  WHERE identifier_hash = _identifier_hash
    AND attempted_at > now() - interval '15 minutes';

  IF recent_attempts >= 5 THEN
    RETURN false;
  END IF;

  INSERT INTO public.login_attempts(identifier_hash) VALUES (_identifier_hash);
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.allow_login_attempt(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allow_login_attempt(text) TO service_role;

CREATE OR REPLACE FUNCTION public.create_profile_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name, username, nim)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'display_name'), ''), NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''), 'Pengguna'),
    NULLIF(LOWER(BTRIM(NEW.raw_user_meta_data ->> 'username')), ''),
    NULLIF(UPPER(BTRIM(NEW.raw_user_meta_data ->> 'nim')), '')
  );
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'student') ON CONFLICT (user_id, role) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER on_auth_user_created_profile
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_profile_for_new_user();

CREATE POLICY "Public reads active study programs" ON public.study_programs FOR SELECT TO anon USING (is_active);
CREATE POLICY "Signed-in reads active programs or manages programs" ON public.study_programs FOR SELECT TO authenticated USING (is_active OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins create study programs" ON public.study_programs FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins update study programs" ON public.study_programs FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins delete study programs" ON public.study_programs FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));

CREATE POLICY "Users and authorized staff read profiles" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = user_id OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Users update own profile or authorized staff update profiles" ON public.profiles FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))) WITH CHECK ((select auth.uid()) = user_id OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Users read own roles and authorized staff read roles" ON public.user_roles FOR SELECT TO authenticated USING ((select auth.uid()) = user_id OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));

CREATE POLICY "Public reads visible navigation" ON public.navigation_items FOR SELECT TO anon USING (is_active AND is_visible);
CREATE POLICY "Signed-in reads visible navigation or manages navigation" ON public.navigation_items FOR SELECT TO authenticated USING ((is_active AND is_visible) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins create navigation" ON public.navigation_items FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins update navigation" ON public.navigation_items FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins delete navigation" ON public.navigation_items FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));

CREATE POLICY "Public reads published pages" ON public.cms_pages FOR SELECT TO anon USING (status = 'published');
CREATE POLICY "Signed-in reads published pages or manages pages" ON public.cms_pages FOR SELECT TO authenticated USING (status = 'published' OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins create pages" ON public.cms_pages FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins update pages" ON public.cms_pages FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins delete pages" ON public.cms_pages FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));

CREATE POLICY "Public reads public portal settings" ON public.portal_settings FOR SELECT TO anon USING (is_public);
CREATE POLICY "Signed-in reads public settings or manages settings" ON public.portal_settings FOR SELECT TO authenticated USING (is_public OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins create portal settings" ON public.portal_settings FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins update portal settings" ON public.portal_settings FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));
CREATE POLICY "Admins delete portal settings" ON public.portal_settings FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)) OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role)));

INSERT INTO public.portal_settings (key, value, is_public)
VALUES (
  'identity',
  '{"name":"Fakultas Hukum Universitas Muhammadiyah Kendari","short_name":"FH UM Kendari","description":"","logo_url":null,"contact_phone":null,"contact_email":null,"cta_label":null,"cta_url":null,"timezone":"Asia/Makassar","font":"Roboto","colors":{"maroon":"#8B0000","red":"#D62828"},"social_links":[]}'::jsonb,
  true
), (
  'homepage_sections',
  '{"order":["activity_slider","faculty_stats","quick_access","home_banner","student_services","dean_message","program_leaders","about_faculty","news","agenda","partnerships","videos"],"visible":{}}'::jsonb,
  true
);

INSERT INTO public.navigation_items (id, parent_id, label, target_type, target_url, page_slug, sort_order) VALUES
('10000000-0000-4000-8000-000000000001', NULL, 'Beranda', 'internal', '/', NULL, 0),
('10000000-0000-4000-8000-000000000002', NULL, 'Profil Fakultas', 'submenu', NULL, NULL, 1),
('10000000-0000-4000-8000-000000000003', NULL, 'Program Studi', 'submenu', NULL, NULL, 2),
('10000000-0000-4000-8000-000000000004', NULL, 'SDM', 'submenu', NULL, NULL, 3),
('10000000-0000-4000-8000-000000000005', NULL, 'Kemitraan', 'page', '/laman/kemitraan', 'kemitraan', 4),
('10000000-0000-4000-8000-000000000006', NULL, 'Berita & Agenda', 'submenu', NULL, NULL, 5),
('10000000-0000-4000-8000-000000000007', NULL, 'Layanan', 'submenu', NULL, NULL, 6),
('10000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000002', 'Sejarah', 'page', '/laman/sejarah', 'sejarah', 0),
('10000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000002', 'Visi dan Misi', 'page', '/laman/visi-dan-misi', 'visi-dan-misi', 1),
('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-000000000002', 'Struktur Organisasi', 'page', '/laman/struktur-organisasi', 'struktur-organisasi', 2),
('10000000-0000-4000-8000-00000000000b', '10000000-0000-4000-8000-000000000002', 'Sambutan Dekan', 'page', '/laman/sambutan-dekan', 'sambutan-dekan', 3),
('10000000-0000-4000-8000-00000000000c', '10000000-0000-4000-8000-000000000003', 'Profil Prodi S1', 'page', '/laman/profil-prodi-s1', 'profil-prodi-s1', 0),
('10000000-0000-4000-8000-00000000000d', '10000000-0000-4000-8000-000000000003', 'Profil Prodi S2', 'page', '/laman/profil-prodi-s2', 'profil-prodi-s2', 1),
('10000000-0000-4000-8000-00000000000e', '10000000-0000-4000-8000-000000000004', 'Daftar Dosen', 'module', '/dosen', 'daftar-dosen', 0),
('10000000-0000-4000-8000-00000000000f', '10000000-0000-4000-8000-000000000004', 'Daftar Tenaga Kependidikan', 'module', '/tendik', 'daftar-tenaga-kependidikan', 1),
('10000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000006', 'Arsip Berita', 'module', '/berita', 'arsip-berita', 0),
('10000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000006', 'Daftar Agenda', 'module', '/agenda', 'daftar-agenda', 1),
('10000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000007', 'Pengajuan Judul Skripsi', 'service', '/layanan/judul-skripsi', 'pengajuan-judul-skripsi', 0),
('10000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000007', 'Pengajuan Cek Plagiasi', 'service', '/layanan/cek-plagiasi', 'pengajuan-cek-plagiasi', 1),
('10000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000007', 'Validasi Jurnal', 'service', '/layanan/validasi-jurnal', 'validasi-jurnal', 2),
('10000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000007', 'Validasi Dokumen QR', 'module', '/validasi-dokumen', 'validasi-dokumen-qr', 3);
