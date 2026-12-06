import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  announcementSchema,
  computeTickerDurationSeconds,
  formatBroadcastSnippet,
  type PublicBroadcast,
} from "@/lib/announcements";
import { BroadcastTicker } from "./broadcast-ticker";

const sampleItems: PublicBroadcast[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Jadwal Yudisium Periode Desember",
    body: "Pendaftaran yudisium dibuka\nsampai tanggal 20 Desember 2026 di loket akademik.",
    audience_roles: ["public", "student"],
    published_at: "2026-12-06T01:00:00.000Z",
    created_at: "2026-12-06T01:00:00.000Z",
  },
];

describe("public broadcast schema & running ticker", () => {
  it("menerima sasaran publik tanpa login pada skema pengumuman", () => {
    const parsed = announcementSchema.parse({
      title: "Informasi Layanan Publik",
      body: "Pelayanan akademik buka pukul 08.00 WITA.",
      audience_roles: ["public"],
      status: "published",
    });
    expect(parsed.audience_roles).toEqual(["public"]);

    expect(() =>
      announcementSchema.parse({
        title: "Tanpa Penerima",
        body: "Isi pengumuman.",
        audience_roles: [],
        status: "draft",
      }),
    ).toThrow();
  });

  it("merapikan ringkasan isi dan durasi ticker berjalan", () => {
    expect(formatBroadcastSnippet("Baris satu\n\n   baris dua")).toBe("Baris satu baris dua");
    expect(formatBroadcastSnippet("a".repeat(200), 20).length).toBeLessThanOrEqual(20);
    expect(computeTickerDurationSeconds(sampleItems)).toBeGreaterThanOrEqual(18);
  });

  it("tidak merender bilah saat tidak ada broadcast aktif", () => {
    const { container } = render(<BroadcastTicker items={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("menampilkan pesan broadcast berjalan, mendukung jeda, dan membuka detail saat diklik", () => {
    const { container } = render(<BroadcastTicker items={sampleItems} />);
    const track = container.querySelector(".broadcast-marquee-track");
    expect(track).not.toBeNull();
    expect(track?.getAttribute("data-paused")).toBe("false");

    const toggleButton = screen.getByRole("button", { name: "Jeda pesan berjalan" });
    fireEvent.click(toggleButton);
    expect(track?.getAttribute("data-paused")).toBe("true");

    const itemButton = screen.getByRole("button", {
      name: /Jadwal Yudisium Periode Desember/i,
    });
    fireEvent.click(itemButton);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getAllByText(/Publik \(Tanpa login\), Mahasiswa/).length).toBeGreaterThan(0);
  });

  it("menempatkan tulisan Broadcast di ujung kiri dan tombol jeda/putar di ujung kanan pada laman publik", () => {
    const { container } = render(<BroadcastTicker items={sampleItems} variant="public" />);
    const section = container.querySelector("[data-broadcast-ticker]");
    const bar = section?.firstElementChild as HTMLElement | null;
    expect(bar).not.toBeNull();
    expect(bar?.className).toContain("w-full");
    expect(bar?.className).toContain("justify-between");
    expect(bar?.className).not.toContain("max-w-portal");

    const children = Array.from(bar?.children ?? []);
    expect(children).toHaveLength(3);
    expect(children[0]?.textContent).toContain("Broadcast");
    expect(children[1]?.className).toContain("broadcast-marquee-viewport");
    expect(children[2]?.getAttribute("aria-label")).toBe("Jeda pesan berjalan");
  });
});
