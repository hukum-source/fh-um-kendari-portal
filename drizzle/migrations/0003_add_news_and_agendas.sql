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