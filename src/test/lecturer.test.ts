import { describe, expect, it } from "vitest";
import {
  canSetReviewStatus,
  entryDetails,
  hasDoctorTitle,
  isLecturerCategory,
  lecturerAlphabeticalKey,
  lecturerCategories,
  sortLecturersAlphabetically,
  sortLecturersDirectory,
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

  it("mengurutkan dosen sesuai abjad Indonesia tanpa terganggu huruf kapital atau gelar depan", () => {
    expect(lecturerAlphabeticalKey("Prof. Dr. H. Ahmad Fauzi, S.H., M.H.")).toBe(
      "Ahmad Fauzi, S.H., M.H.",
    );
    expect(lecturerAlphabeticalKey("Drajat Wijaya, S.H.")).toBe("Drajat Wijaya, S.H.");
    expect(lecturerAlphabeticalKey("Irwan Syah, M.H.")).toBe("Irwan Syah, M.H.");

    const sorted = sortLecturersAlphabetically([
      { full_name: "zulkifli, S.H., M.H." },
      { full_name: "Prof. Dr. Citra Dewi, S.H., M.H." },
      { full_name: "Drajat Wijaya, S.H." },
      { full_name: "Dr. Budi Santoso, S.H., M.H." },
      { full_name: "H. Ahmad Fauzi, S.H., M.H." },
      { full_name: "andi pratama, S.H." },
    ]);

    expect(sorted.map((item) => item.full_name)).toEqual([
      "H. Ahmad Fauzi, S.H., M.H.",
      "andi pratama, S.H.",
      "Dr. Budi Santoso, S.H., M.H.",
      "Prof. Dr. Citra Dewi, S.H., M.H.",
      "Drajat Wijaya, S.H.",
      "zulkifli, S.H., M.H.",
    ]);
  });

  it("mengurutkan direktori dosen berdasarkan gelar Dr. terlebih dahulu lalu sesuai abjad", () => {
    expect(hasDoctorTitle("Dr. Budi Santoso, S.H., M.H.")).toBe(true);
    expect(hasDoctorTitle("Prof. Dr. Citra Dewi, S.H., M.H.")).toBe(true);
    expect(hasDoctorTitle("Drs. Eko Prasetyo, M.H.")).toBe(false);
    expect(hasDoctorTitle("Drajat Wijaya, S.H.")).toBe(false);

    const sorted = sortLecturersDirectory([
      { full_name: "zulkifli, S.H., M.H." },
      { full_name: "Prof. Dr. Citra Dewi, S.H., M.H." },
      { full_name: "Drajat Wijaya, S.H." },
      { full_name: "Drs. Eko Prasetyo, M.H." },
      { full_name: "Dr. Budi Santoso, S.H., M.H." },
      { full_name: "H. Ahmad Fauzi, S.H., M.H." },
      { full_name: "andi pratama, S.H." },
    ]);

    expect(sorted.map((item) => item.full_name)).toEqual([
      "Dr. Budi Santoso, S.H., M.H.",
      "Prof. Dr. Citra Dewi, S.H., M.H.",
      "H. Ahmad Fauzi, S.H., M.H.",
      "andi pratama, S.H.",
      "Drajat Wijaya, S.H.",
      "Drs. Eko Prasetyo, M.H.",
      "zulkifli, S.H., M.H.",
    ]);
  });
});
