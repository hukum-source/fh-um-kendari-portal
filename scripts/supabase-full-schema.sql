-- ============================================================================
-- FH UM Kendari Portal - Complete Supabase Schema & Bucket Bootstrap
-- Generated from drizzle/migrations/0000..0058 + storage buckets + study programs
-- Target project: murtyicaqdoxhyifeddx
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('content-media', 'content-media', false, 10485760, NULL),
  ('custom-service-files', 'custom-service-files', false, 20971520, NULL),
  ('guidance-files', 'guidance-files', false, 20971520, ARRAY['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword']),
  ('inventory-files', 'inventory-files', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('lecturer-evidence', 'lecturer-evidence', false, 20971520, NULL),
  ('lecturer-photos', 'lecturer-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('letter-templates', 'letter-templates', false, 20971520, NULL),
  ('portal-files', 'portal-files', false, 52428800, ARRAY['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/jpeg','image/png','image/webp','text/plain','text/csv','application/zip']),
  ('profile-photos', 'profile-photos', true, 3145728, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('service-files', 'service-files', false, 20971520, NULL),
  ('student-letter-results', 'student-letter-results', false, 20971520, NULL)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = COALESCE(EXCLUDED.allowed_mime_types, storage.buckets.allowed_mime_types);


-- >>> MIGRATION: 0000_fh_umk_portal_foundation.sql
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

-- >>> MIGRATION: 0001_fh_umk_secure_login_helpers.sql
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = (select auth.uid()) AND role = _role
  );
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.create_profile_for_new_user() FROM PUBLIC, anon, authenticated;
CREATE POLICY "Service role manages login throttles" ON public.login_attempts FOR ALL TO service_role USING (true) WITH CHECK (true);

-- >>> MIGRATION: 0002_fh_umk_limit_profile_edits.sql
REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (display_name, username, study_program_id, photo_url, bio) ON TABLE public.profiles TO authenticated;
GRANT UPDATE ON TABLE public.profiles TO service_role;

-- >>> MIGRATION: 0003_add_news_and_agendas.sql
CREATE TABLE public.news_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  summary text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  cover_image_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.news_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.news_posts TO authenticated;
GRANT ALL ON public.news_posts TO service_role;
ALTER TABLE public.news_posts ENABLE ROW LEVEL SECURITY;
CREATE INDEX news_posts_publication_idx ON public.news_posts (status, published_at DESC);
CREATE POLICY "Public can read published news" ON public.news_posts FOR SELECT TO anon
USING (status = 'published' AND published_at IS NOT NULL AND published_at <= now());
CREATE POLICY "Authenticated users can read permitted news" ON public.news_posts FOR SELECT TO authenticated
USING ((status = 'published' AND published_at IS NOT NULL AND published_at <= now()) OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Content admins can create news" ON public.news_posts FOR INSERT TO authenticated
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Content admins can update news" ON public.news_posts FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Content admins can delete news" ON public.news_posts FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));

CREATE TABLE public.agendas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
GRANT SELECT ON public.agendas TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agendas TO authenticated;
GRANT ALL ON public.agendas TO service_role;
ALTER TABLE public.agendas ENABLE ROW LEVEL SECURITY;
CREATE INDEX agendas_publication_idx ON public.agendas (status, published_at DESC);
CREATE INDEX agendas_start_idx ON public.agendas (starts_at);
CREATE POLICY "Public can read published agendas" ON public.agendas FOR SELECT TO anon
USING (status = 'published' AND published_at IS NOT NULL AND published_at <= now());
CREATE POLICY "Authenticated users can read permitted agendas" ON public.agendas FOR SELECT TO authenticated
USING ((status = 'published' AND published_at IS NOT NULL AND published_at <= now()) OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Content admins can create agendas" ON public.agendas FOR INSERT TO authenticated
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Content admins can update agendas" ON public.agendas FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')))
WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Content admins can delete agendas" ON public.agendas FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));

-- >>> MIGRATION: 0004_add_home_content_items.sql
CREATE TABLE public.home_content_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 section text NOT NULL CHECK (section IN ('hero','statistics','quick_access','dean_welcome','program_leaders','about','partnerships','video')),
 title text NOT NULL,
 subtitle text NOT NULL DEFAULT '',
 body text NOT NULL DEFAULT '',
 value text NOT NULL DEFAULT '',
 media_url text,
 link_url text,
 link_label text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 published_at timestamptz,
 created_by uuid,
 updated_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.home_content_items TO anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.home_content_items TO authenticated;
GRANT ALL ON public.home_content_items TO service_role;
ALTER TABLE public.home_content_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY home_public_read ON public.home_content_items FOR SELECT TO anon USING (status='published' AND published_at<=now());
CREATE POLICY home_admin_read ON public.home_content_items FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR (status='published' AND published_at<=now()));
CREATE POLICY home_admin_insert ON public.home_content_items FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY home_admin_update ON public.home_content_items FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY home_admin_delete ON public.home_content_items FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE INDEX home_content_order_idx ON public.home_content_items(section,status,sort_order);

-- >>> MIGRATION: 0005_add_scheduled_banners.sql
CREATE TABLE public.banners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title text NOT NULL,
 image_url text NOT NULL,
 link_url text,
 placement text NOT NULL CHECK (placement IN ('horizontal','popup')),
 priority integer NOT NULL DEFAULT 0,
 frequency text NOT NULL DEFAULT 'always' CHECK (frequency IN ('always','once_per_session')),
 starts_at timestamptz,
 ends_at timestamptz,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 published_at timestamptz,
 created_by uuid,
 updated_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at>starts_at)
);
GRANT SELECT ON public.banners TO anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.banners TO authenticated;
GRANT ALL ON public.banners TO service_role;
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;
CREATE POLICY banner_public_read ON public.banners FOR SELECT TO anon USING (status='published' AND published_at<=now() AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>now()));
CREATE POLICY banner_admin_read ON public.banners FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR (status='published' AND published_at<=now() AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>now())));
CREATE POLICY banner_admin_insert ON public.banners FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY banner_admin_update ON public.banners FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY banner_admin_delete ON public.banners FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE INDEX banner_order_idx ON public.banners(placement,status,priority DESC);

-- >>> MIGRATION: 0006_create_lecturer_profiles.sql
create table public.lecturer_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(user_id) on delete cascade,
  study_program_id uuid references public.study_programs(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  full_name text not null,
  academic_rank text not null default '',
  expertise text not null default '',
  nidn text,
  biography text not null default '',
  photo_url text,
  scopus_url text,
  google_scholar_url text,
  sinta_url text,
  orcid_url text,
  is_active boolean not null default true,
  status text not null default 'draft' check (status in ('draft','submitted','published','needs_revision')),
  review_note text not null default '',
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.lecturer_profiles to anon;
grant select, insert, update, delete on public.lecturer_profiles to authenticated;
grant all on public.lecturer_profiles to service_role;
alter table public.lecturer_profiles enable row level security;
create index lecturer_profiles_status_idx on public.lecturer_profiles (status, is_active, full_name);

-- >>> MIGRATION: 0007_create_lecturer_academic_entries.sql
create table public.lecturer_academic_entries (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.lecturer_profiles(id) on delete cascade,
  category text not null check (category in ('research','community_service','books','journals','awards','certifications','intellectual_property','external_education')),
  title text not null,
  year integer check (year > 0),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  public_url text,
  evidence_path text,
  status text not null default 'draft' check (status in ('draft','submitted','published','needs_revision')),
  review_note text not null default '',
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.lecturer_academic_entries to anon;
grant select, insert, update, delete on public.lecturer_academic_entries to authenticated;
grant all on public.lecturer_academic_entries to service_role;
alter table public.lecturer_academic_entries enable row level security;
create index lecturer_entries_review_idx on public.lecturer_academic_entries (lecturer_id, category, status, year desc);
create index lecturer_entries_submitted_idx on public.lecturer_academic_entries (status, submitted_at);
create index lecturer_entries_reviewer_idx on public.lecturer_academic_entries (reviewed_by);
create index lecturer_profiles_program_idx on public.lecturer_profiles (study_program_id);
create index lecturer_profiles_reviewer_idx on public.lecturer_profiles (reviewed_by);

-- >>> MIGRATION: 0008_secure_lecturer_profiles.sql
create or replace function public.can_review_lecturers()
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_role((select auth.uid()), 'admin') or public.has_role((select auth.uid()), 'super_admin') $$;
revoke execute on function public.can_review_lecturers() from public, anon;
grant execute on function public.can_review_lecturers() to authenticated, service_role;

create policy "Public reads published lecturer profiles"
on public.lecturer_profiles for select to anon
using (status = 'published' and is_active);

create policy "Owners reviewers and public readers read lecturer profiles"
on public.lecturer_profiles for select to authenticated
using ((status = 'published' and is_active) or (select auth.uid()) = user_id or (select public.can_review_lecturers()));

create policy "Lecturers create own draft and admins create profiles"
on public.lecturer_profiles for insert to authenticated
with check (
  (select public.can_review_lecturers())
  or ((select auth.uid()) = user_id and (select public.has_role((select auth.uid()), 'lecturer')) and status = 'draft' and reviewed_by is null and published_at is null)
);

create policy "Lecturers edit own unpublished profiles and admins edit all"
on public.lecturer_profiles for update to authenticated
using ((select auth.uid()) = user_id or (select public.can_review_lecturers()))
with check (
  (select public.can_review_lecturers())
  or ((select auth.uid()) = user_id and status in ('draft','submitted') and reviewed_by is null and published_at is null)
);

create policy "Admins delete lecturer profiles"
on public.lecturer_profiles for delete to authenticated
using ((select public.can_review_lecturers()));

-- >>> MIGRATION: 0009_secure_lecturer_entry_reads.sql
create policy "Public reads published academic entries"
on public.lecturer_academic_entries for select to anon
using (status = 'published' and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.status = 'published' and p.is_active));

create policy "Owners reviewers and public readers read academic entries"
on public.lecturer_academic_entries for select to authenticated
using (
  (status = 'published' and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.status = 'published' and p.is_active))
  or exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid()))
  or (select public.can_review_lecturers())
);

-- >>> MIGRATION: 0010_secure_lecturer_entry_writes.sql
create policy "Lecturers create own drafts and admins create entries"
on public.lecturer_academic_entries for insert to authenticated
with check (
  (select public.can_review_lecturers())
  or (status = 'draft' and reviewed_by is null and published_at is null and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())))
);

create policy "Lecturers edit own unpublished entries and admins edit all"
on public.lecturer_academic_entries for update to authenticated
using (exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())) or (select public.can_review_lecturers()))
with check (
  (select public.can_review_lecturers())
  or (status in ('draft','submitted') and reviewed_by is null and published_at is null and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())))
);

create policy "Lecturers delete own entries and admins delete all"
on public.lecturer_academic_entries for delete to authenticated
using (exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())) or (select public.can_review_lecturers()));

-- >>> MIGRATION: 0011_secure_lecturer_evidence_files.sql
create policy "Evidence owners and reviewers read files"
on storage.objects for select to authenticated
using (bucket_id = 'lecturer-evidence' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

create policy "Lecturers upload own evidence"
on storage.objects for insert to authenticated
with check (bucket_id = 'lecturer-evidence' and (storage.foldername(name))[1] = ((select auth.uid()))::text and (select public.has_role((select auth.uid()), 'lecturer')));

create policy "Evidence owners and reviewers delete files"
on storage.objects for delete to authenticated
using (bucket_id = 'lecturer-evidence' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

-- >>> MIGRATION: 0012_allow_direct_lecturer_submissions.sql
alter policy "Lecturers create own draft and admins create profiles"
on public.lecturer_profiles
with check (
  (select public.can_review_lecturers())
  or ((select auth.uid()) = user_id and (select public.has_role((select auth.uid()), 'lecturer')) and status in ('draft','submitted') and reviewed_by is null and published_at is null)
);

alter policy "Lecturers create own drafts and admins create entries"
on public.lecturer_academic_entries
with check (
  (select public.can_review_lecturers())
  or (status in ('draft','submitted') and reviewed_by is null and published_at is null and exists (select 1 from public.lecturer_profiles p where p.id = lecturer_id and p.user_id = (select auth.uid())))
);

-- >>> MIGRATION: 0013_secure_lecturer_photo_uploads.sql
create policy "Photo owners and reviewers read uploads"
on storage.objects for select to authenticated
using (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

create policy "Lecturers and reviewers upload profile photos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'lecturer-photos'
  and ((select public.can_review_lecturers()) or ((storage.foldername(name))[1] = ((select auth.uid()))::text and (select public.has_role((select auth.uid()), 'lecturer'))))
);

create policy "Photo owners and reviewers update uploads"
on storage.objects for update to authenticated
using (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())))
with check (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

create policy "Photo owners and reviewers delete uploads"
on storage.objects for delete to authenticated
using (bucket_id = 'lecturer-photos' and ((storage.foldername(name))[1] = ((select auth.uid()))::text or (select public.can_review_lecturers())));

-- >>> MIGRATION: 0014_create_opinion_posts.sql
CREATE TABLE public.opinion_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  summary text NOT NULL DEFAULT '' CHECK (char_length(summary) <=      800),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 50000),
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 160),
  author_role text NOT NULL DEFAULT '' CHECK (char_length(author_role) <= 200),
  cover_image_url text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.opinion_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opinion_posts TO authenticated;
GRANT ALL ON public.opinion_posts TO service_role;

ALTER TABLE public.opinion_posts ENABLE ROW LEVEL SECURITY;

CREATE INDEX opinion_posts_publication_idx ON public.opinion_posts (status, published_at DESC);

CREATE POLICY "Public can read published opinions" ON public.opinion_posts
  FOR SELECT TO anon
  USING (status = 'published' AND published_at IS NOT NULL AND published_at <= now());

CREATE POLICY "Content admins can read opinions" ON public.opinion_posts
  FOR SELECT TO authenticated
  USING (
    (status = 'published' AND published_at IS NOT NULL AND published_at <= now())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))
  );

CREATE POLICY "Content admins can create opinions" ON public.opinion_posts
  FOR INSERT TO authenticated
  WITH CHECK (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))
  );

CREATE POLICY "Content admins can update opinions" ON public.opinion_posts
  FOR UPDATE TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))
  )
  WITH CHECK (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))
  );

CREATE POLICY "Content admins can delete opinions" ON public.opinion_posts
  FOR DELETE TO authenticated
  USING (
    (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR (select public.has_role((select auth.uid()), 'super_admin'::public.app_role))
  );

INSERT INTO public.opinion_posts (title, slug, summary, body, author_name, author_role, status, published_at)
VALUES (
  '[CONTOH] Peran Literasi Hukum dalam Kehidupan Bermasyarakat',
  'contoh-peran-literasi-hukum-dalam-kehidupan-bermasyarakat',
  '[CONTOH] Artikel ini hanya untuk memperlihatkan tampilan Opini & Artikel dan bukan tulisan resmi dosen.',
  '[CONTOH] Literasi hukum membantu masyarakat memahami hak, kewajiban, serta mekanisme penyelesaian masalah secara tepat.\n\nKonten ini merupakan data contoh untuk kebutuhan tampilan dan dapat diganti oleh Admin melalui dashboard.',
  '[CONTOH] Penulis Dosen',
  'Dosen Fakultas Hukum',
  'published',
  now()
);

-- >>> MIGRATION: 0015_content_media_policies.sql
CREATE POLICY "Content admins read content media" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));
CREATE POLICY "Content admins upload content media" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));
CREATE POLICY "Content admins update content media" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));
CREATE POLICY "Content admins delete content media" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));

-- >>> MIGRATION: 0016_news_author_tags.sql
ALTER TABLE public.news_posts
  ADD COLUMN IF NOT EXISTS author_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cover_caption text NOT NULL DEFAULT '';

-- >>> MIGRATION: 0017_student_service_requests.sql
CREATE TABLE public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  service text NOT NULL CHECK (service IN ('judul_skripsi','cek_plagiasi','validasi_jurnal')),
  student_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 500),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  file_path text,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','in_review','revision','approved','rejected')),
  admin_note text NOT NULL DEFAULT '',
  result_value text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_requests_student_idx ON public.service_requests (student_id, created_at DESC);
CREATE INDEX service_requests_service_status_idx ON public.service_requests (service, status, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_requests TO authenticated;
GRANT ALL ON public.service_requests TO service_role;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners and admins read requests" ON public.service_requests FOR SELECT TO authenticated
USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Students submit own requests" ON public.service_requests FOR INSERT TO authenticated
WITH CHECK (student_id = (select auth.uid()) AND status = 'submitted' AND admin_note = '' AND reviewed_by IS NULL AND (select public.has_role((select auth.uid()),'student')));
CREATE POLICY "Students revise or admins review" ON public.service_requests FOR UPDATE TO authenticated
USING ((student_id = (select auth.uid()) AND status = 'revision') OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))
WITH CHECK ((student_id = (select auth.uid()) AND status = 'submitted') OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins delete requests" ON public.service_requests FOR DELETE TO authenticated
USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));

CREATE TABLE public.service_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  actor_id uuid,
  status text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_request_events_request_idx ON public.service_request_events (request_id, created_at);
