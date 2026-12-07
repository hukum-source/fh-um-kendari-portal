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
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:r><w:t>SURAT KETERANGAN AKTIF KULIAH</w:t></w:r></w:p><w:sectPr>${sectRefs}<w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`,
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
      letterhead: { ...emptyLetterhead, footer_html: "" },
      origin: "https://fh.umkendari.ac.id",
      createdAt: "2026-12-06T00:00:00Z",
    });

    expect(html).toContain('class="kop"');
    expect(html).toContain('class="document-footer"');
    expect(html).toContain("verif999");
  });
});
