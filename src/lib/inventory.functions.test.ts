import { beforeEach, describe, expect, it, vi } from "vitest";

type MockServerFn<TInput, TOutput> = {
  validator: (input: unknown) => TInput;
  handler: (args: {
    data: TInput;
    context: { userId: string; supabase: unknown };
  }) => Promise<TOutput>;
};

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator: (input: unknown) => unknown = (input) => input;
    const builder = {
      middleware: () => builder,
      inputValidator: (fn: (input: unknown) => unknown) => {
        validator = fn;
        return builder;
      },
      handler: (fn: (args: { data: unknown; context: unknown }) => Promise<unknown>) => ({
        validator,
        handler: fn,
      }),
    };
    return builder;
  },
}));

vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));

const { getSupabaseAdminMock, createPublicPortalClientMock } = vi.hoisted(() => ({
  getSupabaseAdminMock: vi.fn(),
  createPublicPortalClientMock: vi.fn(),
}));

vi.mock("./supabase-admin.server", () => ({
  getSupabaseAdmin: (...args: unknown[]) => getSupabaseAdminMock(...args),
}));

vi.mock("./portal-data.server", () => ({
  createPublicPortalClient: (...args: unknown[]) => createPublicPortalClientMock(...args),
}));

import {
  archiveInventoryItem,
  correctInventoryHistory,
  createInventoryItem,
  getInventoryWorkspace,
  getPublicInventoryItem,
  recordInventoryMutation,
  saveInventoryPermission,
  uploadInventoryPhoto,
} from "./inventory.functions";

const UNIT_A = "11111111-1111-4111-8111-111111111111";
const UNIT_B = "22222222-2222-4222-8222-222222222222";
const USER_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ITEM_1 = "33333333-3333-4333-8333-333333333333";
const HIST_1 = "44444444-4444-4444-8444-444444444444";

type TableResult = { data: unknown; error: unknown };
type HandlersMap = Record<
  string,
  (op: {
    action: "select" | "insert" | "update" | "upsert" | "delete";
    payload?: unknown;
  }) => TableResult | Promise<TableResult>
>;

