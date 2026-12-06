import { describe, expect, it } from "vitest";
import { DEFAULT_STUDY_PROGRAMS, mergeDefaultStudyPrograms } from "./study-programs";

describe("opsi program studi mahasiswa", () => {
  it("menyertakan Ilmu Hukum, Magister Hukum, dan Magister Kenotariatan saat database masih kosong", () => {
    const list = mergeDefaultStudyPrograms([]);
    expect(list.map((item) => `${item.name} (${item.degree})`)).toEqual([
      "Ilmu Hukum (S1)",
      "Magister Hukum (S2)",
      "Magister Kenotariatan (S2)",
    ]);
  });

  it("mempertahankan ID database yang sudah ada dan melengkapi prodi yang belum ada", () => {
    const dbIhId = "11111111-1111-4111-8111-111111111111";
    const list = mergeDefaultStudyPrograms([{ id: dbIhId, name: "Ilmu Hukum", degree: "S1" }]);
    expect(list[0]).toEqual({ id: dbIhId, name: "Ilmu Hukum", degree: "S1" });
    expect(list[1]).toEqual({
      id: DEFAULT_STUDY_PROGRAMS[1].id,
      name: "Magister Hukum",
      degree: "S2",
    });
    expect(list[2]).toEqual({
      id: DEFAULT_STUDY_PROGRAMS[2].id,
      name: "Magister Kenotariatan",
      degree: "S2",
    });
  });
});
