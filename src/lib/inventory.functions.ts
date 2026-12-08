import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import type { PortalRole } from "./access-rules";
import { createPublicPortalClient } from "./portal-data.server";
import { getSupabaseAdmin } from "./supabase-admin.server";
import {
  inventoryClient,
  type InventoryItemHistoryRow,
  type InventoryItemPhotoRow,
  type InventoryItemRow,
  type InventoryPermissionRow,
  type InventoryRoomRow,
  type InventoryUnitRow,
} from "./inventory-database";
import {
  ALLOWED_INVENTORY_PHOTO_MIMES,
  archiveInventoryItemSchema,
  canWriteInventoryUnit,
  correctInventoryHistorySchema,
  createInventoryItemSchema,
  extensionForPhotoMime,
  INVENTORY_BUCKET,
  inventoryPermissionSchema,
  inventoryRoomSchema,
  inventoryUnitSchema,
  isInventorySchemaMissingError,
  isValidImageMagicBytes,
  MAX_INVENTORY_PHOTO_BYTES,
  projectPublicInventoryItem,
  recordInventoryMutationSchema,
  resolveInventoryAccess,
  updateInventoryItemSchema,
  uploadInventoryPhotoSchema,
  type InventoryAccessContext,
  type PublicInventoryItem,
} from "./inventory-rules";

export type InventoryAssignableUser = {
  user_id: string;
  display_name: string;
  username: string | null;
  portal_role: PortalRole | null;
};

export type InventoryPermissionWithUser = InventoryPermissionRow & {
  user_name: string;
  username: string | null;
  unit_name: string | null;
};

export type InventoryWorkspaceData = {
  schemaReady: boolean;
  access: InventoryAccessContext;
  units: InventoryUnitRow[];
  rooms: InventoryRoomRow[];
  items: InventoryItemRow[];
  photos: InventoryItemPhotoRow[];
  histories: InventoryItemHistoryRow[];
  permissions: InventoryPermissionWithUser[];
  assignableUsers: InventoryAssignableUser[];
};

const EMPTY_ACCESS: InventoryAccessContext = {
  canAccess: false,
  isSuperAdmin: false,
  isInventoryAdmin: false,
  canManagePermissions: false,
  officerUnitIds: [],
  roleLabel: "Tidak Ada Akses",
};

function formatLocationLabel(building: string, floor: string, roomName: string): string {
  const parts = [building.trim(), floor.trim(), roomName.trim()].filter(Boolean);
  return parts.join(" · ") || "-";
}

async function resolveActorContext(db: SupabaseClient<Database>, userId: string) {
  const idb = inventoryClient(db);
  const [rolesResult, permsResult, profileResult] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", userId),
    idb
      .from("inventory_permissions")
      .select("id,user_id,role,unit_id,is_active,granted_by,note,created_at,updated_at")
      .eq("user_id", userId)
      .eq("is_active", true),
    db.from("profiles").select("display_name,username").eq("user_id", userId).maybeSingle(),
  ]);

  if (rolesResult.error) {
    throw new Error("Peran portal belum dapat diverifikasi.");
  }

  const roles = (rolesResult.data ?? []).map((r) => r.role) as PortalRole[];
  if (permsResult.error && isInventorySchemaMissingError(permsResult.error)) {
    return {
      schemaReady: false as const,
      roles,
      access: EMPTY_ACCESS,
      actorName: profileResult.data?.display_name || "Petugas",
    };
  }
  if (permsResult.error) {
    throw new Error("Hak akses inventaris belum dapat diverifikasi.");
  }

  const access = resolveInventoryAccess({
    roles,
    permissions: (permsResult.data ?? []).map((p) => ({
      role: p.role,
      unit_id: p.unit_id,
      is_active: p.is_active,
    })),
  });

  return {
    schemaReady: true as const,
    roles,
    access,
    actorName: profileResult.data?.display_name?.trim() || "Petugas",
  };
}

