import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InventoryWorkspaceData } from "@/lib/inventory.functions";

const {
  getWorkspaceMock,
  createItemMock,
  updateItemMock,
  saveUnitMock,
  saveRoomMock,
  savePermissionMock,
  revokePermissionMock,
  getKopMock,
  printHtmlMock,
  deliverFileMock,
} = vi.hoisted(() => ({
  getWorkspaceMock: vi.fn(),
  createItemMock: vi.fn(),
  updateItemMock: vi.fn(),
  saveUnitMock: vi.fn(),
  saveRoomMock: vi.fn(),
  savePermissionMock: vi.fn(),
  revokePermissionMock: vi.fn(),
  getKopMock: vi.fn(),
  printHtmlMock: vi.fn(),
  deliverFileMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
  useLoaderData: () => ({ portal: { identity: null } }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === getInventoryWorkspace) return getWorkspaceMock;
    if (fn === createInventoryItem) return createItemMock;
    if (fn === updateInventoryItem) return updateItemMock;
    if (fn === saveInventoryUnit) return saveUnitMock;
    if (fn === saveInventoryRoom) return saveRoomMock;
    if (fn === saveInventoryPermission) return savePermissionMock;
    if (fn === revokeInventoryPermission) return revokePermissionMock;
    if (fn === getPrintableLetterhead) return getKopMock;
    return vi.fn().mockResolvedValue({});
  },
}));

vi.mock("@/lib/inventory.functions", () => ({
  getInventoryWorkspace: Symbol("getInventoryWorkspace"),
  createInventoryItem: Symbol("createInventoryItem"),
  updateInventoryItem: Symbol("updateInventoryItem"),
  saveInventoryUnit: Symbol("saveInventoryUnit"),
  saveInventoryRoom: Symbol("saveInventoryRoom"),
  saveInventoryPermission: Symbol("saveInventoryPermission"),
  revokeInventoryPermission: Symbol("revokeInventoryPermission"),
  deleteInventoryUnit: Symbol("deleteInventoryUnit"),
  deleteInventoryRoom: Symbol("deleteInventoryRoom"),
  deleteInventoryPermission: Symbol("deleteInventoryPermission"),
  recordInventoryMutation: Symbol("recordInventoryMutation"),
  archiveInventoryItem: Symbol("archiveInventoryItem"),
  correctInventoryHistory: Symbol("correctInventoryHistory"),
  uploadInventoryPhoto: Symbol("uploadInventoryPhoto"),
  deleteInventoryPhoto: Symbol("deleteInventoryPhoto"),
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: Symbol("getPrintableLetterhead"),
}));

vi.mock("@/lib/ebimbingan-reports", () => ({
  printHtmlDocument: (...args: unknown[]) => printHtmlMock(...args),
}));

vi.mock("@/lib/file-download", () => ({
  deliverFile: (...args: unknown[]) => deliverFileMock(...args),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,iVBORw0KGgo="),
  },
}));

vi.mock("@/components/confirm-dialog", () => ({
  confirmAction: vi.fn().mockResolvedValue(true),
  promptInput: vi.fn().mockResolvedValue("Alasan uji"),
}));

import {
  createInventoryItem,
  getInventoryWorkspace,
  revokeInventoryPermission,
  saveInventoryPermission,
  saveInventoryRoom,
  saveInventoryUnit,
  updateInventoryItem,
} from "@/lib/inventory.functions";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import { InventoryWorkspace } from "./inventory-workspace";

const UNIT_FH = "11111111-1111-4111-8111-111111111111";
const ROOM_TU = "22222222-2222-4222-8222-222222222222";
const ITEM_1 = "33333333-3333-4333-8333-333333333333";

