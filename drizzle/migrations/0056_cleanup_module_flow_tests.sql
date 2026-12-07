ALTER TABLE public.inventory_item_histories DISABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_item_histories WHERE item_id='3162335a-aae9-4ded-9d2e-f508b73f48b6' AND changed_by IN ('0fd355e7-1528-4737-a6b2-7b994c030b7d','7bdf861d-b24c-463f-9144-6fed6f8b8f31');
ALTER TABLE public.inventory_item_histories ENABLE TRIGGER inventory_history_immutable;
DELETE FROM public.inventory_items WHERE id='3162335a-aae9-4ded-9d2e-f508b73f48b6' AND inventory_code='CONTOH-LANJUT-001';
DELETE FROM public.inventory_units WHERE id='36958d0d-443c-445c-af0b-f49e0578b94e' AND code='CONTOH-LANJUT';