async function writeInventoryAudit(
  db: SupabaseClient<Database>,
  actorId: string,
  action: string,
  entityId: string,
  details: Record<string, unknown>,
) {
  const admin = await getSupabaseAdmin();
  const writer = admin ?? db;
  await writer
    .from("audit_logs")
    .insert({
      actor_id: actorId,
      action,
      entity: "inventory_items",
      entity_id: entityId,
      summary: JSON.stringify(details).slice(0, 500),
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

async function ensureInventoryBucket(admin: SupabaseClient<Database> | null) {
  if (!admin) return;
  const existing = await admin.storage.getBucket(INVENTORY_BUCKET);
  if (!existing.error && existing.data) return;
  await admin.storage.createBucket(INVENTORY_BUCKET, {
    public: false,
    fileSizeLimit: MAX_INVENTORY_PHOTO_BYTES,
    allowedMimeTypes: [...ALLOWED_INVENTORY_PHOTO_MIMES],
  });
}

async function resolveLocationForUnit(
  idb: ReturnType<typeof inventoryClient>,
  ownerUnitId: string,
  roomId: string | null,
  buildingName: string,
  floorName: string,
  roomName: string,
): Promise<{
  room_id: string | null;
  building_name: string;
  floor_name: string;
  room_name: string;
}> {
  if (roomId) {
    const { data: room, error } = await idb
      .from("inventory_rooms")
      .select("id,unit_id,building,floor,room_name,is_active")
      .eq("id", roomId)
      .maybeSingle();
    if (error || !room) {
      throw new Error("Ruangan inventaris yang dipilih tidak ditemukan.");
    }
    if (room.unit_id !== ownerUnitId) {
      throw new Error("Ruangan yang dipilih tidak berada pada fakultas/unit pemilik barang.");
    }
    return {
      room_id: room.id,
      building_name: room.building,
      floor_name: room.floor,
      room_name: room.room_name,
    };
  }
  return {
    room_id: null,
    building_name: buildingName.trim(),
    floor_name: floorName.trim(),
    room_name: roomName.trim(),
  };
}

export const getInventoryWorkspace = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }): Promise<InventoryWorkspaceData> => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady) {
      return {
        schemaReady: false,
        access: {
          ...EMPTY_ACCESS,
          isSuperAdmin: actor.roles.includes("super_admin"),
        },
        units: [],
        rooms: [],
        items: [],
        photos: [],
        histories: [],
        permissions: [],
        assignableUsers: [],
      };
    }

    if (!actor.access.canAccess) {
      throw new Error("Anda belum memiliki izin akses modul Inventaris Barang Kampus.");
    }

    const admin = await getSupabaseAdmin();
    const readerDb = context.supabase;
    const idb = inventoryClient(readerDb);

    const [unitsRes, roomsRes, itemsRes, photosRes, historiesRes] = await Promise.all([
      idb.from("inventory_units").select("*").order("unit_type").order("name"),
      idb.from("inventory_rooms").select("*").order("building").order("room_name"),
      idb
        .from("inventory_items")
        .select("*")
        .order("created_at", { ascending: false })
        .range(0, 4999),
      idb.from("inventory_item_photos").select("*").order("created_at").range(0, 9999),
      idb
        .from("inventory_item_histories")
        .select("*")
        .order("changed_at", { ascending: false })
        .range(0, 9999),
    ]);

    const firstError =
      unitsRes.error || roomsRes.error || itemsRes.error || photosRes.error || historiesRes.error;
    if (firstError) {
      if (isInventorySchemaMissingError(firstError)) {
        return {
          schemaReady: false,
          access: actor.access,
          units: [],
          rooms: [],
          items: [],
          photos: [],
          histories: [],
          permissions: [],
          assignableUsers: [],
        };
      }
      throw new Error("Data inventaris kampus belum dapat dimuat.");
    }

    const units = unitsRes.data ?? [];
    const unitMap = new Map(units.map((u) => [u.id, u.name]));

    let permissions: InventoryPermissionWithUser[] = [];
    let assignableUsers: InventoryAssignableUser[] = [];

    if (actor.access.isSuperAdmin) {
      const [permsListRes, profilesListRes, rolesListRes] = await Promise.all([
        idb.from("inventory_permissions").select("*").order("created_at", { ascending: false }),
        readerDb
          .from("profiles")
          .select("user_id,display_name,username")
          .order("display_name")
          .range(0, 1999),
        readerDb.from("user_roles").select("user_id,role").range(0, 4999),
      ]);

      if (permsListRes.error) {
        throw new Error("Daftar kewenangan petugas inventaris belum dapat dimuat.");
      }

      const roleByUser = new Map<string, PortalRole>();
      const rolePriority: PortalRole[] = ["super_admin", "admin", "tendik", "lecturer", "student"];
      for (const r of rolesListRes.data ?? []) {
        const current = roleByUser.get(r.user_id);
        const candidate = r.role as PortalRole;
        if (!current || rolePriority.indexOf(candidate) < rolePriority.indexOf(current)) {
          roleByUser.set(r.user_id, candidate);
        }
      }

      const profileMap = new Map(
        (profilesListRes.data ?? []).map((p) => [
          p.user_id,
          { display_name: p.display_name || "Pengguna", username: p.username },
        ]),
      );

      permissions = (permsListRes.data ?? []).map((perm) => {
        const p = profileMap.get(perm.user_id);
        return {
          ...perm,
          user_name: p?.display_name ?? perm.user_id,
          username: p?.username ?? null,
          unit_name: perm.unit_id ? (unitMap.get(perm.unit_id) ?? null) : null,
        };
      });

      assignableUsers = (profilesListRes.data ?? []).map((p) => ({
        user_id: p.user_id,
        display_name: p.display_name || p.username || "Pengguna",
        username: p.username,
        portal_role: roleByUser.get(p.user_id) ?? null,
      }));
    }

    return {
      schemaReady: true,
      access: actor.access,
      units,
      rooms: roomsRes.data ?? [],
      items: itemsRes.data ?? [],
      photos: photosRes.data ?? [],
      histories: historiesRes.data ?? [],
      permissions,
      assignableUsers,
    };
  });

