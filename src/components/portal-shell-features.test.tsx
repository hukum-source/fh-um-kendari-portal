import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    ...rest
  }: {
    children: ReactNode;
    to: string;
    params?: Record<string, string>;
    [key: string]: unknown;
  }) => {
    const href = params?.["slug"] ? to.replace("$slug", params["slug"]) : to;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
  useNavigate: () => vi.fn(),
  useLoaderData: () => ({ portal: { identity: null } }),
  useRouterState: () => false,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ cancelQueries: vi.fn(), clear: vi.fn() }),
}));

vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ ready: true, session: null }),
}));

vi.mock("@/components/traffic-widget", () => ({
  TrafficWidget: () => null,
}));

vi.mock("@/components/broadcast-ticker", () => ({
  BroadcastTicker: () => null,
}));

vi.mock("@/lib/language-switch", () => ({
  LanguageSwitch: () => null,
}));

import { PortalShell } from "./portal-shell";
import { PortalLoader } from "./portal-loader";
import { PortalPreferencesProvider, buildWaMeUrl } from "@/lib/portal-theme";

const samplePortal = {
  identity: {
    name: "Fakultas Hukum Universitas Muhammadiyah Kendari",
    short_name: "FH UM Kendari",
    description: "Fakultas Hukum",
    contact_phone: "0812-3456-7890",
    contact_phone_visible: true,
    contact_email: "fh@umkendari.ac.id",
    contact_email_visible: true,
    cta_label: null,
    cta_url: null,
    cta_visible: false,
    social_links: [],
  },
  navigation: [],
  broadcasts: [],
  error: null,
};

describe("fitur tema, aksesibilitas, wa.me, akses cepat footer, dan logo loader", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    document.documentElement.style.fontSize = "";
  });

  it("tombol mode gelap dan terang pada header mengganti class dark dan menyimpan preferensi", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-color-scheme: dark)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      render(
        <PortalPreferencesProvider>
          <PortalShell portal={samplePortal}>
            <main>Isi</main>
          </PortalShell>
        </PortalPreferencesProvider>,
      );

      expect(document.documentElement.classList.contains("dark")).toBe(false);

      const toggle = screen.getByRole("button", { name: /Aktifkan mode gelap/i });
      fireEvent.click(toggle);
      expect(document.documentElement.classList.contains("dark")).toBe(true);
      expect(localStorage.getItem("fh-theme")).toBe("dark");

      const lightToggle = screen.getByRole("button", { name: /Aktifkan mode terang/i });
      fireEvent.click(lightToggle);
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(localStorage.getItem("fh-theme")).toBe("light");
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("ikon mengapung wa.me dan aksesibilitas tersedia di desktop serta di sidebar menu pada mode mobile", async () => {
    render(
      <PortalPreferencesProvider>
        <PortalShell portal={samplePortal}>
          <main>Isi</main>
        </PortalShell>
      </PortalPreferencesProvider>,
    );

    const desktopDock = screen.getByLabelText("Alat bantu cepat");
    expect(desktopDock.className).toContain("hidden");
    expect(desktopDock.className).toContain("lg:flex");
    expect(desktopDock.className).toContain("left-5");
    expect(desktopDock.className).toContain("bottom-5");
    expect(desktopDock.querySelector('[data-icon="whatsapp-official"]')).toBeTruthy();

    const a11yBtn = screen.getByRole("button", { name: /Buka menu aksesibilitas/i });
    expect(a11yBtn.className).toContain("bg-campus-red");
    expect(a11yBtn.className).toContain("border-white");
    expect(a11yBtn.className).toContain("active:scale-95");

    const waBtn = screen.getByRole("button", { name: /Chat WhatsApp \(wa\.me\)/i });
    expect(waBtn.className).toContain("active:scale-95");

    fireEvent.click(screen.getByRole("button", { name: /Chat WhatsApp \(wa\.me\)/i }));
    const waAnchor = await screen.findByRole("link", { name: /Lanjutkan ke WhatsApp/i });
    expect(waAnchor.getAttribute("href")).toContain("https://wa.me/6281234567890?text=");
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

    fireEvent.click(await screen.findByRole("button", { name: /Buka menu aksesibilitas/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Besar" }));
    fireEvent.click(screen.getByRole("button", { name: /Kontras tinggi/i }));
    fireEvent.click(screen.getByRole("button", { name: /Sorot tautan/i }));
    expect(document.documentElement.style.fontSize).toBe("115%");
    expect(document.documentElement.classList.contains("a11y-high-contrast")).toBe(true);
    expect(document.documentElement.classList.contains("a11y-highlight-links")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

    // Sidebar mobile memuat tombol WhatsApp dan Aksesibilitas
    fireEvent.click(await screen.findByRole("button", { name: "Buka navigasi" }));
    const mobileTools = await screen.findByLabelText("Bantuan dan aksesibilitas");
    expect(mobileTools.textContent).toContain("WhatsApp");
    expect(mobileTools.textContent).toContain("Aksesibilitas");
  });

  it("footer menampilkan Menu Akses Cepat dengan tautan utama portal", () => {
    render(
      <PortalPreferencesProvider>
        <PortalShell portal={samplePortal}>
          <main>Isi</main>
        </PortalShell>
      </PortalPreferencesProvider>,
    );

    const quickNav = screen.getByRole("navigation", { name: /Menu akses cepat footer/i });
    expect(quickNav.textContent).toContain("Beranda");
    expect(quickNav.textContent).toContain("Berita");
    expect(quickNav.textContent).toContain("Agenda Kegiatan");
    expect(quickNav.textContent).toContain("Judul Tugas Akhir");
    expect(quickNav.textContent).toContain("Cek Plagiasi");
    expect(quickNav.textContent).toContain("Validasi Jurnal");
    expect(quickNav.textContent).toContain("Dashboard Akun");
  });

  it("PortalLoader menggunakan gambar logo lampiran dengan ring kuning dan merah berukuran ringkas", () => {
    const { container } = render(<PortalLoader label="Memuat portal…" />);
    const logoImg = screen.getByAltText(/Logo Fakultas Hukum/i);
    expect(logoImg.getAttribute("src")).toBe("/assets/aistudio/logo__4__2bbbfe8e.webp");
    const stage = container.querySelector(".portal-loader-stage");
    expect(stage?.className).toContain("size-24");
    expect(container.querySelector(".portal-loader-ring-yellow")).toBeTruthy();
    expect(container.querySelector(".portal-loader-ring-red")).toBeTruthy();
    expect(container.querySelector(".portal-loader-impact")).toBeTruthy();
  });

  it("buildWaMeUrl memprioritaskan tautan social whatsapp atau menormalkan nomor 08 ke 62", () => {
    expect(
      buildWaMeUrl(
        {
          contact_phone: "0811445566",
          social_links: [
            { provider: "whatsapp", url: "https://wa.me/62899112233", is_visible: true },
          ],
        },
        "Halo",
      ),
    ).toBe("https://wa.me/62899112233?text=Halo");

    expect(
      buildWaMeUrl(
        {
          contact_phone: "0811-4455-66",
          contact_phone_visible: true,
          social_links: [],
        },
        "Konsultasi",
      ),
    ).toBe("https://wa.me/62811445566?text=Konsultasi");
  });
});
