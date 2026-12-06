import { describe, expect, it } from "vitest";
import { submissionColumns } from "./service-submission-columns";

describe("kolom tabel mengikuti formulir", () => {
  it("mempertahankan urutan dan identitas isian formulir", () => {
    const fields = [
      { id: "nim", label: "NIM", type: "short_text" },
      { id: "semester", label: "Semester", type: "number" },
    ];
    expect(submissionColumns(fields, []).map((field) => field.id)).toEqual(["nim", "semester"]);
  });
  it("mempertahankan jawaban isian lama tanpa menduplikasi isian yang diganti namanya", () => {
    const current = [{ id: "nim", label: "Nomor Induk Mahasiswa", type: "short_text" }];
    const old = [
      { id: "nim", label: "NIM", type: "short_text" },
      { id: "keperluan", label: "Keperluan", type: "paragraph" },
    ];
    expect(submissionColumns(current, [old])).toEqual([...current, old[1]]);
  });
});