GRANT SELECT, INSERT ON public.service_request_events TO authenticated;
GRANT ALL ON public.service_request_events TO service_role;
ALTER TABLE public.service_request_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners and admins read events" ON public.service_request_events FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id = request_id AND (r.student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))));
CREATE POLICY "Owners and admins add events" ON public.service_request_events FOR INSERT TO authenticated
WITH CHECK (actor_id = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.service_requests r WHERE r.id = request_id AND (r.student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))));

CREATE OR REPLACE FUNCTION public.touch_service_request() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER service_requests_touch BEFORE UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION public.touch_service_request();

CREATE POLICY "Students upload own service files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'service-files' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Owners and admins read service files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'service-files' AND ((storage.foldername(name))[1] = (select auth.uid())::text OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))));
CREATE POLICY "Owners delete own service files" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'service-files' AND (storage.foldername(name))[1] = (select auth.uid())::text);

-- >>> MIGRATION: 0018_letters_traffic_audit.sql
CREATE TABLE public.letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT lower(replace(gen_random_uuid()::text,'-','')),
  letter_number text NOT NULL CHECK (char_length(letter_number) BETWEEN 1 AND 120),
  letter_type text NOT NULL CHECK (char_length(letter_type) BETWEEN 1 AND 120),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 300),
  recipient_name text NOT NULL DEFAULT '',
  recipient_identifier text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  signer_name text NOT NULL DEFAULT '',
  signer_title text NOT NULL DEFAULT '',
  issued_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','revoked')),
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letters TO authenticated;
GRANT ALL ON public.letters TO service_role;
ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read letters" ON public.letters FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins create letters" ON public.letters FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins update letters" ON public.letters FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Admins delete letters" ON public.letters FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE TRIGGER letters_touch BEFORE UPDATE ON public.letters FOR EACH ROW EXECUTE FUNCTION public.touch_service_request();

CREATE OR REPLACE FUNCTION public.verify_letter(_code text)
RETURNS TABLE (letter_number text, letter_type text, subject text, recipient_name text, signer_name text, signer_title text, issued_at timestamptz, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT letter_number, letter_type, subject, recipient_name, signer_name, signer_title, issued_at, status
  FROM public.letters WHERE code = _code AND status IN ('issued','revoked') LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.verify_letter(text) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_letter(text) TO anon, authenticated, service_role;

CREATE TABLE public.page_views (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  path text NOT NULL,
  visitor_hash text NOT NULL,
  country text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX page_views_created_idx ON public.page_views (created_at DESC);
CREATE INDEX page_views_visitor_idx ON public.page_views (visitor_hash, created_at DESC);
GRANT SELECT ON public.page_views TO authenticated;
GRANT ALL ON public.page_views TO service_role;
ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read page views" ON public.page_views FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));

CREATE OR REPLACE FUNCTION public.traffic_summary()
RETURNS TABLE (online bigint, today bigint, total bigint, today_views bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    (SELECT count(DISTINCT visitor_hash) FROM public.page_views WHERE created_at > now() - interval '5 minutes'),
    (SELECT count(DISTINCT visitor_hash) FROM public.page_views WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Makassar') AT TIME ZONE 'Asia/Makassar'),
    (SELECT count(DISTINCT visitor_hash) FROM public.page_views),
    (SELECT count(*) FROM public.page_views WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Makassar') AT TIME ZONE 'Asia/Makassar')
$$;
REVOKE EXECUTE ON FUNCTION public.traffic_summary() FROM public;
GRANT EXECUTE ON FUNCTION public.traffic_summary() TO anon, authenticated, service_role;

CREATE TABLE public.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON public.audit_logs (created_at DESC);
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Super admins read audit logs" ON public.audit_logs FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'super_admin')));

CREATE OR REPLACE FUNCTION public.write_audit_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rec jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  label text;
BEGIN
  label := coalesce(rec->>'title', rec->>'label', rec->>'subject', rec->>'key', rec->>'role', '');
  INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, summary)
  VALUES (auth.uid(), lower(TG_OP), TG_TABLE_NAME, coalesce(rec->>'id', rec->>'key', rec->>'user_id', ''),
          left(label || CASE WHEN TG_OP <> 'DELETE' AND rec ? 'status' THEN ' [' || (rec->>'status') || ']' ELSE '' END, 300));
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.write_audit_log() FROM public, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['news_posts','cms_pages','agendas','banners','home_content_items','navigation_items','portal_settings','user_roles','letters','service_requests','lecturer_profiles','lecturer_academic_entries'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit_log()', t || '_audit', t);
  END LOOP;
END $$;

-- >>> MIGRATION: 0019_profile_photo_storage.sql
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('profile-photos', 'profile-photos', true, 3145728, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Public can view profile photos"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'profile-photos');

CREATE POLICY "Users upload their own profile photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users update their own profile photos"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
)
WITH CHECK (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

CREATE POLICY "Users delete their own profile photos"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'profile-photos'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
);

-- >>> MIGRATION: 0020_add_tendik_role.sql
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'tendik';

-- >>> MIGRATION: 0021_announcements_notifications.sql
-- Internal announcement broadcasting and per-user notification inbox.
CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 180),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 12000),
  audience_roles text[] NOT NULL DEFAULT ARRAY['student','lecturer','tendik','admin','super_admin']::text[],
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  published_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX announcements_status_published_idx ON public.announcements (status, published_at DESC);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  announcement_id uuid REFERENCES public.announcements(id) ON DELETE SET NULL,
  notification_type text NOT NULL DEFAULT 'announcement',
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 180),
  body text NOT NULL DEFAULT '',
  href text NOT NULL DEFAULT '/dashboard',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipient_id, announcement_id)
);
CREATE INDEX notifications_recipient_unread_idx ON public.notifications (recipient_id, read_at, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.announcements, public.notifications TO service_role;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read announcements" ON public.announcements FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create announcements" ON public.announcements FOR INSERT TO authenticated
WITH CHECK (
  created_by = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);
CREATE POLICY "Staff update announcements" ON public.announcements FOR UPDATE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
)
WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff delete announcements" ON public.announcements FOR DELETE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);

CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT TO authenticated
USING (recipient_id = (select auth.uid()));
CREATE POLICY "Users mark own notifications read" ON public.notifications FOR UPDATE TO authenticated
USING (recipient_id = (select auth.uid()))
WITH CHECK (recipient_id = (select auth.uid()));
-- No client INSERT/DELETE policy: notifications are created only by the trusted trigger.

CREATE OR REPLACE FUNCTION public.deliver_announcement_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    INSERT INTO public.notifications (recipient_id, announcement_id, notification_type, title, body, href)
    SELECT DISTINCT ur.user_id, NEW.id, 'announcement', NEW.title, left(NEW.body, 500), '/dashboard'
    FROM public.user_roles ur
    WHERE ur.role::text = ANY(NEW.audience_roles)
    ON CONFLICT (recipient_id, announcement_id) DO NOTHING;
    NEW.published_at := COALESCE(NEW.published_at, now());
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.deliver_announcement_notifications() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER announcements_deliver_notifications
BEFORE INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.deliver_announcement_notifications();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

-- >>> MIGRATION: 0022_internal_correspondence.sql
-- Internal correspondence workspace for Admin, Tendik, and Super Admin.
ALTER TABLE public.letters
  ADD COLUMN direction text NOT NULL DEFAULT 'outgoing' CHECK (direction IN ('incoming','outgoing')),
  ADD COLUMN document_url text NOT NULL DEFAULT '',
  ADD COLUMN disposition_note text NOT NULL DEFAULT '',
  ADD COLUMN received_at timestamptz;

ALTER TABLE public.letters
  ADD CONSTRAINT letters_document_url_https_check CHECK (document_url = '' OR document_url ~ '^https://');

ALTER TABLE public.letters DROP CONSTRAINT IF EXISTS letters_status_check;
ALTER TABLE public.letters
  ADD CONSTRAINT letters_status_check CHECK (
    status IN ('draft','received','processed','dispositioned','approved','rejected','completed','issued','revoked')
  );

DROP POLICY IF EXISTS "Admins read letters" ON public.letters;
DROP POLICY IF EXISTS "Admins create letters" ON public.letters;
DROP POLICY IF EXISTS "Admins update letters" ON public.letters;
DROP POLICY IF EXISTS "Admins delete letters" ON public.letters;

CREATE POLICY "Staff read internal letters" ON public.letters FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create internal letters" ON public.letters FOR INSERT TO authenticated
WITH CHECK (
  created_by = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);
CREATE POLICY "Staff update internal letters" ON public.letters FOR UPDATE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
)
WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff delete internal letters" ON public.letters FOR DELETE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);

CREATE TABLE public.letter_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  letter_id uuid NOT NULL REFERENCES public.letters(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','updated','status')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX letter_events_letter_idx ON public.letter_events (letter_id, created_at DESC);
GRANT SELECT, INSERT ON public.letter_events TO authenticated;
GRANT ALL ON public.letter_events TO service_role;
ALTER TABLE public.letter_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read letter events" ON public.letter_events FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create letter events" ON public.letter_events FOR INSERT TO authenticated
WITH CHECK (
  actor_id = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);

CREATE OR REPLACE FUNCTION public.notify_internal_letter_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  event_title text;
  event_body text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    event_title := CASE WHEN NEW.direction = 'incoming' THEN 'Surat masuk baru' ELSE 'Surat keluar baru' END;
    event_body := NEW.letter_number || ' — ' || NEW.subject;
  ELSE
    event_title := 'Pembaruan surat: ' || NEW.letter_number;
    event_body := NEW.subject || ' — status: ' || NEW.status;
    IF NEW.disposition_note <> OLD.disposition_note AND NEW.disposition_note <> '' THEN
      event_body := event_body || ' — disposisi: ' || left(NEW.disposition_note, 250);
    END IF;
  END IF;

  INSERT INTO public.notifications (recipient_id, notification_type, title, body, href)
  SELECT DISTINCT ur.user_id, 'letter', event_title, left(event_body, 500), '/dashboard'
  FROM public.user_roles ur
  WHERE ur.role::text = ANY(ARRAY['admin','super_admin','tendik']::text[]);

  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_internal_letter_activity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER letters_notify_staff_insert
AFTER INSERT ON public.letters
FOR EACH ROW EXECUTE FUNCTION public.notify_internal_letter_activity();
CREATE TRIGGER letters_notify_staff_update
AFTER UPDATE OF status, disposition_note ON public.letters
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.disposition_note IS DISTINCT FROM NEW.disposition_note)
EXECUTE FUNCTION public.notify_internal_letter_activity();

-- >>> MIGRATION: 0023_partner_management.sql
-- Partner and institutional cooperation management.
CREATE TABLE public.partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 200),
  category text NOT NULL DEFAULT 'institution' CHECK (category IN ('institution','government','industry','community','education','other')),
  cooperation_type text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  logo_url text NOT NULL DEFAULT '' CHECK (logo_url = '' OR logo_url ~ '^https://'),
  website_url text NOT NULL DEFAULT '' CHECK (website_url = '' OR website_url ~ '^https://'),
  contact_person text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  agreement_number text NOT NULL DEFAULT '',
  start_date date,
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','expired')),
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
  CHECK (contact_email = '' OR contact_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$')
);
CREATE INDEX partners_status_name_idx ON public.partners (status, name);
CREATE INDEX partners_end_date_idx ON public.partners (end_date) WHERE end_date IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.partners TO authenticated;
GRANT ALL ON public.partners TO service_role;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read partners" ON public.partners FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create partners" ON public.partners FOR INSERT TO authenticated
WITH CHECK (
  created_by = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);
CREATE POLICY "Staff update partners" ON public.partners FOR UPDATE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
)
WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff delete partners" ON public.partners FOR DELETE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);

-- >>> MIGRATION: 0024_service_archive_and_file_storage.sql
ALTER TABLE public.service_requests ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX service_requests_archive_idx ON public.service_requests (archived_at, created_at DESC);
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types) VALUES ('portal-files','portal-files',false,52428800,ARRAY['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','image/jpeg','image/png','image/webp','text/plain','text/csv','application/zip']) ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
CREATE POLICY "Users read own portal files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id='portal-files' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY "Users upload own portal files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='portal-files' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY "Users update own portal files" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='portal-files' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text) WITH CHECK (bucket_id='portal-files' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY "Users delete own portal files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id='portal-files' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);

-- >>> MIGRATION: 0025_service_requests_archive.sql
ALTER TABLE public.service_requests ADD COLUMN IF NOT EXISTS archived_at timestamptz, ADD COLUMN IF NOT EXISTS archived_by uuid;

-- >>> MIGRATION: 0026_profiles_updated_at_grant.sql
GRANT UPDATE (updated_at) ON public.profiles TO authenticated;

-- >>> MIGRATION: 0027_letter_templates.sql
CREATE TABLE public.letter_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  file_path text NOT NULL,
  fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.letter_templates TO authenticated;
GRANT ALL ON public.letter_templates TO service_role;
ALTER TABLE public.letter_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage letter templates select" ON public.letter_templates FOR SELECT TO authenticated USING (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));
CREATE POLICY "Staff manage letter templates insert" ON public.letter_templates FOR INSERT TO authenticated WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));
CREATE POLICY "Staff manage letter templates update" ON public.letter_templates FOR UPDATE TO authenticated USING (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));
CREATE POLICY "Staff manage letter templates delete" ON public.letter_templates FOR DELETE TO authenticated USING (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik')));

ALTER TABLE public.letters ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS template_data jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS letters_template_idx ON public.letters (template_id);

CREATE POLICY "Staff read letter template files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'letter-templates' AND (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))));
CREATE POLICY "Staff upload letter template files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'letter-templates' AND (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))));
CREATE POLICY "Staff delete letter template files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'letter-templates' AND (
  (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = (select auth.uid()) AND ur.role::text = 'tendik'))));

-- >>> MIGRATION: 0028_partners_sk_document.sql
ALTER TABLE public.partners ADD COLUMN IF NOT EXISTS sk_document_url text NOT NULL DEFAULT '';

-- >>> MIGRATION: 0029_lecturer_owner_requires_role.sql
DROP POLICY IF EXISTS "Owners reviewers and public readers read academic entries" ON public.lecturer_academic_entries;
CREATE POLICY "Owners reviewers and public readers read academic entries" ON public.lecturer_academic_entries FOR SELECT TO authenticated
USING (((status = 'published') AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.status = 'published' AND p.is_active))
  OR ((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())))
  OR (SELECT public.can_review_lecturers()));

DROP POLICY IF EXISTS "Lecturers delete own entries and admins delete all" ON public.lecturer_academic_entries;
CREATE POLICY "Lecturers delete own entries and admins delete all" ON public.lecturer_academic_entries FOR DELETE TO authenticated
USING (((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())))
  OR (SELECT public.can_review_lecturers()));

DROP POLICY IF EXISTS "Lecturers edit own unpublished entries and admins edit all" ON public.lecturer_academic_entries;
CREATE POLICY "Lecturers edit own unpublished entries and admins edit all" ON public.lecturer_academic_entries FOR UPDATE TO authenticated
USING (((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid())))
  OR (SELECT public.can_review_lecturers()))
