import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OUTGOING_NUMBERING_SCHEMES } from "@/lib/outgoing-letter-config";

const {
  saveLetterMock,
  deleteLetterMock,
  listLettersMock,
  listTemplatesMock,
  listSchemesMock,
  listRegisteredNumbersMock,
  updateStudentLetterMock,
  deleteStudentLetterMock,
  getStudentDownloadMock,
  getKopMock,
  saveSchemesMock,
  setStartNumberMock,
  linkTemplatesMock,
  confirmActionMock,
  promptInputMock,
  printOutgoingMock,
} = vi.hoisted(() => ({
  saveLetterMock: vi.fn(),
  deleteLetterMock: vi.fn(),
  listLettersMock: vi.fn(),
  listTemplatesMock: vi.fn(),
  listSchemesMock: vi.fn(),
  listRegisteredNumbersMock: vi.fn(),
  updateStudentLetterMock: vi.fn(),
  deleteStudentLetterMock: vi.fn(),
  getStudentDownloadMock: vi.fn(),
  getKopMock: vi.fn(),
  saveSchemesMock: vi.fn(),
  setStartNumberMock: vi.fn(),
  linkTemplatesMock: vi.fn(),
  confirmActionMock: vi.fn(),
  promptInputMock: vi.fn(),
  printOutgoingMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === listLetters) return listLettersMock;
    if (fn === listLetterTemplates) return listTemplatesMock;
    if (fn === listOutgoingNumberingSchemes) return listSchemesMock;
    if (fn === listRegisteredLetterNumbers) return listRegisteredNumbersMock;
    if (fn === getStudentLetterDownload) return getStudentDownloadMock;
    if (fn === getPrintableLetterhead) return getKopMock;
    if (fn === saveOutgoingNumberingSchemes) return saveSchemesMock;
    if (fn === linkNumberingSchemeTemplates) return linkTemplatesMock;
    if (typeof fn === "function") return fn;
    return vi.fn().mockResolvedValue({});
  },
}));

vi.mock("@/lib/letters.functions", () => ({
  listLetters: Symbol("listLetters"),
  saveLetter: (...args: unknown[]) => saveLetterMock(...args),
  deleteLetter: (...args: unknown[]) => deleteLetterMock(...args),
  listLetterTemplates: Symbol("listLetterTemplates"),
  saveLetterTemplate: Symbol("saveLetterTemplate"),
  updateLetterTemplateConfig: Symbol("updateLetterTemplateConfig"),
  deleteLetterTemplate: Symbol("deleteLetterTemplate"),
  listOutgoingNumberingSchemes: Symbol("listOutgoingNumberingSchemes"),
  saveOutgoingNumberingSchemes: Symbol("saveOutgoingNumberingSchemes"),
  setOutgoingSchemeStartNumber: (...args: unknown[]) => setStartNumberMock(...args),
  linkNumberingSchemeTemplates: Symbol("linkNumberingSchemeTemplates"),
  listRegisteredLetterNumbers: Symbol("listRegisteredLetterNumbers"),
  updateRegisteredStudentLetter: (...args: unknown[]) => updateStudentLetterMock(...args),
  deleteRegisteredStudentLetter: (...args: unknown[]) => deleteStudentLetterMock(...args),
}));

vi.mock("@/lib/student-letters.functions", () => ({
  getStudentLetterDownload: Symbol("getStudentLetterDownload"),
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: Symbol("getPrintableLetterhead"),
}));

vi.mock("@/lib/file-download", () => ({
  deliverFile: vi.fn(),
}));

vi.mock("@/components/confirm-dialog", () => ({
  confirmAction: (...args: unknown[]) => confirmActionMock(...args),
  promptInput: (...args: unknown[]) => promptInputMock(...args),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: vi.fn(),
        download: vi.fn(),
        remove: vi.fn(),
      }),
    },
  },
}));

