import PizZip from "pizzip";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  buildFallbackSuketPdfBytes,
  convertDocxToPdf,
  sanitizeWinAnsiText,
} from "./docx-to-pdf.server";

function makeSampleDocx(options?: { withHeader?: boolean; withFooter?: boolean }): ArrayBuffer {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>SURAT KETERANGAN AKTIF KULIAH</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Nama</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Andi Pratama</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>',
  );
  if (options?.withHeader) {
    zip.file(
      "word/header1.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>KOP RESMI KAMPUS</w:t></w:r></w:p></w:hdr>',
    );
  }
  if (options?.withFooter) {
    zip.file(
      "word/footer1.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>Footer Resmi FH UMK</w:t></w:r></w:p></w:ftr>',
    );
  }
  return zip.generate({ type: "arraybuffer" }) as ArrayBuffer;
}

describe("docx-to-pdf.server", () => {
  it("menormalkan karakter Unicode ke WinAnsi secara aman", () => {
    const clean = sanitizeWinAnsiText("“Surat Resmi” – Universitas • Tahun 2026… ✓");
    expect(clean.trim()).toBe('"Surat Resmi" - Universitas * Tahun 2026...');
  });

  it("mengonversi DOCX berheader dan berfooter menjadi berkas PDF valid", async () => {
    const bytes = await convertDocxToPdf(makeSampleDocx({ withHeader: true, withFooter: true }));
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("menyertakan fallback Kop Surat dan Footer saat DOCX tidak memiliki header/footer", async () => {
    const bytes = await convertDocxToPdf(makeSampleDocx(), {
      line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
      line2: "FAKULTAS HUKUM",
      address: "Jl. KH. Ahmad Dahlan No. 10 Kendari",
      footerText: "Terakreditasi Unggul",
    });
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("membangun PDF fallback Suket Aktif dengan pembungkusan baris nilai panjang", async () => {
    const bytes = await buildFallbackSuketPdfBytes({
      letterNumber: "001/KET/II.3.AU-1/FH/B/2026",
      answers: {
        nama: "Andi Pratama",
        nim: "22101001",
        program_studi: "Ilmu Hukum",
        keperluan:
          "Pengajuan Beasiswa Pendidikan Unggulan Daerah Sulawesi Tenggara Tahun Anggaran 2026 serta Verifikasi Administrasi",
        nama_pejabat: "Dr. H. Ahmad Hidayat, S.H., M.H.",
        jabatan_pejabat: "Dekan Fakultas Hukum",
      },
      createdAt: "2026-12-06T08:00:00Z",
      letterhead: {
        line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
        line2: "FAKULTAS HUKUM",
        footerText: "Portal Resmi FH UMK",
      },
    });
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("tetap menyertakan footer fallback saat word/footer1.xml kosong dan merender footer multi-baris", async () => {
    const emptyFooterZip = new PizZip(makeSampleDocx({ withHeader: true, withFooter: false }));
    emptyFooterZip.file(
      "word/footer1.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p/></w:ftr>',
    );
    const emptyFooterBytes = await convertDocxToPdf(
      emptyFooterZip.generate({ type: "arraybuffer" }) as ArrayBuffer,
      {
        line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
        line2: "FAKULTAS HUKUM",
        footerText: "Jl. KH. Ahmad Dahlan No. 10 Kendari | hukum.umkendari.ac.id",
      },
    );
    expect(new TextDecoder().decode(emptyFooterBytes.subarray(0, 5))).toBe("%PDF-");

    const multiLineZip = new PizZip(makeSampleDocx({ withHeader: true, withFooter: false }));
    multiLineZip.file(
      "word/footer1.xml",
      '<?xml version="1.0" encoding="UTF-8"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Baris Footer Satu - Fakultas Hukum UM Kendari</w:t></w:r></w:p><w:p><w:r><w:t>Baris Footer Dua - Jl. KH. Ahmad Dahlan No. 10 Kendari</w:t></w:r></w:p><w:p><w:r><w:t>Baris Footer Tiga - Terakreditasi Unggul</w:t></w:r></w:p></w:ftr>',
    );
    const multiLineBytes = await convertDocxToPdf(
      multiLineZip.generate({ type: "arraybuffer" }) as ArrayBuffer,
    );
    expect(new TextDecoder().decode(multiLineBytes.subarray(0, 5))).toBe("%PDF-");
    const multiDoc = await PDFDocument.load(multiLineBytes);
    expect(multiDoc.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