WITH CHECK ((SELECT public.can_review_lecturers()) OR ((SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND status = ANY (ARRAY['draft','submitted']) AND reviewed_by IS NULL AND published_at IS NULL AND EXISTS (SELECT 1 FROM public.lecturer_profiles p WHERE p.id = lecturer_academic_entries.lecturer_id AND p.user_id = (SELECT auth.uid()))));

DROP POLICY IF EXISTS "Owners reviewers and public readers read lecturer profiles" ON public.lecturer_profiles;
CREATE POLICY "Owners reviewers and public readers read lecturer profiles" ON public.lecturer_profiles FOR SELECT TO authenticated
USING (((status = 'published') AND is_active)
  OR (((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer')))
  OR (SELECT public.can_review_lecturers()));

DROP POLICY IF EXISTS "Lecturers edit own unpublished profiles and admins edit all" ON public.lecturer_profiles;
CREATE POLICY "Lecturers edit own unpublished profiles and admins edit all" ON public.lecturer_profiles FOR UPDATE TO authenticated
USING ((((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))) OR (SELECT public.can_review_lecturers()))
WITH CHECK ((SELECT public.can_review_lecturers()) OR (((SELECT auth.uid()) = user_id) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer')) AND status = ANY (ARRAY['draft','submitted']) AND reviewed_by IS NULL AND published_at IS NULL));

DROP POLICY IF EXISTS "Evidence owners and reviewers read files" ON storage.objects;
CREATE POLICY "Evidence owners and reviewers read files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'lecturer-evidence' AND ((((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))) OR (SELECT public.can_review_lecturers())));

DROP POLICY IF EXISTS "Photo owners and reviewers read uploads" ON storage.objects;
CREATE POLICY "Photo owners and reviewers read uploads" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'lecturer-photos' AND ((((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) AND (SELECT public.has_role((SELECT auth.uid()), 'lecturer'))) OR (SELECT public.can_review_lecturers())));

-- >>> MIGRATION: 0030_letters_issue_admin_only.sql
CREATE OR REPLACE FUNCTION public.enforce_letter_issuer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IN ('issued','revoked')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status OR NEW.recipient_name IS DISTINCT FROM OLD.recipient_name OR NEW.recipient_identifier IS DISTINCT FROM OLD.recipient_identifier OR NEW.signer_name IS DISTINCT FROM OLD.signer_name)
     AND NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin')) THEN
    RAISE EXCEPTION 'Only administrators can issue or revoke letters';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.enforce_letter_issuer() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS enforce_letter_issuer ON public.letters;
CREATE TRIGGER enforce_letter_issuer BEFORE INSERT OR UPDATE ON public.letters FOR EACH ROW EXECUTE FUNCTION public.enforce_letter_issuer();

-- >>> MIGRATION: 0031_service_catalog_form_builder.sql
CREATE TABLE IF NOT EXISTS public.service_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'file-text',
  fields jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fields) = 'array'),
  is_published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.service_catalog ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.service_catalog TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.service_catalog TO authenticated;
CREATE POLICY "Public can read published services" ON public.service_catalog FOR SELECT TO anon, authenticated USING (is_published OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE POLICY "Admins manage service catalog" ON public.service_catalog FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')) WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
ALTER TABLE public.service_requests DROP CONSTRAINT IF EXISTS service_requests_service_check;

-- >>> MIGRATION: 0032_service_catalog_submissions.sql
CREATE TABLE IF NOT EXISTS public.service_catalog_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  service_id uuid NOT NULL REFERENCES public.service_catalog(id) ON DELETE RESTRICT,
  service_slug text NOT NULL,
  service_title text NOT NULL,
  student_id uuid NOT NULL REFERENCES auth.users(id),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
  fields_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(fields_snapshot) = 'array'),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','in_review','approved','rejected')),
  admin_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS service_catalog_submissions_student_idx ON public.service_catalog_submissions(student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS service_catalog_submissions_service_idx ON public.service_catalog_submissions(service_id, created_at DESC);
ALTER TABLE public.service_catalog_submissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.service_catalog_submissions TO authenticated;
CREATE POLICY "Students read own custom submissions" ON public.service_catalog_submissions FOR SELECT TO authenticated
USING (student_id = (select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY "Students submit own custom submissions" ON public.service_catalog_submissions FOR INSERT TO authenticated
WITH CHECK (student_id = (select auth.uid()) AND status = 'submitted' AND admin_note = '' AND (select public.has_role((select auth.uid()),'student')));
CREATE POLICY "Admins update custom submissions" ON public.service_catalog_submissions FOR UPDATE TO authenticated
USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')))
WITH CHECK ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin')));

-- >>> MIGRATION: 0033_tendik_public_profiles.sql
CREATE TABLE public.tendik_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
 slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 200),
 position text NOT NULL DEFAULT '',
 unit text NOT NULL DEFAULT '',
 education text NOT NULL DEFAULT '',
 bio text NOT NULL DEFAULT '',
 photo_url text,
 is_published boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.tendik_profiles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tendik_profiles TO authenticated;
GRANT ALL ON public.tendik_profiles TO service_role;
ALTER TABLE public.tendik_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Published tendik profiles" ON public.tendik_profiles FOR SELECT TO anon USING (is_published);
CREATE POLICY "Authenticated tendik reads" ON public.tendik_profiles FOR SELECT TO authenticated USING (is_published OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Staff create tendik" ON public.tendik_profiles FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Staff edit tendik" ON public.tendik_profiles FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Staff delete tendik" ON public.tendik_profiles FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
INSERT INTO public.tendik_profiles(user_id, slug, full_name, bio, photo_url, is_published)
SELECT p.user_id, 'tendik-' || p.user_id::text, CASE WHEN p.display_name = '' THEN 'Nama belum diisi' ELSE p.display_name END, p.bio, p.photo_url, true FROM public.profiles p WHERE EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.user_id AND r.role='tendik');

-- >>> MIGRATION: 0034_tendik_profile_lookup_index.sql
CREATE INDEX IF NOT EXISTS tendik_profiles_user_id_idx ON public.tendik_profiles(user_id);

-- >>> MIGRATION: 0035_tendik_career_records.sql
ALTER TABLE public.tendik_profiles ADD COLUMN career_records jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(career_records) = 'array');

-- >>> MIGRATION: 0036_admin_delete_custom_service_submissions.sql
GRANT DELETE ON public.service_catalog_submissions TO authenticated;
CREATE POLICY "Admins delete custom submissions" ON public.service_catalog_submissions FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));

-- >>> MIGRATION: 0037_private_custom_service_documents.sql
CREATE POLICY "Custom documents upload own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='custom-service-files' AND (storage.foldername(name))[1]=(select auth.uid())::text AND (select public.has_role((select auth.uid()),'student')));
CREATE POLICY "Custom documents read own or staff" ON storage.objects FOR SELECT TO authenticated USING (bucket_id='custom-service-files' AND ((storage.foldername(name))[1]=(select auth.uid())::text OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))));
CREATE POLICY "Custom documents remove unused own" ON storage.objects FOR DELETE TO authenticated USING (bucket_id='custom-service-files' AND (storage.foldername(name))[1]=(select auth.uid())::text AND NOT EXISTS (select 1 from public.service_catalog_submissions s where s.student_id=(select auth.uid()) AND EXISTS (select 1 from jsonb_each_text(s.answers) a where a.value LIKE '%' || storage.objects.name || '%')));

-- >>> MIGRATION: 0038_automatic_student_letters.sql
CREATE TABLE public.student_letters (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 letter_number text NOT NULL UNIQUE,
 template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL,
 template_name text NOT NULL,
 answers jsonb NOT NULL DEFAULT '{}'::jsonb,
 file_path text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.student_letters TO authenticated;
GRANT ALL ON public.student_letters TO service_role;
ALTER TABLE public.student_letters ENABLE ROW LEVEL SECURITY;
CREATE INDEX student_letters_owner_created_idx ON public.student_letters(user_id, created_at DESC);
CREATE INDEX student_letters_template_idx ON public.student_letters(template_id);
CREATE POLICY "Owners and admins read automatic student letters" ON public.student_letters FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')));
CREATE POLICY "Owners and admins read automatic letter files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'student-letter-results' AND EXISTS (SELECT 1 FROM public.student_letters l WHERE l.file_path = name AND (l.user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin')))));

-- >>> MIGRATION: 0039_service_template_results.sql
ALTER TABLE public.service_requests ADD COLUMN result_file_path text, ADD COLUMN result_template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL;
ALTER TABLE public.service_catalog_submissions ADD COLUMN result_file_path text, ADD COLUMN result_template_id uuid REFERENCES public.letter_templates(id) ON DELETE SET NULL;
ALTER TABLE public.student_letters ADD COLUMN status text NOT NULL DEFAULT 'approved' CHECK (status IN ('submitted','in_review','approved','rejected')), ADD COLUMN admin_note text NOT NULL DEFAULT '';
CREATE INDEX service_requests_result_template_idx ON public.service_requests(result_template_id);
CREATE INDEX custom_submissions_result_template_idx ON public.service_catalog_submissions(result_template_id);
DROP POLICY "Owners and admins read automatic letter files" ON storage.objects;
CREATE POLICY "Owners and admins read service result files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'student-letter-results' AND (
 EXISTS (SELECT 1 FROM public.student_letters l WHERE l.file_path=name AND (l.user_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))))
 OR EXISTS (SELECT 1 FROM public.service_requests r WHERE r.result_file_path=name AND (r.student_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))))
 OR EXISTS (SELECT 1 FROM public.service_catalog_submissions s WHERE s.result_file_path=name AND (s.student_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))))
));
CREATE OR REPLACE FUNCTION public.protect_service_result_fields() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF current_user IN ('anon','authenticated') AND NOT ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'super_admin'))) THEN
  IF TG_OP='INSERT' THEN
   IF NEW.result_file_path IS NOT NULL OR NEW.result_template_id IS NOT NULL THEN RAISE EXCEPTION 'Students cannot issue service results'; END IF;
  ELSIF NEW.result_file_path IS DISTINCT FROM OLD.result_file_path OR NEW.result_template_id IS DISTINCT FROM OLD.result_template_id THEN RAISE EXCEPTION 'Students cannot alter service results'; END IF;
 END IF; RETURN NEW; END $$;
CREATE TRIGGER protect_builtin_service_result BEFORE INSERT OR UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION public.protect_service_result_fields();
CREATE TRIGGER protect_custom_service_result BEFORE INSERT OR UPDATE ON public.service_catalog_submissions FOR EACH ROW EXECUTE FUNCTION public.protect_service_result_fields();

