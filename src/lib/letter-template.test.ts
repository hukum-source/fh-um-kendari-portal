import { expect, it } from "vitest";
import { extractFieldsFromXml } from "./letter-template";

it("lists template placeholders as form fields, skipping auto-filled ones", () => {
  const xml =
    "<w:t>Kepada {{nama_</w:t><w:t>mahasiswa}} NIM {{ nim }}</w:t><w:t>{{nomor_surat}} {{nim}}</w:t>";
  expect(extractFieldsFromXml(xml)).toEqual([
    { key: "nama_mahasiswa", label: "Nama mahasiswa" },
    { key: "nim", label: "Nim" },
  ]);
});
