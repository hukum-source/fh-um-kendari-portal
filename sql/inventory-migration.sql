-- ============================================================================
-- Sistem Informasi Inventaris Barang Kampus — Safe Additive Migration
-- Extends existing portal schema without modifying or dropping existing tables.
-- Compatible with Lovable Cloud (PostgreSQL 15+/17) and standalone Supabase.
-- ============================================================================

-- 1. Master Fakultas / Unit / Universitas
CREATE TABLE IF NOT EXISTS public.inventory_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (char_length(trim(code)) BETWEEN 2 AND 24),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  unit_type text NOT NULL CHECK (unit_type IN ('university', 'faculty', 'unit')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_units_active_idx
  ON public.inventory_units (is_active, name);

INSERT INTO public.inventory_units (code, name, unit_type)
VALUES
  ('UNIV', 'Universitas Muhammadiyah Kendari', 'university'),
  ('FH', 'Fakultas Hukum UM Kendari', 'faculty'),
  ('LAB-FH', 'Laboratorium Hukum FH UM Kendari', 'unit'),
  ('PERPUS-FH', 'Perpustakaan Fakultas Hukum', 'unit'),
  ('TU-FH', 'Tata Usaha Fakultas Hukum', 'unit')
ON CONFLICT (code) DO NOTHING;

-- 2. Master Gedung, Lantai, dan Ruangan per Unit
CREATE TABLE IF NOT EXISTS public.inventory_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.inventory_units(id) ON DELETE RESTRICT,
  building text NOT NULL CHECK (char_length(trim(building)) BETWEEN 1 AND 120),
  floor text NOT NULL DEFAULT '' CHECK (char_length(floor) <= 60),
  room_name text NOT NULL CHECK (char_length(trim(room_name)) BETWEEN 1 AND 120),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS inventory_rooms_unique_location_idx
  ON public.inventory_rooms (unit_id, lower(trim(building)), lower(trim(floor)), lower(trim(room_name)));

CREATE INDEX IF NOT EXISTS inventory_rooms_unit_idx
  ON public.inventory_rooms (unit_id, is_active, building, room_name);

INSERT INTO public.inventory_rooms (unit_id, building, floor, room_name)
SELECT u.id, v.building, v.floor, v.room_name
FROM public.inventory_units u
JOIN (
  VALUES
    ('FH', 'Gedung Fakultas Hukum', 'Lantai 1', 'Ruang Dekanat'),
    ('FH', 'Gedung Fakultas Hukum', 'Lantai 1', 'Ruang Tata Usaha'),
    ('FH', 'Gedung Fakultas Hukum', 'Lantai 2', 'Ruang Kuliah 201'),
    ('LAB-FH', 'Gedung Fakultas Hukum', 'Lantai 2', 'Ruang Peradilan Semu')
) AS v(unit_code, building, floor, room_name)
  ON u.code = v.unit_code
WHERE NOT EXISTS (
  SELECT 1
  FROM public.inventory_rooms r
  WHERE r.unit_id = u.id
    AND lower(trim(r.building)) = lower(trim(v.building))
    AND lower(trim(r.floor)) = lower(trim(v.floor))
    AND lower(trim(r.room_name)) = lower(trim(v.room_name))
);

-- 3. Kewenangan Modul Inventaris (diatur hanya oleh Super Admin)
CREATE TABLE IF NOT EXISTS public.inventory_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('inventory_admin', 'unit_officer', 'reader')),
  unit_id uuid REFERENCES public.inventory_units(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (role <> 'unit_officer' OR unit_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS inventory_permissions_unique_idx
  ON public.inventory_permissions (
    user_id,
    role,
    coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE INDEX IF NOT EXISTS inventory_permissions_user_idx
  ON public.inventory_permissions (user_id, is_active, role);

-- 4. Data Induk Barang Inventaris
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_code text NOT NULL UNIQUE CHECK (char_length(trim(inventory_code)) BETWEEN 3 AND 80),
  public_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 240),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 2 AND 120),
  brand text NOT NULL DEFAULT '' CHECK (char_length(brand) <= 120),
  model text NOT NULL DEFAULT '' CHECK (char_length(model) <= 120),
  specifications text NOT NULL DEFAULT '' CHECK (char_length(specifications) <= 4000),
  serial_number text NOT NULL DEFAULT '' CHECK (char_length(serial_number) <= 120),
  purchase_year integer NOT NULL CHECK (purchase_year BETWEEN 1950 AND 2100),
  purchase_date date,
  acquisition_cost numeric(15, 2) CHECK (acquisition_cost IS NULL OR acquisition_cost >= 0),
  funding_source text NOT NULL DEFAULT '' CHECK (char_length(funding_source) <= 160),
  condition text NOT NULL CHECK (
    condition IN ('new', 'good', 'minor_damage', 'major_damage', 'lost')
  ),
  operational_status text NOT NULL DEFAULT 'active' CHECK (
    operational_status IN ('active', 'in_repair', 'archived', 'disposed')
  ),
  ownership_type text NOT NULL CHECK (
    ownership_type IN ('personal', 'faculty_unit', 'university')
  ),
  owner_unit_id uuid NOT NULL REFERENCES public.inventory_units(id) ON DELETE RESTRICT,
  room_id uuid REFERENCES public.inventory_rooms(id) ON DELETE RESTRICT,
  building_name text NOT NULL DEFAULT '' CHECK (char_length(building_name) <= 120),
  floor_name text NOT NULL DEFAULT '' CHECK (char_length(floor_name) <= 60),
  room_name text NOT NULL DEFAULT '' CHECK (char_length(room_name) <= 120),
  responsible_name text NOT NULL CHECK (char_length(trim(responsible_name)) BETWEEN 2 AND 160),
  recorded_at date NOT NULL DEFAULT CURRENT_DATE,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_by_name text NOT NULL DEFAULT '' CHECK (char_length(recorded_by_name) <= 160),
  public_notes text NOT NULL DEFAULT '' CHECK (char_length(public_notes) <= 2000),
  internal_notes text NOT NULL DEFAULT '' CHECK (char_length(internal_notes) <= 4000),
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  archive_reason text NOT NULL DEFAULT '' CHECK (char_length(archive_reason) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS inventory_items_public_token_idx
  ON public.inventory_items (public_token);

CREATE INDEX IF NOT EXISTS inventory_items_unit_status_idx
  ON public.inventory_items (owner_unit_id, operational_status, condition);

CREATE INDEX IF NOT EXISTS inventory_items_archive_created_idx
  ON public.inventory_items (is_archived, created_at DESC);

CREATE INDEX IF NOT EXISTS inventory_items_room_idx
  ON public.inventory_items (room_id);

-- 5. Dokumentasi Foto Enam Sisi Barang
CREATE TABLE IF NOT EXISTS public.inventory_item_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  side text NOT NULL CHECK (side IN ('front', 'back', 'left', 'right', 'top', 'bottom')),
  storage_key text NOT NULL CHECK (char_length(trim(storage_key)) BETWEEN 5 AND 500),
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 500),
  documented_at date NOT NULL DEFAULT CURRENT_DATE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, side)
);