-- >>> MIGRATION: 0040_fix_broadcast_delivery_order.sql
CREATE OR REPLACE FUNCTION public.prepare_announcement_timestamps()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'published' THEN
    NEW.published_at := COALESCE(NEW.published_at, now());
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prepare_announcement_timestamps() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.deliver_announcement_notifications()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    INSERT INTO public.notifications (recipient_id, announcement_id, notification_type, title, body, href)
    SELECT DISTINCT ur.user_id, NEW.id, 'announcement', NEW.title, left(NEW.body, 500), '/dashboard'
    FROM public.user_roles ur
    WHERE ur.role::text = ANY(NEW.audience_roles)
    ON CONFLICT (recipient_id, announcement_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.deliver_announcement_notifications() FROM PUBLIC, anon, authenticated;
DROP TRIGGER announcements_deliver_notifications ON public.announcements;
CREATE TRIGGER announcements_prepare_timestamps BEFORE INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.prepare_announcement_timestamps();
CREATE TRIGGER announcements_deliver_notifications AFTER INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.deliver_announcement_notifications();

-- >>> MIGRATION: 0041_fix_public_active_service_catalog.sql
ALTER POLICY "Public can read published services" ON public.service_catalog TO anon USING (is_published = true);
CREATE POLICY "Authenticated can read active service forms" ON public.service_catalog FOR SELECT TO authenticated USING (is_published = true);

-- >>> MIGRATION: 0042_auto_publish_tendik_role_profiles.sql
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

-- >>> MIGRATION: 0043_enforce_existing_letter_self_issuance_rule.sql
CREATE OR REPLACE FUNCTION public.enforce_letter_issuer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public AS $function$
DECLARE actor public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IN ('issued','revoked') AND (TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status OR NEW.recipient_name IS DISTINCT FROM OLD.recipient_name OR NEW.recipient_identifier IS DISTINCT FROM OLD.recipient_identifier OR NEW.signer_name IS DISTINCT FROM OLD.signer_name) THEN
    IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin')) THEN RAISE EXCEPTION 'Only administrators can issue or revoke letters'; END IF;
    SELECT * INTO actor FROM public.profiles WHERE user_id=auth.uid();
    IF (coalesce(btrim(actor.display_name),'')<>'' AND lower(btrim(NEW.recipient_name))=lower(btrim(actor.display_name))) OR (coalesce(btrim(NEW.recipient_identifier),'')<>'' AND lower(btrim(NEW.recipient_identifier)) IN (lower(btrim(actor.nim)),lower(btrim(actor.nidn)))) THEN
      RAISE EXCEPTION 'Anda tidak dapat menerbitkan surat untuk diri sendiri.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 0044_block_self_review.sql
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

-- >>> MIGRATION: 0045_sync_linked_profile_photos.sql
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

-- >>> MIGRATION: 0046_inventory_secure_foundation.sql
CREATE TABLE public.inventory_units (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text NOT NULL UNIQUE,name text NOT NULL,unit_type text NOT NULL CHECK(unit_type IN ('university','faculty','unit')),is_active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.inventory_units TO authenticated; GRANT ALL ON public.inventory_units TO service_role; ALTER TABLE public.inventory_units ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.inventory_rooms (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),unit_id uuid NOT NULL REFERENCES public.inventory_units(id),building text NOT NULL,floor text NOT NULL DEFAULT '',room_name text NOT NULL,is_active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.inventory_rooms TO authenticated; GRANT ALL ON public.inventory_rooms TO service_role; ALTER TABLE public.inventory_rooms ENABLE ROW LEVEL SECURITY; CREATE INDEX inventory_rooms_unit_idx ON public.inventory_rooms(unit_id);
CREATE TABLE public.inventory_permissions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,role text NOT NULL CHECK(role IN ('inventory_admin','unit_officer','reader')),unit_id uuid REFERENCES public.inventory_units(id),is_active boolean NOT NULL DEFAULT true,granted_by uuid,note text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),CHECK(role<>'unit_officer' OR unit_id IS NOT NULL));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.inventory_permissions TO authenticated; GRANT ALL ON public.inventory_permissions TO service_role; ALTER TABLE public.inventory_permissions ENABLE ROW LEVEL SECURITY; CREATE INDEX inventory_permissions_user_idx ON public.inventory_permissions(user_id,unit_id); CREATE UNIQUE INDEX inventory_permissions_unique_idx ON public.inventory_permissions(user_id,role,coalesce(unit_id,'00000000-0000-0000-0000-000000000000'::uuid));
CREATE TABLE public.inventory_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),inventory_code text NOT NULL UNIQUE,public_token text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text,'-',''),name text NOT NULL,category text NOT NULL,brand text NOT NULL DEFAULT '',model text NOT NULL DEFAULT '',specifications text NOT NULL DEFAULT '',serial_number text NOT NULL DEFAULT '',purchase_year integer NOT NULL CHECK(purchase_year BETWEEN 1950 AND 2100),purchase_date date,acquisition_cost numeric(15,2) CHECK(acquisition_cost>=0),funding_source text NOT NULL DEFAULT '',condition text NOT NULL CHECK(condition IN ('new','good','minor_damage','major_damage','lost')),operational_status text NOT NULL DEFAULT 'active' CHECK(operational_status IN ('active','in_repair','archived','disposed')),ownership_type text NOT NULL CHECK(ownership_type IN ('personal','faculty_unit','university')),owner_unit_id uuid NOT NULL REFERENCES public.inventory_units(id),room_id uuid REFERENCES public.inventory_rooms(id),building_name text NOT NULL DEFAULT '',floor_name text NOT NULL DEFAULT '',room_name text NOT NULL DEFAULT '',responsible_name text NOT NULL,recorded_at date NOT NULL DEFAULT CURRENT_DATE,recorded_by uuid,recorded_by_name text NOT NULL DEFAULT '',public_notes text NOT NULL DEFAULT '',internal_notes text NOT NULL DEFAULT '',is_archived boolean NOT NULL DEFAULT false,archived_at timestamptz,archived_by uuid,archive_reason text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),updated_by uuid);
GRANT SELECT,INSERT,UPDATE ON public.inventory_items TO authenticated; GRANT ALL ON public.inventory_items TO service_role; ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY; CREATE INDEX inventory_items_unit_idx ON public.inventory_items(owner_unit_id,created_at DESC); CREATE INDEX inventory_items_room_idx ON public.inventory_items(room_id);
CREATE TABLE public.inventory_item_photos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),item_id uuid NOT NULL REFERENCES public.inventory_items(id),side text NOT NULL CHECK(side IN ('front','back','left','right','top','bottom')),storage_key text NOT NULL,caption text NOT NULL DEFAULT '',documented_at date NOT NULL DEFAULT CURRENT_DATE,mime_type text NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),file_size integer NOT NULL CHECK(file_size>0 AND file_size<=10485760),uploaded_by uuid,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(item_id,side));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.inventory_item_photos TO authenticated; GRANT ALL ON public.inventory_item_photos TO service_role; ALTER TABLE public.inventory_item_photos ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.inventory_item_histories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),item_id uuid NOT NULL REFERENCES public.inventory_items(id),entry_kind text NOT NULL DEFAULT 'condition_location_change' CHECK(entry_kind IN ('initial','condition_location_change','archive_change','correction')),corrects_history_id uuid REFERENCES public.inventory_item_histories(id),condition_before text,condition_after text,operational_before text,operational_after text,location_before text NOT NULL DEFAULT '',location_after text NOT NULL DEFAULT '',unit_before_name text NOT NULL DEFAULT '',unit_after_name text NOT NULL DEFAULT '',reason text NOT NULL CHECK(length(trim(reason))>=3),changed_by uuid NOT NULL,changed_by_name text NOT NULL DEFAULT '',changed_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT ON public.inventory_item_histories TO authenticated; GRANT ALL ON public.inventory_item_histories TO service_role; ALTER TABLE public.inventory_item_histories ENABLE ROW LEVEL SECURITY; CREATE INDEX inventory_history_item_idx ON public.inventory_item_histories(item_id,changed_at DESC); CREATE INDEX inventory_history_correction_idx ON public.inventory_item_histories(corrects_history_id);
CREATE FUNCTION public.inventory_is_admin(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT _user_id=(select auth.uid()) AND ((select public.has_role((select auth.uid()),'super_admin')) OR EXISTS(SELECT 1 FROM public.inventory_permissions WHERE user_id=_user_id AND is_active AND role='inventory_admin')) $$;
CREATE FUNCTION public.inventory_has_access(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT _user_id=(select auth.uid()) AND ((select public.has_role((select auth.uid()),'super_admin')) OR EXISTS(SELECT 1 FROM public.inventory_permissions WHERE user_id=_user_id AND is_active)) $$;
CREATE FUNCTION public.inventory_can_write_unit(_user_id uuid,_unit_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT _user_id=(select auth.uid()) AND (public.inventory_is_admin(_user_id) OR EXISTS(SELECT 1 FROM public.inventory_permissions WHERE user_id=_user_id AND is_active AND role='unit_officer' AND unit_id=_unit_id)) $$;
CREATE FUNCTION public.inventory_can_read_unit(_unit_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.inventory_is_admin((select auth.uid())) OR EXISTS(SELECT 1 FROM public.inventory_permissions WHERE user_id=(select auth.uid()) AND is_active AND (role='reader' OR (role='unit_officer' AND unit_id=_unit_id))) $$;
REVOKE ALL ON FUNCTION public.inventory_is_admin(uuid),public.inventory_has_access(uuid),public.inventory_can_write_unit(uuid,uuid),public.inventory_can_read_unit(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.inventory_is_admin(uuid),public.inventory_has_access(uuid),public.inventory_can_write_unit(uuid,uuid),public.inventory_can_read_unit(uuid) TO authenticated,service_role;
CREATE POLICY inventory_units_read ON public.inventory_units FOR SELECT TO authenticated USING ((select public.inventory_has_access((select auth.uid())))); CREATE POLICY inventory_units_insert ON public.inventory_units FOR INSERT TO authenticated WITH CHECK ((select public.inventory_is_admin((select auth.uid())))); CREATE POLICY inventory_units_update ON public.inventory_units FOR UPDATE TO authenticated USING ((select public.inventory_is_admin((select auth.uid())))) WITH CHECK ((select public.inventory_is_admin((select auth.uid())))); CREATE POLICY inventory_units_delete ON public.inventory_units FOR DELETE TO authenticated USING ((select public.inventory_is_admin((select auth.uid()))));
CREATE POLICY inventory_rooms_read ON public.inventory_rooms FOR SELECT TO authenticated USING (public.inventory_can_read_unit(unit_id)); CREATE POLICY inventory_rooms_insert ON public.inventory_rooms FOR INSERT TO authenticated WITH CHECK ((select public.inventory_is_admin((select auth.uid())))); CREATE POLICY inventory_rooms_update ON public.inventory_rooms FOR UPDATE TO authenticated USING ((select public.inventory_is_admin((select auth.uid())))) WITH CHECK ((select public.inventory_is_admin((select auth.uid())))); CREATE POLICY inventory_rooms_delete ON public.inventory_rooms FOR DELETE TO authenticated USING ((select public.inventory_is_admin((select auth.uid()))));
CREATE POLICY inventory_permissions_read ON public.inventory_permissions FOR SELECT TO authenticated USING (user_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY inventory_permissions_insert ON public.inventory_permissions FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY inventory_permissions_update ON public.inventory_permissions FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY inventory_permissions_delete ON public.inventory_permissions FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY inventory_items_read ON public.inventory_items FOR SELECT TO authenticated USING (public.inventory_can_read_unit(owner_unit_id)); CREATE POLICY inventory_items_insert ON public.inventory_items FOR INSERT TO authenticated WITH CHECK (public.inventory_can_write_unit((select auth.uid()),owner_unit_id) AND recorded_by=(select auth.uid())); CREATE POLICY inventory_items_update ON public.inventory_items FOR UPDATE TO authenticated USING (public.inventory_can_write_unit((select auth.uid()),owner_unit_id)) WITH CHECK (public.inventory_can_write_unit((select auth.uid()),owner_unit_id));
CREATE POLICY inventory_photos_read ON public.inventory_item_photos FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.inventory_items WHERE id=item_id)); CREATE POLICY inventory_photos_insert ON public.inventory_item_photos FOR INSERT TO authenticated WITH CHECK (EXISTS(SELECT 1 FROM public.inventory_items WHERE id=item_id AND public.inventory_can_write_unit((select auth.uid()),owner_unit_id))); CREATE POLICY inventory_photos_update ON public.inventory_item_photos FOR UPDATE TO authenticated USING (EXISTS(SELECT 1 FROM public.inventory_items WHERE id=item_id AND public.inventory_can_write_unit((select auth.uid()),owner_unit_id))) WITH CHECK (EXISTS(SELECT 1 FROM public.inventory_items WHERE id=item_id AND public.inventory_can_write_unit((select auth.uid()),owner_unit_id))); CREATE POLICY inventory_photos_delete ON public.inventory_item_photos FOR DELETE TO authenticated USING (EXISTS(SELECT 1 FROM public.inventory_items WHERE id=item_id AND public.inventory_can_write_unit((select auth.uid()),owner_unit_id)));
CREATE POLICY inventory_history_read ON public.inventory_item_histories FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.inventory_items WHERE id=item_id)); CREATE POLICY inventory_history_correction ON public.inventory_item_histories FOR INSERT TO authenticated WITH CHECK (entry_kind='correction' AND changed_by=(select auth.uid()) AND (select public.inventory_is_admin((select auth.uid()))));
CREATE FUNCTION public.inventory_lock_fields() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF NEW.inventory_code IS DISTINCT FROM OLD.inventory_code OR NEW.public_token IS DISTINCT FROM OLD.public_token OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by THEN RAISE EXCEPTION 'Identitas inventaris tidak dapat diubah'; END IF; IF NEW.room_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_rooms WHERE id=NEW.room_id AND unit_id=NEW.owner_unit_id) THEN RAISE EXCEPTION 'Ruangan tidak berada pada unit pemilik'; END IF; NEW.updated_at=now(); RETURN NEW; END $$; CREATE TRIGGER inventory_lock_fields BEFORE UPDATE ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.inventory_lock_fields();
CREATE FUNCTION public.inventory_history_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN RAISE EXCEPTION 'Riwayat tidak dapat diubah atau dihapus'; END $$; CREATE TRIGGER inventory_history_immutable BEFORE UPDATE OR DELETE ON public.inventory_item_histories FOR EACH ROW EXECUTE FUNCTION public.inventory_history_immutable();
CREATE FUNCTION public.inventory_capture_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE actor uuid:=coalesce(auth.uid(),NEW.updated_by,NEW.recorded_by); actor_name text; old_unit text:=''; new_unit text; reason_value text:=nullif(current_setting('app.inventory_reason',true),''); BEGIN IF actor IS NULL THEN RAISE EXCEPTION 'Identitas pencatat wajib tersedia'; END IF; IF TG_OP='UPDATE' AND NEW.condition IS NOT DISTINCT FROM OLD.condition AND NEW.operational_status IS NOT DISTINCT FROM OLD.operational_status AND NEW.owner_unit_id IS NOT DISTINCT FROM OLD.owner_unit_id AND NEW.room_id IS NOT DISTINCT FROM OLD.room_id AND NEW.building_name IS NOT DISTINCT FROM OLD.building_name AND NEW.floor_name IS NOT DISTINCT FROM OLD.floor_name AND NEW.room_name IS NOT DISTINCT FROM OLD.room_name AND NEW.is_archived IS NOT DISTINCT FROM OLD.is_archived THEN RETURN NEW; END IF; SELECT display_name INTO actor_name FROM public.profiles WHERE user_id=actor; SELECT name INTO new_unit FROM public.inventory_units WHERE id=NEW.owner_unit_id; IF TG_OP='UPDATE' THEN IF reason_value IS NULL OR length(trim(reason_value))<3 THEN RAISE EXCEPTION 'Mutasi harus menggunakan prosedur dengan alasan tercatat'; END IF; SELECT name INTO old_unit FROM public.inventory_units WHERE id=OLD.owner_unit_id; END IF; INSERT INTO public.inventory_item_histories(item_id,entry_kind,condition_before,condition_after,operational_before,operational_after,location_before,location_after,unit_before_name,unit_after_name,reason,changed_by,changed_by_name) VALUES(NEW.id,CASE WHEN TG_OP='INSERT' THEN 'initial' WHEN NEW.is_archived IS DISTINCT FROM OLD.is_archived THEN 'archive_change' ELSE 'condition_location_change' END,CASE WHEN TG_OP='UPDATE' THEN OLD.condition END,NEW.condition,CASE WHEN TG_OP='UPDATE' THEN OLD.operational_status END,NEW.operational_status,CASE WHEN TG_OP='UPDATE' THEN concat_ws(' · ',nullif(OLD.building_name,''),nullif(OLD.floor_name,''),nullif(OLD.room_name,'')) ELSE '' END,concat_ws(' · ',nullif(NEW.building_name,''),nullif(NEW.floor_name,''),nullif(NEW.room_name,'')),old_unit,new_unit,coalesce(reason_value,'Pendataan awal barang inventaris.'),actor,coalesce(actor_name,'')); RETURN NEW; END $$; CREATE TRIGGER inventory_capture_history AFTER INSERT OR UPDATE ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.inventory_capture_history(); CREATE TRIGGER inventory_audit AFTER INSERT OR UPDATE ON public.inventory_items FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE FUNCTION public.mutate_inventory_item(_item_id uuid,_changes jsonb,_reason text) RETURNS public.inventory_items LANGUAGE plpgsql SET search_path=public AS $$ DECLARE original public.inventory_items; result public.inventory_items; destination uuid; room uuid; BEGIN SELECT * INTO original FROM public.inventory_items WHERE id=_item_id FOR UPDATE; IF NOT FOUND OR NOT public.inventory_can_write_unit(auth.uid(),original.owner_unit_id) THEN RAISE EXCEPTION 'Akses ditolak'; END IF; IF length(trim(_reason))<3 THEN RAISE EXCEPTION 'Alasan wajib diisi'; END IF; destination:=coalesce((_changes->>'owner_unit_id')::uuid,original.owner_unit_id); IF NOT public.inventory_can_write_unit(auth.uid(),destination) THEN RAISE EXCEPTION 'Unit tujuan tidak diizinkan'; END IF; room:=CASE WHEN _changes ? 'room_id' THEN (_changes->>'room_id')::uuid ELSE original.room_id END; IF room IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.inventory_rooms WHERE id=room AND unit_id=destination) THEN RAISE EXCEPTION 'Ruangan tidak sesuai unit'; END IF; PERFORM set_config('app.inventory_reason',_reason,true); UPDATE public.inventory_items SET condition=coalesce(_changes->>'condition',condition),operational_status=coalesce(_changes->>'operational_status',operational_status),owner_unit_id=destination,room_id=room,building_name=coalesce(_changes->>'building_name',building_name),floor_name=coalesce(_changes->>'floor_name',floor_name),room_name=coalesce(_changes->>'room_name',room_name),is_archived=coalesce((_changes->>'is_archived')::boolean,is_archived),archived_at=CASE WHEN _changes ? 'archived_at' THEN (_changes->>'archived_at')::timestamptz ELSE archived_at END,archived_by=CASE WHEN _changes ? 'archived_by' THEN auth.uid() ELSE archived_by END,archive_reason=coalesce(_changes->>'archive_reason',archive_reason),updated_by=auth.uid() WHERE id=_item_id RETURNING * INTO result; RETURN result; END $$; REVOKE ALL ON FUNCTION public.mutate_inventory_item(uuid,jsonb,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.mutate_inventory_item(uuid,jsonb,text) TO authenticated;
CREATE FUNCTION public.verify_inventory_item(_token text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT jsonb_build_object('id',i.id,'public_token',i.public_token,'inventory_code',i.inventory_code,'name',i.name,'category',i.category,'brand',i.brand,'model',i.model,'serial_number',i.serial_number,'purchase_year',i.purchase_year,'condition',i.condition,'operational_status',i.operational_status,'ownership_type',i.ownership_type,'owner_unit_name',u.name,'owner_unit_code',u.code,'building_name',i.building_name,'floor_name',i.floor_name,'room_name',i.room_name,'responsible_name',i.responsible_name,'public_notes',i.public_notes,'is_archived',i.is_archived,'updated_at',i.updated_at,'photos',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'side',p.side,'caption',p.caption,'documented_at',p.documented_at)) FROM public.inventory_item_photos p WHERE p.item_id=i.id),'[]'::jsonb)) FROM public.inventory_items i JOIN public.inventory_units u ON u.id=i.owner_unit_id WHERE i.public_token=lower(trim(_token)) AND _token ~ '^[a-fA-F0-9]{32}$' LIMIT 1 $$; REVOKE ALL ON FUNCTION public.verify_inventory_item(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.verify_inventory_item(text) TO anon,authenticated,service_role;
CREATE FUNCTION public.get_public_inventory_photo(_photo_id uuid,_token text) RETURNS TABLE(storage_key text,mime_type text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT p.storage_key,p.mime_type FROM public.inventory_item_photos p JOIN public.inventory_items i ON i.id=p.item_id WHERE p.id=_photo_id AND i.public_token=lower(trim(_token)) AND _token ~ '^[a-fA-F0-9]{32}$' LIMIT 1 $$; REVOKE ALL ON FUNCTION public.get_public_inventory_photo(uuid,text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.get_public_inventory_photo(uuid,text) TO anon,authenticated,service_role;
CREATE POLICY inventory_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='inventory-files' AND EXISTS(SELECT 1 FROM public.inventory_items WHERE id::text=split_part(name,'/',1))); CREATE POLICY inventory_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='inventory-files' AND EXISTS(SELECT 1 FROM public.inventory_items WHERE id::text=split_part(name,'/',1) AND public.inventory_can_write_unit((select auth.uid()),owner_unit_id))); CREATE POLICY inventory_files_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='inventory-files' AND EXISTS(SELECT 1 FROM public.inventory_items WHERE id::text=split_part(name,'/',1) AND public.inventory_can_write_unit((select auth.uid()),owner_unit_id)));
REVOKE ALL ON FUNCTION public.inventory_capture_history(),public.inventory_lock_fields(),public.inventory_history_immutable() FROM PUBLIC,anon,authenticated;