export const saveInventoryUnit = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => inventoryUnitSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isInventoryAdmin) {
      throw new Error("Hanya Admin Inventaris atau Super Admin yang dapat mengelola unit.");
    }

    const admin = await getSupabaseAdmin();
    const idb = inventoryClient(admin ?? context.supabase);

    const { data: duplicates, error: duplicateError } = await idb
      .from("inventory_units")
      .select("id")
      .ilike("code", data.code)
      .limit(10);
    if (duplicateError) {
      throw new Error(`Kode unit belum dapat diperiksa: ${duplicateError.message}`);
    }
    if ((duplicates ?? []).some((unit) => unit.id !== data.id)) {
      throw new Error("Kode fakultas/unit sudah digunakan oleh unit lain.");
    }

    const payload = {
      code: data.code,
      name: data.name,
      unit_type: data.unit_type,
      is_active: data.is_active,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await idb
        .from("inventory_units")
        .update(payload)
        .eq("id", data.id)
        .select("*")
        .single();
      if (error) {
        throw new Error(`Unit belum dapat diperbarui: ${error.message}`);
      }
      return { unit: updated };
    }

    const { data: inserted, error } = await idb
      .from("inventory_units")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      throw new Error(`Unit baru belum dapat disimpan: ${error.message}`);
    }
    return { unit: inserted };
  });

export const saveInventoryRoom = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => inventoryRoomSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isInventoryAdmin) {
      throw new Error("Hanya Admin Inventaris atau Super Admin yang dapat mengelola ruangan.");
    }

    const admin = await getSupabaseAdmin();
    const idb = inventoryClient(admin ?? context.supabase);

    const { data: selectedUnit, error: unitError } = await idb
      .from("inventory_units")
      .select("id,is_active")
      .eq("id", data.unit_id)
      .maybeSingle();
    if (unitError) throw new Error(`Unit pemilik ruangan gagal diperiksa: ${unitError.message}`);
    if (!selectedUnit || !selectedUnit.is_active) {
      throw new Error("Pilih fakultas/unit yang masih aktif sebelum membuat ruangan.");
    }

    const payload = {
      unit_id: data.unit_id,
      building: data.building,
      floor: data.floor,
      room_name: data.room_name,
      is_active: data.is_active,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: updated, error } = await idb
        .from("inventory_rooms")
        .update(payload)
        .eq("id", data.id)
        .select("*")
        .single();
      if (error) {
        if (error.code === "23505") {
          throw new Error("Kombinasi unit, gedung, lantai, dan ruangan tersebut sudah ada.");
        }
        throw new Error(`Ruangan belum dapat diperbarui: ${error.message}`);
      }
      return { room: updated };
    }

    const { data: inserted, error } = await idb
      .from("inventory_rooms")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") {
        throw new Error("Kombinasi unit, gedung, lantai, dan ruangan tersebut sudah ada.");
      }
      throw new Error(`Ruangan baru belum dapat disimpan: ${error.message}`);
    }
    return { room: inserted };
  });

export const deleteInventoryUnit = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isInventoryAdmin) {
      throw new Error("Hanya Admin Inventaris atau Super Admin yang dapat menghapus master unit.");
    }
    const admin = await getSupabaseAdmin();
    const idb = inventoryClient(admin ?? context.supabase);
    const [items, rooms, permissions] = await Promise.all([
      idb.from("inventory_items").select("id", { count: "exact", head: true }).eq("owner_unit_id", data.id),
      idb.from("inventory_rooms").select("id", { count: "exact", head: true }).eq("unit_id", data.id),
      idb.from("inventory_permissions").select("id", { count: "exact", head: true }).eq("unit_id", data.id),
    ]);
    if (items.error || rooms.error || permissions.error) throw new Error("Relasi master unit belum dapat diperiksa.");
    if ((items.count ?? 0) > 0 || (rooms.count ?? 0) > 0 || (permissions.count ?? 0) > 0) {
      throw new Error("Unit tidak dapat dihapus karena masih digunakan oleh barang, gedung/ruangan, atau kewenangan inventaris. Pindahkan atau hapus relasi tersebut terlebih dahulu.");
    }
    const { error } = await idb.from("inventory_units").delete().eq("id", data.id);
    if (error) throw new Error("Master fakultas/unit belum dapat dihapus.");
    await writeInventoryAudit(context.supabase, context.userId, "delete_inventory_unit", data.id, {});
    return { deleted: true };
  });

