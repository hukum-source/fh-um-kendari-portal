import { expect, it } from "vitest";
import { groupReport, printHtml, reportCsv, type ReportRow } from "./service-report";
import { workbook } from "./report-workbook";
const row: ReportRow = {
  service: "judul_skripsi",
  code: "A01",
  student_name: "A & B",
  student_nim: "00123",
  title: "<contoh>",
  status: "approved",
  result_value: "Selesai",
  admin_note: "",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  details: { judul_2: "Hukum Pidana" },
};
const sample: ReportRow[] = [
  row,
  {
    ...row,
    service: "cek_plagiasi",
    code: "P01",
    details: { jenis_naskah: "Skripsi" },
  },
  {
    ...row,
    service: "validasi_jurnal",
    code: "J01",
    details: { nama_jurnal: "=1+2" },
  },
];
it("separates all three services and keeps their own columns", () => {
  const groups = groupReport(sample, "");
  expect(groups).toHaveLength(3);
  expect(groups[0]!.headers).not.toContain("Nama jurnal");
  expect(groups[2]!.headers).toContain("Nama jurnal");
  expect(groups[2]!.rows[0]).toContain("00123");
  expect(reportCsv(groups)).toContain("'=1+2");
  expect(workbook(groups).slice(0, 2)).toEqual(new Uint8Array([80, 75]));
});
it("filters before grouping and handles more than one screen", () => {
  expect(groupReport(sample, "p01").map((g) => g.name)).toEqual(["Cek Plagiasi"]);
  expect(groupReport(Array(125).fill(row), "00123")[0]!.rows).toHaveLength(125);
  expect(groupReport(sample, "tidak ditemukan")).toEqual([]);
});
it("escapes print content and includes each service separately", () => {
  const html = printHtml(groupReport(sample, ""), "<filter>");
  expect(html).toContain("&lt;filter&gt;");
  expect(html).toContain("&lt;contoh&gt;");
  expect(html.match(/<section>/g)).toHaveLength(3);
  expect(html).toContain("Hukum Pidana");
  expect(html).toContain("break-before:page");
});
it("uses 4-4-3-3 cm margins, the letterhead and one column per form field", () => {
  const html = printHtml(groupReport(sample, ""), "x", '<div class="kop">KOP FH</div>');
  expect(html).toContain("margin:4cm 3cm 3cm 4cm");
  expect(html).toContain("KOP FH");
  expect(html).toContain("<th>Nama jurnal</th>");
});
it("matches judul_skripsi export columns to the system table without duplicate Judul 1", () => {
  const groups = groupReport(
    [
      {
        ...row,
        title: "Pendaftaran Skripsi - Andi: Judul Utama",
        details: {
          nama_lengkap: "Andi",
          nim: "22101001",
          program_studi: "Ilmu Hukum",
          konsentrasi: "Pidana",
          jenis_tugas_akhir: "Skripsi",
          judul_1: "Judul Utama",
          judul_2: "Judul Alternatif",
          judul_3: "Judul Cadangan",
        },
      },
    ],
    "",
  );
  expect(groups[0]!.headers).toEqual([
    "No",
    "Nama Mahasiswa",
    "NIM",
    "Program studi",
    "Konsentrasi",
    "Jenis tugas akhir",
    "Judul 1",
    "Judul 2 (opsional)",
    "Judul 3 (opsional)",
  ]);
  expect(groups[0]!.rows[0]).toEqual([
    "1",
    "A & B",
    "00123",
    "Ilmu Hukum",
    "Pidana",
    "Skripsi",
    "Judul Utama",
    "Judul Alternatif",
    "Judul Cadangan",
  ]);
});
it("supports F4 landscape and places logo in head and address/contact in footer", () => {
  const html = printHtml(groupReport([row], ""), "Semua status", "", {
    paperSize: "F4",
    orientation: "landscape",
    origin: "https://fh.umkendari.ac.id",
    letterhead: {
      logo_url: "/media/portal/logo.png",
      line1: "Universitas Muhammadiyah Kendari",
      line2: "Fakultas Hukum",
      line3: "",
      address: "Jl. KH. Ahmad Dahlan No. 10 Kendari",
      contact: "Telp. (0401) 123456",
    },
  });
  expect(html).toContain("@page{size:330mm 215mm;");
  const headerPart = html.slice(html.indexOf("<header"), html.indexOf("</header>") + 9);
  const footerPart = html.slice(html.indexOf("<footer"), html.indexOf("</footer>") + 9);
  expect(headerPart).toContain("https://fh.umkendari.ac.id/media/portal/logo.png");
  expect(headerPart).not.toContain("Jl. KH. Ahmad Dahlan No. 10 Kendari");
  expect(footerPart).toContain("Jl. KH. Ahmad Dahlan No. 10 Kendari");
  expect(footerPart).toContain("Telp. (0401) 123456");
});
