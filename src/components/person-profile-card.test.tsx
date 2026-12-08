import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    className,
    "aria-label": ariaLabel,
  }: {
    children: ReactNode;
    className?: string;
    "aria-label"?: string;
  }) => (
    <a href="#profil" className={className} aria-label={ariaLabel}>
      {children}
    </a>
  ),
  useLoaderData: () => ({
    portal: {
      identity: {
        logo_url: "/logo-fh-umkendari.webp",
      },
    },
  }),
}));

import { PersonProfileCard, ProfilePortrait } from "./person-profile-card";

describe("ProfilePortrait & PersonProfileCard", () => {
  it("menampilkan logo web di sudut kiri atas foto profil kartu dosen dan tendik dengan ukuran ringkas", () => {
    render(
      <div>
        <PersonProfileCard
          kind="dosen"
          slug="ahmad-hidayat"
          name="Dr. Ahmad Hidayat, S.H., M.H."
          photo="https://example.com/dosen.jpg"
          subtitle="Lektor Kepala"
          unit="S1 Ilmu Hukum"
          description="Hukum Tata Negara"
        />
        <PersonProfileCard
          kind="tendik"
          slug="siti-aminah"
          name="Siti Aminah, S.E."
          photo="https://example.com/tendik.jpg"
          subtitle="Kepala Subbagian Akademik"
          unit="Tata Usaha"
          description="Layanan administrasi akademik"
        />
      </div>,
    );

    const badges = screen.getAllByTestId("profile-portrait-web-logo");
    expect(badges).toHaveLength(2);
    for (const badge of badges) {
      expect(badge.className).toContain("justify-start");
      expect(badge.className).toContain("bg-transparent");
      expect(badge.className).not.toContain("absolute");
      expect(badge.closest(".profile-portrait-image")).toBeNull();
      const logoImg = badge.querySelector("img");
      expect(logoImg?.getAttribute("src")).toBe("/logo-fh-umkendari.webp");
      expect(logoImg?.className).toContain("bg-transparent");
      expect(logoImg?.className).toContain("h-3.5");
      expect(logoImg?.className).toContain("sm:h-4");
    }
  });

  it("menyesuaikan ukuran logo web menjadi lebih besar pada tampilan detail dan menyembunyikannya jika foto kosong", () => {
    const { rerender } = render(
      <ProfilePortrait
        photo="https://example.com/detail.jpg"
        name="Prof. Dr. Rahmat, S.H., M.H."
        detail
      />,
    );

    const badge = screen.getByTestId("profile-portrait-web-logo");
    expect(badge.className).toContain("justify-start");
    expect(badge.className).toContain("bg-transparent");
    expect(badge.closest(".profile-portrait-image")).toBeNull();
    const logoImg = badge.querySelector("img");
    expect(logoImg?.getAttribute("src")).toBe("/logo-fh-umkendari.webp");
    expect(logoImg?.className).toContain("h-6");
    expect(logoImg?.className).toContain("sm:h-7");

    rerender(<ProfilePortrait photo={null} name="Tanpa Foto" detail />);
    expect(screen.queryByTestId("profile-portrait-web-logo")).toBeNull();
  });
});
