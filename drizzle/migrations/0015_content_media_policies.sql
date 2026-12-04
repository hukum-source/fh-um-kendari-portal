CREATE POLICY "Content admins read content media" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));
CREATE POLICY "Content admins upload content media" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));
CREATE POLICY "Content admins update content media" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));
CREATE POLICY "Content admins delete content media" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'content-media' AND ((select public.has_role((select auth.uid()), 'admin')) OR (select public.has_role((select auth.uid()), 'super_admin'))));