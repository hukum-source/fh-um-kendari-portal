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