CREATE INDEX IF NOT EXISTS inventory_item_photos_item_idx
  ON public.inventory_item_photos (item_id, side);

-- 6. Riwayat Kondisi & Perpindahan (Append-Only)
CREATE TABLE IF NOT EXISTS public.inventory_item_histories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  entry_kind text NOT NULL DEFAULT 'condition_location_change' CHECK (
    entry_kind IN ('initial', 'condition_location_change', 'archive_change', 'correction')
  ),
  corrects_history_id uuid REFERENCES public.inventory_item_histories(id) ON DELETE RESTRICT,
  condition_before text,
  condition_after text,
  operational_before text,
  operational_after text,
  location_before text NOT NULL DEFAULT '',
  location_after text NOT NULL DEFAULT '',
  unit_before_name text NOT NULL DEFAULT '',
  unit_after_name text NOT NULL DEFAULT '',
  reason text NOT NULL CHECK (char_length(trim(reason)) >= 3 AND char_length(reason) <= 1000),
  changed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  changed_by_name text NOT NULL DEFAULT '',
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_item_histories_item_idx
  ON public.inventory_item_histories (item_id, changed_at DESC);

-- 7. Trigger integritas: kunci kode & token publik; lindungi riwayat append-only
CREATE OR REPLACE FUNCTION public.inventory_lock_immutable_item_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.inventory_code IS DISTINCT FROM OLD.inventory_code THEN
    RAISE EXCEPTION 'Kode inventaris bersifat permanen dan tidak dapat diubah.';
  END IF;
  IF NEW.public_token IS DISTINCT FROM OLD.public_token THEN
    RAISE EXCEPTION 'Token publik inventaris bersifat permanen dan tidak dapat diubah.';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_lock_immutable_fields ON public.inventory_items;