function createMockSupabase(
  handlers: HandlersMap,
  options?: {
    uploadError?: unknown;
    uploadMock?: ReturnType<typeof vi.fn>;
    removeMock?: ReturnType<typeof vi.fn>;
    rpcResult?: TableResult;
  },
) {
  const makeQuery = (table: string) => {
    let action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: unknown;
    const exec = async () => {
      const fn = handlers[table];
      if (!fn) return { data: [], error: null };
      return await fn({ action, payload });
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: (v: unknown) => {
        action = "insert";
        payload = v;
        return chain;
      },
      update: (v: unknown) => {
        action = "update";
        payload = v;
        return chain;
      },
      upsert: (v: unknown) => {
        action = "upsert";
        payload = v;
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      eq: () => chain,
      is: () => chain,
      ilike: () => chain,
      order: () => chain,
      range: () => chain,
      limit: () => chain,
      maybeSingle: exec,
      single: exec,
      then: (
        onFulfilled?: (value: TableResult) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => exec().then(onFulfilled, onRejected),
    };
    return chain;
  };

  return {
    from: (table: string) => makeQuery(table),
    rpc: vi.fn().mockResolvedValue(options?.rpcResult ?? { data: null, error: null }),
    storage: {
      getBucket: vi.fn().mockResolvedValue({ data: { name: "inventory-files" }, error: null }),
      createBucket: vi.fn().mockResolvedValue({ data: { name: "inventory-files" }, error: null }),
      from: () => ({
        upload:
          options?.uploadMock ??
          vi.fn().mockResolvedValue({ data: { path: "ok" }, error: options?.uploadError ?? null }),
        remove: options?.removeMock ?? vi.fn().mockResolvedValue({ data: [], error: null }),
      }),
    },
  };
}

describe("inventory.functions server authorization and workflows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSupabaseAdminMock.mockResolvedValue(null);
    createPublicPortalClientMock.mockReturnValue(null);
  });

  it("menolak pengguna yang tidak memiliki izin inventaris untuk membuka workspace", async () => {
    const db = createMockSupabase({
      user_roles: () => ({ data: [{ role: "admin" }], error: null }),
      inventory_permissions: () => ({ data: [], error: null }),
      profiles: () => ({ data: { display_name: "Admin Biasa", username: "admin" }, error: null }),
    });
    const fn = getInventoryWorkspace as unknown as MockServerFn<undefined, unknown>;
    await expect(
      fn.handler({ data: undefined, context: { userId: USER_1, supabase: db } }),
    ).rejects.toThrow("Anda belum memiliki izin akses modul Inventaris Barang Kampus.");
  });

  it("hanya memperbolehkan Super Admin mengatur kewenangan inventaris (Admin Inventaris ditolak)", async () => {
    const nonSuperAdminDb = createMockSupabase({
      user_roles: () => ({ data: [{ role: "admin" }], error: null }),
      inventory_permissions: () => ({
        data: [{ role: "inventory_admin", unit_id: null, is_active: true }],
        error: null,
      }),
      profiles: () => ({ data: { display_name: "Admin Inv", username: "inv" }, error: null }),
    });
    const fn = saveInventoryPermission as unknown as MockServerFn<unknown, unknown>;
    const validInput = fn.validator({
      user_id: USER_1,
      role: "reader",
      unit_id: null,
      is_active: true,
      note: "Pembaca",
    });

    await expect(
      fn.handler({ data: validInput, context: { userId: USER_1, supabase: nonSuperAdminDb } }),
    ).rejects.toThrow("Hanya Super Admin");

    const superAdminDb = createMockSupabase({
      user_roles: () => ({ data: [{ role: "super_admin" }], error: null }),
      inventory_permissions: ({ action }) => {
        if (action === "insert") {
          return {
            data: { id: "perm-1", user_id: USER_1, role: "reader", unit_id: null, is_active: true },
            error: null,
          };
        }
        return { data: null, error: null };
      },
      profiles: () => ({ data: { display_name: "Super Admin", username: "sa" }, error: null }),
    });
    const saved = (await fn.handler({
      data: validInput,
      context: { userId: USER_1, supabase: superAdminDb },
    })) as { permission: { id: string } };
    expect(saved.permission.id).toBe("perm-1");
  });

  it("mencegah petugas unit mencatat barang untuk unit lain dan mencegah duplikasi kode inventaris", async () => {
    const officerDb = createMockSupabase({
      user_roles: () => ({ data: [{ role: "tendik" }], error: null }),
      inventory_permissions: () => ({
        data: [{ role: "unit_officer", unit_id: UNIT_A, is_active: true }],
        error: null,
      }),
      profiles: () => ({ data: { display_name: "Petugas Unit A", username: "pa" }, error: null }),
      inventory_units: () => ({ data: { id: UNIT_A, code: "FH", name: "FH" }, error: null }),
      inventory_items: ({ action }) => {
        if (action === "select") return { data: { id: "existing-id" }, error: null };
        return { data: null, error: null };
      },
    });
    const fn = createInventoryItem as unknown as MockServerFn<unknown, unknown>;

    const otherUnitInput = fn.validator({
      inventory_code: "INV-B-01",
      name: "Laptop",
      category: "IT",
      purchase_year: 2026,
      condition: "new",
      ownership_type: "faculty_unit",
      owner_unit_id: UNIT_B,
      responsible_name: "Staf B",
    });
    await expect(
      fn.handler({ data: otherUnitInput, context: { userId: USER_1, supabase: officerDb } }),
    ).rejects.toThrow("tidak memiliki kewenangan");

    const dupInput = fn.validator({
      inventory_code: "INV-FH-01",
      name: "Laptop",
      category: "IT",
      purchase_year: 2026,
      condition: "new",
      ownership_type: "faculty_unit",
      owner_unit_id: UNIT_A,
      responsible_name: "Staf A",
    });
    await expect(
      fn.handler({ data: dupInput, context: { userId: USER_1, supabase: officerDb } }),
    ).rejects.toThrow("sudah digunakan");
  });

  it("mencatat mutasi, arsip, serta koreksi riwayat append-only sesuai kewenangan", async () => {
    let insertedHistoryKind: string | null = null;
    const officerDb = createMockSupabase({
      user_roles: () => ({ data: [{ role: "tendik" }], error: null }),
      inventory_permissions: () => ({
        data: [{ role: "unit_officer", unit_id: UNIT_A, is_active: true }],
        error: null,
      }),
      profiles: () => ({ data: { display_name: "Petugas A", username: "pa" }, error: null }),
      inventory_units: () => ({ data: { id: UNIT_A, name: "Fakultas Hukum" }, error: null }),
      inventory_items: ({ action }) => {
        if (action === "update") {
          return {
            data: {
              id: ITEM_1,
              inventory_code: "INV-FH-2026-0001",
              condition: "minor_damage",
              operational_status: "in_repair",
              owner_unit_id: UNIT_A,
            },
            error: null,
          };
        }
        return {
          data: {
            id: ITEM_1,
            inventory_code: "INV-FH-2026-0001",
            condition: "good",
            operational_status: "active",
            owner_unit_id: UNIT_A,
            room_id: null,
            building_name: "Gedung FH",
            floor_name: "Lantai 1",
            room_name: "Ruang TU",
            archived_at: null,
            archived_by: null,
            archive_reason: "",
          },
          error: null,
        };
      },
      inventory_item_histories: ({ action, payload }) => {
        if (action === "insert") {
          insertedHistoryKind = (payload as { entry_kind?: string }).entry_kind ?? null;
          return { data: { id: HIST_1, entry_kind: insertedHistoryKind }, error: null };
        }
        return { data: { id: HIST_1, item_id: ITEM_1 }, error: null };
      },
    });

    const mutFn = recordInventoryMutation as unknown as MockServerFn<unknown, unknown>;
    officerDb.rpc.mockResolvedValue({ data: { id: ITEM_1 }, error: null });
    await expect(
      mutFn.handler({
        data: mutFn.validator({
          item_id: ITEM_1,
          condition: "good",
          operational_status: "active",
          owner_unit_id: UNIT_B,
          reason: "Pindah ke unit lain tanpa izin unit tujuan",
        }),
        context: { userId: USER_1, supabase: officerDb },
      }),
    ).rejects.toThrow("kedua unit");

    await mutFn.handler({
      data: mutFn.validator({
        item_id: ITEM_1,
        condition: "minor_damage",
        operational_status: "in_repair",
        owner_unit_id: UNIT_A,
        building_name: "Gedung FH",
        floor_name: "Lantai 1",
        room_name: "Ruang TU",
        reason: "Dikirim servis proyektor",
      }),
      context: { userId: USER_1, supabase: officerDb },
    });
    expect(officerDb.rpc).toHaveBeenCalledWith(
      "mutate_inventory_item",
      expect.objectContaining({
        _item_id: ITEM_1,
        _reason: "Dikirim servis proyektor",
        _changes: expect.objectContaining({
          condition: "minor_damage",
          operational_status: "in_repair",
          owner_unit_id: UNIT_A,
        }),
      }),
    );

    const archFn = archiveInventoryItem as unknown as MockServerFn<unknown, unknown>;
    await archFn.handler({
      data: archFn.validator({
        item_id: ITEM_1,
        action: "archive",
        reason: "Disimpan ke gudang arsip",
      }),
      context: { userId: USER_1, supabase: officerDb },
    });
    expect(officerDb.rpc).toHaveBeenCalledWith(
      "mutate_inventory_item",
      expect.objectContaining({
        _item_id: ITEM_1,
        _reason: "Disimpan ke gudang arsip",
        _changes: expect.objectContaining({ is_archived: true, operational_status: "archived" }),
      }),
    );

    const corrFn = correctInventoryHistory as unknown as MockServerFn<unknown, unknown>;
    await expect(
      corrFn.handler({
        data: corrFn.validator({
          item_id: ITEM_1,
          corrects_history_id: HIST_1,
          reason: "Petugas unit mencoba koreksi",
        }),
        context: { userId: USER_1, supabase: officerDb },
      }),
    ).rejects.toThrow("Hanya Admin Inventaris atau Super Admin");
  });

  it("tidak mengganti atau menghapus foto ketika metadata foto lama gagal dibaca", async () => {
    const uploadMock = vi.fn();
    const removeMock = vi.fn();
    const photoQuery = vi
      .fn()
      .mockReturnValue({ data: null, error: { message: "temporary failure" } });
    const db = createMockSupabase(
      {
        user_roles: () => ({ data: [{ role: "super_admin" }], error: null }),
        inventory_permissions: () => ({ data: [], error: null }),
        profiles: () => ({ data: { display_name: "Petugas contoh" }, error: null }),
        inventory_items: () => ({
          data: { id: ITEM_1, owner_unit_id: UNIT_A, inventory_code: "CONTOH-001" },
          error: null,
        }),
        inventory_item_photos: photoQuery,
      },
      { uploadMock, removeMock },
    );
    const fn = uploadInventoryPhoto as unknown as MockServerFn<unknown, unknown>;
    await expect(
      fn.handler({
        data: fn.validator({
          item_id: ITEM_1,
          side: "front",
          mime_type: "image/png",
          base64: Buffer.from([
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1,
          ]).toString("base64"),
          caption: "Contoh",
          documented_at: "2026-12-07",
        }),
        context: { userId: USER_1, supabase: db },
      }),
    ).rejects.toThrow("Foto lama belum dapat diperiksa");
    expect(uploadMock).not.toHaveBeenCalled();
    expect(removeMock).not.toHaveBeenCalled();
    expect(photoQuery).toHaveBeenCalledTimes(1);
    expect(photoQuery).toHaveBeenCalledWith({ action: "select", payload: undefined });
  });

  it("memvalidasi magic bytes foto dan menghapus object lama saat foto 6 sisi diganti", async () => {
    const removeMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const db = createMockSupabase(
      {
        user_roles: () => ({ data: [{ role: "super_admin" }], error: null }),
        inventory_permissions: () => ({ data: [], error: null }),
        profiles: () => ({ data: { display_name: "Super Admin" }, error: null }),
        inventory_items: () => ({
          data: { id: ITEM_1, owner_unit_id: UNIT_A, inventory_code: "INV-FH-2026-0001" },
          error: null,
        }),
        inventory_item_photos: ({ action }) => {
          if (action === "select") {
            return { data: { id: "old-p", storage_key: `${ITEM_1}/front-old.png` }, error: null };
          }
          return { data: { id: "new-p", side: "front" }, error: null };
        },
      },
      { removeMock },
    );

    const uploadFn = uploadInventoryPhoto as unknown as MockServerFn<unknown, unknown>;
    const badBase64 = Buffer.from("<svg>malicious</svg>").toString("base64");
    await expect(
      uploadFn.handler({
        data: uploadFn.validator({
          item_id: ITEM_1,
          side: "front",
          mime_type: "image/png",
          base64: badBase64,
          caption: "Test",
          documented_at: "2026-02-01",
        }),
        context: { userId: USER_1, supabase: db },
      }),
    ).rejects.toThrow("Format berkas gambar tidak cocok");

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    await uploadFn.handler({
      data: uploadFn.validator({
        item_id: ITEM_1,
        side: "front",
        mime_type: "image/png",
        base64: pngHeader.toString("base64"),
        caption: "Tampak depan",
        documented_at: "2026-02-01",
      }),
      context: { userId: USER_1, supabase: db },
    });
    expect(removeMock).toHaveBeenCalledWith([`${ITEM_1}/front-old.png`]);
  });

  it("memuat detail publik QR tanpa field privat melalui proyeksi non-sensitif", async () => {
    const adminDb = createMockSupabase({
      inventory_items: () => ({
        data: {
          id: ITEM_1,
          inventory_code: "INV-FH-2026-0001",
          public_token: "a".repeat(32),
          name: "Printer Laser",
          category: "IT",
          brand: "HP",
          model: "M404",
          specifications: "",
          serial_number: "SN123",
          purchase_year: 2025,
          purchase_date: "2025-05-01",
          acquisition_cost: 4200000,
          funding_source: "DIPA",
          condition: "good",
          operational_status: "active",
          ownership_type: "university",
          owner_unit_id: UNIT_A,
          room_id: null,
          building_name: "Gedung FH",
          floor_name: "Lantai 1",
          room_name: "Tata Usaha",
          responsible_name: "Ibu Sari",
          recorded_at: "2025-05-02",
          recorded_by_name: "Admin",
          public_notes: "Berfungsi normal",
          internal_notes: "Nomor kontak pribadi",
          is_archived: false,
          updated_at: "2026-01-01T00:00:00Z",
        },
        error: null,
      }),
      inventory_units: () => ({
        data: {
          id: UNIT_A,
          code: "FH",
          name: "Fakultas Hukum",
          unit_type: "faculty",
          is_active: true,
        },
        error: null,
      }),
      inventory_item_photos: () => ({ data: [], error: null }),
    });
    getSupabaseAdminMock.mockResolvedValue(adminDb);

    const fn = getPublicInventoryItem as unknown as MockServerFn<
      { token: string },
      { item: Record<string, unknown> | null }
    >;
    const res = await fn.handler({
      data: fn.validator({ token: "A".repeat(32) }),
      context: { userId: "", supabase: null },
    });
    expect(res.item?.["inventory_code"]).toBe("INV-FH-2026-0001");
    expect(res.item?.["responsible_name"]).toBe("Ibu Sari");
    expect("internal_notes" in (res.item ?? {})).toBe(false);
    expect("acquisition_cost" in (res.item ?? {})).toBe(false);
  });
});
