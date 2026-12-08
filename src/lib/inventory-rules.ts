import { z } from "zod";
import type { PortalRole } from "./access-rules";

export const INVENTORY_BUCKET = "inventory-files";
export const MAX_INVENTORY_PHOTO_BYTES = 10 * 1024 * 1024;
export const ALLOWED_INVENTORY_PHOTO_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

export type InventoryCondition = "new" | "good" | "minor_damage" | "major_damage" | "lost";
export type InventoryOperationalStatus = "active" | "in_repair" | "archived" | "disposed";
export type InventoryOwnershipType = "personal" | "faculty_unit" | "university";
export type InventoryPhotoSide = "front" | "back" | "left" | "right" | "top" | "bottom";
export type InventoryPermissionRole = "inventory_admin" | "unit_officer" | "reader";
export type InventoryHistoryKind =
  "initial" | "condition_location_change" | "archive_change" | "correction";

export const INVENTORY_CONDITION_LABELS: Record<InventoryCondition, string> = {
  new: "Baru",
  good: "Baik / Layak Digunakan",
  minor_damage: "Rusak Ringan",
  major_damage: "Rusak Berat",
  lost: "Hilang",
};

export const INVENTORY_STATUS_LABELS: Record<InventoryOperationalStatus, string> = {
  active: "Aktif Digunakan",
  in_repair: "Dalam Perbaikan",
  archived: "Diarsipkan",
  disposed: "Dihapuskan",
};

export const INVENTORY_OWNERSHIP_LABELS: Record<InventoryOwnershipType, string> = {
  personal: "Perorangan",
  faculty_unit: "Fakultas / Unit",
  university: "Universitas",
};

export const INVENTORY_PHOTO_SIDES: Array<{
  side: InventoryPhotoSide;
  label: string;
  hint: string;
}> = [
  { side: "front", label: "1. Sisi Depan", hint: "Tampak muka utama & nomor seri/merk" },
  {
    side: "back",
    label: "2. Sisi Belakang",
    hint: "Port, label spesifikasi, atau bagian belakang",
  },
  { side: "left", label: "3. Sisi Kiri", hint: "Profil samping kiri barang" },
  { side: "right", label: "4. Sisi Kanan", hint: "Profil samping kanan barang" },
  { side: "top", label: "5. Sisi Atas", hint: "Permukaan atas barang" },
  { side: "bottom", label: "6. Sisi Bawah", hint: "Alas, kaki, atau bagian bawah barang" },
];

export const INVENTORY_PERMISSION_ROLE_LABELS: Record<InventoryPermissionRole, string> = {
  inventory_admin: "Admin Inventaris",
  unit_officer: "Petugas Inventaris Fakultas/Unit",
  reader: "Pengguna Pembaca",
};

export const INVENTORY_UNIT_TYPE_LABELS: Record<"university" | "faculty" | "unit", string> = {
  university: "Universitas",
  faculty: "Fakultas",
  unit: "Unit / Biro / Lab",
};

export function isInventorySchemaMissingError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42883" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function")
  );
}

export type InventoryAccessContext = {
  canAccess: boolean;
  isSuperAdmin: boolean;
  isInventoryAdmin: boolean;
  canManagePermissions: boolean;
  officerUnitIds: string[];
  roleLabel: string;
};

export function resolveInventoryAccess(params: {
  roles: readonly PortalRole[];
  permissions: ReadonlyArray<{
    role: InventoryPermissionRole;
    unit_id: string | null;
    is_active: boolean;
  }>;
}): InventoryAccessContext {
  const isSuperAdmin = params.roles.includes("super_admin");
  const activePerms = params.permissions.filter((p) => p.is_active);
  const isInventoryAdmin = isSuperAdmin || activePerms.some((p) => p.role === "inventory_admin");
  const officerUnitIds = Array.from(
    new Set(
      activePerms
        .filter((p) => p.role === "unit_officer" && Boolean(p.unit_id))
        .map((p) => p.unit_id as string),
    ),
  );
  const isReader = activePerms.some((p) => p.role === "reader");
  const canAccess = isInventoryAdmin || officerUnitIds.length > 0 || isReader;

  const roleLabel = isSuperAdmin
    ? "Super Admin & Admin Inventaris"
    : isInventoryAdmin
      ? "Admin Inventaris"
      : officerUnitIds.length > 0
        ? "Petugas Inventaris Unit"
        : isReader
          ? "Pengguna Pembaca"
          : "Tidak Ada Akses";

  return {
    canAccess,
    isSuperAdmin,
    isInventoryAdmin,
    canManagePermissions: isSuperAdmin,
    officerUnitIds,
    roleLabel,
  };
}

