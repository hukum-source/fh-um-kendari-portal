import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { defaultBuiltinSettings } from "@/lib/builtin-service-settings";
import { serviceKeys, type ServiceStatus } from "@/lib/service-config";
import type { ServiceRequestRow } from "@/lib/services.functions";

const mocks = vi.hoisted(() => ({
  getBuiltinServices: vi.fn(),
  listMyServiceRequests: vi.fn(),
  submitServiceRequest: vi.fn(),
  reviewServiceRequest: vi.fn(),
  editServiceRequest: vi.fn(),
  deleteServiceRequest: vi.fn(),
  setServiceRequestArchived: vi.fn(),
  getServiceResultDownload: vi.fn(),
  uploadServiceResult: vi.fn(),
  listMyCustomSubmissions: vi.fn(),
  submitCustomServiceRequest: vi.fn(),
  listPublishedCustomServices: vi.fn(),
  listServiceCatalog: vi.fn(),
  listCustomServiceSubmissions: vi.fn(),
  reviewCustomServiceSubmission: vi.fn(),
  saveServiceCatalog: vi.fn(),
  deleteServiceCatalog: vi.fn(),
  editCustomServiceSubmission: vi.fn(),
  deleteCustomServiceSubmission: vi.fn(),
  saveBuiltinService: vi.fn(),
  getStudentLetterWorkspace: vi.fn(),
  issueStudentLetter: vi.fn(),
  resubmitStudentLetter: vi.fn(),
  uploadSuketAttachment: vi.fn(),
  getStudentLetterDownload: vi.fn(),
  saveStudentLetterSettings: vi.fn(),
  reviewStudentLetter: vi.fn(),
  uploadSuketTemplate: vi.fn(),
  previewSuketTemplate: vi.fn(),
  activateSuketTemplate: vi.fn(),
  deleteSuketTemplateVersion: vi.fn(),
  listLetterTemplates: vi.fn(),
  listOutgoingNumberingSchemes: vi.fn(),
  getPrintableLetterhead: vi.fn(),
  deliverFile: vi.fn(),
  storageUpload: vi.fn(),
  storageRemove: vi.fn(),
  routerInvalidate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: mocks.routerInvalidate }),
  useNavigate: () => vi.fn(),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/lib/builtin-services.functions", () => ({
  getBuiltinServices: mocks.getBuiltinServices,
  saveBuiltinService: mocks.saveBuiltinService,
}));

vi.mock("@/lib/services.functions", () => ({
  listMyServiceRequests: mocks.listMyServiceRequests,
  submitServiceRequest: mocks.submitServiceRequest,
  reviewServiceRequest: mocks.reviewServiceRequest,
  editServiceRequest: mocks.editServiceRequest,
  deleteServiceRequest: mocks.deleteServiceRequest,
  setServiceRequestArchived: mocks.setServiceRequestArchived,
}));

vi.mock("@/lib/service-results.functions", () => ({
  getServiceResultDownload: mocks.getServiceResultDownload,
  getServiceResultPreview: vi.fn().mockResolvedValue({
    format: "pdf",
    filename: "hasil.pdf",
    pdfBase64: "",
    htmlPreview: "",
    hasDocx: false,
  }),
  getServiceResultPrint: vi.fn().mockResolvedValue({ html: "" }),
  uploadServiceResult: mocks.uploadServiceResult,
  listMyCustomSubmissions: mocks.listMyCustomSubmissions,
  listResultTemplateSettings: vi.fn().mockResolvedValue({ settings: {} }),
}));

vi.mock("@/lib/service-catalog.functions", () => ({
  submitCustomServiceRequest: mocks.submitCustomServiceRequest,
  listPublishedCustomServices: mocks.listPublishedCustomServices,
  listServiceCatalog: mocks.listServiceCatalog,
  listCustomServiceSubmissions: mocks.listCustomServiceSubmissions,
  reviewCustomServiceSubmission: mocks.reviewCustomServiceSubmission,
  saveServiceCatalog: mocks.saveServiceCatalog,
  deleteServiceCatalog: mocks.deleteServiceCatalog,
  editCustomServiceSubmission: mocks.editCustomServiceSubmission,
  deleteCustomServiceSubmission: mocks.deleteCustomServiceSubmission,
}));

