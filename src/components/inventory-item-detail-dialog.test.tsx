import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { InventoryItemRow } from "@/lib/inventory-database";
import { InventoryItemDetailDialog } from "./inventory-item-detail-dialog";

vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/inventory.functions", () => ({
  archiveInventoryItem: {},
  correctInventoryHistory: {},
  recordInventoryMutation: {},
}));
vi.mock("@/components/inventory-photo-gallery", () => ({ InventoryPhotoGallery: () => null }));
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "" } }));

const item: InventoryItemRow = {
  id: "example-item",
  inventory_code: "CONTOH-001",
  public_token: "a".repeat(32),
  name: "Barang contoh uji",
  category: "Peralatan",
  brand: "",
  model: "",
  specifications: "",
  serial_number: "",
  purchase_year: 2026,
  purchase_date: null,
  acquisition_cost: null,
  funding_source: "",
  condition: "good",
  operational_status: "active",
  ownership_type: "faculty_unit",
  owner_unit_id: "example-unit",
  room_id: null,
  building_name: "",
  floor_name: "",
  room_name: "",
  responsible_name: "Petugas contoh",
  recorded_at: "2026-12-07",
  recorded_by: "example-user",
  recorded_by_name: "Petugas contoh",
  public_notes: "",
  internal_notes: "",
  is_archived: false,
  archived_at: null,
  archived_by: null,
  archive_reason: "",
  created_at: "2026-12-07T00:00:00Z",
  updated_at: "2026-12-07T00:00:00Z",
  updated_by: "example-user",
};
const props = {
  units: [],
  rooms: [],
  photos: [],
  histories: [],
  access: {
    canAccess: true,
    isSuperAdmin: true,
    isInventoryAdmin: true,
    canManagePermissions: true,
    officerUnitIds: [],
    roleLabel: "Petugas contoh",
  },
  onClose: vi.fn(),
  onEditGeneral: vi.fn(),
  onPrintQr: vi.fn(),
  onUpdated: vi.fn(),
};

describe("tab detail inventaris saat data diperbarui", () => {
  it("mempertahankan tab foto ketika barang yang sama dimuat ulang", () => {
    const { rerender } = render(<InventoryItemDetailDialog {...props} item={item} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Foto 6 Sisi (0/6)" }), {
      button: 0,
      ctrlKey: false,
    });
    rerender(
      <InventoryItemDetailDialog
        {...props}
        item={{ ...item, updated_at: "2026-12-07T01:00:00Z" }}
      />,
    );
    expect(screen.getByRole("tab", { name: "Foto 6 Sisi (0/6)", selected: true })).toBeTruthy();
    rerender(<InventoryItemDetailDialog {...props} item={{ ...item, id: "different-item" }} />);
    expect(screen.getByRole("tab", { name: "Detail Barang", selected: true })).toBeTruthy();
  });
});
