import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InventoryItemRow, InventoryUnitRow } from "@/lib/inventory-database";

const { printHtmlMock } = vi.hoisted(() => ({
  printHtmlMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useLoaderData: () => ({
    portal: {
      identity: {
        logo_url: "/logo-fh-umkendari.webp",
      },
    },
  }),
}));

vi.mock("@/lib/ebimbingan-reports", () => ({
  printHtmlDocument: (...args: unknown[]) => printHtmlMock(...args),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,iVBORw0KGgo="),
  },
}));

import { InventoryLabelPrinter } from "./inventory-label-printer";

const UNIT_FH: InventoryUnitRow = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "FH",
  name: "Fakultas Hukum UM Kendari",
  unit_type: "faculty",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const ITEM_1: InventoryItemRow = {
  id: "33333333-3333-4333-8333-333333333333",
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
  owner_unit_id: UNIT_FH.id,
  room_id: null,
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
};

describe("InventoryLabelPrinter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("menampilkan nama INVENTARIS HUKUM Universitas Muhammadiyah Kendari dan ukuran logo yang diperbesar pada pratinjau dan hasil cetak", async () => {
    render(<InventoryLabelPrinter items={[ITEM_1]} units={[UNIT_FH]} />);

    expect(screen.getByText("INVENTARIS")).toBeInTheDocument();
    expect(screen.getByText("FAKULTAS HUKUM")).toBeInTheDocument();
    expect(screen.getByText("Universitas Muhammadiyah Kendari")).toBeInTheDocument();

    const card = screen.getByTestId("inventory-qr-card");
    expect(card.style.backgroundColor).toBe("rgb(255, 255, 255)");
    const watermark = screen.getByTestId("inventory-qr-watermark");
    expect(watermark.style.backgroundImage).toContain("green_islamic_lattice_pattern.png");

    await waitFor(() => {
      expect(screen.getByAltText("QR INV-FH-2026-0001")).toBeInTheDocument();
    });

    const logo = screen.getByAltText("Logo Portal UM Kendari") as HTMLImageElement;
    expect(logo.getAttribute("src")).toBe("/logo-fh-umkendari.webp");
    expect(logo.style.height).toBe("32px");
    expect(logo.style.width).toBe("auto");
    expect(logo.style.maxWidth).toBe("45%");

    fireEvent.change(screen.getByLabelText("Ukuran Label"), {
      target: { value: "large" },
    });
    expect(logo.style.height).toBe("46px");
    expect(logo.style.width).toBe("auto");

    fireEvent.click(screen.getByRole("button", { name: /Cetak 1 Label QR/i }));
    await waitFor(() => {
      expect(printHtmlMock).toHaveBeenCalledTimes(1);
    });

    const htmlPrinted = String(printHtmlMock.mock.calls[0]?.[0] ?? "");
    expect(htmlPrinted).toContain("/logo-fh-umkendari.webp");
    expect(htmlPrinted).toContain(">INVENTARIS<");
    expect(htmlPrinted).toContain(">FAKULTAS HUKUM<");
    expect(htmlPrinted).toContain(">Universitas Muhammadiyah Kendari<");
    expect(htmlPrinted).toContain("height: 46px;");
    expect(htmlPrinted).toContain("#029241");
    expect(htmlPrinted).toContain("green_islamic_lattice_pattern.png");
    expect(htmlPrinted).toContain("background-color: #ffffff;");
    expect(htmlPrinted).toContain("sticker-watermark");
    expect(htmlPrinted).not.toContain("sticker-logo-wrap");
    expect(htmlPrinted).toContain("print-color-adjust: exact");
    expect(htmlPrinted).toContain("INV-FH-2026-0001");
  });
});