vi.mock("@/lib/outgoing-letter-document", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/outgoing-letter-document")>();
  return {
    ...actual,
    generateQrSvg: vi.fn().mockResolvedValue('<svg data-testid="qr-svg"></svg>'),
    generateQrDataUrl: vi.fn().mockResolvedValue("data:image/png;base64,iVBORw0KGgo="),
    printHtmlDocument: (...args: unknown[]) => printOutgoingMock(...args),
  };
});

import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import {
  linkNumberingSchemeTemplates,
  listLetters,
  listLetterTemplates,
  listOutgoingNumberingSchemes,
  listRegisteredLetterNumbers,
  saveOutgoingNumberingSchemes,
} from "@/lib/letters.functions";
import { getStudentLetterDownload } from "@/lib/student-letters.functions";
import { LettersManager } from "./letters-manager";

describe("LettersManager untuk surat keluar, penomoran, template dinamis, dan barcode QR", () => {
  beforeEach(() => {
    saveLetterMock.mockReset();
    deleteLetterMock.mockReset().mockResolvedValue({ deleted: true });
    listLettersMock.mockReset().mockResolvedValue({ letters: [], events: [] });
    listRegisteredNumbersMock.mockReset().mockResolvedValue({ entries: [] });
    updateStudentLetterMock
      .mockReset()
      .mockResolvedValue({ updated: true, letter_number: "002/SK/FH-UMK/XII/2026" });
    deleteStudentLetterMock.mockReset().mockResolvedValue({ deleted: true });
    getStudentDownloadMock.mockReset();
    confirmActionMock.mockReset().mockResolvedValue(true);
    promptInputMock.mockReset().mockResolvedValue(null);
    printOutgoingMock.mockReset();
    saveSchemesMock.mockReset().mockImplementation(async ({ data }) => ({ schemes: data }));
    setStartNumberMock.mockReset();
    linkTemplatesMock.mockReset().mockResolvedValue({ updated: true, metaMap: {} });
    listTemplatesMock.mockReset().mockResolvedValue({
      templates: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          name: "Template Surat Tugas Mengajar",
          file_path: "11111111-1111-4111-8111-111111111111.docx",
          fields: [
            {
              key: "tanggal_mulai",
              label: "Tanggal Mulai",
              type: "date",
              required: true,
              options: [],
              enabled: true,
              helpText: "",
            },
            {
              key: "jenis_semester",
              label: "Semester Akademik",
              type: "select",
              required: true,
              options: ["Ganjil", "Genap"],
              enabled: true,
              helpText: "",
            },
          ],
          meta: {
            letter_type: "Surat Tugas",
            numbering_scheme_id: "surat-tugas",
            default_subject: "Penugasan Mengajar Semester",
            default_signer_name: "Dr. Dekan Hukum",
            default_signer_title: "Dekan Fakultas Hukum",
          },
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          name: "Template Undangan Rapat",
          file_path: "22222222-2222-4222-8222-222222222222.docx",
          fields: [],
          meta: {
            letter_type: "Surat Hubungan Luar/Masyarakat",
            numbering_scheme_id: "umum-j",
            default_subject: "Undangan Rapat Fakultas",
            default_signer_name: "Dr. Dekan Hukum",
            default_signer_title: "Dekan Fakultas Hukum",
          },
        },
      ],
    });
    listSchemesMock.mockReset().mockResolvedValue({
      schemes: DEFAULT_OUTGOING_NUMBERING_SCHEMES,
    });
    getKopMock.mockReset().mockResolvedValue({ letterhead: null });
  });

  it("mendukung pemilihan penomoran otomatis/manual, merender kolom sesuai template, dan menyediakan barcode QR", async () => {
    saveLetterMock.mockResolvedValue({
      letter: {
        id: "33333333-3333-4333-8333-333333333333",
        code: "abcdef0123456789abcdef0123456789",
        letter_number: "001/ST/FH-UMK/XII/2026",
        letter_type: "Surat Tugas",
        subject: "Penugasan Mengajar Semester",
        direction: "outgoing",
        recipient_name: "Dr. Dosen Hukum",
        recipient_identifier: "0011223344",
        body: "Menugaskan pengampu mata kuliah.",
        signer_name: "Dr. Dekan Hukum",
        signer_title: "Dekan Fakultas Hukum",
        document_url: "",
        disposition_note: "",
        template_id: "11111111-1111-4111-8111-111111111111",
        template_data: {
          tanggal_mulai: "2026-12-10",
          jenis_semester: "Ganjil",
        },
        status: "issued",
        issued_at: "2026-12-06T08:00:00Z",
        created_at: "2026-12-06T08:00:00Z",
      },
      event: {
        id: "44444444-4444-4444-8444-444444444444",
        letter_id: "33333333-3333-4333-8333-333333333333",
        event_type: "created",
        note: "Surat dicatat dalam sistem.",
        created_at: "2026-12-06T08:00:00Z",
      },
      numberingSchemes: DEFAULT_OUTGOING_NUMBERING_SCHEMES,
    });

    render(<LettersManager initialData={{ letters: [], events: [] }} />);

    await waitFor(() => expect(listTemplatesMock).toHaveBeenCalledTimes(1));

    const directionSelect = screen.getByLabelText(/Arah surat/i) as HTMLSelectElement;
    fireEvent.change(directionSelect, { target: { value: "outgoing" } });

    expect(screen.getByText("Penomoran Surat Keluar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Otomatis" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manual" })).toBeTruthy();

    const templateSelect = screen.getByLabelText(
      /Template surat \(menampilkan kolom input/i,
    ) as HTMLSelectElement;
    fireEvent.change(templateSelect, {
      target: { value: "11111111-1111-4111-8111-111111111111" },
    });

    const dateInput = screen.getByLabelText(/Tanggal Mulai/i) as HTMLInputElement;
    expect(dateInput.type).toBe("date");
    fireEvent.change(dateInput, { target: { value: "2026-12-10" } });

    const selectInput = screen.getByLabelText(/Semester Akademik/i) as HTMLSelectElement;
    expect(selectInput.tagName).toBe("SELECT");
    fireEvent.change(selectInput, { target: { value: "Ganjil" } });

    fireEvent.click(screen.getByRole("button", { name: "Manual" }));
    expect(screen.getByLabelText(/Nomor surat \(manual\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Otomatis" }));

    fireEvent.click(screen.getByRole("button", { name: "Simpan surat" }));

    await waitFor(() => expect(saveLetterMock).toHaveBeenCalledTimes(1));
    expect(saveLetterMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        direction: "outgoing",
        numbering_mode: "automatic",
        numbering_scheme_id: "surat-tugas",
        template_id: "11111111-1111-4111-8111-111111111111",
        template_data: {
          tanggal_mulai: "2026-12-10",
          jenis_semester: "Ganjil",
        },
      }),
    });

    getKopMock.mockResolvedValue({
      letterhead: {
        portrait_enabled: true,
        landscape_enabled: true,
        template_html: "<p>KOP QR PORTRAIT</p>",
        footer_html: "<p>FOOTER QR PORTRAIT</p>",
        landscape_template_html: "<p>KOP QR LANDSCAPE</p>",
        landscape_footer_html: "<p>FOOTER QR LANDSCAPE</p>",
      },
    });
    const qrButton = screen.getByRole("button", { name: "Barcode QR verifikasi" });
    fireEvent.click(qrButton);
    await waitFor(() => expect(screen.getByText("Barcode Verifikasi Publik")).toBeTruthy());
    expect(screen.getByText(/Kode: abcdef0123456789abcdef0123456789/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Landscape" }));
    fireEvent.click(screen.getByRole("button", { name: /Cetak Barcode/i }));
    await waitFor(() => expect(printOutgoingMock).toHaveBeenCalledTimes(1));
    const printedQrHtml = String(printOutgoingMock.mock.calls[0]?.[0] ?? "");
    expect(printedQrHtml).toContain("size:A4 landscape");
    expect(printedQrHtml).toContain("KOP QR LANDSCAPE");
    expect(printedQrHtml).toContain("FOOTER QR LANDSCAPE");
    expect(printedQrHtml).not.toContain("<h1>Fakultas Hukum Universitas Muhammadiyah Kendari</h1>");
  }, 15000);

  it("menampilkan register nomor surat terpisah per jenis untuk surat Admin & Mahasiswa lengkap dengan preview, edit, dan hapus", async () => {
    listRegisteredNumbersMock.mockResolvedValue({
      entries: [
        {
          id: "aaaa1111-1111-4111-8111-111111111111",
          source: "student",
          code: "",
          letter_number: "002/SK/FH-UMK/XII/2026",
          letter_type: "Surat Keterangan",
          subject: "Surat Keterangan Aktif Kuliah — Andi Pratama",
          applicant_name: "Andi Pratama",
          applicant_identifier: "NIM 22101001",
          recipient_name: "Andi Pratama",
          recipient_identifier: "22101001",
          signer_name: "Dr. Dekan Hukum",
          signer_title: "Dekan Fakultas Hukum",
          status: "approved",
          letter_date: "2026-12-06T09:00:00Z",
          created_at: "2026-12-06T09:00:00Z",
          template_id: null,
          template_name: "Template Suket Aktif",
          template_data: { nama_mahasiswa: "Andi Pratama", semester: "VII" },
          body: "",
          admin_note: "",
          document_url: "",
          disposition_note: "",
          file_path: "user/file.docx",
        },
        {
          id: "bbbb2222-2222-4222-8222-222222222222",
          source: "admin",
          code: "code-admin-1",
          letter_number: "001/ST/FH-UMK/XII/2026",
          letter_type: "Surat Tugas",
          subject: "Surat Tugas Mengajar Dosen",
          applicant_name: "Dr. Budi Santoso",
          applicant_identifier: "0011223344",
          recipient_name: "Dr. Budi Santoso",
          recipient_identifier: "0011223344",
          signer_name: "Dr. Dekan Hukum",
          signer_title: "Dekan Fakultas Hukum",
          status: "issued",
          letter_date: "2026-12-06T08:00:00Z",
          created_at: "2026-12-06T08:00:00Z",
          template_id: null,
          template_name: "",
          template_data: {},
          body: "Melaksanakan perkuliahan semester ganjil.",
          admin_note: "",
          document_url: "",
          disposition_note: "",
          file_path: "",
        },
      ],
    });

    render(<LettersManager initialData={{ letters: [], events: [] }} />);

    // Wait for separate per-type registry sections
    const suketSection = await screen.findByRole("region", {
      name: /Tabel nomor Surat Keterangan/i,
    });
    const tugasSection = await screen.findByRole("region", {
      name: /Tabel nomor Surat Tugas/i,
    });

    expect(within(suketSection).getByText("Pengajuan Mahasiswa")).toBeTruthy();
    expect(within(suketSection).getByText("Terbaru")).toBeTruthy();
    expect(within(suketSection).getByText("Andi Pratama")).toBeTruthy();

    expect(within(tugasSection).getByText("Admin")).toBeTruthy();
    expect(within(tugasSection).getByText("Dr. Budi Santoso")).toBeTruthy();

    // Preview action on student entry
    fireEvent.click(
      screen.getByRole("button", { name: "Preview isi surat 002/SK/FH-UMK/XII/2026" }),
    );
    await waitFor(() =>
      expect(screen.getByText(/Preview Isi Surat — 002\/SK\/FH-UMK\/XII\/2026/)).toBeTruthy(),
    );
    fireEvent.keyDown(document, { key: "Escape" });

    // Edit action on student entry
    fireEvent.click(screen.getByRole("button", { name: "Edit surat 002/SK/FH-UMK/XII/2026" }));
    const nomorInput = screen.getByLabelText(/Nomor surat \*/i) as HTMLInputElement;
    fireEvent.change(nomorInput, { target: { value: "003/SK/FH-UMK/XII/2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan perubahan" }));

    await waitFor(() => expect(updateStudentLetterMock).toHaveBeenCalledTimes(1));
    expect(updateStudentLetterMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: "aaaa1111-1111-4111-8111-111111111111",
        letter_number: "003/SK/FH-UMK/XII/2026",
      }),
    });

    // Delete action on admin entry
    fireEvent.click(screen.getByRole("button", { name: "Hapus surat 001/ST/FH-UMK/XII/2026" }));
    await waitFor(() =>
      expect(deleteLetterMock).toHaveBeenCalledWith({
        data: { id: "bbbb2222-2222-4222-8222-222222222222" },
      }),
    );
  }, 15000);

  it("otomatis mengatur arah surat keluar dan jenis penomoran saat memilih template surat keluar", async () => {
    render(<LettersManager initialData={{ letters: [], events: [] }} />);
    await waitFor(() => expect(listTemplatesMock).toHaveBeenCalledTimes(1));

    const directionSelect = screen.getByLabelText(/Arah surat/i) as HTMLSelectElement;
    expect(directionSelect.value).toBe("incoming");

    const templateSelect = screen.getByLabelText(
      /Template surat \(menampilkan kolom input/i,
    ) as HTMLSelectElement;

    // Directly select Template Surat Tugas Mengajar without manually changing direction first
    fireEvent.change(templateSelect, {
      target: { value: "11111111-1111-4111-8111-111111111111" },
    });

    expect(directionSelect.value).toBe("outgoing");
    const schemeSelect = screen.getByLabelText(
      /Jenis penomoran surat keluar/i,
    ) as HTMLSelectElement;
    expect(schemeSelect.value).toBe("surat-tugas");
    expect(screen.getByText(/Mengikuti template: Penomoran Surat Tugas/i)).toBeTruthy();

    const letterTypeInput = screen.getByLabelText(/^Jenis surat$/i) as HTMLInputElement;
    expect(letterTypeInput.value).toBe("Surat Tugas");

    // Verify dynamic Kode Pokok Masalah and Eselon selectors update preview
    const problemSelect = screen.getByLabelText(/Kode pokok masalah/i) as HTMLSelectElement;
    const echelonSelect = screen.getByLabelText(/Eselon pimpinan/i) as HTMLSelectElement;
    fireEvent.change(problemSelect, { target: { value: "F" } });
    fireEvent.change(echelonSelect, { target: { value: "3" } });
    expect(screen.getByText(/001\/TGS\/II\.3\.AU-3\/FH\/F\//)).toBeTruthy();

    // Switch to Template Undangan Rapat (umum-j) and verify numbering scheme + letter_type follow automatically
    fireEvent.change(templateSelect, {
      target: { value: "22222222-2222-4222-8222-222222222222" },
    });
    expect(schemeSelect.value).toBe("umum-j");
    expect(screen.getByText(/Mengikuti template: Surat Hubungan Luar\/Masyarakat/i)).toBeTruthy();
    expect(letterTypeInput.value).toBe("Surat Hubungan Luar/Masyarakat");
  }, 15000);

  it("dapat menghubungkan template langsung dari Manajemen Penomoran Surat Keluar", async () => {
    render(<LettersManager initialData={{ letters: [], events: [] }} />);
    await waitFor(() => expect(listTemplatesMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Kelola \(/i }));

    const editSchemeBtn = await screen.findByRole("button", {
      name: "Ubah Penomoran Surat Keterangan",
    });
    fireEvent.click(editSchemeBtn);

    const templateCheckbox = screen.getByRole("checkbox", {
      name: /Template Undangan Rapat/i,
    }) as HTMLInputElement;
    expect(templateCheckbox.checked).toBe(false);
    fireEvent.click(templateCheckbox);
    expect(templateCheckbox.checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Simpan penomoran" }));

    await waitFor(() => expect(saveSchemesMock).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(linkTemplatesMock).toHaveBeenCalledWith({
        data: {
          scheme_id: "surat-keterangan",
          template_ids: ["22222222-2222-4222-8222-222222222222"],
        },
      }),
    );

    // Selecting Template Undangan Rapat should now automatically follow Penomoran Surat Keterangan
    const templateSelect = screen.getByLabelText(
      /Template surat \(menampilkan kolom input/i,
    ) as HTMLSelectElement;
    fireEvent.change(templateSelect, {
      target: { value: "22222222-2222-4222-8222-222222222222" },
    });

    const schemeSelect = screen.getByLabelText(
      /Jenis penomoran surat keluar/i,
    ) as HTMLSelectElement;
    expect(schemeSelect.value).toBe("surat-keterangan");
    expect(screen.getByText(/Mengikuti template: Penomoran Surat Keterangan/i)).toBeTruthy();
  }, 15000);

  it("memisahkan laman pembuatan surat (mode compose) dari laman pengaturan penomoran surat (mode numbering)", async () => {
    const onNavigate = vi.fn();
    const { unmount } = render(
      <LettersManager
        initialData={{ letters: [], events: [] }}
        mode="compose"
        onNavigateSection={onNavigate}
      />,
    );
    await waitFor(() => expect(listTemplatesMock).toHaveBeenCalledTimes(1));

    expect(screen.getByText("Pembuatan Surat & Arsip Persuratan")).toBeTruthy();
    expect(screen.getByText("Buat / catat surat")).toBeTruthy();
    expect(screen.queryByText("Manajemen Penomoran Surat Keluar")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Pengaturan Penomoran Surat/i }));
    expect(onNavigate).toHaveBeenCalledWith("letter-numbering");

    unmount();

    onNavigate.mockReset();
    render(
      <LettersManager
        initialData={{ letters: [], events: [] }}
        mode="numbering"
        onNavigateSection={onNavigate}
      />,
    );
    await waitFor(() => expect(listSchemesMock).toHaveBeenCalledTimes(2));

    expect(screen.getByText("Pengaturan Penomoran & Template Surat")).toBeTruthy();
    expect(screen.getByText("Manajemen Penomoran Surat Keluar")).toBeTruthy();
    expect(screen.queryByText("Buat / catat surat")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Buka Pembuatan Surat/i }));
    expect(onNavigate).toHaveBeenCalledWith("letters");
  }, 15000);

  it("mengizinkan edit nomor surat tanpa mengubah mode Otomatis, mengatur Start No surat fisik, dan memberi peringatan merah jika nomor duplikat sejenis", async () => {
    const startUpdatedScheme = {
      ...DEFAULT_OUTGOING_NUMBERING_SCHEMES.find((s) => s.id === "surat-tugas")!,
      next_number: 45,
      start_number: 45,
      last_period_key: "2026",
    };
    const updatedSchemes = DEFAULT_OUTGOING_NUMBERING_SCHEMES.map((s) =>
      s.id === "surat-tugas" ? startUpdatedScheme : s,
    );
    setStartNumberMock.mockResolvedValue({
      scheme: startUpdatedScheme,
      schemes: updatedSchemes,
    });
    saveLetterMock.mockResolvedValue({
      letter: {
        id: "55555555-5555-4555-8555-555555555555",
        code: "1234567890abcdef1234567890abcdef",
        letter_number: "045-A/TGS/II.3.AU-1/FH/A/2026",
        letter_type: "Surat Tugas",
        subject: "Penugasan Khusus",
        direction: "outgoing",
        recipient_name: "Dosen Hukum",
        recipient_identifier: "",
        body: "",
        signer_name: "",
        signer_title: "",
        document_url: "",
        disposition_note: "",
        template_id: null,
        template_data: {},
        status: "issued",
        issued_at: "2026-12-06T08:00:00Z",
        created_at: "2026-12-06T08:00:00Z",
      },
      event: {
        id: "66666666-6666-4666-8666-666666666666",
        letter_id: "55555555-5555-4555-8555-555555555555",
        event_type: "created",
        note: "Surat dicatat dalam sistem.",
        created_at: "2026-12-06T08:00:00Z",
      },
      numberingSchemes: updatedSchemes,
    });

    render(
      <LettersManager
        mode="compose"
        initialData={{
          letters: [
            {
              id: "77777777-7777-4777-8777-777777777777",
              code: "aaaa",
              letter_number: "010/TGS/II.3.AU-1/FH/A/2026",
              letter_type: "Surat Tugas",
              subject: "Surat Tugas Fisik Lama",
              direction: "outgoing",
              recipient_name: "Tim Penguji",
              recipient_identifier: "",
              body: "",
              signer_name: "",
              signer_title: "",
              document_url: "",
              disposition_note: "",
              template_id: null,
              template_data: {},
              status: "issued",
              issued_at: "2026-12-01T08:00:00Z",
              created_at: "2026-12-01T08:00:00Z",
              created_by: null,
              updated_by: null,
              received_at: null,
              updated_at: "2026-12-01T08:00:00Z",
            },
          ],
          events: [],
        }}
      />,
    );
    await waitFor(() => expect(listSchemesMock).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText(/Arah surat/i), { target: { value: "outgoing" } });
    fireEvent.change(screen.getByLabelText(/Jenis penomoran surat keluar/i), {
      target: { value: "surat-tugas" },
    });

    // 1. Start Nomor Surat untuk melanjutkan surat fisik
    const startInput = screen.getByLabelText(/Start nomor surat/i) as HTMLInputElement;
    fireEvent.change(startInput, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: /Terapkan Start No\./i }));

    await waitFor(() =>
      expect(setStartNumberMock).toHaveBeenCalledWith({
        data: { scheme_id: "surat-tugas", start_number: 45 },
      }),
    );

    const autoNumberInput = screen.getByLabelText(/^Nomor surat$/i) as HTMLInputElement;
    await waitFor(() => expect(autoNumberInput.value).toMatch(/^045\/TGS\/II\.3\.AU-1\/FH\/A\//));

    // 2. Edit nomor surat langsung tanpa mengubah mode Otomatis
    fireEvent.change(autoNumberInput, {
      target: { value: "045-A/TGS/II.3.AU-1/FH/A/2026" },
    });
    expect(screen.getByText(/mode penomoran tetap Otomatis/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Perihal/i), { target: { value: "Penugasan Khusus" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan surat" }));

    await waitFor(() => expect(saveLetterMock).toHaveBeenCalledTimes(1));
    expect(saveLetterMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        direction: "outgoing",
        numbering_mode: "automatic",
        letter_number_edited: true,
        letter_number: "045-A/TGS/II.3.AU-1/FH/A/2026",
      }),
    });

    // 3. Input manual nomor yang sama dengan jenis surat yang sama -> otomatis merah & muncul info terpakai
    fireEvent.change(screen.getByLabelText(/Arah surat/i), { target: { value: "outgoing" } });
    fireEvent.click(screen.getByRole("button", { name: "Manual" }));
    fireEvent.change(screen.getByLabelText(/^Jenis surat$/i), {
      target: { value: "Surat Tugas" },
    });
    const manualInput = screen.getByLabelText(/Nomor surat \(manual\)/i) as HTMLInputElement;
    fireEvent.change(manualInput, {
      target: { value: "010/TGS/II.3.AU-1/FH/A/2026" },
    });

    expect(manualInput.className).toContain("border-destructive");
    expect(manualInput.getAttribute("aria-invalid")).toBe("true");
    const alertBox = screen.getByRole("alert");
    expect(alertBox.textContent).toMatch(/telah terpakai pada jenis surat yang sama/i);
    expect(
      (screen.getByRole("button", { name: "Simpan surat" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    // Mengubah ke nomor unik menghilangkan status merah
    fireEvent.change(manualInput, {
      target: { value: "099/TGS/II.3.AU-1/FH/A/2026" },
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(manualInput.className).not.toContain("border-destructive");
  }, 15000);
});
