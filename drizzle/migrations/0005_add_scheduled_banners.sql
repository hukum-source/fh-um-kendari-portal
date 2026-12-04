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