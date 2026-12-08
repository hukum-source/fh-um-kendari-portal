CREATE OR REPLACE FUNCTION public.inventory_history_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='DELETE' AND current_setting('app.inventory_purge', true) = OLD.item_id::text THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Riwayat tidak dapat diubah atau dihapus';
END $$;

CREATE OR REPLACE FUNCTION public.delete_inventory_item(_item_id uuid, _reason text)
RETURNS TABLE(storage_key text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE it public.inventory_items; keys text[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.inventory_is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Hanya admin inventaris yang dapat menghapus barang secara permanen';
  END IF;
  IF _reason IS NULL OR length(trim(_reason)) < 3 THEN RAISE EXCEPTION 'Alasan penghapusan wajib diisi'; END IF;
  SELECT * INTO it FROM public.inventory_items WHERE id=_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Barang inventaris tidak ditemukan'; END IF;
  SELECT coalesce(array_agg(p.storage_key), '{}') INTO keys FROM public.inventory_item_photos p WHERE p.item_id=_item_id;
  DELETE FROM public.inventory_item_photos WHERE item_id=_item_id;
  PERFORM set_config('app.inventory_purge', _item_id::text, true);
  UPDATE public.inventory_item_histories SET corrects_history_id=NULL WHERE false;
  DELETE FROM public.inventory_item_histories WHERE item_id=_item_id;
  PERFORM set_config('app.inventory_purge', '', true);
  DELETE FROM public.inventory_items WHERE id=_item_id;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, summary)
  VALUES (auth.uid(), 'inventory_delete', 'inventory_items', _item_id::text,
    left(format('Hapus permanen %s (%s): %s', it.name, it.inventory_code, trim(_reason)), 500));
  RETURN QUERY SELECT unnest(keys);
END $$;
REVOKE ALL ON FUNCTION public.delete_inventory_item(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_inventory_item(uuid, text) TO authenticated;