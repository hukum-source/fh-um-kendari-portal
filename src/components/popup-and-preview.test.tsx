import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { defaultBuiltinSettings } from "@/lib/builtin-service-settings";
import { serviceKeys } from "@/lib/service-config";

const mocks = vi.hoisted(() => ({
  getBuiltinServices: vi.fn(),
  getDashboardState: vi.fn(),
  getPublishedServiceBySlug: vi.fn(),
  submitServiceRequest: vi.fn(),
  getServiceResultDownload: vi.fn(),
  getServiceResultPreview: vi.fn(),
  getServiceResultPrint: vi.fn(),
  deliverFile: vi.fn(),
  printPdfBlob: vi.fn(),
  printStudentLetterPdf: vi.fn(),
  getEbimbinganOverview: vi.fn(),
  getPrintableLetterhead: vi.fn(),
  createGuidanceProject: vi.fn(),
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
  useRouter: () => ({ invalidate: vi.fn() }),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    ready: true,
    session: { user: { id: "11111111-1111-4111-8111-111111111111" } },
  }),
}));

vi.mock("@/lib/builtin-services.functions", () => ({
  getBuiltinServices: mocks.getBuiltinServices,
}));

vi.mock("@/lib/dashboard.functions", () => ({
  getDashboardState: mocks.getDashboardState,
}));

vi.mock("@/lib/service-catalog.functions", () => ({
  getPublishedServiceBySlug: mocks.getPublishedServiceBySlug,
  submitCustomServiceRequest: vi.fn(),
}));

vi.mock("@/lib/services.functions", () => ({
  submitServiceRequest: mocks.submitServiceRequest,
}));

vi.mock("@/lib/service-results.functions", () => ({
  getServiceResultDownload: mocks.getServiceResultDownload,
  getServiceResultPreview: mocks.getServiceResultPreview,
  getServiceResultPrint: mocks.getServiceResultPrint,
}));

vi.mock("@/lib/file-download", () => ({
  deliverFile: mocks.deliverFile,
}));

vi.mock("@/lib/student-letter-pdf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/student-letter-pdf")>();
  return {
    ...actual,
    printPdfBlob: mocks.printPdfBlob,
    printStudentLetterPdf: mocks.printStudentLetterPdf,
  };
});

vi.mock("@/lib/ebimbingan.functions", () => ({
  getEbimbinganOverview: mocks.getEbimbinganOverview,
  getGuidanceProjectDetail: vi.fn(),
  createGuidanceProject: mocks.createGuidanceProject,
  updateGuidanceProjectTitle: vi.fn(),
  withdrawGuidanceProject: vi.fn(),
  archiveGuidanceProject: vi.fn(),
  issueDeanDecision: vi.fn(),
  executeDeanDecision: vi.fn(),
  syncDueDeanDecisions: vi.fn(),
  cancelDeanDecision: vi.fn(),
  setDeanPermission: vi.fn(),
  setEbimbinganActivation: vi.fn(),
  updateGuidanceSettings: vi.fn(),
  saveGuidanceTemplates: vi.fn(),
  sendGuidanceReminder: vi.fn(),
  uploadGuidanceDocument: vi.fn(),
  recordGuidanceSession: vi.fn(),
  deleteGuidanceSession: vi.fn(),
  validateGuidanceStage: vi.fn(),
  requestCompletionCertificate: vi.fn(),
  prepareCompletionCertificate: vi.fn(),
  confirmCertificateSignature: vi.fn(),
  uploadScannedCertificate: vi.fn(),
  finalizeCompletionCertificate: vi.fn(),
  revokeGuidanceReport: vi.fn(),
  getEbimbinganAuditLogs: vi.fn(),
  getGuidanceSignedUrl: vi.fn(),
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: mocks.getPrintableLetterhead,
}));

vi.mock("@/lib/announcements.functions", () => ({
  markNotificationRead: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        remove: vi.fn().mockResolvedValue({ error: null }),
      }),
    },
  },
}));

vi.mock("@/components/portal-floating-tools", () => ({
  ServiceWhatsAppButton: () => null,
}));

vi.mock("@/components/count-up", () => ({
  CountUp: ({ value }: { value: string | null }) => <span>{value}</span>,
}));

vi.mock("@/components/agenda-card", () => ({
  AgendaCard: () => null,
}));

import { ServicePopupProvider } from "./service-popup";
import { HomeContent } from "./home-content";
import { ServiceResultDownload } from "./service-result-download";
import { EbimbinganWorkspace } from "./ebimbingan-workspace";

const samplePdfBase64 = btoa("%PDF-1.4\n%%EOF");
const studentId = "11111111-1111-4111-8111-111111111111";