vi.mock("@/lib/student-letters.functions", () => ({
  getStudentLetterWorkspace: mocks.getStudentLetterWorkspace,
  issueStudentLetter: mocks.issueStudentLetter,
  resubmitStudentLetter: mocks.resubmitStudentLetter,
  uploadSuketAttachment: mocks.uploadSuketAttachment,
  getStudentLetterDownload: mocks.getStudentLetterDownload,
  getStudentLetterPreview: vi.fn().mockResolvedValue({
    letterNumber: "SKAK/FH/2026/1",
    templateName: "Suket Aktif",
    hasDocx: true,
    pdfBase64: "",
    htmlPreview: "",
  }),
  saveStudentLetterSettings: mocks.saveStudentLetterSettings,
  reviewStudentLetter: mocks.reviewStudentLetter,
  uploadSuketTemplate: mocks.uploadSuketTemplate,
  previewSuketTemplate: mocks.previewSuketTemplate,
  activateSuketTemplate: mocks.activateSuketTemplate,
  deleteSuketTemplateVersion: mocks.deleteSuketTemplateVersion,
}));

vi.mock("@/lib/letters.functions", () => ({
  listLetterTemplates: mocks.listLetterTemplates,
  listOutgoingNumberingSchemes: mocks.listOutgoingNumberingSchemes,
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: mocks.getPrintableLetterhead,
}));

vi.mock("@/lib/file-download", () => ({
  deliverFile: mocks.deliverFile,
}));

vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({
    ready: true,
    session: { user: { id: "11111111-1111-4111-8111-111111111111" } },
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: mocks.storageUpload,
        remove: mocks.storageRemove,
      }),
    },
  },
}));

vi.mock("@/components/service-report-controls", () => ({
  ServiceReportControls: () => null,
}));

vi.mock("@/components/action-menu", () => ({
  ActionMenu: ({
    label,
    items,
  }: {
    label: string;
    items: Array<{ label: string; onSelect: () => void; hidden?: boolean; disabled?: boolean }>;
  }) => (
    <div data-testid={`actions-${label}`}>
      {items
        .filter((item) => !item.hidden)
        .map((item) => (
          <button key={item.label} type="button" disabled={item.disabled} onClick={item.onSelect}>
            {item.label}
          </button>
        ))}
    </div>
  ),
}));

import { AdminServices, StudentServices } from "./service-requests";
import { CustomServiceForm } from "./custom-service-form";
import { StudentLetters } from "./student-letters";
import { ServiceCatalogManager } from "./service-catalog-manager";

const studentId = "11111111-1111-4111-8111-111111111111";

function sampleRequest(overrides: Partial<ServiceRequestRow> = {}): ServiceRequestRow {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    code: "LYN-001",
    service: "validasi_jurnal",
    student_id: studentId,
    title: "Perlindungan Data Pribadi",
    details: {
      nama_jurnal: "Jurnal Hukum FH",
      peringkat: "SINTA 2",
    },
    file_path: null,
    status: "submitted",
    admin_note: "",
    result_value: "",
    result_file_path: null,
    reviewed_at: null,
    archived_at: null,
    archived_by: null,
    created_at: "2026-12-06T00:00:00Z",
    updated_at: "2026-12-06T00:00:00Z",
    student_name: "Andi Pratama",
    student_nim: "22101001",
    events: [
      {
        id: "ev-1",
        status: "submitted",
        note: "Pengajuan dibuat.",
        created_at: "2026-12-06T00:00:00Z",
      },
    ],
    ...overrides,
  };
}