export const deleteInventoryRoom = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isInventoryAdmin) {
      throw new Error("Hanya Admin Inventaris atau Super Admin yang dapat menghapus master gedung/ruangan.");
    }
    const admin = await getSupabaseAdmin();
    const idb = inventoryClient(admin ?? context.supabase);
    const { data: room, error: roomError } = await idb.from("inventory_rooms").select("id,building,room_name").eq("id", data.id).maybeSingle();
    if (roomError || !room) throw new Error("Data gedung/ruangan tidak ditemukan.");
    const { count, error: itemError } = await idb.from("inventory_items").select("id", { count: "exact", head: true }).eq("room_id", data.id);
    if (itemError) throw new Error("Relasi barang pada ruangan belum dapat diperiksa.");
    if ((count ?? 0) > 0) throw new Error("Lokasi tidak dapat dihapus karena masih digunakan oleh barang inventaris. Pindahkan barang ke lokasi lain terlebih dahulu.");
    const { error } = await idb.from("inventory_rooms").delete().eq("id", data.id);
    if (error) throw new Error("Master gedung/ruangan belum dapat dihapus.");
    await writeInventoryAudit(context.supabase, context.userId, "delete_inventory_room", data.id, { building: room.building, room_name: room.room_name });
    return { deleted: true };
  });

export const deleteInventoryPermission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat menghapus data kewenangan inventaris.");
    }
    const admin = await getSupabaseAdmin();
    const idb = inventoryClient(admin ?? context.supabase);
    const { error } = await idb.from("inventory_permissions").delete().eq("id", data.id);
    if (error) throw new Error("Data kewenangan inventaris belum dapat dihapus.");
    await writeInventoryAudit(context.supabase, context.userId, "delete_inventory_permission", data.id, {});
    return { deleted: true };
  });

export const saveInventoryPermission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => inventoryPermissionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang berwenang mengatur petugas dan pembaca inventaris.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const normalizedUnitId = data.role === "unit_officer" ? data.unit_id : null;
    if (data.role === "unit_officer" && normalizedUnitId) {
      const { data: unitRow, error: unitErr } = await idb
        .from("inventory_units")
        .select("id")
        .eq("id", normalizedUnitId)
        .maybeSingle();
      if (unitErr || !unitRow) {
        throw new Error("Fakultas/unit kewenangan tidak ditemukan.");
      }
    }

    let query = idb
      .from("inventory_permissions")
      .select("id")
      .eq("user_id", data.user_id)
      .eq("role", data.role);
    query = normalizedUnitId ? query.eq("unit_id", normalizedUnitId) : query.is("unit_id", null);
    const { data: existing } = await query.maybeSingle();

    const now = new Date().toISOString();
    if (existing) {
      const { data: updated, error } = await idb
        .from("inventory_permissions")
        .update({
          is_active: data.is_active,
          note: data.note,
          granted_by: context.userId,
          updated_at: now,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error) throw new Error("Kewenangan inventaris belum dapat diperbarui.");
      await writeInventoryAudit(db, context.userId, "update_inventory_permission", existing.id, {
        user_id: data.user_id,
        role: data.role,
        unit_id: normalizedUnitId,
        is_active: data.is_active,
      });
      return { permission: updated };
    }

    const { data: inserted, error } = await idb
      .from("inventory_permissions")
      .insert({
        user_id: data.user_id,
        role: data.role,
        unit_id: normalizedUnitId,
        is_active: data.is_active,
        granted_by: context.userId,
        note: data.note,
        updated_at: now,
      })
      .select("*")
      .single();
    if (error) throw new Error("Kewenangan inventaris belum dapat ditambahkan.");
    await writeInventoryAudit(db, context.userId, "grant_inventory_permission", inserted.id, {
      user_id: data.user_id,
      role: data.role,
      unit_id: normalizedUnitId,
    });
    return { permission: inserted };
  });

export const revokeInventoryPermission = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isSuperAdmin) {
      throw new Error("Hanya Super Admin yang dapat mencabut izin modul inventaris.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { error } = await idb
      .from("inventory_permissions")
      .update({
        is_active: false,
        updated_at: new Date().toISOString(),
        granted_by: context.userId,
      })
      .eq("id", data.id);
    if (error) throw new Error("Izin inventaris belum dapat dinonaktifkan.");
    await writeInventoryAudit(db, context.userId, "revoke_inventory_permission", data.id, {});
    return { revoked: true };
  });

