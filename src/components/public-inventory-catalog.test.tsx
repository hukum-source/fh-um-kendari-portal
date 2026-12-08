import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { PublicInventoryItem } from "@/lib/inventory-rules";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    className,
    params,
  }: {
    children: ReactNode;
    className?: string;
    params?: { token?: string };
  }) => (
    <a href={`/inventaris/${params?.token ?? ""}`} className={className}>
      {children}
    </a>
  ),
}));

import { PublicInventoryCatalog } from "./public-inventory-catalog";

const SAMPLE_ITEMS: PublicInventoryItem[] = [
  {
    id: "item-1",
    public_token: "token-proyektor-1",
    inventory_code: "INV-FH-2026-0001",
    name: "Proyektor Ruang Sidang",
    category: "Elektronik",
    brand: "Epson",
    model: "EB-X500",
    serial_number: "EPS-2026-01",
    purchase_year: 2026,
    condition: "good",
    operational_status: "active",
    ownership_type: "faculty_unit",
    owner_unit_name: "Fakultas Hukum UM Kendari",
    owner_unit_code: "FH",
    building_name: "Gedung FH",
    floor_name: "Lantai 1",
    room_name: "Ruang Sidang Semu",
    responsible_name: "Ahmad Hidayat",
    public_notes: "Digunakan untuk kegiatan praktik peradilan semu.",
    is_archived: false,
    updated_at: "2026-02-01T00:00:00Z",
    photos: [
      {
        id: "photo-1",
        side: "front",
        caption: "Tampak depan",
        documented_at: "2026-02-01",
      },
    ],
  },
];

describe("PublicInventoryCatalog", () => {
  it("menyediakan pilihan tampilan Card, Tiles, Tabel, dan Detail pada laman inventaris", () => {
    render(
      <PublicInventoryCatalog
        items={SAMPLE_ITEMS}
        units={[{ id: "u1", code: "FH", name: "Fakultas Hukum UM Kendari" }]}
      />,
    );

    expect(screen.getByTestId("public-inventory-card-view")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Card$/i })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: /^Tiles$/i }));
    expect(screen.getByTestId("public-inventory-tiles-view")).toBeInTheDocument();
    expect(screen.getByText("Proyektor Ruang Sidang")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Tabel$/i }));
    expect(screen.getByTestId("public-inventory-table-view")).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Kode & Tahun/i })).toBeInTheDocument();
    expect(screen.getByText("Proyektor Ruang Sidang")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Detail$/i }));
    expect(screen.getByTestId("public-inventory-detail-view")).toBeInTheDocument();
    expect(screen.getByText(/No\. Seri EPS-2026-01/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Digunakan untuk kegiatan praktik peradilan semu\./i),
    ).toBeInTheDocument();
  });
});