export function canWriteInventoryUnit(
  access: InventoryAccessContext,
  unitId: string | null | undefined,
): boolean {
  if (!access.canAccess) return false;
  if (access.isInventoryAdmin) return true;
  if (!unitId) return false;
  return access.officerUnitIds.includes(unitId);
}

export function isValidImageMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.byteLength < 12) return false;
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    const riff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const webp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    return riff && webp;
  }
  return false;
}

export function extensionForPhotoMime(mimeType: string): "jpg" | "png" | "webp" {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

export function generateInventoryCode(params: {
  unitCode: string;
  year: number;
  existingCodes: readonly string[];
}): string {
  const cleanUnit =
    params.unitCode
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, "")
      .slice(0, 12) || "UMK";
  const year = Math.min(2100, Math.max(1950, Math.trunc(params.year) || new Date().getFullYear()));
  const prefix = `INV-${cleanUnit}-${year}-`;
  const used = new Set(params.existingCodes.map((c) => c.trim().toUpperCase()));
  let seq = 1;
  while (used.has(`${prefix}${String(seq).padStart(4, "0")}`)) {
    seq += 1;
  }
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

export function buildInventoryPublicUrl(origin: string, publicToken: string): string {
  const base = origin.replace(/\/+$/, "");
  return `${base}/inventaris/${publicToken.trim().toLowerCase()}`;
}

export type InventoryItemLike = {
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
  recorded_by_name: string;
  public_notes: string;
  internal_notes: string;
  is_archived: boolean;
  updated_at: string;
};

export type InventoryUnitLike = {
  id: string;
  code: string;
  name: string;
  unit_type: "university" | "faculty" | "unit";
  is_active: boolean;
};

export type InventoryRoomLike = {
  id: string;
  unit_id: string;
  building: string;
  floor: string;
  room_name: string;
  is_active: boolean;
};

export type InventoryPhotoLike = {
  id: string;
  item_id: string;
  side: InventoryPhotoSide;
  caption: string;
  documented_at: string;
  updated_at?: string | undefined;
};

export type PublicInventoryItem = {
  id: string;
  public_token: string;
  inventory_code: string;
  name: string;
  category: string;
  brand: string;
  model: string;
  serial_number: string;
  purchase_year: number;
  condition: InventoryCondition;
  operational_status: InventoryOperationalStatus;
  ownership_type: InventoryOwnershipType;
  owner_unit_name: string;
  owner_unit_code: string;
  building_name: string;
  floor_name: string;
  room_name: string;
  responsible_name: string;
  public_notes: string;
  is_archived: boolean;
  updated_at: string;
  photos: Array<{
    id: string;
    side: InventoryPhotoSide;
    caption: string;
    documented_at: string;
    updated_at?: string | undefined;
  }>;
};

export function publicInventoryPhotoUrl(
  photo: { id: string; updated_at?: string | null | undefined },
  publicToken: string,
): string {
  const base = `/api/public/inventory-photo/${photo.id}?token=${encodeURIComponent(publicToken)}`;
  return photo.updated_at ? `${base}&v=${encodeURIComponent(photo.updated_at)}` : base;
}

export function projectPublicInventoryItem(params: {
  item: InventoryItemLike;
  unit: InventoryUnitLike | null | undefined;
  room: InventoryRoomLike | null | undefined;
  photos: readonly InventoryPhotoLike[];
}): PublicInventoryItem {
  const { item, unit, room, photos } = params;
  const sideOrder = INVENTORY_PHOTO_SIDES.map((s) => s.side);
  const sortedPhotos = photos
    .filter((p) => p.item_id === item.id)
    .sort((a, b) => sideOrder.indexOf(a.side) - sideOrder.indexOf(b.side))
    .map((p) => ({
      id: p.id,
      side: p.side,
      caption: p.caption,
      documented_at: p.documented_at,
      ...(p.updated_at ? { updated_at: p.updated_at } : {}),
    }));

  return {
    id: item.id,
    public_token: item.public_token,
    inventory_code: item.inventory_code,
    name: item.name,
    category: item.category,
    brand: item.brand,
    model: item.model,
    serial_number: item.serial_number,
    purchase_year: item.purchase_year,
    condition: item.condition,
    operational_status: item.operational_status,
    ownership_type: item.ownership_type,
    owner_unit_name: unit?.name ?? "Unit Kampus",
    owner_unit_code: unit?.code ?? "-",
    building_name: room?.building ?? item.building_name,
    floor_name: room?.floor ?? item.floor_name,
    room_name: room?.room_name ?? item.room_name,
    responsible_name: item.responsible_name,
    public_notes: item.public_notes,
    is_archived: item.is_archived,
    updated_at: item.updated_at,
    photos: sortedPhotos,
  };
}

export type InventoryDashboardStats = {
  total: number;
  newCount: number;
  goodCount: number;
  minorDamageCount: number;
  majorDamageCount: number;
  inRepairCount: number;
  lostCount: number;
  disposedCount: number;
  archivedCount: number;
  completeSixPhotosCount: number;
  incompletePhotosCount: number;
  byUnit: Array<{
    unitId: string;
    unitCode: string;
    unitName: string;
    unitType: "university" | "faculty" | "unit";
    total: number;
    usableCount: number;
    minorDamageCount: number;
    majorDamageCount: number;
    inRepairCount: number;
    lostCount: number;
    disposedCount: number;
    completePhotosCount: number;
  }>;
  byLocation: Array<{
    key: string;
    unitName: string;
    building: string;
    floor: string;
    roomName: string;
    total: number;
    inRepairCount: number;
    damagedOrLostCount: number;
  }>;
};

export function computeInventoryDashboardStats(params: {
  items: readonly InventoryItemLike[];
  units: readonly InventoryUnitLike[];
  rooms: readonly InventoryRoomLike[];
  photos: readonly InventoryPhotoLike[];
}): InventoryDashboardStats {
  const unitMap = new Map(params.units.map((u) => [u.id, u]));
  const roomMap = new Map(params.rooms.map((r) => [r.id, r]));
  const photoCountByItem = new Map<string, number>();
  for (const photo of params.photos) {
    photoCountByItem.set(photo.item_id, (photoCountByItem.get(photo.item_id) ?? 0) + 1);
  }

  let newCount = 0;
  let goodCount = 0;
  let minorDamageCount = 0;
  let majorDamageCount = 0;
  let inRepairCount = 0;
  let lostCount = 0;
  let disposedCount = 0;
  let archivedCount = 0;
  let completeSixPhotosCount = 0;

  const unitBuckets = new Map<
    string,
    {
      unitId: string;
      unitCode: string;
      unitName: string;
      unitType: "university" | "faculty" | "unit";
      total: number;
      usableCount: number;
      minorDamageCount: number;
      majorDamageCount: number;
      inRepairCount: number;
      lostCount: number;
      disposedCount: number;
      completePhotosCount: number;
    }
  >();

  const locationBuckets = new Map<
    string,
    {
      key: string;
      unitName: string;
      building: string;
      floor: string;
      roomName: string;
      total: number;
      inRepairCount: number;
      damagedOrLostCount: number;
    }
  >();

  for (const item of params.items) {
    const photosCount = photoCountByItem.get(item.id) ?? 0;
    if (photosCount >= 6) completeSixPhotosCount += 1;

    if (item.operational_status === "disposed") disposedCount += 1;
    if (item.is_archived || item.operational_status === "archived") archivedCount += 1;
    if (item.operational_status === "in_repair") inRepairCount += 1;

    if (item.operational_status !== "disposed") {
      if (item.condition === "new") newCount += 1;
      else if (item.condition === "good") goodCount += 1;
      else if (item.condition === "minor_damage") minorDamageCount += 1;
      else if (item.condition === "major_damage") majorDamageCount += 1;
      else if (item.condition === "lost") lostCount += 1;
    }

    const unit = unitMap.get(item.owner_unit_id);
    const uKey = item.owner_unit_id;
    const uBucket = unitBuckets.get(uKey) ?? {
      unitId: uKey,
      unitCode: unit?.code ?? "-",
      unitName: unit?.name ?? "Unit Lainnya",
      unitType: unit?.unit_type ?? "unit",
      total: 0,
      usableCount: 0,
      minorDamageCount: 0,
      majorDamageCount: 0,
      inRepairCount: 0,
      lostCount: 0,
      disposedCount: 0,
      completePhotosCount: 0,
    };
    uBucket.total += 1;
    if (photosCount >= 6) uBucket.completePhotosCount += 1;
    if (item.operational_status === "disposed") uBucket.disposedCount += 1;
    if (item.operational_status === "in_repair") uBucket.inRepairCount += 1;
    if (item.operational_status !== "disposed") {
      if (item.condition === "new" || item.condition === "good") uBucket.usableCount += 1;
      if (item.condition === "minor_damage") uBucket.minorDamageCount += 1;
      if (item.condition === "major_damage") uBucket.majorDamageCount += 1;
      if (item.condition === "lost") uBucket.lostCount += 1;
    }
    unitBuckets.set(uKey, uBucket);

    const room = item.room_id ? roomMap.get(item.room_id) : undefined;
    const building = (room?.building ?? item.building_name).trim() || "Gedung Belum Ditentukan";
    const floor = (room?.floor ?? item.floor_name).trim() || "-";
    const roomName = (room?.room_name ?? item.room_name).trim() || "Ruangan Belum Ditentukan";
    const locKey = `${uKey}::${building.toLowerCase()}::${floor.toLowerCase()}::${roomName.toLowerCase()}`;
    const locBucket = locationBuckets.get(locKey) ?? {
      key: locKey,
      unitName: unit?.name ?? "Unit Lainnya",
      building,
      floor,
      roomName,
      total: 0,
      inRepairCount: 0,
      damagedOrLostCount: 0,
    };
    locBucket.total += 1;
    if (item.operational_status === "in_repair") locBucket.inRepairCount += 1;
    if (
      item.condition === "minor_damage" ||
      item.condition === "major_damage" ||
      item.condition === "lost"
    ) {
      locBucket.damagedOrLostCount += 1;
    }
    locationBuckets.set(locKey, locBucket);
  }

  return {
    total: params.items.length,
    newCount,
    goodCount,
    minorDamageCount,
    majorDamageCount,
    inRepairCount,
    lostCount,
    disposedCount,
    archivedCount,
    completeSixPhotosCount,
    incompletePhotosCount: params.items.length - completeSixPhotosCount,
    byUnit: Array.from(unitBuckets.values()).sort((a, b) =>
      a.unitName.localeCompare(b.unitName, "id-ID"),
    ),
    byLocation: Array.from(locationBuckets.values()).sort((a, b) =>
      `${a.unitName} ${a.building} ${a.roomName}`.localeCompare(
        `${b.unitName} ${b.building} ${b.roomName}`,
        "id-ID",
      ),
    ),
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildInventoryCsvContent(params: {
  items: readonly InventoryItemLike[];
  units: readonly InventoryUnitLike[];
  rooms: readonly InventoryRoomLike[];
  photos: readonly InventoryPhotoLike[];
}): string {
  const unitMap = new Map(params.units.map((u) => [u.id, u]));
  const roomMap = new Map(params.rooms.map((r) => [r.id, r]));
  const photoCountByItem = new Map<string, number>();
  for (const p of params.photos) {
    photoCountByItem.set(p.item_id, (photoCountByItem.get(p.item_id) ?? 0) + 1);
  }

  const headers = [
    "Kode Inventaris",
    "Nama Barang",
    "Kategori",
    "Merek",
    "Model",
    "Nomor Seri",
    "Tahun Pembelian",
    "Harga Perolehan",
    "Sumber Dana",
    "Kondisi",
    "Status Operasional",
    "Kepemilikan",
    "Fakultas / Unit",
    "Gedung",
    "Lantai",
    "Ruangan",
    "Penanggung Jawab",
    "Kelengkapan Foto (dari 6)",
    "Tanggal Pendataan",
    "Petugas Pendata",
    "Arsip",
  ];

  const rows = params.items.map((item) => {
    const unit = unitMap.get(item.owner_unit_id);
    const room = item.room_id ? roomMap.get(item.room_id) : undefined;
    const photosCount = photoCountByItem.get(item.id) ?? 0;
    return [
      item.inventory_code,
      item.name,
      item.category,
      item.brand,
      item.model,
      item.serial_number,
      item.purchase_year,
      item.acquisition_cost ?? "",
      item.funding_source,
      INVENTORY_CONDITION_LABELS[item.condition] ?? item.condition,
      INVENTORY_STATUS_LABELS[item.operational_status] ?? item.operational_status,
      INVENTORY_OWNERSHIP_LABELS[item.ownership_type] ?? item.ownership_type,
      unit?.name ?? "",
      room?.building ?? item.building_name,
      room?.floor ?? item.floor_name,
      room?.room_name ?? item.room_name,
      item.responsible_name,
      `${photosCount}/6`,
      item.recorded_at,
      item.recorded_by_name,
      item.is_archived ? "Diarsipkan" : "Aktif",
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return `\uFEFF${[headers.map(escapeCsvCell).join(","), ...rows].join("\r\n")}`;
}

export const inventoryUnitSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .min(2, "Kode unit minimal 2 karakter.")
    .max(24)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Nama fakultas/unit minimal 2 karakter.").max(160),
  unit_type: z.enum(["university", "faculty", "unit"]),
  is_active: z.boolean().default(true),
});

export const inventoryRoomSchema = z.object({
  id: z.string().uuid().optional(),
  unit_id: z.string().uuid("Pilih fakultas atau unit yang sah."),
  building: z.string().trim().min(1, "Nama gedung wajib diisi.").max(120),
  floor: z.string().trim().max(60).default(""),
  room_name: z.string().trim().min(1, "Nama ruangan wajib diisi.").max(120),
  is_active: z.boolean().default(true),
});

export const inventoryPermissionSchema = z
  .object({
    user_id: z.string().uuid("Pilih pengguna yang sah."),
    role: z.enum(["inventory_admin", "unit_officer", "reader"]),
    unit_id: z.string().uuid().nullable().optional().default(null),
    is_active: z.boolean().default(true),
    note: z.string().trim().max(500).default(""),
  })
  .refine((v) => v.role !== "unit_officer" || Boolean(v.unit_id), {
    message: "Petugas inventaris fakultas/unit wajib memilih unit kewenangan.",
    path: ["unit_id"],
  });

export const createInventoryItemSchema = z.object({
  inventory_code: z
    .string()
    .trim()
    .min(3, "Kode inventaris minimal 3 karakter.")
    .max(80)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Nama barang minimal 2 karakter.").max(240),
  category: z.string().trim().min(2, "Kategori wajib diisi.").max(120),
  brand: z.string().trim().max(120).default(""),
  model: z.string().trim().max(120).default(""),
  specifications: z.string().trim().max(4000).default(""),
  serial_number: z.string().trim().max(120).default(""),
  purchase_year: z.coerce.number().int().min(1950).max(2100),
  purchase_date: z
    .string()
    .trim()
    .regex(/^$|^\d{4}-\d{2}-\d{2}$/, "Format tanggal pembelian tidak valid.")
    .nullable()
    .optional()
    .default(null),
  acquisition_cost: z.coerce.number().min(0).max(999999999999).nullable().optional().default(null),
  funding_source: z.string().trim().max(160).default(""),
  condition: z.enum(["new", "good", "minor_damage", "major_damage", "lost"]),
  operational_status: z.enum(["active", "in_repair", "archived", "disposed"]).default("active"),
  ownership_type: z.enum(["personal", "faculty_unit", "university"]),
  owner_unit_id: z.string().uuid("Pilih fakultas/unit pemilik."),
  room_id: z.string().uuid().nullable().optional().default(null),
  building_name: z.string().trim().max(120).default(""),
  floor_name: z.string().trim().max(60).default(""),
  room_name: z.string().trim().max(120).default(""),
  responsible_name: z.string().trim().min(2, "Nama penanggung jawab wajib diisi.").max(160),
  recorded_at: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal pendataan wajib diisi.")
    .optional(),
  public_notes: z.string().trim().max(2000).default(""),
  internal_notes: z.string().trim().max(4000).default(""),
  initial_reason: z.string().trim().max(500).default("Pendataan awal barang inventaris."),
});

/** General edit excludes immutable inventory_code and audited condition/status/location fields. */
export const updateInventoryItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2, "Nama barang minimal 2 karakter.").max(240),
  category: z.string().trim().min(2, "Kategori wajib diisi.").max(120),
  brand: z.string().trim().max(120).default(""),
  model: z.string().trim().max(120).default(""),
  specifications: z.string().trim().max(4000).default(""),
  serial_number: z.string().trim().max(120).default(""),
  purchase_year: z.coerce.number().int().min(1950).max(2100),
  purchase_date: z
    .string()
    .trim()
    .regex(/^$|^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  acquisition_cost: z.coerce.number().min(0).max(999999999999).nullable().optional().default(null),
  funding_source: z.string().trim().max(160).default(""),
  ownership_type: z.enum(["personal", "faculty_unit", "university"]),
  responsible_name: z.string().trim().min(2, "Nama penanggung jawab wajib diisi.").max(160),
  recorded_at: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/),
  public_notes: z.string().trim().max(2000).default(""),
  internal_notes: z.string().trim().max(4000).default(""),
});

export const recordInventoryMutationSchema = z.object({
  item_id: z.string().uuid(),
  condition: z.enum(["new", "good", "minor_damage", "major_damage", "lost"]),
  operational_status: z.enum(["active", "in_repair", "archived", "disposed"]),
  owner_unit_id: z.string().uuid(),
  room_id: z.string().uuid().nullable().optional().default(null),
  building_name: z.string().trim().max(120).default(""),
  floor_name: z.string().trim().max(60).default(""),
  room_name: z.string().trim().max(120).default(""),
  reason: z.string().trim().min(3, "Alasan perubahan minimal 3 karakter.").max(1000),
});

export const archiveInventoryItemSchema = z.object({
  item_id: z.string().uuid(),
  action: z.enum(["archive", "dispose", "restore"]),
  reason: z.string().trim().min(3, "Alasan arsip/penghapusan minimal 3 karakter.").max(1000),
});

export const correctInventoryHistorySchema = z.object({
  item_id: z.string().uuid(),
  corrects_history_id: z.string().uuid(),
  condition_after: z
    .enum(["new", "good", "minor_damage", "major_damage", "lost"])
    .nullable()
    .optional(),
  operational_after: z.enum(["active", "in_repair", "archived", "disposed"]).nullable().optional(),
  location_after: z.string().trim().max(400).default(""),
  reason: z.string().trim().min(5, "Catatan koreksi minimal 5 karakter.").max(1000),
});

export const uploadInventoryPhotoSchema = z.object({
  item_id: z.string().uuid(),
  side: z.enum(["front", "back", "left", "right", "top", "bottom"]),
  mime_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  base64: z.string().min(1),
  caption: z.string().trim().max(500).default(""),
  documented_at: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal dokumentasi tidak valid."),
});
