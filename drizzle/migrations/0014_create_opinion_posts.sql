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