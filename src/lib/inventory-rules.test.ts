import { describe, expect, it } from "vitest";
import {
  buildInventoryCsvContent,
  buildInventoryPublicUrl,
  canWriteInventoryUnit,
  computeInventoryDashboardStats,
  createInventoryItemSchema,
  generateInventoryCode,
  inventoryPermissionSchema,
  isValidImageMagicBytes,
  projectPublicInventoryItem,
  resolveInventoryAccess,
  updateInventoryItemSchema,
  type InventoryItemLike,
  type InventoryPhotoLike,
  type InventoryRoomLike,
  type InventoryUnitLike,
} from "./inventory-rules";

const unitA = "11111111-1111-4111-8111-111111111111";
const unitB = "22222222-2222-4222-8222-222222222222";
const roomA = "33333333-3333-4333-8333-333333333333";

describe("aturan akses & bisnis inventaris kampus", () => {
  it("hanya mengizinkan super_admin atau pengguna yang terdaftar aktif di inventory_permissions", () => {
    expect(resolveInventoryAccess({ roles: ["admin"], permissions: [] }).canAccess).toBe(false);
    expect(resolveInventoryAccess({ roles: ["tendik"], permissions: [] }).canAccess).toBe(false);
    expect(resolveInventoryAccess({ roles: ["lecturer"], permissions: [] }).canAccess).toBe(false);
    expect(resolveInventoryAccess({ roles: ["student"], permissions: [] }).canAccess).toBe(false);

    const superAccess = resolveInventoryAccess({ roles: ["super_admin"], permissions: [] });
    expect(superAccess.canAccess).toBe(true);
    expect(superAccess.isSuperAdmin).toBe(true);
    expect(superAccess.isInventoryAdmin).toBe(true);
    expect(superAccess.canManagePermissions).toBe(true);
    expect(canWriteInventoryUnit(superAccess, unitA)).toBe(true);

    const officerAccess = resolveInventoryAccess({
      roles: ["tendik"],
      permissions: [{ role: "unit_officer", unit_id: unitA, is_active: true }],
    });
    expect(officerAccess.canAccess).toBe(true);
    expect(officerAccess.isInventoryAdmin).toBe(false);
    expect(officerAccess.canManagePermissions).toBe(false);
    expect(canWriteInventoryUnit(officerAccess, unitA)).toBe(true);
    expect(canWriteInventoryUnit(officerAccess, unitB)).toBe(false);

    const readerAccess = resolveInventoryAccess({
      roles: ["lecturer"],
      permissions: [{ role: "reader", unit_id: null, is_active: true }],
    });
    expect(readerAccess.canAccess).toBe(true);
    expect(canWriteInventoryUnit(readerAccess, unitA)).toBe(false);
  });

  it("menghasilkan kode inventaris unik otomatis dengan prefix unit dan tahun", () => {
    const code1 = generateInventoryCode({
      unitCode: "FH",
      year: 2026,
      existingCodes: ["INV-FH-2026-0001", "inv-fh-2026-0002"],
    });
    expect(code1).toBe("INV-FH-2026-0003");
    expect(buildInventoryPublicUrl("https://fh.umkendari.ac.id/", "ABCDEF1234")).toBe(
      "https://fh.umkendari.ac.id/inventaris/abcdef1234",
    );
  });

  it("memproyeksikan data publik QR tanpa membocorkan field sensitif internal", () => {
    const unit: InventoryUnitLike = {
      id: unitA,
      code: "FH",
      name: "Fakultas Hukum UM Kendari",
      unit_type: "faculty",
      is_active: true,
    };
    const room: InventoryRoomLike = {
      id: roomA,
      unit_id: unitA,
      building: "Gedung FH",
      floor: "Lantai 1",
      room_name: "Ruang Dekanat",
      is_active: true,
    };
    const item: InventoryItemLike = {
      id: "44444444-4444-4444-8444-444444444444",
      inventory_code: "INV-FH-2026-0001",
      public_token: "a".repeat(32),
      name: "Proyektor Ruang Dekan",
      category: "Elektronik",
      brand: "Epson",
      model: "EB-X500",
      specifications: "3600 Lumens",
      serial_number: "SN-EPS-99",
      purchase_year: 2026,
      purchase_date: "2026-01-10",
      acquisition_cost: 8500000,
      funding_source: "RKAT FH",
      condition: "good",
      operational_status: "active",
      ownership_type: "faculty_unit",
      owner_unit_id: unitA,
      room_id: roomA,
      building_name: "Gedung FH",
      floor_name: "Lantai 1",
      room_name: "Ruang Dekanat",
      responsible_name: "Ahmad Hidayat, S.H.",
      recorded_at: "2026-01-12",
      recorded_by_name: "Petugas FH",
      public_notes: "Lampu proyektor terang",
      internal_notes: "Nomor kontak PJ 0812xxxx - jangan dipublikasi",
      is_archived: false,
      updated_at: "2026-02-01T00:00:00Z",
    };
    const photos: InventoryPhotoLike[] = [
      { id: "p2", item_id: item.id, side: "top", caption: "Atas", documented_at: "2026-01-12" },
      { id: "p1", item_id: item.id, side: "front", caption: "Depan", documented_at: "2026-01-12" },
    ];

    const pub = projectPublicInventoryItem({ item, unit, room, photos });
    expect(pub.responsible_name).toBe("Ahmad Hidayat, S.H.");
    expect(pub.public_notes).toBe("Lampu proyektor terang");
    expect(pub.photos.map((p) => p.side)).toEqual(["front", "top"]);
    expect("internal_notes" in pub).toBe(false);
    expect("acquisition_cost" in pub).toBe(false);
    expect("funding_source" in pub).toBe(false);
  });

  it("menghitung statistik 8 kategori dashboard, unit, lokasi, dan kelengkapan 6 foto", () => {
    const units: InventoryUnitLike[] = [
      { id: unitA, code: "FH", name: "Fakultas Hukum", unit_type: "faculty", is_active: true },
    ];
    const baseItem = (
      id: string,
      condition: InventoryItemLike["condition"],
      operational_status: InventoryItemLike["operational_status"],
      is_archived = false,
    ): InventoryItemLike => ({
      id,
      inventory_code: `INV-${id}`,
      public_token: "b".repeat(32),
      name: `Barang ${id}`,
      category: "Elektronik",
      brand: "Epson",
      model: "",
      specifications: "",
      serial_number: "",
      purchase_year: 2026,
      purchase_date: null,
      acquisition_cost: null,
      funding_source: "",
      condition,
      operational_status,
      ownership_type: "faculty_unit",
      owner_unit_id: unitA,
      room_id: null,
      building_name: "Gedung A",
      floor_name: "Lantai 1",
      room_name: "Ruang 101",
      responsible_name: "PJ",
      recorded_at: "2026-01-10",
      recorded_by_name: "Admin",
      public_notes: "",
      internal_notes: "",
      is_archived,
      updated_at: "2026-01-10T00:00:00Z",
    });

    const items: InventoryItemLike[] = [
      baseItem("1", "new", "active"),
      baseItem("2", "good", "active"),
      baseItem("3", "minor_damage", "in_repair"),
      baseItem("4", "major_damage", "active"),
      baseItem("5", "lost", "active"),
      baseItem("6", "major_damage", "disposed", true),
    ];
    const photos: InventoryPhotoLike[] = ["front", "back", "left", "right", "top", "bottom"].map(
      (side, i) => ({
        id: `ph-${i}`,
        item_id: "1",
        side: side as InventoryPhotoLike["side"],
        caption: "",
        documented_at: "2026-01-10",
      }),
    );

    const stats = computeInventoryDashboardStats({ items, units, rooms: [], photos });
    expect(stats.total).toBe(6);
    expect(stats.newCount).toBe(1);
    expect(stats.goodCount).toBe(1);
    expect(stats.minorDamageCount).toBe(1);
    expect(stats.majorDamageCount).toBe(1);
    expect(stats.inRepairCount).toBe(1);
    expect(stats.lostCount).toBe(1);
    expect(stats.disposedCount).toBe(1);
    expect(stats.completeSixPhotosCount).toBe(1);
    expect(stats.incompletePhotosCount).toBe(5);
    expect(stats.byUnit[0]?.total).toBe(6);
    expect(stats.byLocation[0]?.roomName).toBe("Ruang 101");
  });

  it("memvalidasi magic bytes foto JPG/PNG/WebP dan mengekspor CSV aman dari formula injection", () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const fakeBytes = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(isValidImageMagicBytes(pngBytes, "image/png")).toBe(true);
    expect(isValidImageMagicBytes(jpgBytes, "image/jpeg")).toBe(true);
    expect(isValidImageMagicBytes(fakeBytes, "image/png")).toBe(false);

    const csv = buildInventoryCsvContent({
      items: [
        {
          id: "1",
          inventory_code: "INV-01",
          public_token: "c".repeat(32),
          name: "=CMD('calc')",
          category: "IT",
          brand: "",
          model: "",
          specifications: "",
          serial_number: "",
          purchase_year: 2026,
          purchase_date: null,
          acquisition_cost: 500000,
          funding_source: "",
          condition: "good",
          operational_status: "active",
          ownership_type: "university",
          owner_unit_id: unitA,
          room_id: null,
          building_name: "Gedung A",
          floor_name: "1",
          room_name: "Lab",
          responsible_name: "Budi",
          recorded_at: "2026-01-10",
          recorded_by_name: "Petugas",
          public_notes: "",
          internal_notes: "",
          is_archived: false,
          updated_at: "2026-01-10T00:00:00Z",
        },
      ],
      units: [{ id: unitA, code: "FH", name: "FH", unit_type: "faculty", is_active: true }],
      rooms: [],
      photos: [],
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=CMD('calc')"`);
  });

  it("memvalidasi skema izin petugas unit serta memisahkan edit umum dari field mutasi", () => {
    expect(() =>
      inventoryPermissionSchema.parse({
        user_id: unitA,
        role: "unit_officer",
        unit_id: null,
      }),
    ).toThrow();

    const parsedEdit = updateInventoryItemSchema.parse({
      id: unitA,
      inventory_code: "TIDAK-BOLEH-IKUT",
      condition: "lost",
      name: "Meja Rapat",
      category: "Mebel",
      purchase_year: 2025,
      ownership_type: "faculty_unit",
      responsible_name: "Staf Umum",
      recorded_at: "2026-02-01",
    });
    expect("inventory_code" in parsedEdit).toBe(false);
    expect("condition" in parsedEdit).toBe(false);

    const parsedCreate = createInventoryItemSchema.parse({
      inventory_code: "inv-fh-2026-0001",
      name: "Kursi",
      category: "Mebel",
      purchase_year: 2026,
      condition: "new",
      ownership_type: "faculty_unit",
      owner_unit_id: unitA,
      responsible_name: "Staf",
    });
    expect(parsedCreate.inventory_code).toBe("INV-FH-2026-0001");
  });
});