describe("uji UI alur layanan mahasiswa hingga hasil layanan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBuiltinServices.mockResolvedValue({
      services: serviceKeys.map(defaultBuiltinSettings),
    });
    mocks.listMyCustomSubmissions.mockResolvedValue({ submissions: [] });
    mocks.listPublishedCustomServices.mockResolvedValue({ services: [] });
    mocks.getPrintableLetterhead.mockResolvedValue({ letterhead: null });
    mocks.listLetterTemplates.mockResolvedValue({ templates: [] });
    mocks.listOutgoingNumberingSchemes.mockResolvedValue({ schemes: [] });
    mocks.storageUpload.mockResolvedValue({ error: null });
    mocks.storageRemove.mockResolvedValue({ error: null });
    mocks.deliverFile.mockResolvedValue(undefined);
  });

  it("mahasiswa mengajukan layanan, mengirim revisi, hingga menyiapkan dan mengunduh hasil", async () => {
    const submittedRow = sampleRequest({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      code: "LYN-002",
      status: "approved",
      result_file_path: `${studentId}/hasil.docx`,
      admin_note: "Hasil diterbitkan otomatis dari template layanan.",
    });
    mocks.submitServiceRequest.mockResolvedValue({
      id: submittedRow.id,
      status: "approved",
      automatic: true,
    });
    mocks.listMyServiceRequests.mockResolvedValue({ requests: [submittedRow] });
    mocks.getServiceResultDownload.mockResolvedValue({
      base64: btoa("DOCX-CONTENT"),
      filename: `hasil-layanan-${submittedRow.id}.docx`,
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    render(
      <StudentServices
        userId={studentId}
        initialRequests={[]}
        profile={{ display_name: "Andi Pratama", nim: "22101001" }}
      />,
    );

    const jurnalCard = await screen.findByRole("button", { name: /Pengajuan Validasi Jurnal/i });
    fireEvent.click(jurnalCard);

    fireEvent.change(screen.getByLabelText(/Judul artikel/i), {
      target: { value: "Perlindungan Data Pribadi" },
    });
    fireEvent.change(screen.getByLabelText(/Nama jurnal/i), {
      target: { value: "Jurnal Hukum FH" },
    });
    fireEvent.change(screen.getByLabelText(/Peringkat jurnal/i), {
      target: { value: "SINTA 2" },
    });

    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() => expect(mocks.submitServiceRequest).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText(/Hasil layanan sudah tersedia\. Buka detail pengajuan/i),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Lihat detail" }));
    const dialog = await screen.findByRole("dialog");
    const downloadBtn = await within(dialog).findByRole("button", { name: /Unduh hasil/i });
    fireEvent.click(downloadBtn);
    await waitFor(() => expect(mocks.deliverFile).toHaveBeenCalledTimes(1));
  });

  it("mahasiswa memperbaiki pengajuan berstatus Perlu Revisi dan mengirim ulang", async () => {
    const revRow = sampleRequest({
      status: "revision" as ServiceStatus,
      admin_note: "Perbaiki nama jurnal",
    });
    mocks.submitServiceRequest.mockResolvedValue({
      id: revRow.id,
      status: "submitted",
      automatic: false,
    });
    mocks.listMyServiceRequests.mockResolvedValue({
      requests: [{ ...revRow, status: "submitted" }],
    });

    render(
      <StudentServices
        userId={studentId}
        initialRequests={[revRow]}
        profile={{ display_name: "Andi Pratama", nim: "22101001" }}
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Perbaiki & kirim ulang" }));
    fireEvent.change(screen.getByLabelText(/Nama jurnal/i), {
      target: { value: "Jurnal Hukum Halu Oleo" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Kirim$/i }));

    await waitFor(() =>
      expect(mocks.submitServiceRequest).toHaveBeenCalledWith({
        data: expect.objectContaining({
          id: revRow.id,
          service: "validasi_jurnal",
        }),
      }),
    );
    expect(await screen.findByText(/Revisi terkirim ke Admin/i)).toBeTruthy();
  });

  it("admin meninjau dan mengunggah hasil layanan PDF sehingga status langsung menjadi Disetujui", async () => {
    const req = sampleRequest();
    mocks.reviewServiceRequest.mockResolvedValue({ saved: true });
    mocks.uploadServiceResult.mockResolvedValue({
      saved: true,
      result_file_path: `${studentId}/hasil-resmi.pdf`,
    });

    render(<AdminServices initialRequests={[req]} selectedService="validasi_jurnal" />);

    fireEvent.click(await screen.findByRole("button", { name: "Tinjau" }));
    fireEvent.change(screen.getByLabelText(/Ubah status/i), { target: { value: "in_review" } });
    fireEvent.click(screen.getByRole("button", { name: /Simpan status/i }));

    await waitFor(() =>
      expect(mocks.reviewServiceRequest).toHaveBeenCalledWith({
        data: expect.objectContaining({ id: req.id, status: "in_review" }),
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Unggah hasil layanan" }));
    const fileInput = (await screen.findByLabelText(/Dokumen hasil/i)) as HTMLInputElement;
    const pdf = new File(["%PDF-1.4"], "hasil.pdf", { type: "application/pdf" });
    Object.defineProperty(fileInput, "files", { value: [pdf], configurable: true });
    fireEvent.change(fileInput);
    const submitBtn = screen.getByRole("button", { name: /Kirim hasil ke mahasiswa/i });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.submit(fileInput.closest("form")!);

    await waitFor(() => expect(mocks.uploadServiceResult).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Hasil layanan sudah tersedia bagi mahasiswa/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unggah hasil layanan" })).toBeNull();
  });

  it("formulir layanan tambahan dan surat aktif kuliah menampilkan unduhan hasil setelah pengiriman", async () => {
    mocks.submitCustomServiceRequest.mockResolvedValue({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      code: "KST-1",
      status: "approved",
      automatic: true,
    });
    const { unmount } = render(
      <CustomServiceForm
        service={{
          slug: "izin-penelitian",
          title: "Izin Penelitian",
          description: "Ajukan surat izin penelitian",
          fields: [
            {
              id: "lokasi",
              label: "Lokasi penelitian",
              type: "short_text",
              required: true,
              options: [],
              helpText: "",
            },
          ],
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Lokasi penelitian/i), {
      target: { value: "Pengadilan Negeri Kendari" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Kirim pengajuan/i }));

    expect(await screen.findByText(/Hasil layanan tersedia/i)).toBeTruthy();
    expect(screen.getByText("KST-1")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Pratinjau$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Simpan PDF$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Cetak$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Unduh hasil/i })).toBeTruthy();
    unmount();

    const letterId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const workspaceBase = {
      staff: false,
      isAdmin: false,
      isSuperAdmin: false,
      enabled: true,
      issuanceMode: "automatic" as const,
      requirementsText: "",
      attachmentRequired: false,
      attachmentLabel: "",
      settings: null,
      available: true,
      fields: [
        {
          key: "semester",
          label: "Semester",
          type: "text" as const,
          required: true,
          options: [],
          helpText: "",
        },
      ],
      templateName: "Suket Aktif",
      templateVersion: 1,
      templateVersions: [],
      schemes: [],
      activeDiagnostics: null,
      stats: { total: 0, submitted: 0, in_review: 0, revision: 0, approved: 0, rejected: 0 },
      auditActivities: [],
      letters: [],
      identity: {
        name: "Andi Pratama",
        nim: "22101001",
        program: "Ilmu Hukum",
        faculty: "Fakultas Hukum",
        semester: "7",
        academicYear: "2026/2027",
        academicStatus: "Aktif Kuliah",
        birthPlace: "",
        birthDate: "",
        nimVerified: true,
      },
    };
    mocks.issueStudentLetter.mockResolvedValue({ id: letterId, automatic: true });
    mocks.getStudentLetterWorkspace.mockResolvedValue({
      ...workspaceBase,
      letters: [
        {
          id: letterId,
          letter_number: "SKAK/FH/2026/1",
          template_name: "Suket Aktif",
          template_version: 1,
          scheme_code: "",
          answers: { nama_mahasiswa: "Andi Pratama" },
          student_snapshot: { nama: "Andi Pratama" },
          attachments: [],
          verification_code: "VRF-001",
          status: "approved",
          admin_note: "",
          file_path: `${studentId}/${letterId}.docx`,
          pdf_path: `${studentId}/${letterId}.pdf`,
          issued_at: "2026-12-06T00:00:00Z",
          created_at: "2026-12-06T00:00:00Z",
          updated_at: "2026-12-06T00:00:00Z",
        },
      ],
    });
    mocks.getStudentLetterDownload.mockResolvedValue({
      base64: btoa("WORD-DOC"),
      filename: `surat-aktif-kuliah-${letterId}.docx`,
    });

    render(<StudentLetters initialData={workspaceBase} />);
    fireEvent.click(screen.getByRole("button", { name: /Ajukan Surat Aktif Kuliah/i }));
    fireEvent.change(await screen.findByLabelText(/Semester/i), { target: { value: "VII" } });
    fireEvent.click(screen.getByRole("button", { name: /Buat surat/i }));

    expect(await screen.findByText(/Surat siap diunduh/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Unduh surat Word/i }));
    await waitFor(() => expect(mocks.deliverFile).toHaveBeenCalledTimes(1));
  });

  it("aksi Lihat detail / hasil pada AdminServices langsung mengarah ke status transisi valid dan pengajuan layanan tambahan dapat ditinjau", async () => {
    const req = sampleRequest();
    mocks.reviewServiceRequest.mockResolvedValue({ saved: true });
    const { unmount } = render(
      <AdminServices initialRequests={[req]} selectedService="validasi_jurnal" />,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Lihat detail / hasil" }));
    fireEvent.click(screen.getByRole("button", { name: /Simpan status/i }));

    await waitFor(() =>
      expect(mocks.reviewServiceRequest).toHaveBeenCalledWith({
        data: expect.objectContaining({ id: req.id, status: "in_review" }),
      }),
    );
    unmount();

    const subId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    mocks.listServiceCatalog.mockResolvedValue({
      services: [
        {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          slug: "izin-penelitian",
          title: "Izin Penelitian",
          description: "",
          icon: "file-text",
          is_published: true,
          fields: [
            {
              id: "lokasi",
              label: "Lokasi",
              type: "short_text",
              required: true,
              options: [],
              helpText: "",
            },
          ],
        },
      ],
    });
    mocks.listCustomServiceSubmissions.mockResolvedValue({
      submissions: [
        {
          id: subId,
          code: "KST-99",
          service_title: "Izin Penelitian",
          service_slug: "izin-penelitian",
          student_id: studentId,
          student_name: "Andi Pratama",
          student_nim: "22101001",
          answers: { lokasi: "PN Kendari" },
          fields_snapshot: [
            {
              id: "lokasi",
              label: "Lokasi",
              type: "short_text",
              required: true,
              options: [],
              helpText: "",
            },
          ],
          status: "submitted",
          admin_note: "",
          result_file_path: null,
          created_at: "2026-12-06T00:00:00Z",
        },
      ],
    });
    mocks.reviewCustomServiceSubmission.mockResolvedValue({ saved: true });

    render(<ServiceCatalogManager submissionsOnly />);
    fireEvent.click(await screen.findByRole("button", { name: "Tinjau" }));
    fireEvent.change(screen.getByLabelText(/Ubah status/i), { target: { value: "rejected" } });
    fireEvent.change(screen.getByLabelText(/Catatan untuk mahasiswa/i), {
      target: { value: "Lengkapi surat pengantar prodi." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Simpan status/i }));

    await waitFor(() =>
      expect(mocks.reviewCustomServiceSubmission).toHaveBeenCalledWith({
        data: {
          id: subId,
          status: "rejected",
          note: "Lengkapi surat pengantar prodi.",
        },
      }),
    );
  });

  it("layanan yang dibuat admin tampil identik di dashboard mahasiswa dan menu surat aktif kuliah", async () => {
    const activeLetterCustom = {
      id: "12121212-1212-4121-8121-121212121212",
      slug: "pengajuan-aktif-kuliah",
      title: "Pengajuan Aktif Kuliah",
      description: "Formulir aktif kuliah versi Admin terbaru",
      icon: "file-text" as const,
      is_published: true,
      fields: [
        {
          id: "keperluan_khusus",
          label: "Keperluan Khusus",
          type: "short_text" as const,
          required: true,
          options: [],
          helpText: "Contoh: Beasiswa daerah",
        },
        {
          id: "jenis_surat",
          label: "Jenis Pengajuan",
          type: "dropdown" as const,
          required: true,
          options: ["Aktif Kuliah Reguler", "Tunjangan Orang Tua"],
          helpText: "",
        },
      ],
    };
    mocks.listPublishedCustomServices.mockResolvedValue({
      services: [activeLetterCustom],
    });

    const { unmount } = render(
      <StudentServices
        userId={studentId}
        initialRequests={[]}
        profile={{ display_name: "Andi Pratama", nim: "22101001" }}
      />,
    );

    const card = await screen.findByRole("button", { name: /Pengajuan Aktif Kuliah/i });
    fireEvent.click(card);

    expect(await screen.findByLabelText(/Keperluan Khusus/i)).toBeTruthy();
    expect(screen.getByLabelText(/Jenis Pengajuan/i)).toBeTruthy();
    expect(screen.getByText("Tunjangan Orang Tua")).toBeTruthy();
    unmount();

    const workspace = {
      staff: false,
      isAdmin: false,
      isSuperAdmin: false,
      enabled: true,
      issuanceMode: "automatic" as const,
      requirementsText: "",
      attachmentRequired: false,
      attachmentLabel: "",
      settings: null,
      available: false,
      fields: [
        {
          key: "semester",
          label: "Semester",
          type: "text" as const,
          required: true,
          options: [],
          helpText: "",
        },
      ],
      templateName: "",
      templateVersion: 0,
      templateVersions: [],
      schemes: [],
      activeDiagnostics: null,
      stats: { total: 0, submitted: 0, in_review: 0, revision: 0, approved: 0, rejected: 0 },
      auditActivities: [],
      letters: [],
      identity: {
        name: "Andi Pratama",
        nim: "22101001",
        program: "Ilmu Hukum",
        faculty: "Fakultas Hukum",
        semester: "7",
        academicYear: "2026/2027",
        academicStatus: "Aktif Kuliah",
        birthPlace: "",
        birthDate: "",
        nimVerified: true,
      },
    };

    render(<StudentLetters initialData={workspace} />);
    fireEvent.click(await screen.findByRole("button", { name: /Ajukan Pengajuan Aktif Kuliah/i }));
    expect(await screen.findByLabelText(/Keperluan Khusus/i)).toBeTruthy();
    expect(screen.getByLabelText(/Jenis Pengajuan/i)).toBeTruthy();
    expect(screen.queryByLabelText(/^Semester$/i)).toBeNull();
  });
});
