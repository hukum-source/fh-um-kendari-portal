// @ts-nocheck -- unfinished work-in-progress module; depends on APIs not implemented yet.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { emptyActiveLetterSettings } from "@/lib/student-letter-schema";

const mocks = vi.hoisted(() => ({
  getStudentLetterWorkspace: vi.fn(),
  saveStudentLetterSettings: vi.fn(),
  uploadSuketTemplate: vi.fn(),
  previewSuketTemplate: vi.fn(),
  activateSuketTemplate: vi.fn(),
  deleteSuketTemplateVersion: vi.fn(),
  issueStudentLetter: vi.fn(),
  resubmitStudentLetter: vi.fn(),
  uploadSuketAttachment: vi.fn(),
  getStudentLetterDownload: vi.fn(),
  getStudentLetterPreview: vi.fn(),
  reviewStudentLetter: vi.fn(),
  listPublishedCustomServices: vi.fn(),
  getPrintableLetterhead: vi.fn(),
  deliverFile: vi.fn(),
  printPdfBlob: vi.fn(),
  printStudentLetterPdf: vi.fn(),
  routerInvalidate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: mocks.routerInvalidate }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/lib/student-letters.functions", () => ({
  getStudentLetterWorkspace: mocks.getStudentLetterWorkspace,
  saveStudentLetterSettings: mocks.saveStudentLetterSettings,
  uploadSuketTemplate: mocks.uploadSuketTemplate,
  previewSuketTemplate: mocks.previewSuketTemplate,
  activateSuketTemplate: mocks.activateSuketTemplate,
  deleteSuketTemplateVersion: mocks.deleteSuketTemplateVersion,
  issueStudentLetter: mocks.issueStudentLetter,
  resubmitStudentLetter: mocks.resubmitStudentLetter,
  uploadSuketAttachment: mocks.uploadSuketAttachment,
  getStudentLetterDownload: mocks.getStudentLetterDownload,
  getStudentLetterPreview: mocks.getStudentLetterPreview,
  reviewStudentLetter: mocks.reviewStudentLetter,
}));

