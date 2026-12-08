import PizZip from "pizzip";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { emptyLetterhead, type Letterhead } from "./letterhead";
import { groupReport, type ReportRow } from "./service-report";
import {
  buildServerServiceReportPdf,
  readServerReportPrintChrome,
} from "./service-report-pdf.server";

function buildKopTemplateDocx(options: {
  headerText?: string;
  bodyKopText?: string;
  footerText?: string;
  orientation?: "portrait" | "landscape";
}): ArrayBuffer {
  const zip = new PizZip();
  const rels = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  ];
  const overrides = [
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
  ];
  let sectRefs = "";
  if (options.headerText) {
    rels.push(
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
    );
    overrides.push(
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>',
    );
    sectRefs += '<w:headerReference w:type="default" r:id="rId2"/>';
    zip.file(
      "word/header1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>${options.headerText}</w:t></w:r></w:p></w:hdr>`,
    );
  }
  if (options.footerText) {
    rels.push(
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
    );
    overrides.push(
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>',
    );
    sectRefs += '<w:footerReference w:type="default" r:id="rId3"/>';
    zip.file(
      "word/footer1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>${options.footerText}</w:t></w:r></w:p></w:ftr>`,
    );
  }

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides.join("")}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`,
  );
  zip.file(
    "word/styles.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>',
  );
  const pgSz =
    options.orientation === "landscape"
      ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
      : '<w:pgSz w:w="11906" w:h="16838"/>';
  const bodyPara = options.bodyKopText
    ? `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>${options.bodyKopText}</w:t></w:r></w:p>`
    : "<w:p/>";
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${bodyPara}<w:sectPr>${sectRefs}${pgSz}</w:sectPr></w:body></w:document>`,
  );
  const bytes = zip.generate({ type: "uint8array" });
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function mockPortalDb(letterhead: Letterhead, files: Record<string, ArrayBuffer>) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { value: letterhead }, error: null }),
        }),
      }),
    }),
    storage: {
      from: () => ({
        download: async (path: string) => {
          const buf = files[path];
          if (!buf) return { data: null, error: new Error("Not found") };
          return {
            data: { arrayBuffer: async () => buf },
            error: null,
          };
        },
      }),
    },
  } as unknown as SupabaseClient<Database>;
}

const sampleJudulRow: ReportRow = {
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

describe("ekspor PDF & cetak laporan Pengajuan Judul Tugas Akhir mengikuti template Word Kop Persuratan", () => {
  it("merender Ekspor PDF F4 Landscape dan HTML Cetak memakai template Word Landscape dari Kop Persuratan", async () => {
    const portraitPath = "11111111-1111-4111-8111-111111111111.docx";
    const landscapePath = "22222222-2222-4222-8222-222222222222.docx";
    const db = mockPortalDb(
      {
        ...emptyLetterhead,
        portrait_enabled: true,
        landscape_enabled: true,
        template_path: portraitPath,
        landscape_template_path: landscapePath,
      },
      {
        [portraitPath]: buildKopTemplateDocx({
          headerText: "KOP PORTRAIT KHUSUS",
          footerText: "FOOTER PORTRAIT KHUSUS",
          orientation: "portrait",
        }),
        [landscapePath]: buildKopTemplateDocx({
          headerText: "KOP LANDSCAPE KHUSUS PERSURATAN",
          footerText: "FOOTER LANDSCAPE KHUSUS PERSURATAN",
          orientation: "landscape",
        }),
      },
    );

    const rows = Array.from({ length: 16 }, (_, i) => ({
      ...sampleJudulRow,
      code: `SKR-${String(i + 1).padStart(3, "0")}`,
    }));
    const groups = groupReport(rows, "");

    const pdfBytes = await buildServerServiceReportPdf(db, {
      groups,
      caption: "Semua status",
      paperSize: "F4",
      orientation: "landscape",
    });

    expect(pdfBytes).not.toBeNull();
    const doc = await PDFDocument.load(pdfBytes!);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    const page0 = doc.getPage(0);
    expect(page0.getWidth()).toBeGreaterThan(page0.getHeight());
    expect(Math.round(page0.getWidth())).toBe(935);
    expect(Math.round(page0.getHeight())).toBe(609);
    // Embedded Word chrome template adds Form XObjects onto the PDF
    const rawText = new TextDecoder("latin1").decode(pdfBytes!);
    expect(rawText).toContain("/Subtype /Form");

    const chrome = await readServerReportPrintChrome(db, "landscape");
    expect(chrome).not.toBeNull();
    expect(chrome!.headHtml).toContain("KOP LANDSCAPE KHUSUS PERSURATAN");
    expect(chrome!.headHtml).not.toContain("KOP PORTRAIT KHUSUS");
    expect(chrome!.footerHtml).toContain("FOOTER LANDSCAPE KHUSUS PERSURATAN");
  });

  it("tetap memakai template Word Portrait ketika mode Landscape belum punya file Word terpisah", async () => {
    const portraitPath = "33333333-3333-4333-8333-333333333333.docx";
    const db = mockPortalDb(
      {
        ...emptyLetterhead,
        portrait_enabled: true,
        landscape_enabled: true,
        template_path: portraitPath,
        landscape_address: "Jl. Tambahan Landscape",
      },
      {
        [portraitPath]: buildKopTemplateDocx({
          bodyKopText: "KOP ISI DOKUMEN WORD UTAMA",
          orientation: "portrait",
        }),
      },
    );

    const groups = groupReport([sampleJudulRow], "");
    const pdfBytes = await buildServerServiceReportPdf(db, {
      groups,
      caption: "Semua status",
      paperSize: "A4",
      orientation: "landscape",
    });
    expect(pdfBytes).not.toBeNull();

    const chrome = await readServerReportPrintChrome(db, "landscape");
    expect(chrome).not.toBeNull();
    expect(chrome!.headHtml).toContain("KOP ISI DOKUMEN WORD UTAMA");
    expect(chrome!.footerHtml).toContain("Jl. Tambahan Landscape");
  });

  it("mengembalikan null jika tidak ada file template Word sehingga client HTML/manual rasterizer tetap berjalan", async () => {
    const db = mockPortalDb(
      {
        ...emptyLetterhead,
        line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
        line2: "FAKULTAS HUKUM",
      },
      {},
    );
    const groups = groupReport([sampleJudulRow], "");
    const pdfBytes = await buildServerServiceReportPdf(db, {
      groups,
      caption: "Semua status",
      paperSize: "A4",
      orientation: "landscape",
    });
    expect(pdfBytes).toBeNull();
    expect(await readServerReportPrintChrome(db, "landscape")).toBeNull();
  });
});
