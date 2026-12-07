import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import type {
  InventoryCondition,
  InventoryHistoryKind,
  InventoryOperationalStatus,
  InventoryOwnershipType,
  InventoryPermissionRole,
  InventoryPhotoSide,
} from "./inventory-rules";

export type InventoryUnitRow = {
  id: string;
  code: string;
  name: string;
  unit_type: "university" | "faculty" | "unit";
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type InventoryRoomRow = {
  id: string;
  unit_id: string;
  building: string;
  floor: string;
  room_name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type InventoryPermissionRow = {
  id: string;
  user_id: string;
  role: InventoryPermissionRole;
  unit_id: string | null;
  is_active: boolean;
  granted_by: string | null;
  note: string;
  created_at: string;
  updated_at: string;
};

export type InventoryItemRow = {
  id: string;
  inventory_code: string;
  public_token: string;
  name: string;
  category: string;
  brand: string;
  model: string;
  specifications: string;
  serial_number: string;
  purchase_year: number;
  purchase_date: string | null;
  acquisition_cost: number | null;
  funding_source: string;
  condition: InventoryCondition;
  operational_status: InventoryOperationalStatus;
  ownership_type: InventoryOwnershipType;
  owner_unit_id: string;
  room_id: string | null;
  building_name: string;
  floor_name: string;
  room_name: string;
  responsible_name: string;
  recorded_at: string;
  recorded_by: string | null;
  recorded_by_name: string;
  public_notes: string;
  internal_notes: string;
  is_archived: boolean;
  archived_at: string | null;
  archived_by: string | null;
  archive_reason: string;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
};

export type InventoryItemPhotoRow = {
  id: string;
  item_id: string;
  side: InventoryPhotoSide;
  storage_key: string;
  caption: string;
  documented_at: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  file_size: number;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

export type InventoryItemHistoryRow = {
  id: string;
  item_id: string;
  entry_kind: InventoryHistoryKind;
  corrects_history_id: string | null;
  condition_before: string | null;
  condition_after: string | null;
  operational_before: string | null;
  operational_after: string | null;
  location_before: string;
  location_after: string;
  unit_before_name: string;
  unit_after_name: string;
  reason: string;
  changed_by: string;
  changed_by_name: string;
  changed_at: string;
};

type TableDef<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type InventoryDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      inventory_units: TableDef<InventoryUnitRow, "code" | "name" | "unit_type">;
      inventory_rooms: TableDef<InventoryRoomRow, "unit_id" | "building" | "room_name">;
      inventory_permissions: TableDef<InventoryPermissionRow, "user_id" | "role">;
      inventory_items: TableDef<
        InventoryItemRow,
        | "inventory_code"
        | "name"
        | "category"
        | "purchase_year"
        | "condition"
        | "ownership_type"
        | "owner_unit_id"
        | "responsible_name"
      >;
      inventory_item_photos: TableDef<
        InventoryItemPhotoRow,
        "item_id" | "side" | "storage_key" | "mime_type" | "file_size"
      >;
      inventory_item_histories: TableDef<
        InventoryItemHistoryRow,
        "item_id" | "reason" | "changed_by"
      >;
    };
    Functions: Database["public"]["Functions"] & {
      mutate_inventory_item: {
        Args: { _item_id: string; _changes: Json; _reason: string };
        Returns: InventoryItemRow;
      };
      verify_inventory_item: {
        Args: { _token: string };
        Returns: Json;
      };
      get_public_inventory_photo: {
        Args: { _photo_id: string; _token: string };
        Returns: Array<{ storage_key: string; mime_type: string }>;
      };
    };
  };
};

export function inventoryClient(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<InventoryDatabase>;
}
