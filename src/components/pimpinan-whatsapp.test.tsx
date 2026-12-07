import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  saveIdentity: vi.fn(async () => ({ saved: true })),
  getCmsWorkspace: vi.fn(),
}));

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

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  createServerFn: () => ({
    middleware: () => ({
      inputValidator: () => ({
        handler: () => vi.fn(),
      }),
      handler: () => vi.fn(),
    }),
    inputValidator: () => ({
      handler: () => vi.fn(),
    }),
    handler: () => vi.fn(),
  }),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/hooks/use-saving-server-fn", () => ({
  useSavingServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/cms.functions", () => ({
  deleteCmsPage: vi.fn(),
  deleteNavigationItem: vi.fn(),
  getCmsWorkspace: mocks.getCmsWorkspace,
  reorderNavigationItem: vi.fn(),
  saveNavigationItem: vi.fn(),
  updatePortalIdentity: mocks.saveIdentity,
}));

vi.mock("@/components/news-manager", () => ({ NewsManager: () => null }));
vi.mock("@/components/agenda-manager", () => ({ AgendaManager: () => null }));
vi.mock("@/components/home-manager", () => ({ HomeManager: () => null }));
vi.mock("@/components/banner-manager", () => ({ BannerManager: () => null }));
vi.mock("@/components/image-upload-field", () => ({ ImageUploadField: () => null }));
vi.mock("@/components/confirm-dialog", () => ({ confirmAction: vi.fn(async () => true) }));
vi.mock("@/components/count-up", () => ({
  CountUp: ({ value }: { value: number }) => <span>{value}</span>,
}));
vi.mock("@/components/traffic-widget", () => ({ TrafficWidget: () => null }));
vi.mock("@/components/broadcast-ticker", () => ({ BroadcastTicker: () => null }));
vi.mock("@/lib/language-switch", () => ({ LanguageSwitch: () => null }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ cancelQueries: vi.fn(), clear: vi.fn() }),
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ ready: true, session: null }),
}));

import { HomeContent } from "./home-content";
import { CmsWorkspace } from "./cms-workspace";
import { PortalShell } from "./portal-shell";
import { ServiceWhatsAppButton } from "./portal-floating-tools";
import { PortalPreferencesProvider } from "@/lib/portal-theme";
import { buildWaMeUrl, isValidWaPhone, isWaEnabled, resolveWaDefaultMessage } from "@/lib/whatsapp";