CREATE TRIGGER trg_inventory_lock_immutable_fields
  BEFORE UPDATE ON public.inventory_items
  FOR EACH ROW
  EXECUTE FUNCTION public.inventory_lock_immutable_item_fields();

CREATE OR REPLACE FUNCTION public.inventory_prevent_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Riwayat inventaris bersifat append-only dan tidak dapat diubah atau dihapus. Gunakan prosedur koreksi tercatat.';
END;
$$;

DROP TRIGGER IF EXISTS trg_inventory_history_append_only ON public.inventory_item_histories;
CREATE TRIGGER trg_inventory_history_append_only
  BEFORE UPDATE OR DELETE ON public.inventory_item_histories
  FOR EACH ROW
  EXECUTE FUNCTION public.inventory_prevent_history_mutation();

-- 8. Fungsi Helper Otorisasi Inventaris
CREATE OR REPLACE FUNCTION public.inventory_has_access(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    _user_id IS NOT NULL
    AND (
      public.has_role(_user_id, 'super_admin')
      OR EXISTS (
        SELECT 1
        FROM public.inventory_permissions p
        WHERE p.user_id = _user_id
          AND p.is_active = true
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.inventory_is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    _user_id IS NOT NULL
    AND (
      public.has_role(_user_id, 'super_admin')
      OR EXISTS (
        SELECT 1
        FROM public.inventory_permissions p
        WHERE p.user_id = _user_id
          AND p.is_active = true
          AND p.role = 'inventory_admin'
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.inventory_can_write_unit(_user_id uuid, _unit_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    _user_id IS NOT NULL
    AND (
      public.inventory_is_admin(_user_id)
      OR EXISTS (
        SELECT 1
        FROM public.inventory_permissions p
        WHERE p.user_id = _user_id
          AND p.is_active = true
          AND p.role = 'unit_officer'
          AND p.unit_id = _unit_id
      )
    );
$$;

-- 9. RPC Publik Aman untuk QR Code Barang (Proyeksi Non-Sensitif)
CREATE OR REPLACE FUNCTION public.verify_inventory_item(_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', i.id,
    'public_token', i.public_token,
    'inventory_code', i.inventory_code,
    'name', i.name,
    'category', i.category,
    'brand', i.brand,
    'model', i.model,
    'serial_number', i.serial_number,
    'purchase_year', i.purchase_year,
    'condition', i.condition,
    'operational_status', i.operational_status,
    'ownership_type', i.ownership_type,
    'owner_unit_name', u.name,
    'owner_unit_code', u.code,
    'building_name', coalesce(r.building, i.building_name),
    'floor_name', coalesce(r.floor, i.floor_name),
    'room_name', coalesce(r.room_name, i.room_name),
    'responsible_name', i.responsible_name,
    'public_notes', i.public_notes,
    'is_archived', i.is_archived,
    'updated_at', i.updated_at,
    'photos', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'side', p.side,
            'caption', p.caption,
            'documented_at', p.documented_at
          )
          ORDER BY array_position(ARRAY['front', 'back', 'left', 'right', 'top', 'bottom'], p.side)
        )
        FROM public.inventory_item_photos p
        WHERE p.item_id = i.id
      ),
      '[]'::jsonb
    )
  )
  FROM public.inventory_items i
  JOIN public.inventory_units u ON u.id = i.owner_unit_id
  LEFT JOIN public.inventory_rooms r ON r.id = i.room_id
  WHERE i.public_token = lower(trim(_token))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.verify_inventory_item(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_inventory_item(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_inventory_photo(_photo_id uuid, _token text)
RETURNS TABLE (storage_key text, mime_type text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.storage_key, p.mime_type
  FROM public.inventory_item_photos p
  JOIN public.inventory_items i ON i.id = p.item_id
  WHERE p.id = _photo_id
    AND i.public_token = lower(trim(_token))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_inventory_photo(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_inventory_photo(uuid, text) TO anon, authenticated;

-- 10. Row Level Security (RLS)
ALTER TABLE public.inventory_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_item_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_item_histories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Inventory readers read units" ON public.inventory_units;
CREATE POLICY "Inventory readers read units" ON public.inventory_units
  FOR SELECT TO authenticated
  USING (public.inventory_has_access(auth.uid()));

DROP POLICY IF EXISTS "Inventory admins manage units" ON public.inventory_units;
CREATE POLICY "Inventory admins manage units" ON public.inventory_units
  FOR ALL TO authenticated
  USING (public.inventory_is_admin(auth.uid()))
  WITH CHECK (public.inventory_is_admin(auth.uid()));

DROP POLICY IF EXISTS "Inventory readers read rooms" ON public.inventory_rooms;
CREATE POLICY "Inventory readers read rooms" ON public.inventory_rooms
  FOR SELECT TO authenticated
  USING (public.inventory_has_access(auth.uid()));

DROP POLICY IF EXISTS "Inventory admins manage rooms" ON public.inventory_rooms;
CREATE POLICY "Inventory admins manage rooms" ON public.inventory_rooms
  FOR ALL TO authenticated
  USING (public.inventory_is_admin(auth.uid()))
  WITH CHECK (public.inventory_is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users or super admin read inventory permissions" ON public.inventory_permissions;
CREATE POLICY "Users or super admin read inventory permissions" ON public.inventory_permissions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Only super admin manages inventory permissions" ON public.inventory_permissions;
CREATE POLICY "Only super admin manages inventory permissions" ON public.inventory_permissions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Inventory readers read items" ON public.inventory_items;
CREATE POLICY "Inventory readers read items" ON public.inventory_items
  FOR SELECT TO authenticated
  USING (public.inventory_has_access(auth.uid()));

DROP POLICY IF EXISTS "Unit officers or admins insert items" ON public.inventory_items;
CREATE POLICY "Unit officers or admins insert items" ON public.inventory_items
  FOR INSERT TO authenticated
  WITH CHECK (public.inventory_can_write_unit(auth.uid(), owner_unit_id));

DROP POLICY IF EXISTS "Unit officers or admins update items" ON public.inventory_items;
CREATE POLICY "Unit officers or admins update items" ON public.inventory_items
  FOR UPDATE TO authenticated
  USING (public.inventory_can_write_unit(auth.uid(), owner_unit_id))
  WITH CHECK (public.inventory_can_write_unit(auth.uid(), owner_unit_id));

DROP POLICY IF EXISTS "Inventory readers read photos" ON public.inventory_item_photos;
CREATE POLICY "Inventory readers read photos" ON public.inventory_item_photos
  FOR SELECT TO authenticated
  USING (public.inventory_has_access(auth.uid()));

DROP POLICY IF EXISTS "Unit officers or admins manage photos" ON public.inventory_item_photos;
CREATE POLICY "Unit officers or admins manage photos" ON public.inventory_item_photos
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.inventory_items i
      WHERE i.id = item_id AND public.inventory_can_write_unit(auth.uid(), i.owner_unit_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.inventory_items i
      WHERE i.id = item_id AND public.inventory_can_write_unit(auth.uid(), i.owner_unit_id)
    )
  );

DROP POLICY IF EXISTS "Inventory readers read histories" ON public.inventory_item_histories;
CREATE POLICY "Inventory readers read histories" ON public.inventory_item_histories
  FOR SELECT TO authenticated
  USING (public.inventory_has_access(auth.uid()));

DROP POLICY IF EXISTS "Authorized officers append histories" ON public.inventory_item_histories;
CREATE POLICY "Authorized officers append histories" ON public.inventory_item_histories
  FOR INSERT TO authenticated
  WITH CHECK (
    changed_by = auth.uid()
    AND (
      entry_kind <> 'correction'
      OR public.inventory_is_admin(auth.uid())
    )
    AND EXISTS (
      SELECT 1 FROM public.inventory_items i
      WHERE i.id = item_id AND public.inventory_can_write_unit(auth.uid(), i.owner_unit_id)
    )
  );

-- 11. Storage Bucket Privat untuk Dokumentasi Enam Sisi
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'inventory-files',
  'inventory-files',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Inventory readers read inventory-files" ON storage.objects;
CREATE POLICY "Inventory readers read inventory-files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'inventory-files'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.inventory_has_access(auth.uid())
  );

DROP POLICY IF EXISTS "Inventory officers upload inventory-files" ON storage.objects;
CREATE POLICY "Inventory officers upload inventory-files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'inventory-files'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.inventory_items i
      WHERE i.id = ((storage.foldername(name))[1])::uuid
        AND public.inventory_can_write_unit(auth.uid(), i.owner_unit_id)
    )
  );

DROP POLICY IF EXISTS "Inventory officers delete inventory-files" ON storage.objects;
CREATE POLICY "Inventory officers delete inventory-files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'inventory-files'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.inventory_items i
      WHERE i.id = ((storage.foldername(name))[1])::uuid
        AND public.inventory_can_write_unit(auth.uid(), i.owner_unit_id)
    )
  );
