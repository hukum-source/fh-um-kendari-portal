import { describe, it, expect } from "vitest";
import {
  documentLimit,
  validateDocument,
  validateChoice,
  readChoices,
  readDocument,
} from "./custom-service-answers";
describe("dokumen Form Layanan", () => {
  it("menerima tepat 20 MB", () => {
    expect(documentLimit).toBe(20 * 1024 * 1024);
    expect(() => validateDocument({ name: "surat.pdf", size: 20 * 1024 * 1024 })).not.toThrow();
  });
  it("menolak dokumen lebih dari 20 MB", () => {
    expect(() => validateDocument({ name: "surat.pdf", size: 20 * 1024 * 1024 + 1 })).toThrow(
      "maksimal 20 MB",
    );
  });
  it("menolak file bukan dokumen", () => {
    expect(() => validateDocument({ name: "script.exe", size: 100 })).toThrow("tidak didukung");
  });
  it("menyimpan metadata dokumen bukan URL", () => {
    expect(
      readDocument(JSON.stringify({ path: "owner/file.pdf", name: "surat.pdf", size: 200 })),
    ).toEqual({ path: "owner/file.pdf", name: "surat.pdf", size: 200 });
    expect(readDocument("https://example.com/file.pdf")).toBeNull();
  });
});
describe("pilihan per item", () => {
  for (const type of ["multiple_choice", "dropdown"])
    it(`${type} hanya menerima item sendiri`, () => {
      expect(validateChoice(type, ["A", "B"], "A", true)).toBe("A");
      expect(() => validateChoice(type, ["A", "B"], "C", true)).toThrow("tidak valid");
    });
  it("centang mempertahankan item yang mengandung koma", () => {
    const value = validateChoice(
      "checkboxes",
      ["Hukum, Perdata", "Pidana"],
      ["Hukum, Perdata", "Pidana"],
      true,
    );
    expect(readChoices(value)).toEqual(["Hukum, Perdata", "Pidana"]);
  });
  it("centang wajib memilih minimal satu item", () => {
    expect(() => validateChoice("checkboxes", ["A"], [], true)).toThrow("minimal satu");
  });
  it("centang menolak item formulir lain", () => {
    expect(() => validateChoice("checkboxes", ["A"], ["B"], false)).toThrow("tidak valid");
  });
});
