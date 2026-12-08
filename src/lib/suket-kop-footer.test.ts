import { describe, expect, it } from "vitest";
import PizZip from "pizzip";
import { ensureSuketKopAndFooterInDocx } from "./suket-kop-footer.server";
import { buildDocxPreviewHtml, convertDocxBytesToPdf } from "./suket-pdf-generator.server";
import { buildStudentLetterPdfHtml } from "./student-letter-pdf";
import { emptyLetterhead, type Letterhead } from "./letterhead";

function buildBareDocx(options?: {
  withHeader?: boolean;
  headerXml?: string;
  withFooter?: boolean;
  footerXml?: string;
  orientation?: "portrait" | "landscape";
}): Uint8Array {
  const zip = new PizZip();
  const rels = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
  ];
  const overrides = [
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
  ];
  let sectRefs = "";
  if (options?.withHeader) {
    rels.push(
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>',
    );
    overrides.push(
      '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>',
    );
    sectRefs += '<w:headerReference w:type="default" r:id="rId2"/>';
    zip.file(
      "word/header1.xml",
      options.headerXml ??
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>KOP RESMI TEMPLATE</w:t></w:r></w:p></w:hdr>',
    );
  }
  if (options?.withFooter) {
    rels.push(
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
    );
    overrides.push(
      '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>',
    );
    sectRefs += '<w:footerReference w:type="default" r:id="rId3"/>';
    zip.file(
      "word/footer1.xml",
      options.footerXml ??
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FOOTER RESMI TEMPLATE</w:t></w:r></w:p></w:ftr>',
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
    options?.orientation === "landscape"
      ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
      : '<w:pgSz w:w="11906" w:h="16838"/>';
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>SURAT KETERANGAN AKTIF KULIAH</w:t></w:r></w:p><w:sectPr>${sectRefs}${pgSz}</w:sectPr></w:body></w:document>`,
  );
  return zip.generate({ type: "uint8array" });
}

describe("jaminan kop surat & footer surat Suket Aktif pada DOCX, PDF, pratinjau, dan cetak", () => {
  const sampleLetterhead: Letterhead = {
    ...emptyLetterhead,
    line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
    line2: "FAKULTAS HUKUM",
    line3: "Terakreditasi Baik Sekali",
    address: "Jl. K.H. Ahmad Dahlan No. 10, Kendari",
    contact: "fh@umkendari.ac.id",
    footer_html: "<p>Dokumen resmi Fakultas Hukum Universitas Muhammadiyah Kendari</p>",
  };

  it("keeps the configured address in the footer, not the header", () => {
    const zip = new PizZip(
      ensureSuketKopAndFooterInDocx(buildBareDocx(), {
        letterhead: { ...sampleLetterhead, footer_html: "" },
      }),
    );
    expect(zip.file("word/header1.xml")?.asText()).not.toContain(sampleLetterhead.address);
    expect(zip.file("word/footer1.xml")?.asText()).toContain(sampleLetterhead.address);
  });

  it("menyisipkan kop surat dan footer fallback ke DOCX yang belum memiliki header/footer serta merendernya ke PDF dan pratinjau HTML", async () => {
    const bareDocx = buildBareDocx();
    const enhanced = ensureSuketKopAndFooterInDocx(bareDocx, {
      letterhead: sampleLetterhead,
      verificationCode: "abc123verify",
    });

    const outZip = new PizZip(enhanced);
    const docXml = outZip.file("word/document.xml")?.asText() ?? "";
    expect(docXml).toContain('<w:headerReference w:type="default"');
    expect(docXml).toContain('<w:footerReference w:type="default"');

    const headerXml = outZip.file("word/header1.xml")?.asText() ?? "";
    const footerXml = outZip.file("word/footer1.xml")?.asText() ?? "";
    expect(headerXml).toContain("UNIVERSITAS MUHAMMADIYAH KENDARI");
    expect(headerXml).toContain("FAKULTAS HUKUM");
    expect(footerXml).toContain("Dokumen resmi Fakultas Hukum Universitas Muhammadiyah Kendari");

    const enhancedDefaultFooter = ensureSuketKopAndFooterInDocx(bareDocx, {
      letterhead: { ...sampleLetterhead, footer_html: "" },
      verificationCode: "abc123verify",
    });
    const defaultFooterZip = new PizZip(enhancedDefaultFooter);
    expect(defaultFooterZip.file("word/footer1.xml")?.asText() ?? "").toContain("abc123verify");

    const ab = enhanced.buffer.slice(
      enhanced.byteOffset,
      enhanced.byteOffset + enhanced.byteLength,
    ) as ArrayBuffer;
    const htmlPreview = await buildDocxPreviewHtml(ab);
    expect(htmlPreview).toContain('class="docx-kop"');
    expect(htmlPreview).toContain('class="docx-footer"');
    expect(htmlPreview).toContain("UNIVERSITAS MUHAMMADIYAH KENDARI");
    expect(htmlPreview).toContain("Dokumen resmi Fakultas Hukum Universitas Muhammadiyah Kendari");

    const pdfBytes = await convertDocxBytesToPdf(enhanced);
    const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 8));
    expect(pdfHeader.startsWith("%PDF-")).toBe(true);
    expect(pdfBytes.byteLength).toBeGreaterThan(500);
  });

  it("menyalin kop dan footer dari DOCX kop surat portal bila tersedia serta menggantikan referensi kosong tanpa duplikasi", () => {
    const portalKopDocx = buildBareDocx({
      withHeader: true,
      headerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>KOP PORTAL DOCX ASLI</w:t></w:r></w:p></w:hdr>',
      withFooter: true,
      footerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FOOTER PORTAL DOCX ASLI</w:t></w:r></w:p></w:ftr>',
    });
    const emptyHeaderTemplate = buildBareDocx({
      withHeader: true,
      headerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p/></w:hdr>',
    });

    const ab = portalKopDocx.buffer.slice(
      portalKopDocx.byteOffset,
      portalKopDocx.byteOffset + portalKopDocx.byteLength,
    ) as ArrayBuffer;
    const enhanced = ensureSuketKopAndFooterInDocx(emptyHeaderTemplate, {
      letterhead: sampleLetterhead,
      templateDocxBytes: ab,
    });

    const outZip = new PizZip(enhanced);
    const docXml = outZip.file("word/document.xml")?.asText() ?? "";
    const headerRefs = docXml.match(/<w:headerReference\b[^>]*w:type="default"[^>]*>/g) ?? [];
    const footerRefs = docXml.match(/<w:footerReference\b[^>]*w:type="default"[^>]*>/g) ?? [];
    expect(headerRefs).toHaveLength(1);
    expect(footerRefs).toHaveLength(1);

    const allHeadersText = Object.keys(outZip.files)
      .filter((n) => /^word\/header\d+\.xml$/.test(n))
      .map((n) => outZip.file(n)?.asText() ?? "")
      .join(" ");
    const allFootersText = Object.keys(outZip.files)
      .filter((n) => /^word\/footer\d+\.xml$/.test(n))
      .map((n) => outZip.file(n)?.asText() ?? "")
      .join(" ");
    expect(allHeadersText).toContain("KOP PORTAL DOCX ASLI");
    expect(allFootersText).toContain("FOOTER PORTAL DOCX ASLI");
  });

  it("HTML cetak Suket Aktif selalu menyertakan elemen kop dan document-footer walaupun footer kustom kosong", () => {
    const html = buildStudentLetterPdfHtml({
      answers: {
        nama_mahasiswa: "Andi Pratama",
        nim: "22101001",
        program_studi: "Ilmu Hukum",
        nomor_surat: "001/SKAK/FH/2026",
        keperluan: "Beasiswa",
        kode_verifikasi: "verif999",
      },
      letterhead: { ...emptyLetterhead, footer_html: "", address: "Alamat pengujian" },
      origin: "https://fh.umkendari.ac.id",
      createdAt: "2026-12-06T00:00:00Z",
    });

    expect(html).toContain('class="kop"');
    expect(html).toContain('class="document-footer"');
    expect(html).toContain("verif999");
  });

  it("menggantikan header lama template dengan Kop Surat yang diatur pada Manajemen Surat (DOCX body-based maupun logo manual)", async () => {
    const oldTemplate = buildBareDocx({
      withHeader: true,
      headerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>KOP LAMA TEMPLATE</w:t></w:r></w:p></w:hdr>',
      withFooter: true,
      footerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FOOTER LAMA</w:t></w:r></w:p></w:ftr>',
    });

    // 1. Word kop yang kop-nya berada di word/document.xml (tanpa word/header1.xml)
    const bodyOnlyKopZip = new PizZip(
      buildBareDocx({
        withFooter: true,
        footerXml:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FOOTER MANAJEMEN SURAT</w:t></w:r></w:p></w:ftr>',
      }),
    );
    bodyOnlyKopZip.file(
      "word/document.xml",
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>KOP DARI BODY DOCX MANAJEMEN SURAT</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>',
    );
    const kopBuf = bodyOnlyKopZip.generate({ type: "arraybuffer" });

    const withWordKop = ensureSuketKopAndFooterInDocx(oldTemplate, {
      letterhead: sampleLetterhead,
      templateDocxBytes: kopBuf,
    });
    const wordKopPreview = await buildDocxPreviewHtml(
      withWordKop.buffer.slice(
        withWordKop.byteOffset,
        withWordKop.byteOffset + withWordKop.byteLength,
      ) as ArrayBuffer,
    );
    expect(wordKopPreview).toContain("KOP DARI BODY DOCX MANAJEMEN SURAT");
    expect(wordKopPreview).not.toContain("KOP LAMA TEMPLATE");
    expect(wordKopPreview).toContain("FOOTER MANAJEMEN SURAT");

    // 2. Kop manual dengan logo PNG dari Manajemen Surat menggantikan header lama template
    const png1x1 = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      ),
      (c) => c.charCodeAt(0),
    );
    const withManualLogo = ensureSuketKopAndFooterInDocx(oldTemplate, {
      letterhead: sampleLetterhead,
      logoImage: { bytes: png1x1, ext: "png" },
    });
    const manualZip = new PizZip(withManualLogo);
    expect(manualZip.file("word/media/portal_kop_logo.png")).toBeTruthy();

    const manualPreview = await buildDocxPreviewHtml(
      withManualLogo.buffer.slice(
        withManualLogo.byteOffset,
        withManualLogo.byteOffset + withManualLogo.byteLength,
      ) as ArrayBuffer,
    );
    expect(manualPreview).toContain("UNIVERSITAS MUHAMMADIYAH KENDARI");
    expect(manualPreview).toContain("data:image/png;base64,");
    expect(manualPreview).not.toContain("KOP LAMA TEMPLATE");

    const pdfBytes = await convertDocxBytesToPdf(withManualLogo);
    expect(new TextDecoder().decode(pdfBytes.slice(0, 8)).startsWith("%PDF-")).toBe(true);
  });

  it("memilih kop Word Portrait atau Landscape secara otomatis sesuai orientasi halaman DOCX saat kedua mode aktif bersamaan", () => {
    const portraitKopDocx = buildBareDocx({
      withHeader: true,
      headerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>KOP PORTRAIT KHUSUS</w:t></w:r></w:p></w:hdr>',
      withFooter: true,
      footerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FOOTER PORTRAIT KHUSUS</w:t></w:r></w:p></w:ftr>',
    });
    const landscapeKopDocx = buildBareDocx({
      orientation: "landscape",
      withHeader: true,
      headerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>KOP LANDSCAPE KHUSUS</w:t></w:r></w:p></w:hdr>',
      withFooter: true,
      footerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>FOOTER LANDSCAPE KHUSUS</w:t></w:r></w:p></w:ftr>',
    });

    const dualLetterhead: Letterhead = {
      ...sampleLetterhead,
      portrait_enabled: true,
      landscape_enabled: true,
      template_html: "<p>KOP PORTRAIT KHUSUS</p>",
      footer_html: "<p>FOOTER PORTRAIT KHUSUS</p>",
      template_path: "portrait.docx",
      landscape_template_html: "<p>KOP LANDSCAPE KHUSUS</p>",
      landscape_footer_html: "<p>FOOTER LANDSCAPE KHUSUS</p>",
      landscape_template_path: "landscape.docx",
    };

    const portraitTarget = buildBareDocx({ orientation: "portrait" });
    const landscapeTarget = buildBareDocx({ orientation: "landscape" });

    const outPortrait = new PizZip(
      ensureSuketKopAndFooterInDocx(portraitTarget, {
        letterhead: dualLetterhead,
        templateDocxBytes: portraitKopDocx.buffer.slice(
          portraitKopDocx.byteOffset,
          portraitKopDocx.byteOffset + portraitKopDocx.byteLength,
        ) as ArrayBuffer,
        landscapeTemplateDocxBytes: landscapeKopDocx.buffer.slice(
          landscapeKopDocx.byteOffset,
          landscapeKopDocx.byteOffset + landscapeKopDocx.byteLength,
        ) as ArrayBuffer,
      }),
    );
    const outLandscape = new PizZip(
      ensureSuketKopAndFooterInDocx(landscapeTarget, {
        letterhead: dualLetterhead,
        templateDocxBytes: portraitKopDocx.buffer.slice(
          portraitKopDocx.byteOffset,
          portraitKopDocx.byteOffset + portraitKopDocx.byteLength,
        ) as ArrayBuffer,
        landscapeTemplateDocxBytes: landscapeKopDocx.buffer.slice(
          landscapeKopDocx.byteOffset,
          landscapeKopDocx.byteOffset + landscapeKopDocx.byteLength,
        ) as ArrayBuffer,
      }),
    );

    expect(outPortrait.file("word/header1.xml")?.asText()).toContain("KOP PORTRAIT KHUSUS");
    expect(outPortrait.file("word/footer1.xml")?.asText()).toContain("FOOTER PORTRAIT KHUSUS");
    expect(outLandscape.file("word/header1.xml")?.asText()).toContain("KOP LANDSCAPE KHUSUS");
    expect(outLandscape.file("word/footer1.xml")?.asText()).toContain("FOOTER LANDSCAPE KHUSUS");
  });

  it("tidak menyisipkan teks Fakultas Hukum bawaan saat Kop Surat kustom aktif dan mendukung PDF fallback Landscape F4", async () => {
    const customKop: Letterhead = {
      ...emptyLetterhead,
      line1: "UNIVERSITAS KHUSUS",
      line2: "FAKULTAS TEKNOLOGI INFORMASI",
      line3: "",
      address: "Jl. Teknologi No. 99",
      contact: "fti@contoh.ac.id",
      footer_html: "",
    };

    const customZip = new PizZip(
      ensureSuketKopAndFooterInDocx(buildBareDocx(), {
        letterhead: customKop,
      }),
    );
    const headerText = customZip.file("word/header1.xml")?.asText() ?? "";
    const footerText = customZip.file("word/footer1.xml")?.asText() ?? "";
    expect(headerText).toContain("UNIVERSITAS KHUSUS");
    expect(headerText).toContain("FAKULTAS TEKNOLOGI INFORMASI");
    expect(headerText).not.toContain("MUHAMMADIYAH KENDARI");
    expect(footerText).toContain("Jl. Teknologi No. 99");
    expect(footerText).not.toContain("Fakultas Hukum Universitas Muhammadiyah Kendari");

    const { PDFDocument } = await import("pdf-lib");
    const { buildFallbackSuketPdfBytes } = await import("./docx-to-pdf.server");
    const pdfBytes = await buildFallbackSuketPdfBytes({
      letterNumber: "001/TEST/2026",
      createdAt: "2026-12-07T00:00:00Z",
      answers: {
        nama_mahasiswa: "Andi Pratama",
        nim: "22101001",
        program_studi: "Ilmu Hukum",
        semester: "VII",
        tahun_akademik: "2026/2027",
        keperluan: "Beasiswa",
        nama_pejabat: "Dekan",
        jabatan_pejabat: "Dekan",
      },
      letterhead: {
        line1: customKop.line1,
        line2: customKop.line2,
        line3: customKop.line3,
        footerText: `${customKop.address} | ${customKop.contact}`,
      },
      orientation: "landscape",
      paperSize: "F4",
    });
    const doc = await PDFDocument.load(pdfBytes);
    const page = doc.getPage(0);
    expect(page.getWidth()).toBeGreaterThan(page.getHeight());
    expect(Math.round(page.getWidth())).toBe(Math.round((330 / 25.4) * 72));
    expect(Math.round(page.getHeight())).toBe(Math.round((215 / 25.4) * 72));
  });

  it("tidak menghasilkan halaman kosong tambahan pada PDF saat DOCX memiliki paragraf spasi kosong berlebih di akhir dokumen", async () => {
    const zip = new PizZip(buildBareDocx());
    const spacers = Array.from({ length: 42 }, () => "<w:p><w:r><w:t></w:t></w:r></w:p>").join("");
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>SURAT KETERANGAN AKTIF KULIAH</w:t></w:r></w:p>${spacers}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`,
    );
    const enhanced = ensureSuketKopAndFooterInDocx(zip.generate({ type: "uint8array" }), {
      letterhead: sampleLetterhead,
    });

    const { PDFDocument } = await import("pdf-lib");
    const { convertDocxToPdf } = await import("./docx-to-pdf.server");

    const pdfBytesPrimary = await convertDocxBytesToPdf(enhanced);
    const docPrimary = await PDFDocument.load(pdfBytesPrimary);
    expect(docPrimary.getPageCount()).toBe(1);

    const pdfBytesSecondary = await convertDocxToPdf(enhanced);
    const docSecondary = await PDFDocument.load(pdfBytesSecondary);
    expect(docSecondary.getPageCount()).toBe(1);
  });

  it("mempertahankan seluruh baris template_html kop surat dan tidak menghapus header asli bila hanya address/contact yang diisi", () => {
    const multiLineHtmlKop: Letterhead = {
      ...emptyLetterhead,
      template_html:
        "<p>BARIS KOP 1</p><p>BARIS KOP 2</p><p>BARIS KOP 3</p><p>BARIS KOP 4 EKSTRA</p>",
    };
    const outMulti = new PizZip(
      ensureSuketKopAndFooterInDocx(buildBareDocx(), { letterhead: multiLineHtmlKop }),
    );
    expect(outMulti.file("word/header1.xml")?.asText()).toContain("BARIS KOP 4 EKSTRA");

    const footerOnlyKop: Letterhead = {
      ...emptyLetterhead,
      address: "Jl. Footer Saja No. 5",
      contact: "0401-123456",
    };
    const templateWithHeader = buildBareDocx({
      withHeader: true,
      headerXml:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>KOP BAWAAN TEMPLATE TETAP ADA</w:t></w:r></w:p></w:hdr>',
    });
    const outFooterOnly = new PizZip(
      ensureSuketKopAndFooterInDocx(templateWithHeader, { letterhead: footerOnlyKop }),
    );
    expect(outFooterOnly.file("word/header1.xml")?.asText()).toContain(
      "KOP BAWAAN TEMPLATE TETAP ADA",
    );
    expect(outFooterOnly.file("word/footer1.xml")?.asText()).toContain("Jl. Footer Saja No. 5");
  });
});