describe("popup form pengajuan, menu Cetak & Simpan PDF terpisah, dan pratinjau langsung PDF/Word", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBuiltinServices.mockResolvedValue({
      services: serviceKeys.map(defaultBuiltinSettings),
    });
    mocks.getDashboardState.mockResolvedValue({
      role: "student",
      userId: studentId,
      profile: { display_name: "Andi Pratama", nim: "22101001" },
    });
    mocks.deliverFile.mockResolvedValue(undefined);
    mocks.printPdfBlob.mockReturnValue(true);
    mocks.printStudentLetterPdf.mockReturnValue(true);
    mocks.getPrintableLetterhead.mockResolvedValue({ letterhead: null });
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:mock-url");
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-url");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    }
  });

  it("klik kartu layanan di halaman utama membuka formulir pengajuan dalam bentuk popup Dialog", async () => {
    render(
      <ServicePopupProvider>
        <HomeContent
          content={{
            home: {
              hero: [],
              statistics: [],
              quick_access: [],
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
                description: "Ajukan judul tugas akhir.",
                enabled: true,
              },
            ],
            customServices: [],
            error: null,
          }}
        />
      </ServicePopupProvider>,
    );

    const cardLink = screen.getByRole("link", { name: /Pengajuan Judul Skripsi/i });
    fireEvent.click(cardLink);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Kirim$/i })).toBeInTheDocument();
  });

  it("ServiceResultDownload memisahkan tombol Pratinjau, Simpan PDF, Cetak, dan Unduh hasil serta mendukung switch PDF/Word di pratinjau", async () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    mocks.getServiceResultPreview.mockResolvedValue({
      format: "pdf",
      filename: `hasil-${id}.docx`,
      pdfBase64: samplePdfBase64,
      htmlPreview:
        "<html><body><header class='docx-kop'>KOP</header><p>ISI</p><footer class='docx-footer'>FOOTER</footer></body></html>",
      hasDocx: true,
    });
    mocks.getServiceResultDownload.mockResolvedValue({
      base64: samplePdfBase64,
      filename: `hasil-${id}.pdf`,
      mime: "application/pdf",
    });
    mocks.getServiceResultPrint.mockResolvedValue({
      pdfBase64: samplePdfBase64,
      mime: "application/pdf",
    });

    render(<ServiceResultDownload id={id} kind="builtin" />);

    fireEvent.click(screen.getByRole("button", { name: /^Simpan PDF$/i }));
    await waitFor(() =>
      expect(mocks.getServiceResultDownload).toHaveBeenCalledWith({
        data: { id, kind: "builtin", format: "pdf" },
      }),
    );
    await waitFor(() => expect(mocks.deliverFile).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /^Cetak$/i }));
    await waitFor(() =>
      expect(mocks.getServiceResultPrint).toHaveBeenCalledWith({
        data: { id, kind: "builtin" },
      }),
    );
    await waitFor(() => expect(mocks.printPdfBlob).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /^Pratinjau$/i }));
    expect(await screen.findByTitle(/Pratinjau PDF/i)).toBeInTheDocument();
    expect(document.querySelector('iframe[src^="blob:"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Pratinjau Word \(DOCX\)/i }));
    expect(await screen.findByTitle(/Pratinjau Word/i)).toBeInTheDocument();
  });

  it("EbimbinganWorkspace membuka form pengajuan proyek bimbingan baru dalam popup Dialog", async () => {
    mocks.getEbimbinganOverview.mockResolvedValue({
      schemaReady: true,
      enabled: true,
      readiness: { ready: true, missingItems: [] },
      capabilities: {
        canAccess: true,
        isStudent: true,
        isLecturer: false,
        isDean: false,
        isSuperAdmin: false,
      },
      settings: {
        is_enabled: true,
        document_types: ["Skripsi"],
        stage1_report_prefix: "LAP-B1/FH-UMK",
        stage2_report_prefix: "LAP-B2/FH-UMK",
        certificate_prefix: "SK-BIMB/FH-UMK",
        hide_nim_on_qr: true,
        require_admin_check: true,
        max_file_mb: 20,
      },
      templates: null,
      projects: [],
      decisions: [],
      reports: [],
      pendingSignatures: [],
      deanPermissions: [],
      lecturers: [],
      accounts: [],
      notifications: [],
    });

    render(<EbimbinganWorkspace userId={studentId} />);

    const triggerBtn = await screen.findByRole("button", {
      name: /Ajukan Proyek Bimbingan Baru/i,
    });
    expect(screen.queryByPlaceholderText(/Tuliskan judul tugas akhir/i)).toBeNull();

    fireEvent.click(triggerBtn);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Tuliskan judul tugas akhir/i)).toBeInTheDocument();
  });
});
