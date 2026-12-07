-- Remove only the explicitly identified test fixture; the immutable-history trigger is restored in this same transaction.
ALTER TABLE public.inventory_item_histories DISABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_item_histories WHERE item_id='a5e89711-f130-41dd-a3cf-4f7dc9bbc21a' AND changed_by='3704d2d5-e7aa-4e16-87cd-6577439e3fe7';
ALTER TABLE public.inventory_item_histories ENABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_items WHERE id='a5e89711-f130-41dd-a3cf-4f7dc9bbc21a' AND recorded_by='3704d2d5-e7aa-4e16-87cd-6577439e3fe7';
DELETE FROM public.inventory_units WHERE id='9a6a6120-30af-4531-bcb3-51cbc4661e5b' AND code='UJI-INV-1207';
DELETE FROM public.user_roles WHERE user_id='3704d2d5-e7aa-4e16-87cd-6577439e3fe7' AND role='super_admin';