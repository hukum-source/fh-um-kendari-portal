import { describe, expect, it } from "vitest";
import {
  buildSelfProfileUpdate,
  bulkVerifyStudentNimSchema,
  canManageStudentIdentity,
  canUserEditOwnDisplayName,
  studentIdentitySchema,
} from "./student-profile-rules";

describe("aturan pembaruan profil mahasiswa dan identitas resmi", () => {
  it("mengizinkan mahasiswa mengubah data diri kecuali nama lengkap dan NIM", () => {
    expect(canUserEditOwnDisplayName(["student"])).toBe(false);
    expect(canUserEditOwnDisplayName(["lecturer"])).toBe(true);
    expect(canUserEditOwnDisplayName(["admin"])).toBe(true);

    const payload = buildSelfProfileUpdate(
      ["student"],
      {
        display_name: "Budi Santoso",
        username: "Budi.Hukum",
        bio: "Mahasiswa Hukum Pidana",
        study_program_id: "11111111-1111-4111-8111-111111111111",
        photo_url: null,
      },
      "Budi Santoso",
    );
    expect(payload).toEqual({
      username: "budi.hukum",
      bio: "Mahasiswa Hukum Pidana",
      study_program_id: "11111111-1111-4111-8111-111111111111",
      photo_url: null,
    });
    expect("display_name" in payload).toBe(false);
  });

  it("menolak upaya mahasiswa mengubah nama lengkap sendiri", () => {
    expect(() =>
      buildSelfProfileUpdate(
        ["student"],
        {
          display_name: "Nama Baru",
          username: "budi",
          bio: "",
          study_program_id: null,
          photo_url: null,
        },
        "Nama Resmi",
      ),
    ).toThrow(/Admin atau Super Admin/i);
  });

  it("memungkinkan admin dan super admin mengubah nama lengkap serta NIM mahasiswa", () => {
    expect(canManageStudentIdentity("admin")).toBe(true);
    expect(canManageStudentIdentity("super_admin")).toBe(true);
    expect(canManageStudentIdentity("student")).toBe(false);
    expect(canManageStudentIdentity("lecturer")).toBe(false);

    const parsed = studentIdentitySchema.parse({
      userId: "11111111-1111-4111-8111-111111111111",
      displayName: "  Andi Pratama  ",
      nim: " 22210099 ",
      nimVerified: true,
    });
    expect(parsed.displayName).toBe("Andi Pratama");
    expect(parsed.nim).toBe("22210099");
    expect(parsed.nimVerified).toBe(true);
  });

  it("memvalidasi dan menghapus duplikasi userId pada verifikasi NIM massal", () => {
    const id1 = "11111111-1111-4111-8111-111111111111";
    const id2 = "22222222-2222-4222-8222-222222222222";
    const parsed = bulkVerifyStudentNimSchema.parse({
      userIds: [id1, id2, id1],
      nimVerified: true,
    });
    expect(parsed).toEqual({
      userIds: [id1, id2],
      nimVerified: true,
    });

    expect(bulkVerifyStudentNimSchema.safeParse({ userIds: [] }).success).toBe(false);
  });
});
