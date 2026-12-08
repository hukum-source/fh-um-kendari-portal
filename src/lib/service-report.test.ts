import { expect, it } from "vitest";
import { groupReport, printHtml, reportCsv, reportPaperSizes, reportPageDimensions, type ReportRow } from "./service-report";
import { workbook, reportColumnWidths } from "./report-workbook";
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
it("keeps No compact while sizing other columns from their actual content", () => {
  const widths = reportColumnWidths(["No.", "Prodi", "Judul 1"], [["1", "Ilmu Hukum", "A".repeat(150)]]);
  expect(widths).toEqual([5, 13, 58]);
});
it("increases a column when its exported answer is longer", () => {
  expect(reportColumnWidths(["Prodi"], [["Ilmu Hukum"]])).toEqual([13]);
  expect(reportColumnWidths(["Prodi"], [["Magister Kenotariatan"]])).toEqual([24]);
});
it("separates all three services and keeps their own columns", () => {
  const groups = groupReport(sample, "");
  expect(groups).toHaveLength(3);
  expect(groups[0]?.headers).not.toContain("Nama jurnal");
  expect(groups[2]?.headers).toContain("Nama jurnal");
  expect(groups[2]?.rows[0]).toContain("00123");
  expect(reportCsv(groups)).toContain("'=1+2");
  expect(workbook(groups).slice(0, 2)).toEqual(new Uint8Array([80, 75]));
});
it("filters before grouping and handles more than one screen", () => {
  expect(groupReport(sample, "p01").map((g) => g.name)).toEqual(["Cek Plagiasi"]);
  expect(groupReport(Array(125).fill(row), "00123")[0]?.rows).toHaveLength(125);
  expect(groupReport(sample, "tidak ditemukan")).toEqual([]);
});
it("exports title 1 exactly once, preferring the saved form answer", () => {
  const group = groupReport([{ ...row, details: { judul_1: "Judul sebenarnya" } }], "")[0];
  expect(group?.headers.filter((h) => h === "Judul 1")).toHaveLength(1);
  expect(group?.rows[0]?.filter((v) => v === "Judul sebenarnya")).toHaveLength(1);
  expect(group?.rows[0]).not.toContain("<contoh>");
});
it("exports only the chosen title columns and retains legacy title 1", () => {
  const group = groupReport([row], "", ["judul_1", "judul_3"])[0];
  expect(group?.headers).toEqual(["No", "Nama Mahasiswa / NIM", "Prodi", "Konsentrasi", "Judul 1", "Judul 3"]);
  expect(group?.rows[0]).toContain("<contoh>");
  expect(group?.rows[0]).not.toContain("Hukum Pidana");
});
it("uses landscape A4 dimensions", () => {
  expect(reportPaperSizes.A4).toEqual([297, 210]);
});
it("uses landscape F4 dimensions", () => {
  expect(reportPaperSizes.F4).toEqual([330, 210]);
});
it("supports A4 portrait dimensions", () => {
  expect(reportPageDimensions("A4", "portrait")).toEqual([210, 297]);
});
it("supports F4 portrait dimensions", () => {
  expect(reportPageDimensions("F4", "portrait")).toEqual([210, 330]);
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