export const createInventoryItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => createInventoryItemSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !canWriteInventoryUnit(actor.access, data.owner_unit_id)) {
      throw new Error("Anda tidak memiliki kewenangan mencatat barang untuk fakultas/unit ini.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const [{ data: unit }, { data: duplicateCode }] = await Promise.all([
      idb.from("inventory_units").select("id,name,code").eq("id", data.owner_unit_id).maybeSingle(),
      idb
        .from("inventory_items")
        .select("id")
        .ilike("inventory_code", data.inventory_code)
        .maybeSingle(),
    ]);

    if (!unit) throw new Error("Fakultas atau unit pemilik tidak ditemukan.");
    if (duplicateCode) {
      throw new Error(`Kode inventaris "${data.inventory_code}" sudah digunakan oleh barang lain.`);
    }

    const resolvedLoc = await resolveLocationForUnit(
      idb,
      data.owner_unit_id,
      data.room_id,
      data.building_name,
      data.floor_name,
      data.room_name,
    );

    const publicToken = randomBytes(16).toString("hex");
    const today = new Date().toISOString().slice(0, 10);
    const isArchived =
      data.operational_status === "archived" || data.operational_status === "disposed";

    const { data: inserted, error } = await idb
      .from("inventory_items")
      .insert({
        inventory_code: data.inventory_code,
        public_token: publicToken,
        name: data.name,
        category: data.category,
        brand: data.brand,
        model: data.model,
        specifications: data.specifications,
        serial_number: data.serial_number,
        purchase_year: data.purchase_year,
        purchase_date: data.purchase_date || null,
        acquisition_cost: data.acquisition_cost ?? null,
        funding_source: data.funding_source,
        condition: data.condition,
        operational_status: data.operational_status,
        ownership_type: data.ownership_type,
        owner_unit_id: data.owner_unit_id,
        room_id: resolvedLoc.room_id,
        building_name: resolvedLoc.building_name,
        floor_name: resolvedLoc.floor_name,
        room_name: resolvedLoc.room_name,
        responsible_name: data.responsible_name,
        recorded_at: data.recorded_at || today,
        recorded_by: context.userId,
        recorded_by_name: actor.actorName,
        public_notes: data.public_notes,
        internal_notes: data.internal_notes,
        is_archived: isArchived,
        archived_at: isArchived ? new Date().toISOString() : null,
        archived_by: isArchived ? context.userId : null,
        archive_reason: isArchived ? data.initial_reason : "",
        updated_by: context.userId,
      })
      .select("*")
      .single();

    if (error || !inserted) {
      if (error?.code === "23505") {
        throw new Error(`Kode inventaris "${data.inventory_code}" sudah terdaftar.`);
      }
      throw new Error("Data barang inventaris belum dapat disimpan.");
    }

    await writeInventoryAudit(db, context.userId, "create_inventory_item", inserted.id, {
      inventory_code: inserted.inventory_code,
      owner_unit_id: inserted.owner_unit_id,
    });

    return { item: inserted };
  });

export const updateInventoryItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => updateInventoryItemSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.canAccess) {
      throw new Error("Anda tidak memiliki akses ke modul inventaris.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { data: existing, error: fetchErr } = await idb
      .from("inventory_items")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new Error("Barang inventaris tidak ditemukan.");
    }
    if (!canWriteInventoryUnit(actor.access, existing.owner_unit_id)) {
      throw new Error("Anda tidak berwenang mengubah barang milik unit ini.");
    }

    const { data: updated, error } = await idb
      .from("inventory_items")
      .update({
        name: data.name,
        category: data.category,
        brand: data.brand,
        model: data.model,
        specifications: data.specifications,
        serial_number: data.serial_number,
        purchase_year: data.purchase_year,
        purchase_date: data.purchase_date || null,
        acquisition_cost: data.acquisition_cost ?? null,
        funding_source: data.funding_source,
        ownership_type: data.ownership_type,
        responsible_name: data.responsible_name,
        recorded_at: data.recorded_at,
        public_notes: data.public_notes,
        internal_notes: data.internal_notes,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .select("*")
      .single();

    if (error || !updated) {
      throw new Error("Perubahan data barang belum dapat disimpan.");
    }

    await writeInventoryAudit(db, context.userId, "update_inventory_metadata", updated.id, {
      inventory_code: updated.inventory_code,
    });

    return { item: updated };
  });

export const recordInventoryMutation = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => recordInventoryMutationSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.canAccess) {
      throw new Error("Anda tidak memiliki akses ke modul inventaris.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { data: existing, error: fetchErr } = await idb
      .from("inventory_items")
      .select("*")
      .eq("id", data.item_id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new Error("Barang inventaris tidak ditemukan.");
    }
    if (!canWriteInventoryUnit(actor.access, existing.owner_unit_id)) {
      throw new Error("Anda tidak berwenang mencatat mutasi untuk unit pemilik saat ini.");
    }
    if (
      data.owner_unit_id !== existing.owner_unit_id &&
      !canWriteInventoryUnit(actor.access, data.owner_unit_id)
    ) {
      throw new Error(
        "Pemindahan antar fakultas/unit memerlukan kewenangan Admin Inventaris atau petugas di kedua unit.",
      );
    }

    const [oldUnitRes, newUnitRes] = await Promise.all([
      idb.from("inventory_units").select("id,name").eq("id", existing.owner_unit_id).maybeSingle(),
      idb.from("inventory_units").select("id,name").eq("id", data.owner_unit_id).maybeSingle(),
    ]);
    if (!newUnitRes.data) {
      throw new Error("Fakultas/unit tujuan tidak ditemukan.");
    }

    const resolvedLoc = await resolveLocationForUnit(
      idb,
      data.owner_unit_id,
      data.room_id,
      data.building_name,
      data.floor_name,
      data.room_name,
    );

    const beforeLocation = formatLocationLabel(
      existing.building_name,
      existing.floor_name,
      existing.room_name,
    );
    const afterLocation = formatLocationLabel(
      resolvedLoc.building_name,
      resolvedLoc.floor_name,
      resolvedLoc.room_name,
    );

    const hasDiff =
      existing.condition !== data.condition ||
      existing.operational_status !== data.operational_status ||
      existing.owner_unit_id !== data.owner_unit_id ||
      existing.room_id !== resolvedLoc.room_id ||
      beforeLocation !== afterLocation;

    if (!hasDiff) {
      throw new Error(
        "Tidak ada perubahan kondisi, status operasional, atau lokasi untuk dicatat.",
      );
    }

    const isArchived =
      data.operational_status === "archived" || data.operational_status === "disposed";
    const now = new Date().toISOString();

    const { data: updated, error: updateErr } = await idb.rpc("mutate_inventory_item", {
      _item_id: existing.id,
      _reason: data.reason,
      _changes: {
        condition: data.condition, operational_status: data.operational_status,
        owner_unit_id: data.owner_unit_id, room_id: resolvedLoc.room_id,
        building_name: resolvedLoc.building_name, floor_name: resolvedLoc.floor_name,
        room_name: resolvedLoc.room_name, is_archived: isArchived,
        archived_at: isArchived ? (existing.archived_at ?? now) : null,
        archived_by: isArchived ? context.userId : null,
        archive_reason: isArchived ? existing.archive_reason || data.reason : "",
      },
    });
    if (updateErr || !updated) throw new Error("Mutasi dan riwayat belum dapat disimpan.");
    const { data: historyRow } = await idb.from("inventory_item_histories").select("*")
      .eq("item_id", existing.id).order("changed_at", { ascending: false }).limit(1).maybeSingle();

    await writeInventoryAudit(db, context.userId, "record_inventory_mutation", existing.id, {
      inventory_code: existing.inventory_code,
      condition_after: data.condition,
      operational_after: data.operational_status,
    });

    return { item: updated, history: historyRow };
  });