describe("slider mobile Pimpinan Fakultas dan manajemen kontak wa.me layanan publik", () => {
  beforeEach(() => {
    mocks.saveIdentity.mockClear();
    mocks.getCmsWorkspace.mockResolvedValue({
      pages: [],
      navigation: [],
      identity: null,
      news: [],
      agendas: [],
      homeItems: [],
      banners: [],
    });
  });

  it("menampilkan Pimpinan Fakultas sebagai slider horizontal di mobile dengan tombol geser kiri/kanan", () => {
    const { container } = render(
      <PortalPreferencesProvider>
        <HomeContent
          content={{
            home: {
              hero: [],
              statistics: [],
              quick_access: [],
              dean_welcome: [],
              program_leaders: [
                {
                  id: "leader-1",
                  section: "program_leaders",
                  title: "Dr. Ahmad, S.H., M.H.",
                  subtitle: "Dekan Fakultas Hukum",
                  body: "",
                  media_url: null,
                  link_url: null,
                  sort_order: 0,
                  value: "",
                  link_label: "",
                  status: "published",
                  published_at: "2026-01-01T00:00:00Z",
                  lecturer_slug: null,
                },
                {
                  id: "leader-2",
                  section: "program_leaders",
                  title: "Dr. Sari, S.H., M.H.",
                  subtitle: "Wakil Dekan I",
                  body: "",
                  media_url: null,
                  link_url: null,
                  sort_order: 1,
                  value: "",
                  link_label: "",
                  status: "published",
                  published_at: "2026-01-01T00:00:00Z",
                  lecturer_slug: null,
                },
              ],
              about: [],
              partnerships: [],
              video: [],
            },
            news: [],
            agendas: [],
            banners: [],
            builtinServices: [],
            customServices: [],
            error: null,
          }}
        />
      </PortalPreferencesProvider>,
    );

    const track = container.querySelector(".program-leaders-track") as HTMLDivElement;
    expect(track).toBeTruthy();
    expect(track.className).toContain("overflow-x-auto");
    expect(track.className).toContain("snap-x");
    expect(track.className).toContain("sm:overflow-visible");

    const scrollByMock = vi.fn();
    const scrollToMock = vi.fn();
    track.scrollBy = scrollByMock;
    track.scrollTo = scrollToMock;
    Object.defineProperty(track, "scrollWidth", { value: 600, configurable: true });
    Object.defineProperty(track, "clientWidth", { value: 300, configurable: true });
    Object.defineProperty(track, "scrollLeft", { value: 0, configurable: true });

    const rightBtn = screen.getByRole("button", { name: "Geser pimpinan ke kanan" });
    const leftBtn = screen.getByRole("button", { name: "Geser pimpinan ke kiri" });
    fireEvent.click(rightBtn);
    expect(scrollByMock).toHaveBeenCalled();
    fireEvent.click(leftBtn);
    expect(scrollToMock).toHaveBeenCalled();
  });

  it("buildWaMeUrl memprioritaskan whatsapp_number layanan publik dan menghormati whatsapp_visible", () => {
    expect(isValidWaPhone("081234567890")).toBe(true);
    expect(isValidWaPhone("1234")).toBe(false);

    expect(
      buildWaMeUrl(
        {
          whatsapp_number: "0852-1122-3344",
          whatsapp_visible: true,
          contact_phone: "0811000000",
          social_links: [
            { provider: "whatsapp", url: "https://wa.me/62899112233", is_visible: true },
          ],
        },
        "Cek status skripsi",
      ),
    ).toBe("https://wa.me/6285211223344?text=Cek%20status%20skripsi");

    expect(isWaEnabled({ whatsapp_visible: false })).toBe(false);
    expect(isWaEnabled({ whatsapp_visible: true })).toBe(true);
    expect(resolveWaDefaultMessage({ whatsapp_message: "Halo Layanan Publik FH" })).toBe(
      "Halo Layanan Publik FH",
    );
  });

  it("menyembunyikan tombol wa.me saat whatsapp_visible=false dan memakai nomor/pesan terkelola saat aktif", async () => {
    const portalEnabled = {
      identity: {
        name: "FH UM Kendari",
        short_name: "FH UM Kendari",
        description: "Fakultas Hukum",
        contact_phone: "0811111111",
        contact_phone_visible: true,
        contact_email: "fh@umkendari.ac.id",
        contact_email_visible: true,
        whatsapp_number: "082233445566",
        whatsapp_visible: true,
        whatsapp_message: "Halo Admin Layanan Publik!",
        cta_label: null,
        cta_url: null,
        cta_visible: false,
        social_links: [],
      },
      navigation: [],
      broadcasts: [],
      error: null,
    };

    const { rerender } = render(
      <PortalPreferencesProvider>
        <PortalShell portal={portalEnabled}>
          <main>
            <ServiceWhatsAppButton serviceTitle="Cek Plagiasi" />
          </main>
        </PortalShell>
      </PortalPreferencesProvider>,
    );

    expect(screen.getByRole("button", { name: /Chat WhatsApp \(wa\.me\)/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tanya Admin via WhatsApp/i }));
    const link = await screen.findByRole("link", { name: /Lanjutkan ke WhatsApp/i });
    expect(link.getAttribute("href")).toContain("https://wa.me/6282233445566?text=");
    expect(link.getAttribute("href")).toContain("Cek%20Plagiasi");
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

    rerender(
      <PortalPreferencesProvider>
        <PortalShell
          portal={{
            ...portalEnabled,
            identity: { ...portalEnabled.identity, whatsapp_visible: false },
          }}
        >
          <main>
            <ServiceWhatsAppButton serviceTitle="Cek Plagiasi" />
          </main>
        </PortalShell>
      </PortalPreferencesProvider>,
    );

    expect(screen.queryByRole("button", { name: /Chat WhatsApp \(wa\.me\)/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Tanya Admin via WhatsApp/i })).toBeNull();
  });

  it("CMS Identitas menyediakan manajemen kontak WhatsApp (wa.me) dan menyimpan ke server", async () => {
    render(
      <CmsWorkspace
        section="identity"
        onSectionChange={vi.fn()}
        initialData={{
          pages: [],
          navigation: [],
          identity: {
            name: "Fakultas Hukum",
            short_name: "FH UM Kendari",
            description: "Deskripsi",
            name_visible: true,
            description_visible: true,
            logo_url: null,
            contact_phone: "0811111111",
            contact_phone_visible: true,
            contact_email: "fh@umkendari.ac.id",
            contact_email_visible: true,
            whatsapp_number: "081234567890",
            whatsapp_visible: true,
            whatsapp_message: "Halo Layanan FH",
            cta_label: null,
            cta_url: null,
            cta_visible: false,
            timezone: "Asia/Makassar",
            font: "Roboto",
            colors: { maroon: "#8B0000", red: "#D62828" },
            social_links: [],
          },
          news: [],
          agendas: [],
          homeItems: [],
          banners: [],
        }}
      />,
    );

    expect(screen.getByText(/Manajemen Kontak WhatsApp \(wa\.me\) Layanan Publik/i)).toBeTruthy();
    const waInput = screen.getByLabelText(/Nomor WhatsApp \(wa\.me\)/i) as HTMLInputElement;
    const msgInput = screen.getByLabelText(/Pesan default WhatsApp/i) as HTMLTextAreaElement;

    fireEvent.change(waInput, { target: { value: "085311223344" } });
    fireEvent.change(msgInput, { target: { value: "Halo saya ingin konsultasi layanan." } });

    expect(screen.getByText(/https:\/\/wa\.me\/6285311223344/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Simpan identitas/i }));

    await waitFor(() => {
      expect(mocks.saveIdentity).toHaveBeenCalledWith({
        data: expect.objectContaining({
          whatsapp_number: "085311223344",
          whatsapp_visible: true,
          whatsapp_message: "Halo saya ingin konsultasi layanan.",
        }),
      });
    });
  });
});
