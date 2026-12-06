import PizZip from "pizzip";
import { expect, it } from "vitest";
import { extractFieldsFromXml, extractTemplateOverview } from "./letter-template";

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
