import PizZip from "pizzip";
import { describe, expect, it } from "vitest";
import { lecturerCategories } from "@/lib/lecturer";
import {
  buildAcademicTemplateCsv,
  buildAcademicTemplateXlsx,
  getAcademicTemplateHeaders,
  mapMatrixToAcademicRows,
  parseAcademicImportFile,
  parseCsvMatrix,
} from "@/lib/lecturer-import";
import { workbook } from "@/lib/report-workbook";

describe("impor CSV dan Excel rekam jejak akademik dosen", () => {
  it("menyusun header template sesuai masing-masing dari delapan tab akademik", () => {
    for (const category of lecturerCategories) {
      const headers = getAcademicTemplateHeaders(category.key);
      expect(headers[0]).toBe(category.titleLabel);
      expect(headers[1]).toBe("Tahun");
      expect(headers[headers.length - 1]).toBe(category.urlLabel);
      for (const field of category.fields) {
        expect(headers).toContain(field.label);
      }
      const csv = buildAcademicTemplateCsv(category.key);
      expect(csv.startsWith("\uFEFF")).toBe(true);
      const xlsx = buildAcademicTemplateXlsx(category.key);
      expect(xlsx.slice(0, 2)).toEqual(new Uint8Array([80, 75]));
    }
  });

  it("membaca CSV dengan pemisah titik koma dan tanda kutip untuk tab Penelitian", () => {
    const csv = [
      "\uFEFFJudul penelitian;Tahun;Peran dosen;Skema atau sumber pendanaan;Status penelitian;Tautan hasil",
      '"Perlindungan Hukum Konsumen; Studi Kasus";2025;Ketua;Hibah Dikti;Selesai;example.com/riset',
      ";2024;Anggota;Mandiri;Berjalan;",
    ].join("\n");

    const matrix = parseCsvMatrix(csv);
    expect(matrix).toHaveLength(3);

    const { rows } = mapMatrixToAcademicRows(matrix, "research");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      rowNumber: 2,
      title: "Perlindungan Hukum Konsumen; Studi Kasus",
      year: 2025,
      details: {
        role: "Ketua",
        funding: "Hibah Dikti",
        activity_status: "Selesai",
      },
      public_url: "https://example.com/riset",
      errors: [],
    });
    expect(rows[1]?.errors).toContain("Judul penelitian wajib diisi.");
  });

  it("mengubah DOI menjadi tautan HTTPS valid pada tab Publikasi Jurnal", () => {
    const matrix = [
      [
        "Judul artikel",
        "Tahun",
        "Nama jurnal",
        "Volume",
        "Nomor",
        "Peran penulis",
        "Indeksasi",
        "DOI atau tautan",
      ],
      [
        "Reformasi Hukum Lingkungan",
        "2026",
        "Jurnal Hukum UMK",
        "12",
        "2",
        "Penulis Pertama",
        "SINTA 2",
        "10.1234/jhumk.2026.01",
      ],
    ];
    const { rows } = mapMatrixToAcademicRows(matrix, "journals");
    expect(rows[0]).toMatchObject({
      title: "Reformasi Hukum Lingkungan",
      year: 2026,
      details: {
        journal_name: "Jurnal Hukum UMK",
        volume: "12",
        issue: "2",
        role: "Penulis Pertama",
        indexing: "SINTA 2",
      },
      public_url: "https://doi.org/10.1234/jhumk.2026.01",
      errors: [],
    });
  });

  it("membaca file Excel (.xlsx) multi-sheet dan memilih sheet sesuai tab PkM", async () => {
    const bytes = workbook([
      {
        name: "Penelitian",
        headers: ["Judul penelitian", "Tahun"],
        rows: [["Riset A", "2024"]],
      },
      {
        name: "PkM",
        headers: [
          "Judul pengabdian",
          "Tahun",
          "Peran dosen",
          "Mitra atau sasaran",
          "Lokasi",
          "Luaran",
          "Tautan luaran",
        ],
        rows: [
          [
            "Penyuluhan Hukum Desa",
            "2025",
            "Ketua",
            "Pemerintah Desa",
            "Konawe",
            "Modul Hukum",
            "https://fh.umkendari.ac.id/pkm",
          ],
        ],
      },
    ]);
    const file = {
      name: "rekam-jejak.xlsx",
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as unknown as File;

    const result = await parseAcademicImportFile(file, "community_service");
    expect(result.selectedSheet).toBe("PkM");
    const pkmSheet = result.sheets.find((s) => s.name === "PkM");
    expect(pkmSheet?.rows[0]).toMatchObject({
      title: "Penyuluhan Hukum Desa",
      year: 2025,
      details: {
        role: "Ketua",
        partner: "Pemerintah Desa",
        location: "Konawe",
        output: "Modul Hukum",
      },
      public_url: "https://fh.umkendari.ac.id/pkm",
      errors: [],
    });
  });

  it("membaca sharedStrings dan referensi kolom sparse pada file Excel (.xlsx)", async () => {
    const zip = new PizZip();
    zip.file(
      "xl/workbook.xml",
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sertifikasi" sheetId="1" r:id="r1"/></sheets></workbook>',
    );
    zip.file(
      "xl/_rels/workbook.xml.rels",
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    );
    zip.file(
      "xl/sharedStrings.xml",
      '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Nama sertifikasi</t></si><si><t>Tahun</t></si><si><t>Bidang kompetensi</t></si><si><t>Lembaga penerbit</t></si><si><t>Mediator Tersertifikasi</t></si><si><t>Mahkamah Agung</t></si></sst>',
    );
    zip.file(
      "xl/worksheets/sheet1.xml",
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2"><v>2025</v></c><c r="D2" t="s"><v>5</v></c></row>' +
        "</sheetData></worksheet>",
    );
    const bytes = zip.generate({ type: "uint8array" });
    const file = {
      name: "sertifikasi.xlsx",
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as unknown as File;

    const result = await parseAcademicImportFile(file, "certifications");
    expect(result.sheets[0]?.rows[0]).toMatchObject({
      title: "Mediator Tersertifikasi",
      year: 2025,
      details: { issuer: "Mahkamah Agung" },
      errors: [],
    });
    expect(result.sheets[0]?.rows[0]?.details["competency"]).toBeUndefined();
  });
});