-- >>> MIGRATION: 0047_guidance_private_foundation.sql
CREATE TABLE public.guidance_permissions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL,permission_type text NOT NULL DEFAULT 'dekan' CHECK(permission_type='dekan'),is_active boolean NOT NULL DEFAULT true,valid_from timestamptz NOT NULL DEFAULT now(),valid_until timestamptz,granted_by uuid,note text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT,UPDATE,DELETE ON public.guidance_permissions TO authenticated; GRANT ALL ON public.guidance_permissions TO service_role; ALTER TABLE public.guidance_permissions ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_permissions_user_idx ON public.guidance_permissions(user_id,valid_from);
CREATE TABLE public.guidance_settings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),document_types jsonb NOT NULL DEFAULT '["Proposal","Hasil Penelitian","Skripsi","Tesis","Jurnal","Legal Memorandum"]',stage1_report_prefix text NOT NULL DEFAULT 'LAP-B1/FH-UMK',stage2_report_prefix text NOT NULL DEFAULT 'LAP-B2/FH-UMK',certificate_prefix text NOT NULL DEFAULT 'SK-BIMB/FH-UMK',hide_nim_on_qr boolean NOT NULL DEFAULT true,max_file_mb integer NOT NULL DEFAULT 20 CHECK(max_file_mb BETWEEN 1 AND 20),require_admin_check boolean NOT NULL DEFAULT true,updated_by uuid,updated_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT,UPDATE ON public.guidance_settings TO authenticated; GRANT ALL ON public.guidance_settings TO service_role; ALTER TABLE public.guidance_settings ENABLE ROW LEVEL SECURITY; INSERT INTO public.guidance_settings(id) VALUES('00000000-0000-4000-8000-00000000eb01');
CREATE TABLE public.guidance_projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),student_id uuid NOT NULL,study_program_id uuid REFERENCES public.study_programs(id),title text NOT NULL,document_type text NOT NULL,academic_year text NOT NULL DEFAULT '',status text NOT NULL DEFAULT 'awaiting_assignment' CHECK(status IN ('awaiting_assignment','stage_1','stage_2','completed','certified','archived')),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT,UPDATE ON public.guidance_projects TO authenticated; GRANT ALL ON public.guidance_projects TO service_role; ALTER TABLE public.guidance_projects ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_projects_owner_idx ON public.guidance_projects(student_id,created_at DESC); CREATE INDEX guidance_projects_program_idx ON public.guidance_projects(study_program_id);
CREATE TABLE public.dean_decisions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),decision_number text NOT NULL DEFAULT '',decision_kind text NOT NULL CHECK(decision_kind IN ('assign_both','replace_p1','replace_p2','replace_both')),pembimbing_1_id uuid,pembimbing_2_id uuid,reason text NOT NULL CHECK(length(trim(reason))>=3),effective_at timestamptz NOT NULL DEFAULT now(),repeat_stage integer CHECK(repeat_stage IN (1,2)),decided_by uuid NOT NULL,executed_by uuid,executed_at timestamptz,approval_status text NOT NULL DEFAULT 'approved' CHECK(approval_status IN ('approved','executed','cancelled')),decision_file_path text,created_at timestamptz NOT NULL DEFAULT now(),CHECK(pembimbing_1_id IS NULL OR pembimbing_2_id IS NULL OR pembimbing_1_id<>pembimbing_2_id)); GRANT SELECT,INSERT ON public.dean_decisions TO authenticated; GRANT ALL ON public.dean_decisions TO service_role; ALTER TABLE public.dean_decisions ENABLE ROW LEVEL SECURITY; CREATE INDEX dean_decisions_project_idx ON public.dean_decisions(project_id,effective_at DESC);
CREATE TABLE public.supervisor_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),stage_number integer NOT NULL CHECK(stage_number IN (1,2)),lecturer_id uuid NOT NULL,decision_id uuid NOT NULL REFERENCES public.dean_decisions(id),effective_from timestamptz NOT NULL DEFAULT now(),effective_to timestamptz,is_active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT ON public.supervisor_assignments TO authenticated; GRANT ALL ON public.supervisor_assignments TO service_role; ALTER TABLE public.supervisor_assignments ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_assignment_owner_idx ON public.supervisor_assignments(lecturer_id,project_id); CREATE INDEX guidance_assignment_decision_idx ON public.supervisor_assignments(decision_id); CREATE UNIQUE INDEX guidance_assignment_active_idx ON public.supervisor_assignments(project_id,stage_number) WHERE is_active;
CREATE TABLE public.guidance_stages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),stage_number integer NOT NULL CHECK(stage_number IN (1,2)),cycle integer NOT NULL DEFAULT 1 CHECK(cycle>0),status text NOT NULL DEFAULT 'locked' CHECK(status IN ('locked','in_progress','validated')),started_at timestamptz,validated_at timestamptz,validated_by uuid,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(project_id,stage_number,cycle)); GRANT SELECT ON public.guidance_stages TO authenticated; GRANT ALL ON public.guidance_stages TO service_role; ALTER TABLE public.guidance_stages ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.guidance_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),stage_number integer NOT NULL CHECK(stage_number IN (1,2)),cycle integer NOT NULL DEFAULT 1,category text NOT NULL DEFAULT 'naskah',title text NOT NULL,created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT ON public.guidance_documents TO authenticated; GRANT ALL ON public.guidance_documents TO service_role; ALTER TABLE public.guidance_documents ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_documents_project_idx ON public.guidance_documents(project_id,stage_number,created_at DESC);
CREATE TABLE public.guidance_document_versions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),document_id uuid NOT NULL REFERENCES public.guidance_documents(id),version_number integer NOT NULL CHECK(version_number>0),file_path text NOT NULL,file_name text NOT NULL,file_size integer NOT NULL CHECK(file_size>0 AND file_size<=20971520),mime_type text NOT NULL,note text NOT NULL DEFAULT '',uploaded_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(document_id,version_number)); GRANT SELECT,INSERT ON public.guidance_document_versions TO authenticated; GRANT ALL ON public.guidance_document_versions TO service_role; ALTER TABLE public.guidance_document_versions ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.document_annotations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),version_id uuid NOT NULL REFERENCES public.guidance_document_versions(id),page_number integer NOT NULL CHECK(page_number>0),selected_text text NOT NULL,rects jsonb NOT NULL DEFAULT '[]',highlight_color text NOT NULL DEFAULT '#fde047',comment text NOT NULL,status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),author_id uuid NOT NULL,author_name text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT ON public.document_annotations TO authenticated; GRANT UPDATE(status) ON public.document_annotations TO authenticated; GRANT ALL ON public.document_annotations TO service_role; ALTER TABLE public.document_annotations ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_annotations_version_idx ON public.document_annotations(version_id,created_at);
CREATE TABLE public.annotation_replies(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),annotation_id uuid NOT NULL REFERENCES public.document_annotations(id),author_id uuid NOT NULL,author_name text NOT NULL DEFAULT '',body text NOT NULL,created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT ON public.annotation_replies TO authenticated; GRANT ALL ON public.annotation_replies TO service_role; ALTER TABLE public.annotation_replies ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_replies_annotation_idx ON public.annotation_replies(annotation_id,created_at);
CREATE TABLE public.guidance_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),stage_number integer NOT NULL CHECK(stage_number IN (1,2)),cycle integer NOT NULL DEFAULT 1,session_date timestamptz NOT NULL DEFAULT now(),topic text NOT NULL,notes text NOT NULL DEFAULT '',document_version_id uuid REFERENCES public.guidance_document_versions(id),recorded_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT ON public.guidance_sessions TO authenticated; GRANT ALL ON public.guidance_sessions TO service_role; ALTER TABLE public.guidance_sessions ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_sessions_project_idx ON public.guidance_sessions(project_id,stage_number,session_date DESC); CREATE INDEX guidance_sessions_version_idx ON public.guidance_sessions(document_version_id);
CREATE TABLE public.guidance_validations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),stage_number integer NOT NULL CHECK(stage_number IN (1,2)),cycle integer NOT NULL DEFAULT 1,lecturer_id uuid NOT NULL,assignment_id uuid REFERENCES public.supervisor_assignments(id),result text NOT NULL DEFAULT 'approved' CHECK(result='approved'),summary text NOT NULL DEFAULT '',validated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(project_id,stage_number,cycle)); GRANT SELECT ON public.guidance_validations TO authenticated; GRANT ALL ON public.guidance_validations TO service_role; ALTER TABLE public.guidance_validations ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_validations_assignment_idx ON public.guidance_validations(assignment_id);
CREATE TABLE public.guidance_chat_rooms(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),stage_number integer NOT NULL CHECK(stage_number IN (1,2)),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(project_id,stage_number)); GRANT SELECT ON public.guidance_chat_rooms TO authenticated; GRANT ALL ON public.guidance_chat_rooms TO service_role; ALTER TABLE public.guidance_chat_rooms ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.guidance_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),room_id uuid NOT NULL REFERENCES public.guidance_chat_rooms(id),sender_id uuid NOT NULL,sender_name text NOT NULL DEFAULT '',sender_role_label text NOT NULL DEFAULT '',assignment_id uuid REFERENCES public.supervisor_assignments(id),body text NOT NULL DEFAULT '',attachment_path text,attachment_name text,read_by jsonb NOT NULL DEFAULT '[]',created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT ON public.guidance_messages TO authenticated; GRANT UPDATE(read_by) ON public.guidance_messages TO authenticated; GRANT ALL ON public.guidance_messages TO service_role; ALTER TABLE public.guidance_messages ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_messages_room_idx ON public.guidance_messages(room_id,created_at); CREATE INDEX guidance_messages_assignment_idx ON public.guidance_messages(assignment_id);
CREATE TABLE public.guidance_attachments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),parent_type text NOT NULL CHECK(parent_type IN ('message','decision','document')),parent_id uuid NOT NULL,file_path text NOT NULL,file_name text NOT NULL,file_size integer NOT NULL CHECK(file_size>0 AND file_size<=20971520),mime_type text NOT NULL,uploaded_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT,INSERT ON public.guidance_attachments TO authenticated; GRANT ALL ON public.guidance_attachments TO service_role; ALTER TABLE public.guidance_attachments ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_attachments_owner_idx ON public.guidance_attachments(uploaded_by,created_at DESC);
CREATE TABLE public.guidance_reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL REFERENCES public.guidance_projects(id),report_type text NOT NULL CHECK(report_type IN ('stage_1','stage_2','completion_certificate')),stage_number integer CHECK(stage_number IN (1,2)),cycle integer,document_number text NOT NULL UNIQUE,verification_code text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text,'-',''),snapshot jsonb NOT NULL DEFAULT '{}',status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending_signatures','scanned','valid','revoked')),draft_file_path text,signed_file_path text,admin_note text NOT NULL DEFAULT '',issued_by uuid,verified_by uuid,issued_at timestamptz,verified_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()); GRANT SELECT ON public.guidance_reports TO authenticated; GRANT ALL ON public.guidance_reports TO service_role; ALTER TABLE public.guidance_reports ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_reports_project_idx ON public.guidance_reports(project_id,report_type,created_at DESC);
CREATE TABLE public.guidance_report_signatures(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid NOT NULL REFERENCES public.guidance_reports(id),party_role text NOT NULL CHECK(party_role IN ('pembimbing_1','pembimbing_2','dekan')),signer_user_id uuid NOT NULL,signer_name text NOT NULL DEFAULT '',confirmed boolean NOT NULL DEFAULT false,confirmed_at timestamptz,note text NOT NULL DEFAULT '',UNIQUE(report_id,party_role)); GRANT SELECT ON public.guidance_report_signatures TO authenticated; GRANT UPDATE(confirmed,confirmed_at,note) ON public.guidance_report_signatures TO authenticated; GRANT ALL ON public.guidance_report_signatures TO service_role; ALTER TABLE public.guidance_report_signatures ENABLE ROW LEVEL SECURITY; CREATE INDEX guidance_signatures_signer_idx ON public.guidance_report_signatures(signer_user_id);
CREATE FUNCTION public.guidance_enabled() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce((SELECT value->>'enabled'='true' FROM public.portal_settings WHERE key='ebimbingan_activation'),false) $$;
CREATE FUNCTION public.is_guidance_dean(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.guidance_permissions WHERE user_id=_user_id AND permission_type='dekan' AND is_active AND valid_from<=now() AND (valid_until IS NULL OR valid_until>=now())) $$;
CREATE FUNCTION public.is_active_guidance_supervisor(_user_id uuid,_project_id uuid,_stage integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.supervisor_assignments WHERE lecturer_id=_user_id AND project_id=_project_id AND stage_number=_stage AND is_active AND effective_from<=now() AND (effective_to IS NULL OR effective_to>now())) $$;
CREATE FUNCTION public.is_guidance_supervisor(_user_id uuid,_project_id uuid,_stage integer DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.supervisor_assignments WHERE lecturer_id=_user_id AND project_id=_project_id AND (_stage IS NULL OR stage_number=_stage) AND effective_from<=now()) $$;
CREATE FUNCTION public.is_guidance_participant(_user_id uuid,_project_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT _user_id=(select auth.uid()) AND ((select public.has_role((select auth.uid()),'super_admin')) OR public.is_guidance_dean(_user_id) OR EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=_project_id AND student_id=_user_id) OR public.is_guidance_supervisor(_user_id,_project_id,NULL)) $$;
CREATE FUNCTION public.guidance_stage_unlocked(_project_id uuid,_stage integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.guidance_enabled() AND coalesce((SELECT status IN ('in_progress','validated') FROM public.guidance_stages WHERE project_id=_project_id AND stage_number=_stage ORDER BY cycle DESC LIMIT 1),false) AND (_stage=1 OR coalesce((SELECT status='validated' FROM public.guidance_stages WHERE project_id=_project_id AND stage_number=1 ORDER BY cycle DESC LIMIT 1),false)) $$;
CREATE FUNCTION public.guidance_stage_reader(_project uuid,_stage integer,_created timestamptz) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT (select public.has_role((select auth.uid()),'super_admin')) OR public.is_guidance_dean((select auth.uid())) OR EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=_project AND student_id=(select auth.uid())) OR EXISTS(SELECT 1 FROM public.supervisor_assignments WHERE project_id=_project AND lecturer_id=(select auth.uid()) AND stage_number=_stage AND effective_from<=now() AND (is_active OR (_created<=effective_to))) $$;
CREATE FUNCTION public.guidance_stage_writer(_project uuid,_stage integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.guidance_stage_unlocked(_project,_stage) AND (public.is_active_guidance_supervisor((select auth.uid()),_project,_stage) OR EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=_project AND student_id=(select auth.uid()))) $$;
REVOKE ALL ON FUNCTION public.guidance_enabled(),public.is_guidance_dean(uuid),public.is_active_guidance_supervisor(uuid,uuid,integer),public.is_guidance_supervisor(uuid,uuid,integer),public.is_guidance_participant(uuid,uuid),public.guidance_stage_unlocked(uuid,integer),public.guidance_stage_reader(uuid,integer,timestamptz),public.guidance_stage_writer(uuid,integer) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.guidance_enabled(),public.is_guidance_dean(uuid),public.is_active_guidance_supervisor(uuid,uuid,integer),public.is_guidance_supervisor(uuid,uuid,integer),public.is_guidance_participant(uuid,uuid),public.guidance_stage_unlocked(uuid,integer),public.guidance_stage_reader(uuid,integer,timestamptz),public.guidance_stage_writer(uuid,integer) TO authenticated,service_role;
CREATE POLICY guidance_permissions_read ON public.guidance_permissions FOR SELECT TO authenticated USING(user_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'super_admin')) OR (select public.is_guidance_dean((select auth.uid())))); CREATE POLICY guidance_permissions_insert ON public.guidance_permissions FOR INSERT TO authenticated WITH CHECK((select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY guidance_permissions_update ON public.guidance_permissions FOR UPDATE TO authenticated USING((select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK((select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY guidance_permissions_delete ON public.guidance_permissions FOR DELETE TO authenticated USING((select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY guidance_settings_read ON public.guidance_settings FOR SELECT TO authenticated USING(true); CREATE POLICY guidance_settings_insert ON public.guidance_settings FOR INSERT TO authenticated WITH CHECK((select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY guidance_settings_update ON public.guidance_settings FOR UPDATE TO authenticated USING((select public.has_role((select auth.uid()),'super_admin'))) WITH CHECK((select public.has_role((select auth.uid()),'super_admin')));
CREATE POLICY guidance_projects_read ON public.guidance_projects FOR SELECT TO authenticated USING(public.is_guidance_participant((select auth.uid()),id)); CREATE POLICY guidance_projects_insert ON public.guidance_projects FOR INSERT TO authenticated WITH CHECK((select public.guidance_enabled()) AND student_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'student')) AND status='awaiting_assignment'); CREATE POLICY guidance_projects_update ON public.guidance_projects FOR UPDATE TO authenticated USING(student_id=(select auth.uid()) AND status='awaiting_assignment') WITH CHECK(student_id=(select auth.uid()) AND status='awaiting_assignment');
CREATE POLICY dean_decisions_read ON public.dean_decisions FOR SELECT TO authenticated USING(public.is_guidance_participant((select auth.uid()),project_id)); CREATE POLICY dean_decisions_insert ON public.dean_decisions FOR INSERT TO authenticated WITH CHECK((select public.guidance_enabled()) AND (select public.is_guidance_dean((select auth.uid()))) AND decided_by=(select auth.uid()) AND approval_status='approved' AND executed_by IS NULL);
CREATE POLICY guidance_assignments_read ON public.supervisor_assignments FOR SELECT TO authenticated USING(public.is_guidance_participant((select auth.uid()),project_id)); CREATE POLICY guidance_stages_read ON public.guidance_stages FOR SELECT TO authenticated USING(public.is_guidance_participant((select auth.uid()),project_id));
CREATE POLICY guidance_documents_read ON public.guidance_documents FOR SELECT TO authenticated USING(public.guidance_stage_reader(project_id,stage_number,created_at)); CREATE POLICY guidance_documents_insert ON public.guidance_documents FOR INSERT TO authenticated WITH CHECK(created_by=(select auth.uid()) AND public.guidance_stage_writer(project_id,stage_number) AND EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=project_id AND student_id=(select auth.uid())) AND cycle=(SELECT max(s.cycle) FROM public.guidance_stages s WHERE s.project_id=guidance_documents.project_id AND s.stage_number=guidance_documents.stage_number));
CREATE POLICY guidance_versions_read ON public.guidance_document_versions FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_documents d WHERE d.id=document_id AND public.guidance_stage_reader(d.project_id,d.stage_number,guidance_document_versions.created_at))); CREATE POLICY guidance_versions_insert ON public.guidance_document_versions FOR INSERT TO authenticated WITH CHECK(uploaded_by=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.guidance_documents d JOIN public.guidance_projects p ON p.id=d.project_id WHERE d.id=document_id AND p.student_id=(select auth.uid()) AND public.guidance_stage_writer(p.id,d.stage_number)));
CREATE POLICY guidance_annotations_read ON public.document_annotations FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_document_versions WHERE id=version_id)); CREATE POLICY guidance_annotations_insert ON public.document_annotations FOR INSERT TO authenticated WITH CHECK(author_id=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.guidance_document_versions v JOIN public.guidance_documents d ON d.id=v.document_id WHERE v.id=version_id AND public.guidance_stage_writer(d.project_id,d.stage_number) AND public.is_active_guidance_supervisor((select auth.uid()),d.project_id,d.stage_number))); CREATE POLICY guidance_annotations_update ON public.document_annotations FOR UPDATE TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_document_versions v JOIN public.guidance_documents d ON d.id=v.document_id WHERE v.id=version_id AND public.guidance_stage_writer(d.project_id,d.stage_number))) WITH CHECK(EXISTS(SELECT 1 FROM public.guidance_document_versions v JOIN public.guidance_documents d ON d.id=v.document_id WHERE v.id=version_id AND public.guidance_stage_writer(d.project_id,d.stage_number)));
CREATE POLICY guidance_replies_read ON public.annotation_replies FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.document_annotations WHERE id=annotation_id)); CREATE POLICY guidance_replies_insert ON public.annotation_replies FOR INSERT TO authenticated WITH CHECK(author_id=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.document_annotations a JOIN public.guidance_document_versions v ON v.id=a.version_id JOIN public.guidance_documents d ON d.id=v.document_id WHERE a.id=annotation_id AND public.guidance_stage_writer(d.project_id,d.stage_number)));
CREATE POLICY guidance_sessions_read ON public.guidance_sessions FOR SELECT TO authenticated USING(public.guidance_stage_reader(project_id,stage_number,created_at)); CREATE POLICY guidance_sessions_insert ON public.guidance_sessions FOR INSERT TO authenticated WITH CHECK(recorded_by=(select auth.uid()) AND public.guidance_stage_writer(project_id,stage_number) AND public.is_active_guidance_supervisor((select auth.uid()),project_id,stage_number)); CREATE POLICY guidance_validations_read ON public.guidance_validations FOR SELECT TO authenticated USING(public.guidance_stage_reader(project_id,stage_number,validated_at)); CREATE POLICY guidance_rooms_read ON public.guidance_chat_rooms FOR SELECT TO authenticated USING(public.is_guidance_participant((select auth.uid()),project_id));
CREATE POLICY guidance_messages_read ON public.guidance_messages FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_chat_rooms r WHERE r.id=room_id AND public.guidance_stage_reader(r.project_id,r.stage_number,guidance_messages.created_at))); CREATE POLICY guidance_messages_insert ON public.guidance_messages FOR INSERT TO authenticated WITH CHECK(sender_id=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.guidance_chat_rooms r WHERE r.id=room_id AND public.guidance_stage_writer(r.project_id,r.stage_number))); CREATE POLICY guidance_messages_update ON public.guidance_messages FOR UPDATE TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_chat_rooms r WHERE r.id=room_id AND public.guidance_stage_writer(r.project_id,r.stage_number))) WITH CHECK(EXISTS(SELECT 1 FROM public.guidance_chat_rooms r WHERE r.id=room_id AND public.guidance_stage_writer(r.project_id,r.stage_number)));
CREATE POLICY guidance_attachments_read ON public.guidance_attachments FOR SELECT TO authenticated USING(uploaded_by=(select auth.uid()) OR (select public.has_role((select auth.uid()),'super_admin'))); CREATE POLICY guidance_attachments_insert ON public.guidance_attachments FOR INSERT TO authenticated WITH CHECK(uploaded_by=(select auth.uid()) AND EXISTS(SELECT 1 FROM public.guidance_projects p WHERE p.id::text=split_part(file_path,'/',1) AND public.is_guidance_participant((select auth.uid()),p.id)));
CREATE POLICY guidance_reports_read ON public.guidance_reports FOR SELECT TO authenticated USING(public.is_guidance_participant((select auth.uid()),project_id)); CREATE POLICY guidance_signatures_read ON public.guidance_report_signatures FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_reports WHERE id=report_id)); CREATE POLICY guidance_signatures_confirm ON public.guidance_report_signatures FOR UPDATE TO authenticated USING(signer_user_id=(select auth.uid()) AND (select public.guidance_enabled())) WITH CHECK(signer_user_id=(select auth.uid()));
CREATE POLICY guidance_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='guidance-files' AND EXISTS(SELECT 1 FROM public.guidance_projects p WHERE p.id::text=split_part(name,'/',1) AND public.is_guidance_participant((select auth.uid()),p.id))); CREATE POLICY guidance_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='guidance-files' AND (select public.guidance_enabled()) AND EXISTS(SELECT 1 FROM public.guidance_projects p WHERE p.id::text=split_part(name,'/',1) AND ((select public.has_role((select auth.uid()),'super_admin')) OR (select public.is_guidance_dean((select auth.uid()))) OR (split_part(name,'/',2) IN ('stage-1','stage-2') AND public.guidance_stage_writer(p.id,CASE split_part(name,'/',2) WHEN 'stage-1' THEN 1 ELSE 2 END)))));
CREATE INDEX inventory_permissions_unit_idx ON public.inventory_permissions(unit_id);
INSERT INTO public.portal_settings(key,value,is_public) VALUES('ebimbingan_activation','{"enabled":false}'::jsonb,true) ON CONFLICT(key) DO UPDATE SET value='{"enabled":false}'::jsonb;

