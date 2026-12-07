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