export const archiveInventoryItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => archiveInventoryItemSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.canAccess) {
      throw new Error("Anda tidak memiliki akses ke modul inventaris.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { data: existing, error: fetchErr } = await idb
      .from("inventory_items")
      .select("*")
      .eq("id", data.item_id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new Error("Barang inventaris tidak ditemukan.");
    }
    if (!canWriteInventoryUnit(actor.access, existing.owner_unit_id)) {
      throw new Error("Anda tidak berwenang mengarsipkan atau memulihkan barang unit ini.");
    }

    const { data: unitRow } = await idb
      .from("inventory_units")
      .select("name")
      .eq("id", existing.owner_unit_id)
      .maybeSingle();

    const now = new Date().toISOString();
    const nextArchived = data.action !== "restore";
    const nextOperational =
      data.action === "archive"
        ? ("archived" as const)
        : data.action === "dispose"
          ? ("disposed" as const)
          : ("active" as const);

    const { data: updated, error: updateErr } = await idb.rpc("mutate_inventory_item", {
      _item_id: existing.id, _reason: data.reason,
      _changes: {
        is_archived: nextArchived, operational_status: nextOperational,
        archived_at: nextArchived ? now : null, archived_by: nextArchived ? context.userId : null,
        archive_reason: nextArchived ? data.reason : "",
      },
    });
    if (updateErr || !updated) throw new Error("Pengarsipan dan riwayat belum dapat disimpan.");
    const { data: historyRow } = await idb.from("inventory_item_histories").select("*")
      .eq("item_id", existing.id).order("changed_at", { ascending: false }).limit(1).maybeSingle();

    await writeInventoryAudit(db, context.userId, `inventory_${data.action}`, existing.id, {
      inventory_code: existing.inventory_code,
    });

    return { item: updated, history: historyRow };
  });

export const correctInventoryHistory = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => correctInventoryHistorySchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.isInventoryAdmin) {
      throw new Error(
        "Hanya Admin Inventaris atau Super Admin yang dapat mencatat koreksi riwayat.",
      );
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { data: targetHist, error: targetErr } = await idb
      .from("inventory_item_histories")
      .select("*")
      .eq("id", data.corrects_history_id)
      .eq("item_id", data.item_id)
      .maybeSingle();

    if (targetErr || !targetHist) {
      throw new Error("Entri riwayat yang akan dikoreksi tidak ditemukan.");
    }

    const { data: inserted, error: insertErr } = await idb
      .from("inventory_item_histories")
      .insert({
        item_id: data.item_id,
        entry_kind: "correction",
        corrects_history_id: targetHist.id,
        condition_before: targetHist.condition_after,
        condition_after: data.condition_after ?? targetHist.condition_after,
        operational_before: targetHist.operational_after,
        operational_after: data.operational_after ?? targetHist.operational_after,
        location_before: targetHist.location_after,
        location_after: data.location_after.trim() || targetHist.location_after,
        unit_before_name: targetHist.unit_after_name,
        unit_after_name: targetHist.unit_after_name,
        reason: data.reason,
        changed_by: context.userId,
        changed_by_name: actor.actorName,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      throw new Error("Catatan koreksi riwayat belum dapat disimpan.");
    }

    await writeInventoryAudit(db, context.userId, "correct_inventory_history", data.item_id, {
      corrects_history_id: data.corrects_history_id,
    });

    return { history: inserted };
  });