-- >>> MIGRATION: 0048_guidance_atomic_workflows.sql
CREATE TABLE public.guidance_number_sequences(kind text NOT NULL,year integer NOT NULL,next_number bigint NOT NULL DEFAULT 1,PRIMARY KEY(kind,year)); GRANT ALL ON public.guidance_number_sequences TO service_role; ALTER TABLE public.guidance_number_sequences ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.guidance_next_number(_kind text,_prefix text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE seq bigint; yr integer:=extract(year FROM now() AT TIME ZONE 'Asia/Makassar'); BEGIN INSERT INTO public.guidance_number_sequences(kind,year,next_number) VALUES(_kind,yr,2) ON CONFLICT(kind,year) DO UPDATE SET next_number=guidance_number_sequences.next_number+1 RETURNING next_number-1 INTO seq; RETURN _prefix||'/'||lpad(seq::text,4,'0')||'/'||yr::text; END $$; REVOKE ALL ON FUNCTION public.guidance_next_number(text,text) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.guidance_snapshot(_project uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT jsonb_build_object('title',p.title,'document_type',p.document_type,'student_name',s.display_name,'student_nim',s.nim,'study_program',coalesce(pr.degree||' '||pr.name,''),'pembimbing_1_id',(SELECT lecturer_id FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=1 AND is_active LIMIT 1),'pembimbing_2_id',(SELECT lecturer_id FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=2 AND is_active LIMIT 1),'pembimbing_1_name',(SELECT pf.display_name FROM public.supervisor_assignments a JOIN public.profiles pf ON pf.user_id=a.lecturer_id WHERE a.project_id=p.id AND a.stage_number=1 AND a.is_active LIMIT 1),'pembimbing_2_name',(SELECT pf.display_name FROM public.supervisor_assignments a JOIN public.profiles pf ON pf.user_id=a.lecturer_id WHERE a.project_id=p.id AND a.stage_number=2 AND a.is_active LIMIT 1),'period_start',p.created_at,'period_end',now()) FROM public.guidance_projects p JOIN public.profiles s ON s.user_id=p.student_id LEFT JOIN public.study_programs pr ON pr.id=p.study_program_id WHERE p.id=_project $$; REVOKE ALL ON FUNCTION public.guidance_snapshot(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.execute_guidance_decision(_decision_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE d public.dean_decisions; p public.guidance_projects; supervisor1 uuid; supervisor2 uuid; stage integer; next_cycle integer; BEGIN IF NOT public.guidance_enabled() OR NOT(public.is_guidance_dean(auth.uid()) OR public.has_role(auth.uid(),'super_admin')) THEN RAISE EXCEPTION 'Akses ditolak'; END IF; SELECT * INTO d FROM public.dean_decisions WHERE id=_decision_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Keputusan tidak ditemukan'; END IF; IF d.approval_status='executed' THEN RETURN false; END IF; IF d.approval_status<>'approved' OR d.effective_at>now() THEN RAISE EXCEPTION 'Keputusan belum dapat dilaksanakan'; END IF; SELECT * INTO p FROM public.guidance_projects WHERE id=d.project_id FOR UPDATE; IF p.student_id=auth.uid() OR p.status='archived' THEN RAISE EXCEPTION 'Tidak dapat melaksanakan keputusan untuk proyek sendiri atau arsip'; END IF; SELECT lecturer_id INTO supervisor1 FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=1 AND is_active; SELECT lecturer_id INTO supervisor2 FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=2 AND is_active; IF d.decision_kind<>'replace_p2' THEN supervisor1:=d.pembimbing_1_id; END IF; IF d.decision_kind<>'replace_p1' THEN supervisor2:=d.pembimbing_2_id; END IF; IF supervisor1 IS NULL OR supervisor2 IS NULL OR supervisor1=supervisor2 OR p.student_id IN(supervisor1,supervisor2) OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=supervisor1 AND role='lecturer') OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=supervisor2 AND role='lecturer') THEN RAISE EXCEPTION 'Pilih dua dosen berbeda dan bukan mahasiswa pemilik'; END IF; FOR stage IN 1..2 LOOP IF (stage=1 AND d.decision_kind<>'replace_p2') OR (stage=2 AND d.decision_kind<>'replace_p1') THEN UPDATE public.supervisor_assignments SET is_active=false,effective_to=d.effective_at WHERE project_id=p.id AND stage_number=stage AND is_active; INSERT INTO public.supervisor_assignments(project_id,stage_number,lecturer_id,decision_id,effective_from) VALUES(p.id,stage,CASE stage WHEN 1 THEN supervisor1 ELSE supervisor2 END,d.id,d.effective_at); END IF; INSERT INTO public.guidance_chat_rooms(project_id,stage_number) VALUES(p.id,stage) ON CONFLICT(project_id,stage_number) DO NOTHING; END LOOP; IF NOT EXISTS(SELECT 1 FROM public.guidance_stages WHERE project_id=p.id) THEN INSERT INTO public.guidance_stages(project_id,stage_number,status,started_at) VALUES(p.id,1,'in_progress',now()),(p.id,2,'locked',NULL); UPDATE public.guidance_projects SET status='stage_1',updated_at=now() WHERE id=p.id; ELSIF d.repeat_stage IS NOT NULL THEN IF d.repeat_stage=2 AND NOT public.guidance_stage_unlocked(p.id,2) THEN RAISE EXCEPTION 'Tahap pertama belum selesai'; END IF; SELECT coalesce(max(cycle),0)+1 INTO next_cycle FROM public.guidance_stages WHERE project_id=p.id AND stage_number=d.repeat_stage; INSERT INTO public.guidance_stages(project_id,stage_number,cycle,status,started_at) VALUES(p.id,d.repeat_stage,next_cycle,'in_progress',now()); IF d.repeat_stage=1 THEN SELECT coalesce(max(cycle),0)+1 INTO next_cycle FROM public.guidance_stages WHERE project_id=p.id AND stage_number=2; INSERT INTO public.guidance_stages(project_id,stage_number,cycle,status) VALUES(p.id,2,next_cycle,'locked'); END IF; UPDATE public.guidance_projects SET status=CASE d.repeat_stage WHEN 1 THEN 'stage_1' ELSE 'stage_2' END,updated_at=now() WHERE id=p.id; END IF; UPDATE public.dean_decisions SET approval_status='executed',executed_by=auth.uid(),executed_at=now() WHERE id=d.id; INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,summary) VALUES(auth.uid(),'update','dean_decisions',d.id::text,'Keputusan dilaksanakan'); INSERT INTO public.notifications(recipient_id,notification_type,title,body,href) SELECT user_id,'ebimbingan','Penetapan pembimbing diperbarui',p.title,'/dashboard?menu=ebimbingan&projectId='||p.id::text FROM (SELECT p.student_id AS user_id UNION SELECT supervisor1 UNION SELECT supervisor2) recipients; RETURN true; END $$;
CREATE FUNCTION public.validate_guidance_stage(_project_id uuid,_stage integer,_summary text) RETURNS public.guidance_reports LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p public.guidance_projects; s public.guidance_stages; assignment public.supervisor_assignments; report public.guidance_reports; snap jsonb; prefix text; BEGIN IF _stage NOT IN(1,2) OR length(trim(_summary))<3 OR NOT public.guidance_enabled() THEN RAISE EXCEPTION 'Validasi tidak diizinkan'; END IF; SELECT * INTO p FROM public.guidance_projects WHERE id=_project_id FOR UPDATE; IF NOT FOUND OR p.student_id=auth.uid() OR p.status='archived' OR NOT public.is_active_guidance_supervisor(auth.uid(),p.id,_stage) OR NOT public.guidance_stage_unlocked(p.id,_stage) THEN RAISE EXCEPTION 'Tahap terkunci atau bukan pembimbing aktif'; END IF; SELECT * INTO s FROM public.guidance_stages WHERE project_id=p.id AND stage_number=_stage ORDER BY cycle DESC LIMIT 1 FOR UPDATE; IF s.status<>'in_progress' THEN RAISE EXCEPTION 'Tahap sudah divalidasi atau belum aktif'; END IF; SELECT * INTO assignment FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=_stage AND lecturer_id=auth.uid() AND is_active; INSERT INTO public.guidance_validations(project_id,stage_number,cycle,lecturer_id,assignment_id,summary) VALUES(p.id,_stage,s.cycle,auth.uid(),assignment.id,_summary); UPDATE public.guidance_stages SET status='validated',validated_at=now(),validated_by=auth.uid() WHERE id=s.id; IF _stage=1 THEN UPDATE public.guidance_stages SET status='in_progress',started_at=now() WHERE id=(SELECT id FROM public.guidance_stages WHERE project_id=p.id AND stage_number=2 ORDER BY cycle DESC LIMIT 1); END IF; UPDATE public.guidance_projects SET status=CASE _stage WHEN 1 THEN 'stage_2' ELSE 'completed' END,updated_at=now() WHERE id=p.id; snap:=public.guidance_snapshot(p.id)||jsonb_build_object('supervisor_name',(SELECT display_name FROM public.profiles WHERE user_id=auth.uid()),'supervisor_nidn',(SELECT nidn FROM public.profiles WHERE user_id=auth.uid()),'validation_summary',_summary,'validated_at',now(),'sessions_count',(SELECT count(*) FROM public.guidance_sessions WHERE project_id=p.id AND stage_number=_stage AND cycle=s.cycle),'sessions',coalesce((SELECT jsonb_agg(to_jsonb(gs) ORDER BY session_date) FROM public.guidance_sessions gs WHERE project_id=p.id AND stage_number=_stage AND cycle=s.cycle),'[]'),'documents',coalesce((SELECT jsonb_agg(to_jsonb(d)) FROM public.guidance_documents d WHERE project_id=p.id AND stage_number=_stage AND cycle=s.cycle),'[]'),'versions',coalesce((SELECT jsonb_agg(jsonb_build_object('document_title',d.title,'version_number',v.version_number,'file_name',v.file_name,'note',v.note,'created_at',v.created_at)) FROM public.guidance_documents d JOIN public.guidance_document_versions v ON v.document_id=d.id WHERE d.project_id=p.id AND d.stage_number=_stage AND d.cycle=s.cycle),'[]'),'annotations',coalesce((SELECT jsonb_agg(jsonb_build_object('document_title',d.title,'version_number',v.version_number,'page_number',a.page_number,'selected_text',a.selected_text,'comment',a.comment,'status',a.status,'author_name',a.author_name,'created_at',a.created_at,'replies',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM public.annotation_replies r WHERE r.annotation_id=a.id),'[]'))) FROM public.guidance_documents d JOIN public.guidance_document_versions v ON v.document_id=d.id JOIN public.document_annotations a ON a.version_id=v.id WHERE d.project_id=p.id AND d.stage_number=_stage AND d.cycle=s.cycle),'[]')); SELECT CASE _stage WHEN 1 THEN stage1_report_prefix ELSE stage2_report_prefix END INTO prefix FROM public.guidance_settings LIMIT 1; INSERT INTO public.guidance_reports(project_id,report_type,stage_number,cycle,document_number,status,snapshot,issued_by,issued_at,verified_at) VALUES(p.id,'stage_'||_stage,_stage,s.cycle,public.guidance_next_number('stage_'||_stage,prefix),'valid',snap,auth.uid(),now(),now()) RETURNING * INTO report; INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,summary) VALUES(auth.uid(),'insert','guidance_reports',report.id::text,'Tahap dan laporan tervalidasi'); INSERT INTO public.notifications(recipient_id,notification_type,title,body,href) SELECT recipient,'ebimbingan','Tahap bimbingan tervalidasi',p.title,'/dashboard?menu=ebimbingan&projectId='||p.id::text FROM (SELECT p.student_id AS recipient UNION SELECT lecturer_id FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=2 AND is_active AND _stage=1) r; RETURN report; END $$;
CREATE FUNCTION public.request_guidance_certificate(_project_id uuid) RETURNS public.guidance_reports LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p public.guidance_projects; report public.guidance_reports; prefix text; BEGIN IF NOT public.guidance_enabled() THEN RAISE EXCEPTION 'Modul nonaktif'; END IF; SELECT * INTO p FROM public.guidance_projects WHERE id=_project_id AND student_id=auth.uid() FOR UPDATE; IF NOT FOUND OR p.status NOT IN('completed','certified') OR EXISTS(SELECT 1 FROM (SELECT DISTINCT ON(stage_number) status FROM public.guidance_stages WHERE project_id=p.id ORDER BY stage_number,cycle DESC) s WHERE status<>'validated') OR (SELECT count(DISTINCT stage_number) FROM public.guidance_validations WHERE project_id=p.id)<2 THEN RAISE EXCEPTION 'Kedua tahap belum tervalidasi'; END IF; IF EXISTS(SELECT 1 FROM public.guidance_reports WHERE project_id=p.id AND report_type='completion_certificate' AND status<>'revoked') THEN RAISE EXCEPTION 'Surat sudah diajukan'; END IF; SELECT certificate_prefix INTO prefix FROM public.guidance_settings LIMIT 1; INSERT INTO public.guidance_reports(project_id,report_type,document_number,snapshot) VALUES(p.id,'completion_certificate',public.guidance_next_number('certificate',prefix),public.guidance_snapshot(p.id)) RETURNING * INTO report; INSERT INTO public.notifications(recipient_id,notification_type,title,body,href) SELECT user_id,'ebimbingan','Pengajuan surat bimbingan',p.title,'/dashboard?menu=ebimbingan&projectId='||p.id::text FROM public.user_roles WHERE role='super_admin'; RETURN report; END $$;
CREATE FUNCTION public.process_guidance_certificate(_report_id uuid,_action text,_data jsonb DEFAULT '{}') RETURNS public.guidance_reports LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r public.guidance_reports; p public.guidance_projects; p1 uuid;p2 uuid;dean uuid; required_item text; checked jsonb; BEGIN IF NOT public.guidance_enabled() OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Hanya Super Admin'; END IF; SELECT * INTO r FROM public.guidance_reports WHERE id=_report_id AND report_type='completion_certificate' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Surat tidak ditemukan'; END IF; SELECT * INTO p FROM public.guidance_projects WHERE id=r.project_id FOR UPDATE; IF p.student_id=auth.uid() THEN RAISE EXCEPTION 'Tidak dapat mengesahkan surat sendiri'; END IF; IF _action='prepare' THEN IF r.status<>'draft' THEN RAISE EXCEPTION 'Surat bukan draf'; END IF; checked:=coalesce(_data->'checked_items','[]'); FOR required_item IN SELECT jsonb_array_elements_text(coalesce((SELECT value->'admin_checklist_items' FROM public.portal_settings WHERE key='ebimbingan_templates'),'["Tahap 1 selesai dan tervalidasi","Tahap 2 selesai dan tervalidasi","Identitas mahasiswa dan judul tugas akhir sesuai"]')) LOOP IF NOT checked ? required_item THEN RAISE EXCEPTION 'Kelengkapan administrasi belum lengkap: %',required_item; END IF; END LOOP; SELECT lecturer_id INTO p1 FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=1 AND is_active; SELECT lecturer_id INTO p2 FROM public.supervisor_assignments WHERE project_id=p.id AND stage_number=2 AND is_active; SELECT user_id INTO dean FROM public.guidance_permissions WHERE permission_type='dekan' AND is_active AND valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) ORDER BY valid_from DESC LIMIT 1; IF p1 IS NULL OR p2 IS NULL OR dean IS NULL OR p.student_id IN(p1,p2,dean) THEN RAISE EXCEPTION 'Penandatangan belum lengkap'; END IF; INSERT INTO public.guidance_report_signatures(report_id,party_role,signer_user_id,signer_name) SELECT r.id,party,uid,coalesce(pf.display_name,'') FROM (VALUES('pembimbing_1',p1),('pembimbing_2',p2),('dekan',dean)) s(party,uid) JOIN public.profiles pf ON pf.user_id=s.uid; UPDATE public.guidance_reports SET status='pending_signatures',document_number=coalesce(nullif(_data->>'document_number',''),document_number),snapshot=snapshot||jsonb_build_object('admin_verification',jsonb_build_object('checked_items',checked,'note',coalesce(_data->>'verification_note',''),'verified_by',auth.uid(),'verified_at',now())),issued_by=auth.uid(),issued_at=now(),updated_at=now() WHERE id=r.id; ELSIF _action='scan' THEN IF r.status NOT IN('pending_signatures','scanned') OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='guidance-files' AND name=_data->>'file_path') OR split_part(_data->>'file_path','/',1)<>p.id::text OR right(_data->>'file_path',4)<>'.pdf' THEN RAISE EXCEPTION 'PDF pindai tidak valid'; END IF; UPDATE public.guidance_reports SET signed_file_path=_data->>'file_path',status='scanned',updated_at=now() WHERE id=r.id; ELSIF _action='finalize' THEN IF r.status<>'scanned' OR r.signed_file_path IS NULL OR (SELECT count(*) FROM public.guidance_report_signatures WHERE report_id=r.id AND confirmed AND confirmed_at IS NOT NULL)<>3 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='guidance-files' AND name=r.signed_file_path) OR NOT r.snapshot ? 'admin_verification' THEN RAISE EXCEPTION 'Tiga tanda tangan, pemeriksaan dan PDF final wajib lengkap'; END IF; UPDATE public.guidance_reports SET status='valid',verified_by=auth.uid(),verified_at=now(),admin_note=coalesce(_data->>'admin_note',''),updated_at=now() WHERE id=r.id; UPDATE public.guidance_projects SET status='certified',updated_at=now() WHERE id=p.id; ELSE RAISE EXCEPTION 'Aksi tidak valid'; END IF; INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,summary) VALUES(auth.uid(),'update','guidance_reports',r.id::text,_action); INSERT INTO public.notifications(recipient_id,notification_type,title,body,href) VALUES(p.student_id,'ebimbingan','Status surat bimbingan diperbarui',_action,'/dashboard?menu=ebimbingan&projectId='||p.id::text); SELECT * INTO r FROM public.guidance_reports WHERE id=r.id; RETURN r; END $$;
CREATE FUNCTION public.confirm_guidance_signature(_report_id uuid,_party text,_note text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r public.guidance_reports; sid uuid; BEGIN IF NOT public.guidance_enabled() THEN RAISE EXCEPTION 'Modul nonaktif'; END IF; SELECT * INTO r FROM public.guidance_reports WHERE id=_report_id FOR UPDATE; IF r.status NOT IN('pending_signatures','scanned') THEN RAISE EXCEPTION 'Surat tidak dapat dikonfirmasi'; END IF; UPDATE public.guidance_report_signatures SET confirmed=true,confirmed_at=now(),note=left(_note,300) WHERE report_id=r.id AND party_role=_party AND signer_user_id=auth.uid() AND NOT confirmed RETURNING id INTO sid; IF sid IS NULL THEN RAISE EXCEPTION 'Bukan penandatangan atau sudah dikonfirmasi'; END IF; INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,summary) VALUES(auth.uid(),'update','guidance_report_signatures',sid::text,'Tanda tangan manual dikonfirmasi'); RETURN true; END $$;
REVOKE UPDATE ON public.guidance_report_signatures FROM authenticated; REVOKE UPDATE(confirmed,confirmed_at,note) ON public.guidance_report_signatures FROM authenticated;
CREATE FUNCTION public.guidance_project_admin_action(_project_id uuid,_action text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p public.guidance_projects; new_status text; BEGIN SELECT * INTO p FROM public.guidance_projects WHERE id=_project_id FOR UPDATE; IF NOT public.guidance_enabled() OR p.student_id=auth.uid() OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Akses ditolak'; END IF; IF _action='archive' AND p.status IN('completed','certified') THEN new_status:='archived'; ELSIF _action='restore' AND p.status='archived' THEN new_status:=CASE WHEN EXISTS(SELECT 1 FROM public.guidance_reports WHERE project_id=p.id AND status='valid' AND report_type='completion_certificate') THEN 'certified' ELSE 'completed' END; ELSE RAISE EXCEPTION 'Status proyek tidak sesuai'; END IF; UPDATE public.guidance_projects SET status=new_status,updated_at=now() WHERE id=p.id; RETURN new_status; END $$;
CREATE FUNCTION public.cancel_guidance_decision(_decision_id uuid,_reason text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT public.guidance_enabled() OR NOT public.is_guidance_dean(auth.uid()) OR length(trim(_reason))<3 THEN RAISE EXCEPTION 'Akses ditolak'; END IF; UPDATE public.dean_decisions SET approval_status='cancelled',reason=left(reason||' [Dibatalkan: '||_reason||']',1000) WHERE id=_decision_id AND approval_status='approved' AND effective_at>now(); IF NOT FOUND THEN RAISE EXCEPTION 'Keputusan sudah berlaku'; END IF; RETURN true; END $$;
CREATE FUNCTION public.verify_guidance_report(_code text) RETURNS TABLE(document_number text,report_type text,student_name text,student_nim text,study_program text,thesis_title text,pembimbing_1_name text,pembimbing_2_name text,status text,issued_at timestamptz,verified_at timestamptz,signatures jsonb) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT r.document_number,r.report_type,r.snapshot->>'student_name',CASE WHEN coalesce((SELECT hide_nim_on_qr FROM public.guidance_settings LIMIT 1),true) THEN NULL ELSE r.snapshot->>'student_nim' END,r.snapshot->>'study_program',r.snapshot->>'title',r.snapshot->>'pembimbing_1_name',r.snapshot->>'pembimbing_2_name',r.status,r.issued_at,r.verified_at,coalesce((SELECT jsonb_agg(jsonb_build_object('party_role',s.party_role,'signer_name',s.signer_name,'confirmed',s.confirmed,'confirmed_at',s.confirmed_at)) FROM public.guidance_report_signatures s WHERE s.report_id=r.id),'[]') FROM public.guidance_reports r WHERE r.verification_code=lower(_code) AND _code ~ '^[a-fA-F0-9]{32}$' AND r.status IN('valid','revoked','pending_signatures','scanned') LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.execute_guidance_decision(uuid),public.validate_guidance_stage(uuid,integer,text),public.request_guidance_certificate(uuid),public.process_guidance_certificate(uuid,text,jsonb),public.confirm_guidance_signature(uuid,text,text),public.guidance_project_admin_action(uuid,text),public.cancel_guidance_decision(uuid,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.execute_guidance_decision(uuid),public.validate_guidance_stage(uuid,integer,text),public.request_guidance_certificate(uuid),public.process_guidance_certificate(uuid,text,jsonb),public.confirm_guidance_signature(uuid,text,text),public.guidance_project_admin_action(uuid,text),public.cancel_guidance_decision(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.verify_guidance_report(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.verify_guidance_report(text) TO anon,authenticated,service_role;
CREATE FUNCTION public.guidance_guard_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE owner uuid; BEGIN SELECT student_id INTO owner FROM public.guidance_projects WHERE id=NEW.project_id; IF NEW.decided_by=owner OR NEW.pembimbing_1_id=owner OR NEW.pembimbing_2_id=owner OR NOT public.is_guidance_dean(NEW.decided_by) THEN RAISE EXCEPTION 'Décision invalide'; END IF; RETURN NEW; END $$; CREATE TRIGGER guidance_guard_decision BEFORE INSERT ON public.dean_decisions FOR EACH ROW EXECUTE FUNCTION public.guidance_guard_decision();
CREATE TRIGGER guidance_project_audit AFTER INSERT OR UPDATE ON public.guidance_projects FOR EACH ROW EXECUTE FUNCTION public.write_audit_log(); CREATE TRIGGER guidance_decision_audit AFTER INSERT OR UPDATE ON public.dean_decisions FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE FUNCTION public.guidance_version_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE d public.guidance_documents; BEGIN SELECT * INTO d FROM public.guidance_documents WHERE id=NEW.document_id FOR UPDATE; IF split_part(NEW.file_path,'/',1)<>d.project_id::text OR NEW.mime_type NOT IN('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document') OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='guidance-files' AND name=NEW.file_path) THEN RAISE EXCEPTION 'Berkas versi tidak sesuai'; END IF; NEW.version_number:=(SELECT coalesce(max(version_number),0)+1 FROM public.guidance_document_versions WHERE document_id=d.id); RETURN NEW; END $$; CREATE TRIGGER guidance_version_guard BEFORE INSERT ON public.guidance_document_versions FOR EACH ROW EXECUTE FUNCTION public.guidance_version_guard();
CREATE POLICY guidance_profile_participants ON public.profiles FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.guidance_projects p WHERE public.is_guidance_participant((select auth.uid()),p.id) AND (p.student_id=profiles.user_id OR EXISTS(SELECT 1 FROM public.supervisor_assignments a WHERE a.project_id=p.id AND a.lecturer_id=profiles.user_id))));

-- >>> MIGRATION: 0049_guidance_storage_and_controls.sql
CREATE FUNCTION public.guidance_readiness() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name=ANY(ARRAY['guidance_permissions','guidance_settings','guidance_projects','dean_decisions','supervisor_assignments','guidance_stages','guidance_documents','guidance_document_versions','document_annotations','annotation_replies','guidance_sessions','guidance_validations','guidance_chat_rooms','guidance_messages','guidance_attachments','guidance_reports','guidance_report_signatures']))=17 AND EXISTS(SELECT 1 FROM storage.buckets WHERE id='guidance-files' AND NOT public) AND to_regprocedure('public.validate_guidance_stage(uuid,integer,text)') IS NOT NULL AND to_regprocedure('public.process_guidance_certificate(uuid,text,jsonb)') IS NOT NULL $$; REVOKE ALL ON FUNCTION public.guidance_readiness() FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.guidance_readiness() TO authenticated;
REVOKE UPDATE ON public.guidance_projects FROM authenticated; GRANT UPDATE(title,document_type,academic_year,updated_at) ON public.guidance_projects TO authenticated;
CREATE FUNCTION public.guidance_data_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE proj uuid;stage integer;cy integer;owner uuid; BEGIN IF TG_TABLE_NAME='guidance_permissions' THEN IF NEW.valid_until IS NOT NULL AND NEW.valid_until<NEW.valid_from THEN RAISE EXCEPTION 'Masa kewenangan tidak valid'; END IF; RETURN NEW; END IF; IF NOT public.guidance_enabled() THEN RAISE EXCEPTION 'Modul E-Bimbingan nonaktif'; END IF; IF TG_TABLE_NAME='document_annotations' THEN SELECT d.project_id,d.stage_number,d.cycle INTO proj,stage,cy FROM public.guidance_document_versions v JOIN public.guidance_documents d ON d.id=v.document_id WHERE v.id=NEW.version_id; NEW.created_at:=now(); NEW.author_id:=auth.uid(); SELECT display_name INTO NEW.author_name FROM public.profiles WHERE user_id=auth.uid(); IF NOT public.is_active_guidance_supervisor(auth.uid(),proj,stage) THEN RAISE EXCEPTION 'Bukan pembimbing aktif'; END IF; ELSIF TG_TABLE_NAME='annotation_replies' THEN SELECT d.project_id,d.stage_number,d.cycle INTO proj,stage,cy FROM public.document_annotations a JOIN public.guidance_document_versions v ON v.id=a.version_id JOIN public.guidance_documents d ON d.id=v.document_id WHERE a.id=NEW.annotation_id; NEW.created_at:=now(); NEW.author_id:=auth.uid(); SELECT display_name INTO NEW.author_name FROM public.profiles WHERE user_id=auth.uid(); ELSIF TG_TABLE_NAME='guidance_sessions' THEN proj:=NEW.project_id;stage:=NEW.stage_number;cy:=NEW.cycle; IF NEW.document_version_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.guidance_document_versions v JOIN public.guidance_documents d ON d.id=v.document_id WHERE v.id=NEW.document_version_id AND d.project_id=proj AND d.stage_number=stage AND d.cycle=cy) THEN RAISE EXCEPTION 'Versi dokumen tidak sesuai tahap'; END IF; NEW.created_at:=now(); NEW.recorded_by:=auth.uid(); ELSIF TG_TABLE_NAME='guidance_messages' THEN SELECT project_id,stage_number INTO proj,stage FROM public.guidance_chat_rooms WHERE id=NEW.room_id; NEW.created_at:=now(); NEW.sender_id:=auth.uid(); SELECT display_name INTO NEW.sender_name FROM public.profiles WHERE user_id=auth.uid(); IF NEW.attachment_path IS NOT NULL AND (split_part(NEW.attachment_path,'/',1)<>proj::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='guidance-files' AND name=NEW.attachment_path)) THEN RAISE EXCEPTION 'Lampiran tidak sesuai proyek'; END IF; END IF; IF NOT public.guidance_stage_writer(proj,stage) THEN RAISE EXCEPTION 'Tahap terkunci atau bukan peserta aktif'; END IF; IF cy IS NOT NULL AND cy<>(SELECT max(cycle) FROM public.guidance_stages WHERE project_id=proj AND stage_number=stage) THEN RAISE EXCEPTION 'Siklus lama tidak dapat diubah'; END IF; RETURN NEW; END $$;
CREATE TRIGGER guidance_permissions_guard BEFORE INSERT OR UPDATE ON public.guidance_permissions FOR EACH ROW EXECUTE FUNCTION public.guidance_data_guard(); CREATE TRIGGER guidance_annotations_guard BEFORE INSERT ON public.document_annotations FOR EACH ROW EXECUTE FUNCTION public.guidance_data_guard(); CREATE TRIGGER guidance_replies_guard BEFORE INSERT ON public.annotation_replies FOR EACH ROW EXECUTE FUNCTION public.guidance_data_guard(); CREATE TRIGGER guidance_sessions_guard BEFORE INSERT ON public.guidance_sessions FOR EACH ROW EXECUTE FUNCTION public.guidance_data_guard(); CREATE TRIGGER guidance_messages_guard BEFORE INSERT ON public.guidance_messages FOR EACH ROW EXECUTE FUNCTION public.guidance_data_guard();
CREATE FUNCTION public.guidance_storage_can_read(_name text,_created timestamptz) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ DECLARE proj uuid;folder text;stage integer; BEGIN IF split_part(_name,'/',1)!~'^[a-f0-9-]{36}$' THEN RETURN false; END IF; proj:=split_part(_name,'/',1)::uuid;folder:=split_part(_name,'/',2); IF folder IN('1','2','chat-1','chat-2') THEN stage:=CASE WHEN folder IN('1','chat-1') THEN 1 ELSE 2 END; RETURN public.guidance_stage_reader(proj,stage,_created); END IF; RETURN public.is_guidance_participant(auth.uid(),proj) AND ((select public.has_role((select auth.uid()),'super_admin')) OR public.is_guidance_dean(auth.uid()) OR EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=proj AND student_id=auth.uid()) OR EXISTS(SELECT 1 FROM public.supervisor_assignments WHERE project_id=proj AND lecturer_id=auth.uid() AND is_active)); END $$;
DROP POLICY guidance_files_read ON storage.objects; CREATE POLICY guidance_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='guidance-files' AND public.guidance_storage_can_read(name,created_at)); DROP POLICY guidance_files_insert ON storage.objects; CREATE POLICY guidance_files_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='guidance-files' AND (select public.guidance_enabled()) AND EXISTS(SELECT 1 FROM public.guidance_projects p WHERE p.id::text=split_part(name,'/',1) AND (((select public.has_role((select auth.uid()),'super_admin')) OR (select public.is_guidance_dean((select auth.uid())))) AND split_part(name,'/',2) IN('decisions','certificates') OR (p.id::text=split_part(name,'/',1) AND split_part(name,'/',2) IN('1','2','chat-1','chat-2') AND public.guidance_stage_writer(p.id,CASE WHEN split_part(name,'/',2) IN('1','chat-1') THEN 1 ELSE 2 END)))));
CREATE FUNCTION public.guidance_event_notification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE proj uuid;stage integer;recipient uuid;subject text; BEGIN IF TG_TABLE_NAME='guidance_projects' THEN INSERT INTO public.notifications(recipient_id,notification_type,title,body,href) SELECT user_id,'ebimbingan','Pengajuan proyek bimbingan',NEW.title,'/dashboard?menu=ebimbingan&projectId='||NEW.id::text FROM public.guidance_permissions WHERE permission_type='dekan' AND is_active AND valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()); RETURN NEW; ELSIF TG_TABLE_NAME='guidance_messages' THEN SELECT project_id,stage_number INTO proj,stage FROM public.guidance_chat_rooms WHERE id=NEW.room_id;subject:='Pesan bimbingan baru'; ELSIF TG_TABLE_NAME='document_annotations' THEN SELECT d.project_id,d.stage_number INTO proj,stage FROM public.guidance_document_versions v JOIN public.guidance_documents d ON d.id=v.document_id WHERE v.id=NEW.version_id;subject:='Catatan revisi bimbingan'; ELSE RETURN NEW; END IF; INSERT INTO public.notifications(recipient_id,notification_type,title,body,href) SELECT DISTINCT target,'ebimbingan',subject,'Ada pembaruan pada bimbingan Anda.','/dashboard?menu=ebimbingan&projectId='||proj::text||'&stage='||stage::text FROM (SELECT student_id AS target FROM public.guidance_projects WHERE id=proj UNION SELECT lecturer_id FROM public.supervisor_assignments WHERE project_id=proj AND stage_number=stage AND is_active AND effective_from<=now()) recipients WHERE target<>auth.uid(); RETURN NEW; END $$;
CREATE TRIGGER guidance_project_notification AFTER INSERT ON public.guidance_projects FOR EACH ROW EXECUTE FUNCTION public.guidance_event_notification(); CREATE TRIGGER guidance_message_notification AFTER INSERT ON public.guidance_messages FOR EACH ROW EXECUTE FUNCTION public.guidance_event_notification(); CREATE TRIGGER guidance_annotation_notification AFTER INSERT ON public.document_annotations FOR EACH ROW EXECUTE FUNCTION public.guidance_event_notification();
CREATE FUNCTION public.revoke_guidance_report(_report_id uuid,_reason text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r public.guidance_reports;owner uuid; BEGIN SELECT * INTO r FROM public.guidance_reports WHERE id=_report_id FOR UPDATE; SELECT student_id INTO owner FROM public.guidance_projects WHERE id=r.project_id FOR UPDATE; IF NOT public.guidance_enabled() OR NOT public.has_role(auth.uid(),'super_admin') OR owner=auth.uid() OR length(trim(_reason))<5 THEN RAISE EXCEPTION 'Pembatalan tidak diizinkan'; END IF; UPDATE public.guidance_reports SET status='revoked',admin_note=_reason,updated_at=now() WHERE id=r.id; IF r.report_type='completion_certificate' THEN UPDATE public.guidance_projects SET status='completed' WHERE id=r.project_id AND status='certified'; END IF; INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,summary) VALUES(auth.uid(),'update','guidance_reports',r.id::text,_reason); RETURN true; END $$;
CREATE FUNCTION public.withdraw_guidance_project(_project_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE p public.guidance_projects; BEGIN SELECT * INTO p FROM public.guidance_projects WHERE id=_project_id AND student_id=auth.uid() FOR UPDATE; IF NOT public.guidance_enabled() OR NOT FOUND OR p.status<>'awaiting_assignment' OR EXISTS(SELECT 1 FROM public.dean_decisions WHERE project_id=p.id) THEN RAISE EXCEPTION 'Pengajuan tidak dapat ditarik'; END IF; UPDATE public.guidance_projects SET status='archived' WHERE id=p.id; RETURN true; END $$;
CREATE FUNCTION public.delete_guidance_session(_session_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE s public.guidance_sessions; BEGIN SELECT * INTO s FROM public.guidance_sessions WHERE id=_session_id FOR UPDATE; IF NOT public.guidance_enabled() OR s.recorded_by<>auth.uid() OR NOT public.is_active_guidance_supervisor(auth.uid(),s.project_id,s.stage_number) OR NOT EXISTS(SELECT 1 FROM public.guidance_stages WHERE project_id=s.project_id AND stage_number=s.stage_number AND cycle=s.cycle AND status='in_progress') THEN RAISE EXCEPTION 'Sesi tidak dapat dihapus'; END IF; INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,summary) VALUES(auth.uid(),'delete','guidance_sessions',s.id::text,s.topic); DELETE FROM public.guidance_sessions WHERE id=s.id; RETURN true; END $$;
REVOKE ALL ON FUNCTION public.guidance_storage_can_read(text,timestamptz),public.revoke_guidance_report(uuid,text),public.withdraw_guidance_project(uuid),public.delete_guidance_session(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.guidance_storage_can_read(text,timestamptz),public.revoke_guidance_report(uuid,text),public.withdraw_guidance_project(uuid),public.delete_guidance_session(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.guidance_data_guard(),public.guidance_event_notification() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guidance_signature_audit AFTER UPDATE ON public.guidance_report_signatures FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

-- >>> MIGRATION: 0050_guidance_checklist_and_history.sql
CREATE OR REPLACE FUNCTION public.guidance_stage_writer(_project uuid,_stage integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT public.guidance_stage_unlocked(_project,_stage) AND coalesce((SELECT status='in_progress' FROM public.guidance_stages WHERE project_id=_project AND stage_number=_stage ORDER BY cycle DESC LIMIT 1),false) AND EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=_project AND status IN('stage_1','stage_2')) AND (public.is_active_guidance_supervisor((select auth.uid()),_project,_stage) OR EXISTS(SELECT 1 FROM public.guidance_projects WHERE id=_project AND student_id=(select auth.uid()))) $$;
DO $$ DECLARE definition text; BEGIN SELECT pg_get_functiondef('public.process_guidance_certificate(uuid,text,jsonb)'::regprocedure) INTO definition; definition:=replace(definition,'["Tahap 1 selesai dan tervalidasi","Tahap 2 selesai dan tervalidasi","Identitas mahasiswa dan judul tugas akhir sesuai"]','["Tahap Pembimbing 1 telah tervalidasi dan laporan tahap 1 tersedia","Tahap Pembimbing 2 telah tervalidasi dan laporan tahap 2 tersedia","Seluruh catatan revisi dosen pada dokumen telah ditindaklanjuti","Kelengkapan berkas administrasi program studi terpenuhi"]'); EXECUTE definition; END $$;
CREATE OR REPLACE FUNCTION public.guidance_version_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE d public.guidance_documents; BEGIN SELECT * INTO d FROM public.guidance_documents WHERE id=NEW.document_id FOR UPDATE; IF NOT FOUND OR NOT public.guidance_stage_writer(d.project_id,d.stage_number) OR d.cycle<>(SELECT max(cycle) FROM public.guidance_stages WHERE project_id=d.project_id AND stage_number=d.stage_number) THEN RAISE EXCEPTION 'Versi hanya dapat ditambahkan pada siklus dan tahap yang aktif'; END IF; IF split_part(NEW.file_path,'/',1)<>d.project_id::text OR split_part(NEW.file_path,'/',2)<>d.stage_number::text OR NEW.mime_type NOT IN('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document') OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='guidance-files' AND name=NEW.file_path) THEN RAISE EXCEPTION 'Berkas versi tidak sesuai'; END IF; NEW.uploaded_by:=auth.uid(); NEW.created_at:=now(); NEW.version_number:=(SELECT coalesce(max(version_number),0)+1 FROM public.guidance_document_versions WHERE document_id=d.id); RETURN NEW; END $$;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='guidance_messages') THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.guidance_messages; END IF; END $$;
REVOKE ALL ON FUNCTION public.guidance_version_guard() FROM PUBLIC,anon,authenticated;

-- >>> MIGRATION: 0051_guidance_owner_insert_visibility.sql
ALTER POLICY guidance_projects_read ON public.guidance_projects USING(student_id=(select auth.uid()) OR public.is_guidance_participant((select auth.uid()),id));

-- >>> MIGRATION: 0052_guidance_test_file_cleanup_access.sql
CREATE POLICY guidance_test_file_cleanup ON storage.objects FOR DELETE TO authenticated USING(bucket_id='guidance-files' AND (select auth.uid())='c4de9677-3914-415c-9ea1-ee7a83894ce8'::uuid AND split_part(name,'/',1)='db555c88-7ce1-4486-873a-d22ef2710072');

-- >>> MIGRATION: 0053_revoke_guidance_test_cleanup.sql
DROP POLICY guidance_test_file_cleanup ON storage.objects;

-- >>> MIGRATION: 0054_cleanup_inventory_entry_test.sql
-- Remove only the explicitly identified test fixture; the immutable-history trigger is restored in this same transaction.
ALTER TABLE public.inventory_item_histories DISABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_item_histories WHERE item_id='a5e89711-f130-41dd-a3cf-4f7dc9bbc21a' AND changed_by='3704d2d5-e7aa-4e16-87cd-6577439e3fe7';
ALTER TABLE public.inventory_item_histories ENABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_items WHERE id='a5e89711-f130-41dd-a3cf-4f7dc9bbc21a' AND recorded_by='3704d2d5-e7aa-4e16-87cd-6577439e3fe7';
DELETE FROM public.inventory_units WHERE id='9a6a6120-30af-4531-bcb3-51cbc4661e5b' AND code='UJI-INV-1207';
DELETE FROM public.user_roles WHERE user_id='3704d2d5-e7aa-4e16-87cd-6577439e3fe7' AND role='super_admin';

-- >>> MIGRATION: 0055_inventory_photo_storage_path.sql
ALTER POLICY inventory_files_read ON storage.objects USING (bucket_id = 'inventory-files' AND EXISTS (SELECT 1 FROM public.inventory_items AS item WHERE item.id::text = split_part(storage.objects.name, '/', 1)));
ALTER POLICY inventory_files_insert ON storage.objects WITH CHECK (bucket_id = 'inventory-files' AND EXISTS (SELECT 1 FROM public.inventory_items AS item WHERE item.id::text = split_part(storage.objects.name, '/', 1) AND public.inventory_can_write_unit((select auth.uid()), item.owner_unit_id)));
ALTER POLICY inventory_files_delete ON storage.objects USING (bucket_id = 'inventory-files' AND EXISTS (SELECT 1 FROM public.inventory_items AS item WHERE item.id::text = split_part(storage.objects.name, '/', 1) AND public.inventory_can_write_unit((select auth.uid()), item.owner_unit_id)));

-- >>> MIGRATION: 0056_cleanup_module_flow_tests.sql
ALTER TABLE public.inventory_item_histories DISABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_item_histories WHERE item_id='3162335a-aae9-4ded-9d2e-f508b73f48b6' AND changed_by IN ('0fd355e7-1528-4737-a6b2-7b994c030b7d','7bdf861d-b24c-463f-9144-6fed6f8b8f31');
ALTER TABLE public.inventory_item_histories ENABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_items WHERE id='3162335a-aae9-4ded-9d2e-f508b73f48b6' AND inventory_code='CONTOH-LANJUT-001';
DELETE FROM public.inventory_units WHERE id='36958d0d-443c-445c-af0b-f49e0578b94e' AND code='CONTOH-LANJUT';

-- >>> MIGRATION: 0057_scope_guidance_settings_inventory_reads.sql
ALTER POLICY guidance_settings_read ON public.guidance_settings TO authenticated USING (
  (select auth.uid()) IS NOT NULL AND (
    (select public.has_role((select auth.uid()), 'super_admin'))
    OR (select public.has_role((select auth.uid()), 'lecturer'))
    OR (select public.has_role((select auth.uid()), 'student'))
    OR (select public.is_guidance_dean((select auth.uid())))
    OR EXISTS (SELECT 1 FROM public.supervisor_assignments AS assignment WHERE assignment.lecturer_id = (select auth.uid()) AND assignment.effective_from <= now())
  )
);
ALTER POLICY inventory_files_read ON storage.objects TO authenticated USING (
  bucket_id = 'inventory-files'
  AND (select auth.uid()) IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.inventory_items AS item
    WHERE item.id::text = split_part(storage.objects.name, '/', 1)
      AND public.inventory_can_read_unit(item.owner_unit_id)
  )
);