function sampleWorkspace(): InventoryWorkspaceData {
  return {
    schemaReady: true,
    access: {
      canAccess: true,
      isSuperAdmin: true,
      isInventoryAdmin: true,
      canManagePermissions: true,
      officerUnitIds: [],
      roleLabel: "Super Admin & Admin Inventaris",
    },
    units: [
      {
        id: UNIT_FH,
        code: "FH",
        name: "Fakultas Hukum UM Kendari",
        unit_type: "faculty",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ],
    rooms: [
      {
        id: ROOM_TU,
        unit_id: UNIT_FH,
        building: "Gedung FH",
        floor: "Lantai 1",
        room_name: "Ruang Tata Usaha",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    ],
    items: [
      {
        id: ITEM_1,
        inventory_code: "INV-FH-2026-0001",
        public_token: "a".repeat(32),
        name: "Proyektor Ruang Sidang",
        category: "Elektronik",
        brand: "Epson",
        model: "EB-X500",
        specifications: "3600 Lumens",
        serial_number: "EPS-01",
        purchase_year: 2026,
        purchase_date: "2026-01-10",
        acquisition_cost: 7500000,
        funding_source: "RKAT FH",
        condition: "good",
        operational_status: "active",
        ownership_type: "faculty_unit",
        owner_unit_id: UNIT_FH,
        room_id: ROOM_TU,
        building_name: "Gedung FH",
        floor_name: "Lantai 1",
        room_name: "Ruang Tata Usaha",
        responsible_name: "Ahmad Hidayat",
        recorded_at: "2026-01-12",
        recorded_by: "user-1",
        recorded_by_name: "Super Admin",
        public_notes: "Baik",
        internal_notes: "Privat",
        is_archived: false,
        archived_at: null,
        archived_by: null,
        archive_reason: "",
        created_at: "2026-01-12T00:00:00Z",
        updated_at: "2026-01-12T00:00:00Z",
        updated_by: "user-1",
      },
    ],
    photos: [
      {
        id: "photo-1",
        item_id: ITEM_1,
        side: "front",
        storage_key: `${ITEM_1}/front-1.jpg`,
        caption: "Depan",
        documented_at: "2026-01-12",
        mime_type: "image/jpeg",
        file_size: 12000,
        uploaded_by: "user-1",
        created_at: "2026-01-12T00:00:00Z",
        updated_at: "2026-01-12T00:00:00Z",
      },
    ],
    histories: [],
    permissions: [],
    assignableUsers: [],
  };
}

describe("InventoryWorkspace UI flows", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getWorkspaceMock.mockResolvedValue(sampleWorkspace());
    getKopMock.mockResolvedValue({ letterhead: null });
    createItemMock.mockResolvedValue({
      item: {
        ...sampleWorkspace().items[0],
        id: "44444444-4444-4444-8444-444444444444",
        inventory_code: "INV-FH-2026-0002",
        name: "Scanner Arsip",
      },
    });
  });

  it("menampilkan ringkasan inventaris, membuka form tambah, meng-generate kode, dan mencetak label QR", async () => {
    getKopMock.mockResolvedValue({
      letterhead: {
        portrait_enabled: true,
        landscape_enabled: true,
        logo_url: "/media/kop-logo.png",
        line1: "UNIVERSITAS PORTRAIT",
        line2: "FAKULTAS HUKUM",
        line3: "",
        address: "Jl. Portrait",
        contact: "",
        template_html: "<p>KOP INVENTARIS PORTRAIT</p>",
        footer_html: "<p>FOOTER INVENTARIS PORTRAIT</p>",
        landscape_template_html: "<p>KOP INVENTARIS LANDSCAPE</p>",
        landscape_footer_html: "<p>FOOTER INVENTARIS LANDSCAPE</p>",
      },
    });
    render(<InventoryWorkspace initialWorkspace={sampleWorkspace()} />);

    expect(screen.getByText("Total Barang Terdaftar")).toBeInTheDocument();
    expect(screen.getByText("Barang Baru")).toBeInTheDocument();
    expect(screen.getByText("Baik / Layak Digunakan")).toBeInTheDocument();
    expect(screen.getByText("Ringkasan per Fakultas / Unit")).toBeInTheDocument();
    expect(screen.getByText("Ringkasan per Gedung & Ruangan")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Tambah Barang/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generate/i }));

    const codeInput = screen.getByLabelText(/Kode Inventaris Unik/i) as HTMLInputElement;
    expect(codeInput.value).toBe("INV-FH-2026-0002");

    fireEvent.change(screen.getByLabelText(/Nama Barang/i), {
      target: { value: "Scanner Arsip" },
    });
    fireEvent.change(screen.getByLabelText(/Kategori/i), {
      target: { value: "Elektronik" },
    });
    fireEvent.change(screen.getByLabelText(/Nama Penanggung Jawab/i), {
      target: { value: "Siti Aminah" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Simpan & Lanjutkan Upload Foto/i }));
    await waitFor(() => {
      expect(createItemMock).toHaveBeenCalledTimes(1);
    });

    const labelsTab = screen.getByRole("tab", { name: /Cetak Label QR/i });
    fireEvent.mouseDown(labelsTab);
    fireEvent.click(labelsTab);
    await waitFor(() => {
      expect(screen.getByText("Pratinjau Stiker QR Siap Cetak")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Orientasi"), { target: { value: "landscape" } });
    fireEvent.change(screen.getByLabelText("Kertas"), { target: { value: "F4" } });
    fireEvent.click(screen.getByRole("button", { name: /Cetak 1 Label QR/i }));
    await waitFor(() => {
      expect(printHtmlMock).toHaveBeenCalledTimes(1);
    });
    const htmlPrinted = String(printHtmlMock.mock.calls[0]?.[0] ?? "");
    expect(htmlPrinted).toContain("INV-FH-2026-0001");
    expect(htmlPrinted).toContain("Proyektor Ruang Sidang");
    expect(htmlPrinted).toContain("size: 330mm 215mm");
    expect(htmlPrinted).toContain("KOP INVENTARIS LANDSCAPE");
    expect(htmlPrinted).toContain("FOOTER INVENTARIS LANDSCAPE");

    const reportsTab = screen.getByRole("tab", { name: /Laporan/i });
    fireEvent.mouseDown(reportsTab);
    fireEvent.click(reportsTab);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Ekspor CSV/i })).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Ukuran kertas laporan inventaris"), {
      target: { value: "F4" },
    });
    fireEvent.change(screen.getByLabelText("Orientasi laporan inventaris"), {
      target: { value: "portrait" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Cetak \/ PDF Kop Kampus/i }));
    await waitFor(() => {
      expect(printHtmlMock).toHaveBeenCalledTimes(2);
    });
    const reportHtmlPrinted = String(printHtmlMock.mock.calls[1]?.[0] ?? "");
    expect(reportHtmlPrinted).toContain("size: 215mm 330mm");
    expect(reportHtmlPrinted).toContain("KOP INVENTARIS PORTRAIT");
    expect(reportHtmlPrinted).toContain("FOOTER INVENTARIS PORTRAIT");

    fireEvent.click(screen.getByRole("button", { name: /Ekspor CSV/i }));
    await waitFor(() => {
      expect(deliverFileMock).toHaveBeenCalledTimes(1);
    });
  });

  it("menyimpan unit pertama lalu mengirim pendataan barang dengan unit tersebut", async () => {
    const empty = { ...sampleWorkspace(), units: [], rooms: [], items: [], photos: [] };
    const populated = { ...empty, units: sampleWorkspace().units };
    saveUnitMock.mockResolvedValue({ unit: populated.units[0] });
    getWorkspaceMock.mockResolvedValue(populated);
    render(<InventoryWorkspace initialWorkspace={empty} />);
    fireEvent.click(screen.getByRole("button", { name: /Tambah Barang/i }));
    fireEvent.change(screen.getByLabelText(/Kode Unit/i), { target: { value: "FH" } });
    fireEvent.change(screen.getByLabelText(/Nama Fakultas \/ Unit/i), {
      target: { value: "Fakultas Hukum UM Kendari" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Simpan Unit & Lanjutkan/i }));
    await waitFor(() =>
      expect(saveUnitMock).toHaveBeenCalledWith({
        data: { code: "FH", name: "Fakultas Hukum UM Kendari", unit_type: "unit", is_active: true },
      }),
    );
    await waitFor(() => expect(screen.getByLabelText(/Nama Barang/i)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Generate/i }));
    fireEvent.change(screen.getByLabelText(/Nama Barang/i), { target: { value: "Scanner Arsip" } });
    fireEvent.change(screen.getByLabelText(/Kategori/i), { target: { value: "Elektronik" } });
    fireEvent.change(screen.getByLabelText(/Nama Penanggung Jawab/i), {
      target: { value: "Petugas Uji" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Simpan & Lanjutkan Upload Foto/i }));
    await waitFor(() =>
      expect(createItemMock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          owner_unit_id: UNIT_FH,
          inventory_code: "INV-FH-2026-0001",
          name: "Scanner Arsip",
          category: "Elektronik",
        }),
      }),
    );
  });

  it("menyediakan mode tampilan Card, Tiles, Tabel, dan Detail pada tab Data Barang", async () => {
    render(<InventoryWorkspace initialWorkspace={sampleWorkspace()} />);

    const itemsTab = screen.getByRole("tab", { name: /Data Barang/i });
    fireEvent.mouseDown(itemsTab);
    fireEvent.click(itemsTab);

    await waitFor(() => {
      expect(screen.getByTestId("inventory-workspace-table-view")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /^Tabel$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: /^Card$/i }));
    expect(screen.getByTestId("inventory-workspace-card-view")).toBeInTheDocument();
    expect(screen.getByText("Proyektor Ruang Sidang")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Tiles$/i }));
    expect(screen.getByTestId("inventory-workspace-tiles-view")).toBeInTheDocument();
    expect(screen.getByText("Proyektor Ruang Sidang")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Detail$/i }));
    expect(screen.getByTestId("inventory-workspace-detail-view")).toBeInTheDocument();
    expect(screen.getByText(/No\. Seri EPS-01/i)).toBeInTheDocument();
  });
});
