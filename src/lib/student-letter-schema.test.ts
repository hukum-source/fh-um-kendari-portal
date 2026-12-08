import { expect, it } from "vitest";
import PizZip from "pizzip";
import {
  activeLetterSettingsSchema,
  buildStudentLetterData,
  emptyActiveLetterSettings,
  validateStudentLetterAnswers,
} from "./student-letter-schema";
import { renderStudentLetter } from "./student-letter-document.server";

it("requires a signer when a result template is selected", () => {
  expect(
    activeLetterSettingsSchema.safeParse({
      ...emptyActiveLetterSettings,
      template_id: "858a275c-3858-474b-8109-75e2d511fc99",
    }).success,
  ).toBe(false);
});
it("fills the certificate with student form answers and trusted identity", () => {
  const fields = [
    { key: "semester", label: "Semester" },
    { key: "nim", label: "NIM" },
  ];
  const answers = validateStudentLetterAnswers(fields, {
    semester: "5",
    nim: "palsu",
    nomor_surat: "palsu",
  });
  const values = buildStudentLetterData(
    answers,
    { name: "Mahasiswa Uji", nim: "20261234", program: "Ilmu Hukum" },
    { ...emptyActiveLetterSettings, signer_name: "Penandatangan Uji" },
    "SK/2026/1",
    new Date("2026-12-05T18:00:00Z"),
  );
  expect(values["semester"]).toBe("5");
  expect(values["nim"]).toBe("20261234");
  expect(values["nomor_surat"]).toBe("SK/2026/1");
  expect(values["tanggal"]).toBe("6 Desember 2026");
});
it("rejects missing required template answers", () => {
  expect(() => validateStudentLetterAnswers([{ key: "semester", label: "Semester" }], {})).toThrow(
    "Semester wajib diisi.",
  );
});
it("produces a filled downloadable Word document without leaving placeholders", () => {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{{nama_mahasiswa}} / {{nim}} / Semester {{semester}}</w:t></w:r></w:p><w:sectPr><w:pgMar w:left="100"/></w:sectPr></w:body></w:document>',
  );
  const bytes = renderStudentLetter(zip.generate({ type: "arraybuffer" }), {
    nama_mahasiswa: "Mahasiswa Uji",
    nim: "20261234",
    semester: "5",
  });
  const result = new PizZip(bytes).file("word/document.xml")?.asText() ?? "";
  expect(result).toContain("Mahasiswa Uji / 20261234 / Semester 5");
  expect(result).not.toContain("{{");
  expect(result).toContain('w:left="2268"');
  expect(result).toContain('w:right="1701"');
});

it("mempertahankan margin asli template dan menyisipkan kop portal bila belum ada header", () => {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{{nama}} - {{fakultas}} - {{nama_pejabat}}</w:t></w:r></w:p><w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>',
  );
  const values = buildStudentLetterData(
    { keperluan: "Beasiswa" },
    {
      name: "Budi Santoso",
      nim: "22101009",
      program: "Ilmu Hukum",
      degree: "S1",
      faculty: "Fakultas Hukum UMK",
    },
    {
      ...emptyActiveLetterSettings,
      signer_name: "Dr. Dekan",
      signer_title: "Dekan FH",
      signer_nip: "198001012005011001",
    },
    "001/KET/2026",
    new Date("2026-12-05T18:00:00Z"),
  );
  const bytes = renderStudentLetter(zip.generate({ type: "arraybuffer" }), values, {
    preserveMargins: true,
    portalLetterhead: { line1: "UNIVERSITAS MUHAMMADIYAH", line2: "FAKULTAS HUKUM" },
  });
  const outZip = new PizZip(bytes);
  const docXml = outZip.file("word/document.xml")?.asText() ?? "";
  expect(docXml).toContain("Budi Santoso - Fakultas Hukum UMK - Dr. Dekan");
  expect(docXml).toContain('w:left="1440"');
  expect(Object.keys(outZip.files).some((name) => name.includes("header_kop_"))).toBe(true);
});
