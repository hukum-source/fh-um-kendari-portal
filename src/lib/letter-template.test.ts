import PizZip from "pizzip";
import { expect, it } from "vitest";
import {
  extractFieldsFromXml,
  extractTemplateOverview,
  inspectSuketTemplate,
  normalizeSplitPlaceholdersInXml,
} from "./letter-template";

it("lists template placeholders as form fields, skipping auto-filled ones", () => {
  const xml =
    "<w:t>Kepada {{nama_</w:t><w:t>mahasiswa}} NIM {{ nim }}</w:t><w:t>{{nomor_surat}} {{nim}}</w:t>";
  expect(extractFieldsFromXml(xml)).toEqual([
    { key: "nama_mahasiswa", label: "Nama mahasiswa" },
    { key: "nim", label: "Nim" },
  ]);
});

it("detects both custom placeholders and verification autoFields from .docx archive", () => {
  const zip = new PizZip();
  zip.file(
    "word/document.xml",
    "<w:document><w:body><w:p><w:r><w:t>{{nomor_surat}} {{perihal}} {{tujuan_surat}} {{url_verifikasi}}</w:t></w:r></w:p></w:body></w:document>",
  );
  const buffer = zip.generate({ type: "arraybuffer" }) as ArrayBuffer;
  const overview = extractTemplateOverview(buffer);
  expect(overview.fields).toEqual([{ key: "tujuan_surat", label: "Tujuan surat" }]);
  expect(overview.detectedAutoKeys).toEqual(["nomor_surat", "perihal", "url_verifikasi"]);
});

it("menyatukan placeholder {{...}} yang terpisah di beberapa <w:r><w:t>", () => {
  const rawParagraph =
    "<w:p><w:r><w:t>Nama: {{na</w:t></w:r><w:r><w:t>ma}} dan NIM {{ n</w:t></w:r><w:r><w:t>im }}</w:t></w:r></w:p>";
  const normalized = normalizeSplitPlaceholdersInXml(rawParagraph);
  expect(normalized).toContain("Nama: {{nama}}");
  expect(normalized).toContain("{{nim}}");
});

it("menginspeksi placeholder template Suket Aktif dan memperingatkan placeholder belum dikenal", () => {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{{nomor_surat}} {{na</w:t></w:r><w:r><w:t>ma}} {{keperluan}} {{kode_unik_baru}}</w:t></w:r></w:p></w:body></w:document>',
  );
  const buffer = zip.generate({ type: "arraybuffer" }) as ArrayBuffer;
  const result = inspectSuketTemplate(buffer, {
    hasSignerName: false,
    hasSignerTitle: true,
    hasNumbering: false,
  });
  expect(result.valid).toBe(true);
  expect(result.splitRunCount).toBeGreaterThanOrEqual(1);
  expect(result.profilePlaceholders).toContain("nama");
  expect(result.unknownPlaceholders).toContain("kode_unik_baru");
  expect(result.warnings.length).toBeGreaterThanOrEqual(3);
});
