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