import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OUTGOING_NUMBERING_SCHEMES } from "@/lib/outgoing-letter-config";

const { saveLetterMock, listTemplatesMock, listSchemesMock, getKopMock } = vi.hoisted(() => ({
  saveLetterMock: vi.fn(),
  listTemplatesMock: vi.fn(),
  listSchemesMock: vi.fn(),
  getKopMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === listLetterTemplates) return listTemplatesMock;
    if (fn === listOutgoingNumberingSchemes) return listSchemesMock;
    if (fn === getPrintableLetterhead) return getKopMock;
    return vi.fn().mockResolvedValue({});
  },
}));

vi.mock("@/lib/letters.functions", () => ({
  listLetters: Symbol("listLetters"),
  saveLetter: (...args: unknown[]) => saveLetterMock(...args),
  deleteLetter: vi.fn(),
  listLetterTemplates: Symbol("listLetterTemplates"),
  saveLetterTemplate: Symbol("saveLetterTemplate"),
  updateLetterTemplateConfig: Symbol("updateLetterTemplateConfig"),
  deleteLetterTemplate: Symbol("deleteLetterTemplate"),
  listOutgoingNumberingSchemes: Symbol("listOutgoingNumberingSchemes"),
  saveOutgoingNumberingSchemes: Symbol("saveOutgoingNumberingSchemes"),
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: Symbol("getPrintableLetterhead"),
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
  };
});

import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import { listLetterTemplates, listOutgoingNumberingSchemes } from "@/lib/letters.functions";
import { LettersManager } from "./letters-manager";

describe("LettersManager untuk surat keluar, penomoran, template dinamis, dan barcode QR", () => {
  beforeEach(() => {
    saveLetterMock.mockReset();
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

    // Switch direction to Surat keluar
    const directionSelect = screen.getByLabelText(/Arah surat/i) as HTMLSelectElement;
    fireEvent.change(directionSelect, { target: { value: "outgoing" } });

    expect(screen.getByText("Penomoran Surat Keluar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Otomatis" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manual" })).toBeTruthy();

    // Select template and inspect dynamically rendered typed inputs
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

    // Switch manually to check manual input toggle, then back to Otomatis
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

    // Verify QR verification barcode dialog opens for saved outgoing letter
    const qrButton = screen.getByRole("button", { name: "Barcode QR verifikasi" });
    fireEvent.click(qrButton);
    await waitFor(() => expect(screen.getByText("Barcode Verifikasi Publik")).toBeTruthy());
    expect(screen.getByText(/Kode: abcdef0123456789abcdef0123456789/)).toBeTruthy();
  });
});