vi.mock("@/lib/service-catalog.functions", () => ({
  listPublishedCustomServices: mocks.listPublishedCustomServices,
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: mocks.getPrintableLetterhead,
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

import { SuketTemplateSettings } from "./suket-template-settings";
import { StudentLetters } from "./student-letters";
import type { getStudentLetterWorkspace } from "@/lib/student-letters.functions";

type Workspace = Awaited<ReturnType<typeof getStudentLetterWorkspace>>;

function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    staff: false,
    isAdmin: false,
    isSuperAdmin: false,
    enabled: true,
    issuanceMode: "automatic",
    requirementsText: "Pastikan data profil akademik sudah sesuai.",
    attachmentRequired: false,
    attachmentLabel: "",
    settings: null,
    available: true,
    fields: [
      {
        key: "keperluan",
        label: "Keperluan",
        type: "textarea",
        required: true,
        options: [],
        helpText: "",
      },
    ],
    templateName: "Template Resmi Suket Aktif",
    templateVersion: 2,
    templateVersions: [],
    schemes: [],
    activeDiagnostics: null,
    stats: {
      total: 0,
      submitted: 0,
      in_review: 0,
      revision: 0,
      approved: 0,
      rejected: 0,
    },
    auditActivities: [],
    letters: [],
    identity: {
      name: "Andi Pratama",
      nim: "22101001",
      program: "Ilmu Hukum",
      faculty: "Fakultas Hukum",
      semester: "6",
      academicYear: "2026/2027",
      academicStatus: "Aktif Kuliah",
      birthPlace: "",
      birthDate: "",
      nimVerified: true,
    },
    ...overrides,
  };
}

const samplePdfBase64 = btoa("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");

describe("UI perombakan Suket Aktif (Pengaturan Template Super Admin & Pengajuan Mahasiswa/Admin)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listPublishedCustomServices.mockResolvedValue({ services: [] });
    mocks.printPdfBlob.mockReturnValue(true);
    mocks.printStudentLetterPdf.mockReturnValue(true);
    mocks.deliverFile.mockResolvedValue(undefined);
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:mock-preview");
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-preview");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    }
  });

  it("memblokir non-Super Admin pada SuketTemplateSettings dan menampilkan versi template, pratinjau, kamus placeholder serta simpan mekanisme untuk Super Admin", async () => {
    const denied = render(<SuketTemplateSettings initialData={makeWorkspace({ isAdmin: true })} />);
    expect(screen.getByText("Akses Terbatas Super Admin")).toBeInTheDocument();
    denied.unmount();

    const tplV2Id = "11111111-1111-4111-8111-111111111111";
    const tplV1Id = "22222222-2222-4222-8222-222222222222";
    const superAdminWs = makeWorkspace({
      staff: true,
      isSuperAdmin: true,
      settings: {
        ...emptyActiveLetterSettings,
        enabled: true,
        template_id: tplV2Id,
        issuance_mode: "automatic",
        signer_name: "Dr. Dekan FH",
        signer_title: "Dekan Fakultas Hukum",
      },
      templateVersions: [
        {
          id: tplV2Id,
          name: "Template Resmi 2026",
          letter_type: "Surat Keterangan Aktif Kuliah",
          file_name: "suket-2026-v2.docx",
          file_path: "suket-aktif/v2.docx",
          version_number: 2,
          is_active: true,
          uploaded_by_name: "Super Admin",
          created_at: "2026-12-01T08:00:00Z",
          archived_at: null,
          fields: [{ key: "keperluan", label: "Keperluan" }],
          placeholder_diagnostics: {
            allKeys: ["nomor_surat", "nama", "nim", "keperluan"],
            knownKeys: ["nomor_surat", "nama", "nim", "keperluan"],
            extraFieldKeys: [],
            unknownKeys: [],
            missingDataWarnings: [],
          },
        },
        {
          id: tplV1Id,
          name: "Template Lama 2025",
          letter_type: "Surat Keterangan Aktif Kuliah",
          file_name: "suket-2025-v1.docx",
          file_path: "suket-aktif/v1.docx",
          version_number: 1,
          is_active: false,
          uploaded_by_name: "Super Admin",
          created_at: "2025-09-01T08:00:00Z",
          archived_at: "2026-12-01T08:00:00Z",
          fields: [{ key: "keperluan", label: "Keperluan" }],
          placeholder_diagnostics: null,
        },
      ],
    });

    mocks.getStudentLetterWorkspace.mockResolvedValue(superAdminWs);
    mocks.previewSuketTemplate.mockResolvedValue({
      templateName: "Template Resmi 2026",
      versionNumber: 2,
      fileName: "suket-2026-v2.docx",
      diagnostics: {
        allKeys: ["nomor_surat", "nama", "nim", "keperluan"],
        knownKeys: ["nomor_surat", "nama", "nim", "keperluan"],
        unknownKeys: [],
        missingDataWarnings: [],
      },
      htmlPreview: "<html><body><h1>SURAT KETERANGAN AKTIF KULIAH</h1></body></html>",
      pdfBase64: samplePdfBase64,
    });
    mocks.saveStudentLetterSettings.mockResolvedValue({ saved: true, diagnostics: null });

    render(<SuketTemplateSettings initialData={superAdminWs} />);

    expect(screen.getByText("Pengaturan Template & Penerbitan Suket Aktif")).toBeInTheDocument();
    expect(screen.getByText("Template Resmi 2026 (v2)")).toBeInTheDocument();
    expect(screen.getByText("suket-2026-v2.docx")).toBeInTheDocument();
    expect(screen.getByText("suket-2025-v1.docx")).toBeInTheDocument();

    // Uji pratinjau template
    fireEvent.click(screen.getAllByRole("button", { name: /^Pratinjau$/i })[0]!);
    await waitFor(() =>
      expect(mocks.previewSuketTemplate).toHaveBeenCalledWith({
        data: { template_id: tplV2Id },
      }),
    );
    expect(
      await screen.findByText(/Pratinjau Template: Template Resmi 2026 \(v2\)/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Pratinjau Teks & Tabel/i }));
    expect(screen.getByTitle("Pratinjau Teks dan Tabel Template")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Tutup/i }));

    // Uji kamus placeholder
    const placeholderTab = screen.getByRole("tab", { name: /Daftar Placeholder/i });
    fireEvent.mouseDown(placeholderTab, { button: 0 });
    fireEvent.click(placeholderTab);
    expect(screen.getAllByText("{{nomor_surat}}").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("{{nama_pejabat}}")).toBeInTheDocument();

    // Uji ubah mekanisme penerbitan & simpan pengaturan
    const settingsTab = screen.getByRole("tab", { name: /Mekanisme, Pejabat & Penomoran/i });
    fireEvent.mouseDown(settingsTab, { button: 0 });
    fireEvent.click(settingsTab);
    fireEvent.click(screen.getByRole("radio", { name: /Verifikasi Admin/i }));
    fireEvent.click(screen.getByRole("button", { name: /Simpan Semua Pengaturan Suket Aktif/i }));

    await waitFor(() =>
      expect(mocks.saveStudentLetterSettings).toHaveBeenCalledWith({
        data: expect.objectContaining({
          issuance_mode: "admin_verification",
          signer_name: "Dr. Dekan FH",
        }),
      }),
    );
  });

  it("mengunggah berkas DOCX baru pada SuketTemplateSettings, menampilkan pesan berhasil, dan mereset input berkas", async () => {
    const newTplId = "66666666-6666-4666-8666-666666666666";
    const initialWs = makeWorkspace({
      staff: true,
      isSuperAdmin: true,
      settings: { ...emptyActiveLetterSettings },
      templateVersions: [],
    });
    const refreshedWs = makeWorkspace({
      staff: true,
      isSuperAdmin: true,
      settings: { ...emptyActiveLetterSettings, template_id: newTplId },
    });

    mocks.uploadSuketTemplate.mockResolvedValue({
      id: newTplId,
      version_number: 1,
      diagnostics: {
        allKeys: ["nama", "nim"],
        knownKeys: ["nama", "nim"],
        extraFieldKeys: [],
        unknownKeys: [],
        missingDataWarnings: [],
      },
    });
    mocks.getStudentLetterWorkspace.mockResolvedValue(refreshedWs);

    render(<SuketTemplateSettings initialData={initialWs} />);

    const nameInput = screen.getByLabelText("Nama Template") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Template Uji Unggah" } });

    const fileInput = screen.getByLabelText(
      "Berkas Template Word (.docx, maks. 10 MB)",
    ) as HTMLInputElement;
    const docxFile = new File(["PK\x03\x04dummy-docx-content"], "suket-uji.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(fileInput, { target: { files: [docxFile] } });

    fireEvent.click(screen.getByRole("checkbox", { name: /Aktifkan langsung/i }));
    fireEvent.click(screen.getByRole("button", { name: /Unggah Template DOCX/i }));

    await waitFor(() =>
      expect(mocks.uploadSuketTemplate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          name: "Template Uji Unggah",
          file_name: "suket-uji.docx",
          activate_immediately: true,
          file_base64: expect.any(String),
        }),
      }),
    );
    expect(
      await screen.findByText(/Template versi 1 berhasil diunggah dan langsung diaktifkan\./i),
    ).toBeInTheDocument();
  });

  it("menampilkan profil otomatis mahasiswa, ringkasan data langsung, unduh/cetak PDF otomatis, serta perbaikan pengajuan", async () => {
    const issuedId = "33333333-3333-4333-8333-333333333333";
    const revisionId = "44444444-4444-4444-8444-444444444444";

    const initialStudentWs = makeWorkspace({
      letters: [
        {
          id: revisionId,
          letter_number: "PENGAJUAN/2026/001",
          request_code: "PENGAJUAN/2026/001",
          template_id: null,
          template_name: "Template Resmi Suket Aktif",
          template_version: 2,
          issuance_mode: "admin_verification",
          answers: { keperluan: "Beasiswa" },
          file_path: "",
          pdf_file_path: "",
          purpose: "Beasiswa",
          semester: "6",
          academic_year: "2026/2027",
          student_snapshot: { nama: "Andi Pratama", nim: "22101001" },
          signer_snapshot: {},
          attachment_path: null,
          verification_code: "",
          status: "revision",
          admin_note: "Harap sebutkan nama program beasiswa secara lengkap.",
          issued_at: null,
          created_at: "2026-12-01T08:00:00Z",
          updated_at: "2026-12-01T09:00:00Z",
        },
      ],
    });

    const refreshedStudentWs = makeWorkspace({
      letters: [
        {
          id: issuedId,
          letter_number: "001/SKAK/FH/2026",
          request_code: "001/SKAK/FH/2026",
          template_id: "11111111-1111-4111-8111-111111111111",
          template_name: "Template Resmi Suket Aktif",
          template_version: 2,
          issuance_mode: "automatic",
          answers: { keperluan: "Beasiswa Bank Indonesia" },
          file_path: "u/1.docx",
          pdf_file_path: "u/1.pdf",
          purpose: "Beasiswa Bank Indonesia",
          semester: "6",
          academic_year: "2026/2027",
          student_snapshot: { nama: "Andi Pratama", nim: "22101001" },
          signer_snapshot: {},
          attachment_path: null,
          verification_code: "abcdef123456",
          status: "approved",
          admin_note: "",
          issued_at: "2026-12-02T08:00:00Z",
          created_at: "2026-12-02T08:00:00Z",
          updated_at: "2026-12-02T08:00:00Z",
        },
        ...initialStudentWs.letters,
      ],
    });

    mocks.issueStudentLetter.mockResolvedValue({
      id: issuedId,
      automatic: true,
      letterNumber: "001/SKAK/FH/2026",
    });
    mocks.getStudentLetterWorkspace.mockResolvedValue(refreshedStudentWs);
    mocks.getStudentLetterDownload.mockResolvedValue({
      base64: samplePdfBase64,
      filename: `surat-aktif-kuliah-${issuedId}.pdf`,
      mime: "application/pdf",
    });
    mocks.getStudentLetterPreview.mockResolvedValue({
      letterNumber: "001/SKAK/FH/2026",
      templateName: "Template Resmi Suket Aktif",
      hasDocx: true,
      pdfBase64: samplePdfBase64,
      htmlPreview:
        "<html><body><header class='docx-kop'>KOP</header><footer class='docx-footer'>FOOTER</footer></body></html>",
    });
    mocks.resubmitStudentLetter.mockResolvedValue({ saved: true });

    render(<StudentLetters initialData={initialStudentWs} />);

    // Buka form pengajuan dalam popup
    fireEvent.click(screen.getByRole("button", { name: /Ajukan Surat Aktif Kuliah/i }));

    // Profil otomatis mahasiswa tampil read-only di dalam popup
    expect(await screen.findByText("Andi Pratama")).toBeInTheDocument();
    expect(screen.getByText("22101001")).toBeInTheDocument();
    expect(screen.getByText("Ilmu Hukum")).toBeInTheDocument();
    expect(screen.getByText("Semester 6")).toBeInTheDocument();

    // Mengisi keperluan -> Ringkasan Data Sebelum Dikirim ikut berubah menjadi Siap dikirim
    const keperluanInput = screen.getByRole("textbox", { name: /Keperluan/i });
    fireEvent.change(keperluanInput, { target: { value: "Beasiswa Bank Indonesia" } });
    expect(screen.getByText("Siap dikirim")).toBeInTheDocument();
    expect(screen.getAllByText("Beasiswa Bank Indonesia").length).toBeGreaterThanOrEqual(2);

    // Kirim form mode otomatis
    fireEvent.click(screen.getByRole("button", { name: /Buat surat/i }));
    await waitFor(() => expect(mocks.issueStudentLetter).toHaveBeenCalled());
    expect(await screen.findByText("Surat siap diunduh")).toBeInTheDocument();

    // Pratinjau dokumen PDF / Word langsung
    fireEvent.click(screen.getAllByRole("button", { name: /^Pratinjau$/i })[0]!);
    await waitFor(() =>
      expect(mocks.getStudentLetterPreview).toHaveBeenCalledWith({ data: { id: issuedId } }),
    );
    expect(
      await screen.findByRole("button", { name: /Pratinjau Word \(DOCX\)/i }),
    ).toBeInTheDocument();
    const closeButtons = screen.getAllByRole("button", { name: /^Tutup$/i });
    fireEvent.click(closeButtons[0]!);

    // Simpan PDF & Cetak terpisah
    fireEvent.click(screen.getAllByRole("button", { name: /^Simpan PDF$/i })[0]!);
    await waitFor(() => expect(mocks.deliverFile).toHaveBeenCalled());

    fireEvent.click(screen.getAllByRole("button", { name: /^Cetak$/i })[0]!);
    await waitFor(() => expect(mocks.printPdfBlob).toHaveBeenCalled());

    // Alur Perbaiki & Kirim Ulang untuk pengajuan berstatus revision
    fireEvent.click(screen.getByRole("button", { name: /Perbaiki & Kirim Ulang/i }));
    const revNotes = await screen.findAllByText(
      "Harap sebutkan nama program beasiswa secara lengkap.",
    );
    expect(revNotes.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Kirim Ulang Pengajuan/i }));
    await waitFor(() =>
      expect(mocks.resubmitStudentLetter).toHaveBeenCalledWith({
        data: expect.objectContaining({ id: revisionId }),
      }),
    );
  });

  it("mendukung antrean petugas Admin/Super Admin untuk menyetujui dan menerbitkan surat PDF dari template aktif", async () => {
    const reqId = "55555555-5555-4555-8555-555555555555";
    const staffWs = makeWorkspace({
      staff: true,
      isAdmin: true,
      issuanceMode: "admin_verification",
      stats: { total: 1, submitted: 1, in_review: 0, revision: 0, approved: 0, rejected: 0 },
      letters: [
        {
          id: reqId,
          letter_number: "PENGAJUAN/2026/009",
          request_code: "PENGAJUAN/2026/009",
          template_id: null,
          template_name: "Template Resmi Suket Aktif",
          template_version: 2,
          issuance_mode: "admin_verification",
          answers: { keperluan: "Persyaratan KIP Kuliah" },
          file_path: "",
          pdf_file_path: "",
          purpose: "Persyaratan KIP Kuliah",
          semester: "4",
          academic_year: "2026/2027",
          student_snapshot: { nama: "Siti Rahma", nim: "23101009", program_studi: "Ilmu Hukum" },
          signer_snapshot: {},
          attachment_path: null,
          verification_code: "",
          status: "submitted",
          admin_note: "",
          issued_at: null,
          created_at: "2026-12-05T08:00:00Z",
          updated_at: "2026-12-05T08:00:00Z",
        },
      ],
    });

    mocks.reviewStudentLetter.mockResolvedValue({
      saved: true,
      letter_number: "009/SKAK/FH/2026",
    });
    mocks.getStudentLetterWorkspace.mockResolvedValue(staffWs);

    render(<StudentLetters initialData={staffWs} view="submissions" />);
    expect(screen.getByText("Siti Rahma")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Setujui & Terbitkan/i }));
    expect(await screen.findByText("Setujui & Terbitkan Suket Aktif")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Terbitkan Surat PDF/i }));

    await waitFor(() =>
      expect(mocks.reviewStudentLetter).toHaveBeenCalledWith({
        data: expect.objectContaining({
          id: reqId,
          status: "approved",
        }),
      }),
    );
  });

  it("memungkinkan pengetikan penuh dan tempel kode pada Key Placeholder serta tombol Salin placeholder di daftar kamus", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const superAdminWs = makeWorkspace({
      staff: true,
      isSuperAdmin: true,
      settings: { ...emptyActiveLetterSettings },
      templateVersions: [],
    });

    render(<SuketTemplateSettings initialData={superAdminWs} />);

    // Buka Tab Mekanisme, Pejabat & Penomoran -> tambah kolom baru dan ketik multi-karakter + tempel {{...}}
    const settingsTab = screen.getByRole("tab", { name: /Mekanisme, Pejabat & Penomoran/i });
    fireEvent.mouseDown(settingsTab, { button: 0 });
    fireEvent.click(settingsTab);

    fireEvent.click(screen.getByRole("button", { name: /Tambah Kolom/i }));
    const keyInput = document.getElementById("suket-extra-key-1") as HTMLInputElement;
    expect(keyInput).toBeTruthy();
    keyInput.focus();

    fireEvent.change(keyInput, { target: { value: "t" } });
    expect(document.getElementById("suket-extra-key-1")).toBe(keyInput);
    expect(document.activeElement).toBe(keyInput);

    fireEvent.change(keyInput, { target: { value: "tempat_lahir" } });
    expect(keyInput.value).toBe("tempat_lahir");
    expect(document.activeElement).toBe(keyInput);
    expect(screen.getByRole("button", { name: "Salin {{tempat_lahir}}" })).toBeInTheDocument();

    fireEvent.change(keyInput, { target: { value: "{{tanggal_lahir}}" } });
    expect(keyInput.value).toBe("tanggal_lahir");

    // Buka Tab Daftar Placeholder -> pastikan placeholder baru ada & tombol Salin bekerja
    const placeholderTab = screen.getByRole("tab", { name: /Daftar Placeholder/i });
    fireEvent.mouseDown(placeholderTab, { button: 0 });
    fireEvent.click(placeholderTab);

    expect(screen.getByText("{{tempat_lahir}}")).toBeInTheDocument();
    expect(screen.getByText("{{tanggal_lahir}}")).toBeInTheDocument();
    expect(screen.getByText("{{nidn_pejabat}}")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Salin {{tempat_lahir}}" }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith("{{tempat_lahir}}"));
    expect(await screen.findByText("Tersalin")).toBeInTheDocument();
  });
});
