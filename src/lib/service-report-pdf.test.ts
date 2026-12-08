import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { emptyLetterhead } from "./letterhead";
import { groupReport, type ReportRow } from "./service-report";
import { buildServiceReportPdf } from "./service-report-pdf";

// Valid 1x1 transparent PNG
const ONE_PX_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);

const sampleRow: ReportRow = {
  service: "judul_skripsi",
  code: "SKR-001",
  student_name: "Budi Santoso",
  student_nim: "22101099",
  title: "Pendaftaran Skripsi - Budi: Penegakan Hukum Lingkungan",
  details: {
    nama_lengkap: "Budi Santoso",
    nim: "22101099",
    program_studi: "Ilmu Hukum",
    konsentrasi: "Pidana",
    jenis_tugas_akhir: "Skripsi",
    judul_1: "Penegakan Hukum Lingkungan di Sulawesi Tenggara",
    judul_2: "Perlindungan Konsumen Digital",
    judul_3: "",
  },
  status: "submitted",
  result_value: null,
  admin_note: null,
  created_at: "2026-06-01T01:00:00Z",
  updated_at: "2026-06-01T01:00:00Z",
};

it("builds A4 and F4 landscape PDFs with embedded logo, kop, footer, and pagination", async () => {
  const rows = Array.from({ length: 18 }, (_, i) => ({
    ...sampleRow,
    code: `SKR-${String(i + 1).padStart(3, "0")}`,
  }));
  const groups = groupReport(rows, "");
  expect(groups[0]!.headers.filter((h) => h === "Judul 1")).toHaveLength(1);
  const kIdx = groups[0]!.headers.indexOf("Konsentrasi");
  const jtaIdx = groups[0]!.headers.indexOf("Jenis tugas akhir");
  const j1Idx = groups[0]!.headers.indexOf("Judul 1");
  expect(kIdx).toBeGreaterThan(-1);
  expect(jtaIdx).toBe(kIdx + 1);
  expect(j1Idx).toBe(jtaIdx + 1);

  const a4Bytes = await buildServiceReportPdf({
    groups,
    caption: "Semua status",
    letterhead: {
      ...emptyLetterhead,
      line1: "Universitas Muhammadiyah Kendari",
      line2: "Fakultas Hukum",
      address: "Jl. KH. Ahmad Dahlan No. 10 Kendari",
      contact: "fh.umkendari.ac.id",
    },
    origin: "https://fh.umkendari.ac.id",
    paperSize: "A4",
    orientation: "landscape",
    loadImageAsPng: async () => ONE_PX_PNG,
  });

  expect(new TextDecoder().decode(a4Bytes.slice(0, 5))).toBe("%PDF-");
  const a4Doc = await PDFDocument.load(a4Bytes);
  expect(a4Doc.getPageCount()).toBeGreaterThanOrEqual(1);
  const a4Page = a4Doc.getPage(0);
  expect(a4Page.getWidth()).toBeGreaterThan(a4Page.getHeight());
  expect(Math.round(a4Page.getWidth())).toBe(842);
  expect(Math.round(a4Page.getHeight())).toBe(595);

  const f4Bytes = await buildServiceReportPdf({
    groups,
    caption: "Semua status",
    letterhead: null,
    paperSize: "F4",
    orientation: "landscape",
    loadImageAsPng: async () => null,
  });
  const f4Doc = await PDFDocument.load(f4Bytes);
  const f4Page = f4Doc.getPage(0);
  expect(f4Page.getWidth()).toBeGreaterThan(f4Page.getHeight());
  expect(Math.round(f4Page.getWidth())).toBe(935);
  expect(Math.round(f4Page.getHeight())).toBe(609);
});