export const uploadInventoryPhoto = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => uploadInventoryPhotoSchema.parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.canAccess) {
      throw new Error("Anda tidak memiliki akses ke modul inventaris.");
    }

    const cleanBase64 = data.base64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(cleanBase64, "base64");
    const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);

    if (bytes.byteLength === 0 || bytes.byteLength > MAX_INVENTORY_PHOTO_BYTES) {
      throw new Error("Ukuran foto harus lebih dari 0 byte dan maksimal 10 MB.");
    }
    if (!isValidImageMagicBytes(bytes, data.mime_type)) {
      throw new Error("Format berkas gambar tidak cocok atau rusak. Gunakan JPG, PNG, atau WebP.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { data: item, error: itemErr } = await idb
      .from("inventory_items")
      .select("id,owner_unit_id,inventory_code")
      .eq("id", data.item_id)
      .maybeSingle();

    if (itemErr || !item) {
      throw new Error("Barang inventaris tidak ditemukan.");
    }
    if (!canWriteInventoryUnit(actor.access, item.owner_unit_id)) {
      throw new Error("Anda tidak berwenang mengunggah foto untuk barang milik unit ini.");
    }

    await ensureInventoryBucket(admin);

    const { data: existingPhoto, error: existingPhotoError } = await idb
      .from("inventory_item_photos")
      .select("id,storage_key")
      .eq("item_id", item.id)
      .eq("side", data.side)
      .maybeSingle();
    if (existingPhotoError) {
      throw new Error("Foto lama belum dapat diperiksa. Penggantian dibatalkan agar foto sebelumnya tetap aman.");
    }

    const ext = extensionForPhotoMime(data.mime_type);
    const storageKey = `${item.id}/${data.side}-${randomUUID()}.${ext}`;

    const uploadRes = await db.storage.from(INVENTORY_BUCKET).upload(storageKey, buffer, {
      contentType: data.mime_type,
      upsert: false,
    });
    if (uploadRes.error) {
      throw new Error("Berkas foto belum dapat diunggah ke penyimpanan backend.");
    }

    const now = new Date().toISOString();
    const { data: photoRow, error: dbErr } = await idb
      .from("inventory_item_photos")
      .upsert(
        {
          item_id: item.id,
          side: data.side,
          storage_key: storageKey,
          caption: data.caption,
          documented_at: data.documented_at,
          mime_type: data.mime_type,
          file_size: bytes.byteLength,
          uploaded_by: context.userId,
          updated_at: now,
        },
        { onConflict: "item_id,side" },
      )
      .select("*")
      .single();

    if (dbErr || !photoRow) {
      await db.storage
        .from(INVENTORY_BUCKET)
        .remove([storageKey])
        .catch(() => undefined);
      throw new Error("Metadata foto dokumentasi belum dapat disimpan.");
    }

    if (existingPhoto?.storage_key && existingPhoto.storage_key !== storageKey) {
      await db.storage
        .from(INVENTORY_BUCKET)
        .remove([existingPhoto.storage_key])
        .catch(() => undefined);
    }

    await writeInventoryAudit(db, context.userId, "upload_inventory_photo", item.id, {
      side: data.side,
      inventory_code: item.inventory_code,
    });

    return { photo: photoRow };
  });

export const deleteInventoryPhoto = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ photo_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const actor = await resolveActorContext(context.supabase, context.userId);
    if (!actor.schemaReady || !actor.access.canAccess) {
      throw new Error("Anda tidak memiliki akses ke modul inventaris.");
    }

    const admin = await getSupabaseAdmin();
    const db = context.supabase;
    const idb = inventoryClient(db);

    const { data: photo, error: fetchErr } = await idb
      .from("inventory_item_photos")
      .select("id,item_id,side,storage_key")
      .eq("id", data.photo_id)
      .maybeSingle();

    if (fetchErr || !photo) {
      throw new Error("Foto dokumentasi tidak ditemukan.");
    }

    const { data: item } = await idb
      .from("inventory_items")
      .select("id,owner_unit_id,inventory_code")
      .eq("id", photo.item_id)
      .maybeSingle();

    if (!item || !canWriteInventoryUnit(actor.access, item.owner_unit_id)) {
      throw new Error("Anda tidak berwenang menghapus foto dokumentasi barang ini.");
    }

    const { error: delErr } = await idb.from("inventory_item_photos").delete().eq("id", photo.id);
    if (delErr) {
      throw new Error("Foto dokumentasi belum dapat dihapus.");
    }

    await db.storage
      .from(INVENTORY_BUCKET)
      .remove([photo.storage_key])
      .catch(() => undefined);
    await writeInventoryAudit(db, context.userId, "delete_inventory_photo", item.id, {
      side: photo.side,
      inventory_code: item.inventory_code,
    });

    return { deleted: true };
  });