-- >>> MIGRATION: 0058_inventory_permanent_delete.sql
CREATE OR REPLACE FUNCTION public.inventory_history_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' AND current_setting('app.inventory_purge', true) = OLD.item_id::text THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Riwayat tidak dapat diubah atau dihapus';
END $$;

CREATE OR REPLACE FUNCTION public.delete_inventory_item(_item_id uuid, _reason text)
RETURNS TABLE(storage_key text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE it public.inventory_items; keys text[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.inventory_is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Hanya admin inventaris yang dapat menghapus barang secara permanen';
  END IF;
  IF _reason IS NULL OR length(trim(_reason)) < 3 THEN RAISE EXCEPTION 'Alasan penghapusan wajib diisi'; END IF;
  SELECT * INTO it FROM public.inventory_items WHERE id=_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Barang inventaris tidak ditemukan'; END IF;
  SELECT coalesce(array_agg(p.storage_key), '{}') INTO keys FROM public.inventory_item_photos p WHERE p.item_id=_item_id;
  DELETE FROM public.inventory_item_photos WHERE item_id=_item_id;
  PERFORM set_config('app.inventory_purge', _item_id::text, true);
  UPDATE public.inventory_item_histories SET corrects_history_id=NULL WHERE false;
  DELETE FROM public.inventory_item_histories WHERE item_id=_item_id;
  PERFORM set_config('app.inventory_purge', '', true);
  DELETE FROM public.inventory_items WHERE id=_item_id;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, summary)
  VALUES (auth.uid(), 'inventory_delete', 'inventory_items', _item_id::text,
    left(format('Hapus permanen %s (%s): %s', it.name, it.inventory_code, trim(_reason)), 500));
  RETURN QUERY SELECT unnest(keys);
END $$;
REVOKE ALL ON FUNCTION public.delete_inventory_item(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_inventory_item(uuid, text) TO authenticated;

-- >>> MIGRATION: 0058_suket_aktif_overhaul.sql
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

-- >>> POST-MIGRATION: Study programs multi-S2 support & initial catalog
ALTER TABLE public.study_programs DROP CONSTRAINT IF EXISTS study_programs_degree_key;
CREATE UNIQUE INDEX IF NOT EXISTS study_programs_name_lower_idx ON public.study_programs (lower(trim(name)));

INSERT INTO public.study_programs (id, name, degree, is_active, sort_order)
SELECT '00000000-0000-4000-8000-000000000101'::uuid, 'Ilmu Hukum', 'S1', true, 1
WHERE NOT EXISTS (SELECT 1 FROM public.study_programs WHERE lower(trim(name)) = 'ilmu hukum');

INSERT INTO public.study_programs (id, name, degree, is_active, sort_order)
SELECT '00000000-0000-4000-8000-000000000102'::uuid, 'Magister Hukum', 'S2', true, 2
WHERE NOT EXISTS (SELECT 1 FROM public.study_programs WHERE lower(trim(name)) = 'magister hukum');

INSERT INTO public.study_programs (id, name, degree, is_active, sort_order)
SELECT '00000000-0000-4000-8000-000000000103'::uuid, 'Magister Kenotariatan', 'S2', true, 3
WHERE NOT EXISTS (SELECT 1 FROM public.study_programs WHERE lower(trim(name)) = 'magister kenotariatan');

GRANT ALL ON public.service_catalog, public.service_catalog_submissions TO service_role;
