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