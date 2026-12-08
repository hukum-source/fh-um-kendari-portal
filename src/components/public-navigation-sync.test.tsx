import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { defaultBuiltinSettings } from "@/lib/builtin-service-settings";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    activeProps: _activeProps,
    ...rest
  }: {
    children: ReactNode;
    to: string;
    params?: Record<string, string>;
    activeProps?: Record<string, unknown>;
    [key: string]: unknown;
  }) => {
    const href = params?.["slug"]
      ? to.replace("$slug", params["slug"])
      : params?.["token"]
        ? to.replace("$token", params["token"])
        : to;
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

vi.mock("@/components/count-up", () => ({
  CountUp: ({ value }: { value: string | null }) => <span>{value}</span>,
}));

vi.mock("@/lib/language-switch", () => ({
  LanguageSwitch: () => null,
}));

import { PublicPageShell } from "./public-page-shell";
import { HomeContent } from "./home-content";
import { PortalPreferencesProvider } from "@/lib/portal-theme";
import {
  DEFAULT_PUBLIC_NAVIGATION,
  ensurePublicInventoryNavigation,
  getPageSlugAliases,
} from "@/lib/portal-navigation";

describe("Sinkronisasi menu Jelajahi dengan header, menu Inventaris, dan slider mobile", () => {
  it("ensurePublicInventoryNavigation menambahkan menu Inventaris bila belum ada dan mencegah duplikasi", () => {
    const withoutInv = DEFAULT_PUBLIC_NAVIGATION.filter(
      (item) => item.target_url !== "/inventaris",
    );
    const ensured = ensurePublicInventoryNavigation(withoutInv);
    const invItems = ensured.filter((item) => item.target_url === "/inventaris");
    expect(invItems).toHaveLength(1);
    expect(invItems[0]?.label).toBe("Inventaris");

    const customInv = [
      ...withoutInv,
      {
        id: "custom-inv",
        parent_id: null,
        label: "Inventaris Kampus",
        target_type: "module",
        target_url: "/inventaris",
        page_slug: "inventaris",
        sort_order: 10,
      },
    ];
    const ensuredCustom = ensurePublicInventoryNavigation(customInv);
    expect(ensuredCustom.filter((item) => item.target_url === "/inventaris")).toHaveLength(1);
    expect(ensuredCustom.find((item) => item.id === "custom-inv")?.label).toBe("Inventaris Kampus");
  });

  it("getPageSlugAliases memetakan visi-misi dan visi-dan-misi secara timbal balik", () => {
    expect(getPageSlugAliases("visi-misi")).toEqual(["visi-misi", "visi-dan-misi"]);
    expect(getPageSlugAliases("visi-dan-misi")).toEqual(["visi-dan-misi", "visi-misi"]);
  });

  it("sidebar Jelajahi menampilkan tautan yang sama persis dengan menu header termasuk visi-dan-misi dan Inventaris", () => {
    const portal = {
      identity: null,
      navigation: DEFAULT_PUBLIC_NAVIGATION,
      broadcasts: [],
      error: null,
    };

    const { container } = render(
      <PortalPreferencesProvider>
        <PublicPageShell portal={portal} title="Visi dan Misi" currentSlug="visi-dan-misi">
          <p>Konten uji</p>
        </PublicPageShell>
      </PortalPreferencesProvider>,
    );

    const headerNav = screen.getByRole("navigation", { name: "Navigasi utama" });
    const sidebar = container.querySelector("main aside");
    if (!sidebar) throw new Error("Jelajahi sidebar tidak ditemukan");

    const headerLinks = within(headerNav)
      .getAllByRole("link")
      .map((el) => el.getAttribute("href"))
      .filter((href): href is string => Boolean(href && href !== "/"));

    const sidebarLinks = within(sidebar as HTMLElement)
      .getAllByRole("link")
      .map((el) => el.getAttribute("href"))
      .filter((href): href is string => Boolean(href && href !== "/"));

    expect(sidebarLinks).toContain("/laman/visi-dan-misi");
    expect(sidebarLinks).not.toContain("/laman/visi-misi");
    expect(sidebarLinks).toContain("/inventaris");

    for (const href of new Set(headerLinks)) {
      expect(sidebarLinks).toContain(href);
    }
  });

  it("HeroSlider menampilkan gambar di atas dan layer merah di bawah dengan judul, deskripsi, tombol, serta statistik tanpa tumpang tindih pada desktop dan mobile", () => {
    vi.useFakeTimers();
    try {
      const { container } = render(
        <HomeContent
          content={{
            home: {
              hero: [
                {
                  id: "slide-1",
                  section: "hero",
                  title: "Kuliah Umum Hukum Konstitusi",
                  subtitle: "Berita",
                  body: "Ringkasan berita kegiatan akademik fakultas.",
                  value: "",
                  media_url: "https://example.com/hero.jpg",
                  link_url: "/berita/kuliah-umum",
                  link_label: "Baca selengkapnya",
                  lecturer_slug: null,
                  sort_order: 0,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
                {
                  id: "slide-2",
                  section: "hero",
                  title: "Seminar Nasional Hukum",
                  subtitle: "Agenda",
                  body: "Kegiatan akademik tingkat nasional.",
                  value: "",
                  media_url: "https://example.com/hero-2.jpg",
                  link_url: "/agenda/seminar",
                  link_label: "Selengkapnya",
                  lecturer_slug: null,
                  sort_order: 1,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
              ],
              statistics: [
                {
                  id: "stat-1",
                  section: "statistics",
                  title: "Mahasiswa Aktif",
                  subtitle: "",
                  body: "",
                  value: "1200",
                  media_url: null,
                  link_url: null,
                  link_label: "",
                  lecturer_slug: null,
                  sort_order: 0,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
              ],
              quick_access: [
                {
                  id: "qa-1",
                  section: "quick_access",
                  title: "SIMAK UMK",
                  subtitle: "",
                  body: "Portal akademik mahasiswa dan dosen Universitas Muhammadiyah Kendari.",
                  value: "",
                  media_url: null,
                  link_url: "https://simak.example.invalid",
                  link_label: "",
                  lecturer_slug: null,
                  sort_order: 0,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
                {
                  id: "qa-2",
                  section: "quick_access",
                  title: "E-Jurnal Hukum",
                  subtitle: "Publikasi ilmiah Fakultas Hukum",
                  body: "",
                  value: "",
                  media_url: null,
                  link_url: "https://jurnal.example.invalid",
                  link_label: "",
                  lecturer_slug: null,
                  sort_order: 1,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
                {
                  id: "qa-3",
                  section: "quick_access",
                  title: "Repository",
                  subtitle: "",
                  body: "",
                  value: "",
                  media_url: null,
                  link_url: "https://repo.example.invalid",
                  link_label: "",
                  lecturer_slug: null,
                  sort_order: 2,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
                {
                  id: "qa-4",
                  section: "quick_access",
                  title: "Admisi UMK",
                  subtitle: "",
                  body: "Informasi pendaftaran mahasiswa baru.",
                  value: "",
                  media_url: null,
                  link_url: "https://admisi.example.invalid",
                  link_label: "",
                  lecturer_slug: null,
                  sort_order: 3,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
                {
                  id: "qa-5",
                  section: "quick_access",
                  title: "Tracer Study",
                  subtitle: "",
                  body: "Pendataan alumni Fakultas Hukum UM Kendari.",
                  value: "",
                  media_url: null,
                  link_url: "https://tracer.example.invalid",
                  link_label: "",
                  lecturer_slug: null,
                  sort_order: 4,
                  status: "published",
                  published_at: "2026-12-06T00:00:00Z",
                },
              ],
              dean_welcome: [],
              program_leaders: [],
              about: [],
              partnerships: [],
              video: [],
            },
            news: [],
            agendas: [],
            banners: [],
            builtinServices: [
              {
                ...defaultBuiltinSettings("judul_skripsi"),
                label: "Pengajuan Judul Skripsi",
                description: "Layanan pengajuan judul skripsi mahasiswa.",
                enabled: true,
              },
              {
                ...defaultBuiltinSettings("cek_plagiasi"),
                label: "Pengajuan Cek Plagiasi",
                description: "Layanan pemeriksaan tingkat kesamaan naskah.",
                enabled: true,
              },
            ],
            customServices: [],
            error: null,
          }}
        />,
      );

      const hero = screen.getByRole("region", { name: "Sorotan fakultas" });
      const imageWrapper = hero.querySelector("[data-hero-media]");
      expect(imageWrapper).toBeTruthy();
      expect(imageWrapper?.className).toContain("h-[32svh]");
      expect(imageWrapper?.className).toContain("lg:h-[calc(100svh-6.25rem)]");
      expect(imageWrapper?.className).toContain("lg:min-h-[32rem]");
      expect(imageWrapper?.className).toContain("lg:max-h-none");
      const captionLayer = hero.querySelector("[data-hero-caption]");
      expect(captionLayer?.className).toContain("-mt-16");
      expect(captionLayer?.className).toContain("lg:absolute");
      expect(captionLayer?.className).toContain("lg:inset-x-0");
      expect(captionLayer?.className).toContain("lg:bottom-0");
      expect(captionLayer?.className).toContain("bg-gradient-to-t");
      expect(captionLayer?.className).toContain("to-transparent");
      const heroImages = hero.querySelectorAll(".hero-image");
      expect(heroImages.length).toBe(2);
      for (const img of heroImages) {
        expect(img.className).not.toContain("sm:absolute");
        expect(img.className).toContain("size-full");
        expect(img.className).toContain("object-cover");
      }
      const heroHeading = within(hero).getByRole("heading", {
        name: "Kuliah Umum Hukum Konstitusi",
      });
      expect(heroHeading).toBeVisible();
      expect(heroHeading.className).toContain("lg:text-xl");
      expect(within(hero).getByText("Ringkasan berita kegiatan akademik fakultas.")).toBeVisible();
      expect(within(hero).getByRole("link", { name: /Baca selengkapnya/i })).toBeVisible();

      const stats = screen.getByRole("region", { name: "Statistik fakultas" });
      expect(stats.className).toContain("mt-5");
      expect(stats.className).toContain("sm:mt-8");
      expect(stats.className).not.toContain("-mt-20");
      expect(container.querySelector(".hero-image")?.getAttribute("src")).toBe(
        "https://example.com/hero.jpg",
      );
      const heroSlides = hero.querySelectorAll(".hero-slide");
      expect(heroSlides.length).toBe(2);
      expect(heroSlides[0]?.getAttribute("data-hero-slide")).toBe("active");
      expect(heroSlides[1]?.getAttribute("data-hero-slide")).toBe("inactive");
      expect(within(hero).queryByRole("button", { name: "Slide sebelumnya" })).toBeNull();
      expect(within(hero).queryByRole("button", { name: "Slide berikutnya" })).toBeNull();
      const captionStack = hero.querySelectorAll("[data-hero-caption-item]");
      expect(captionStack.length).toBe(2);
      expect(captionStack[0]?.className).toContain("col-start-1");
      expect(captionStack[0]?.className).toContain("row-start-1");
      expect(captionStack[1]?.className).toContain("col-start-1");
      expect(captionStack[1]?.className).toContain("row-start-1");
      fireEvent.click(within(hero).getByRole("button", { name: "Tampilkan slide 2" }));
      expect(heroSlides[0]?.getAttribute("data-hero-slide")).toBe("inactive");
      expect(heroSlides[1]?.getAttribute("data-hero-slide")).toBe("active");

      const servicesSection = container.querySelector("#layanan");
      const servicesGrid = servicesSection?.querySelector(
        "[data-services-grid='single-row-desktop']",
      );
      expect(servicesGrid).toBeTruthy();
      expect(servicesGrid?.className).toContain("lg:flex-nowrap");
      const serviceLinks = servicesGrid?.querySelectorAll("a") ?? [];
      expect(serviceLinks.length).toBeGreaterThan(0);
      for (const link of serviceLinks) {
        expect(link.className).toContain("w-[calc(50%-0.375rem)]");
        expect(link.className).toContain("sm:w-[calc(50%-0.625rem)]");
        expect(link.className).toContain("lg:flex-1");
      }

      const quickSection = container.querySelector("#akses");
      const quickSlider = quickSection?.querySelector(
        "[data-quick-access-slider='auto-square-single-row']",
      );
      expect(quickSlider).toBeTruthy();
      expect(quickSlider?.getAttribute("data-active-index")).toBe("0");

      const quickTrack = quickSlider?.querySelector("[data-quick-access-track='true']");
      expect(quickTrack).toBeTruthy();
      expect(quickTrack?.className).toContain("flex-nowrap");

      const primaryCards = quickSlider?.querySelectorAll(
        "[data-quick-access-clone='false'] .quick-access-card",
      );
      expect(primaryCards?.length).toBe(5);
      for (const card of primaryCards ?? []) {
        expect(card.className).toContain("aspect-square");
        expect(card.className).toContain("service-card");
      }

      const primaryLinks = quickSlider?.querySelectorAll(
        "[data-quick-access-clone='false'] .quick-access-link",
      );
      expect(primaryLinks?.length).toBe(5);
      expect(
        within(quickSection as HTMLElement).getAllByText(
          "Portal akademik mahasiswa dan dosen Universitas Muhammadiyah Kendari.",
        ).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        within(quickSection as HTMLElement).getAllByText("Tracer Study").length,
      ).toBeGreaterThanOrEqual(1);

      expect(
        within(quickSection as HTMLElement).queryByRole("button", {
          name: "Akses cepat sebelumnya",
        }),
      ).toBeNull();
      expect(
        within(quickSection as HTMLElement).queryByRole("button", {
          name: "Akses cepat berikutnya",
        }),
      ).toBeNull();

      const secondDot = within(quickSection as HTMLElement).getByRole("button", {
        name: "Tampilkan akses cepat 2: E-Jurnal Hukum",
      });
      fireEvent.click(secondDot);
      expect(quickSlider?.getAttribute("data-active-index")).toBe("1");

      act(() => {
        vi.advanceTimersByTime(3250);
      });
      expect(quickSlider?.getAttribute("data-active-index")).toBe("2");

      act(() => {
        vi.advanceTimersByTime(7000);
      });
      expect(heroSlides[0]?.getAttribute("data-hero-slide")).toBe("active");
      expect(heroSlides[1]?.getAttribute("data-hero-slide")).toBe("inactive");
    } finally {
      vi.useRealTimers();
    }
  });
});