export const getPublicInventoryItem = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z
      .object({
        token: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-f0-9]{32}$/),
      })
      .parse(input),
  )
  .handler(
    async ({ data }): Promise<{ item: PublicInventoryItem | null; error: string | null }> => {
      const admin = await getSupabaseAdmin();
      if (admin) {
        const idb = inventoryClient(admin);
        const { data: itemRow, error: itemErr } = await idb
          .from("inventory_items")
          .select("*")
          .eq("public_token", data.token)
          .maybeSingle();

        if (itemErr) {
          if (isInventorySchemaMissingError(itemErr)) {
            return { item: null, error: "Sistem inventaris belum diaktifkan." };
          }
          return { item: null, error: "Data barang inventaris belum dapat dimuat." };
        }
        if (!itemRow) {
          return { item: null, error: null };
        }

        const [unitRes, roomRes, photosRes] = await Promise.all([
          idb.from("inventory_units").select("*").eq("id", itemRow.owner_unit_id).maybeSingle(),
          itemRow.room_id
            ? idb.from("inventory_rooms").select("*").eq("id", itemRow.room_id).maybeSingle()
            : Promise.resolve({ data: null }),
          idb.from("inventory_item_photos").select("*").eq("item_id", itemRow.id),
        ]);

        return {
          item: projectPublicInventoryItem({
            item: itemRow,
            unit: unitRes.data,
            room: roomRes.data,
            photos: photosRes.data ?? [],
          }),
          error: null,
        };
      }

      const publicClient = createPublicPortalClient();
      if (!publicClient) {
        return { item: null, error: "Layanan verifikasi inventaris tidak tersedia." };
      }

      const ipdb = inventoryClient(publicClient);
      const { data: rpcResult, error: rpcErr } = await ipdb.rpc("verify_inventory_item", {
        _token: data.token,
      });

      if (rpcErr) {
        if (isInventorySchemaMissingError(rpcErr)) {
          return { item: null, error: "Sistem inventaris belum diaktifkan." };
        }
        return { item: null, error: "Data barang inventaris belum dapat dimuat." };
      }

      if (!rpcResult || typeof rpcResult !== "object" || Array.isArray(rpcResult)) {
        return { item: null, error: null };
      }

      return { item: rpcResult as unknown as PublicInventoryItem, error: null };
    },
  );

export type PublicInventoryListResult = {
  items: PublicInventoryItem[];
  units: Array<{ id: string; code: string; name: string }>;
  error: string | null;
};

export const listPublicInventory = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicInventoryListResult> => {
    const admin = await getSupabaseAdmin();
    if (!admin) {
      return { items: [], units: [], error: null };
    }

    const idb = inventoryClient(admin);
    const [unitsRes, roomsRes, itemsRes, photosRes] = await Promise.all([
      idb
        .from("inventory_units")
        .select("id,code,name,unit_type,is_active")
        .eq("is_active", true)
        .order("unit_type")
        .order("name"),
      idb.from("inventory_rooms").select("id,unit_id,building,floor,room_name,is_active"),
      idb
        .from("inventory_items")
        .select("*")
        .eq("is_archived", false)
        .in("operational_status", ["active", "in_repair"])
        .order("updated_at", { ascending: false })
        .range(0, 1999),
      idb
        .from("inventory_item_photos")
        .select("id,item_id,side,caption,documented_at")
        .range(0, 9999),
    ]);

    const firstError = unitsRes.error || roomsRes.error || itemsRes.error || photosRes.error;
    if (firstError) {
      if (isInventorySchemaMissingError(firstError)) {
        return { items: [], units: [], error: null };
      }
      return { items: [], units: [], error: "Data inventaris publik belum dapat dimuat." };
    }

    const units = unitsRes.data ?? [];
    const unitMap = new Map(units.map((u) => [u.id, u]));
    const roomMap = new Map((roomsRes.data ?? []).map((r) => [r.id, r]));
    const photosByItem = new Map<string, typeof photosRes.data>();
    for (const photo of photosRes.data ?? []) {
      const list = photosByItem.get(photo.item_id) ?? [];
      list.push(photo);
      photosByItem.set(photo.item_id, list);
    }

    const items = (itemsRes.data ?? []).map((item) =>
      projectPublicInventoryItem({
        item,
        unit: unitMap.get(item.owner_unit_id),
        room: item.room_id ? roomMap.get(item.room_id) : undefined,
        photos: photosByItem.get(item.id) ?? [],
      }),
    );

    return {
      items,
      units: units.map((u) => ({ id: u.id, code: u.code, name: u.name })),
      error: null,
    };
  },
);

export const deleteInventoryItemPermanently = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input: unknown) =>
    z.object({ item_id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: rows, error } = await (db as any).rpc("delete_inventory_item", {
      _item_id: data.item_id,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message || "Barang belum dapat dihapus.");
    const keys = ((rows ?? []) as { storage_key: string }[]).map((r) => r.storage_key).filter(Boolean);
    if (keys.length) {
      const admin = await getSupabaseAdmin();
      await (admin ?? db).storage.from(INVENTORY_BUCKET).remove(keys).catch(() => undefined);
    }
    return { ok: true };
  });
