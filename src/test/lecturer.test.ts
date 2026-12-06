import { describe, expect, it } from "vitest";
import {
  canSetReviewStatus,
  entryDetails,
  isLecturerCategory,
  lecturerCategories,
} from "@/lib/lecturer";

describe("direktori akademik dosen", () => {
  it("menyediakan tepat delapan tab akademik sesuai permintaan", () => {
    expect(lecturerCategories.map((category) => category.key)).toEqual([
      "research",
      "community_service",
      "books",
      "journals",
      "awards",
      "certifications",
      "intellectual_property",
      "external_education",
    ]);
  });

  it("menolak kategori akademik di luar delapan tab", () => {
    expect(isLecturerCategory("lainnya")).toBe(false);
  });

  it("mengizinkan dosen menerbitkan profil dan entri akademiknya secara langsung tanpa peninjauan", () => {
    expect(canSetReviewStatus("published", false)).toBe(true);
    expect(canSetReviewStatus("submitted", false)).toBe(true);
    expect(canSetReviewStatus("needs_revision", false)).toBe(false);
  });

  it("mengizinkan peninjau menerbitkan atau meminta revisi", () => {
    expect(canSetReviewStatus("published", true)).toBe(true);
    expect(canSetReviewStatus("needs_revision", true)).toBe(true);
  });

  it("hanya membaca rincian teks yang aman ditampilkan", () => {
    expect(entryDetails({ role: "Ketua", year: 2026 })).toEqual({ role: "Ketua" });
  });
});
