import { describe, expect, it } from "vitest";
import { dashboardMenu } from "./dashboard-menu";
import {
  canAccessEbimbinganModule,
  canFinalizeCompletionCertificate,
  canRequestCompletionCertificate,
  isAssignmentActiveAt,
  isPermissionCurrentlyValid,
  isSchemaMissingError,
  resolveStageAccess,
  sanitizeVerificationView,
  validateGuidanceUpload,
  validateSupervisorPair,
  type GuidanceStageRecord,
} from "./ebimbingan-rules";

describe("aturan akses & peran E-Bimbingan", () => {
  it("mengizinkan mahasiswa, dosen, super_admin, dan dekan, serta menolak admin/tendik tanpa izin khusus", () => {
    expect(
      canAccessEbimbinganModule({
        roles: ["student"],
        isDean: false,
        hasSupervisorAssignment: false,
      }),
    ).toBe(true);
    expect(
      canAccessEbimbinganModule({
        roles: ["lecturer"],
        isDean: false,
        hasSupervisorAssignment: false,
      }),
    ).toBe(true);
    expect(
      canAccessEbimbinganModule({
        roles: ["super_admin"],
        isDean: false,
        hasSupervisorAssignment: false,
      }),
    ).toBe(true);
    expect(
      canAccessEbimbinganModule({
        roles: ["admin"],
        isDean: false,
        hasSupervisorAssignment: false,
      }),
    ).toBe(false);
    expect(
      canAccessEbimbinganModule({
        roles: ["tendik"],
        isDean: true,
        hasSupervisorAssignment: false,
      }),
    ).toBe(true);
  });

  it("memvalidasi masa berlaku izin Dekan (aktif, belum berlaku, kedaluwarsa)", () => {
    const now = new Date("2026-06-01T10:00:00Z");
    expect(
      isPermissionCurrentlyValid(
        {
          is_active: true,
          valid_from: "2026-05-01T00:00:00Z",
          valid_until: "2026-12-31T23:59:59Z",
        },
        now,
      ),
    ).toBe(true);
    expect(
      isPermissionCurrentlyValid(
        { is_active: false, valid_from: "2026-05-01T00:00:00Z", valid_until: null },
        now,
      ),
    ).toBe(false);
    expect(
      isPermissionCurrentlyValid(
        { is_active: true, valid_from: "2026-07-01T00:00:00Z", valid_until: null },
        now,
      ),
    ).toBe(false);
    expect(
      isPermissionCurrentlyValid(
        {
          is_active: true,
          valid_from: "2026-05-01T00:00:00Z",
          valid_until: "2026-05-31T00:00:00Z",
        },
        now,
      ),
    ).toBe(false);
  });

  it("menambahkan menu ebimbingan di dashboardMenu hanya saat flag aktif tanpa merusak menu lama", () => {
    const withoutFlag = dashboardMenu("student", { accounts: false, lecturer: false });
    expect(withoutFlag.flatMap((g) => g.sections.map((s) => s.key))).not.toContain("ebimbingan");

    const withFlag = dashboardMenu("student", {
      accounts: false,
      lecturer: false,
      ebimbingan: true,
    });
    expect(withFlag.flatMap((g) => g.sections.map((s) => s.key))).toContain("ebimbingan");
  });
});

describe("penetapan pembimbing & pergantian berdasarkan tanggal efektif", () => {
  it("menolak pasangan pembimbing yang sama atau mahasiswa membimbing dirinya sendiri", () => {
    expect(
      validateSupervisorPair({
        studentId: "stu-1",
        pembimbing1Id: "stu-1",
        pembimbing2Id: "lec-2",
      }),
    ).toBeTruthy();
    expect(
      validateSupervisorPair({
        studentId: "stu-1",
        pembimbing1Id: "lec-1",
        pembimbing2Id: "lec-1",
      }),
    ).toBeTruthy();
    expect(
      validateSupervisorPair({
        studentId: "stu-1",
        pembimbing1Id: "lec-1",
        pembimbing2Id: "lec-2",
      }),
    ).toBeNull();
  });

  it("tidak memberi akses dini untuk penugasan yang tanggal efektifnya masih di masa depan", () => {
    const now = new Date("2026-06-01T08:00:00Z");
    expect(
      isAssignmentActiveAt(
        {
          is_active: true,
          effective_from: "2026-06-10T00:00:00Z",
          effective_to: null,
        },
        now,
      ),
    ).toBe(false);
    expect(
      isAssignmentActiveAt(
        {
          is_active: true,
          effective_from: "2026-05-20T00:00:00Z",
          effective_to: null,
        },
        now,
      ),
    ).toBe(true);
  });
});

describe("penahapan berurutan (Tahap 1 -> Tahap 2) & unggahan dokumen", () => {
  it("mengunci Tahap 1 sebelum penetapan dan mengunci Tahap 2 sebelum Tahap 1 tervalidasi", () => {
    const awaiting: GuidanceStageRecord[] = [
      { stage_number: 1, cycle: 1, status: "locked", validated_at: null },
      { stage_number: 2, cycle: 1, status: "locked", validated_at: null },
    ];
    expect(resolveStageAccess(awaiting, 1).allowed).toBe(false);
    expect(resolveStageAccess(awaiting, 2).allowed).toBe(false);

    const inStage1: GuidanceStageRecord[] = [
      { stage_number: 1, cycle: 1, status: "in_progress", validated_at: null },
      { stage_number: 2, cycle: 1, status: "locked", validated_at: null },
    ];
    expect(resolveStageAccess(inStage1, 1).allowed).toBe(true);
    expect(resolveStageAccess(inStage1, 2).allowed).toBe(false);

    const unlockedStage2: GuidanceStageRecord[] = [
      {
        stage_number: 1,
        cycle: 1,
        status: "validated",
        validated_at: "2026-06-01T10:00:00Z",
      },
      { stage_number: 2, cycle: 1, status: "in_progress", validated_at: null },
    ];
    expect(resolveStageAccess(unlockedStage2, 2)).toEqual({ allowed: true, currentCycle: 1 });
  });

  it("mendukung siklus ulang tahap secara eksplisit saat pergantian pembimbing", () => {
    const repeatedStage1: GuidanceStageRecord[] = [
      { stage_number: 1, cycle: 1, status: "validated", validated_at: "2026-05-01T00:00:00Z" },
      { stage_number: 1, cycle: 2, status: "in_progress", validated_at: null },
      { stage_number: 2, cycle: 2, status: "locked", validated_at: null },
    ];
    expect(resolveStageAccess(repeatedStage1, 1)).toEqual({ allowed: true, currentCycle: 2 });
    expect(resolveStageAccess(repeatedStage1, 2).allowed).toBe(false);
  });

  it("memvalidasi tipe berkas dan batas ukuran unggahan", () => {
    expect(
      validateGuidanceUpload({
        fileName: "skripsi.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024 * 1024,
        maxMb: 20,
      }),
    ).toBeNull();
    expect(
      validateGuidanceUpload({
        fileName: "malware.exe",
        mimeType: "application/x-msdownload",
        sizeBytes: 500,
      }),
    ).toBeTruthy();
    expect(
      validateGuidanceUpload({
        fileName: "scan.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: 1024,
        pdfOnly: true,
      }),
    ).toBeTruthy();
  });
});

describe("pengesahan Surat Keterangan Bimbingan (3 tanda tangan + scan) & verifikasi QR", () => {
  it("mensyaratkan Tahap 1 dan Tahap 2 selesai sebelum mengajukan surat keterangan", () => {
    expect(
      canRequestCompletionCertificate([
        { stage_number: 1, cycle: 1, status: "validated", validated_at: "2026-06-01T00:00:00Z" },
        { stage_number: 2, cycle: 1, status: "in_progress", validated_at: null },
      ]).eligible,
    ).toBe(false);

    expect(
      canRequestCompletionCertificate([
        { stage_number: 1, cycle: 1, status: "validated", validated_at: "2026-06-01T00:00:00Z" },
        { stage_number: 2, cycle: 1, status: "validated", validated_at: "2026-06-15T00:00:00Z" },
      ]).eligible,
    ).toBe(true);
  });

  it("menolak finalisasi jika salah satu konfirmasi P1/P2/Dekan atau PDF pindai belum ada", () => {
    const incomplete = canFinalizeCompletionCertificate({
      signatures: [
        { party_role: "pembimbing_1", signer_user_id: "u1", confirmed: true },
        { party_role: "pembimbing_2", signer_user_id: "u2", confirmed: false },
        { party_role: "dekan", signer_user_id: "u3", confirmed: true },
      ],
      signedFilePath: null,
    });
    expect(incomplete.canFinalize).toBe(false);
    expect(incomplete.missing.length).toBe(2);

    const ready = canFinalizeCompletionCertificate({
      signatures: [
        { party_role: "pembimbing_1", signer_user_id: "u1", confirmed: true },
        { party_role: "pembimbing_2", signer_user_id: "u2", confirmed: true },
        { party_role: "dekan", signer_user_id: "u3", confirmed: true },
      ],
      signedFilePath: "proj-1/certificates/signed.pdf",
    });
    expect(ready.canFinalize).toBe(true);
    expect(ready.missing).toEqual([]);
  });

  it("menyembunyikan NIM pada verifikasi QR publik sesuai kebijakan privasi dan mendeteksi missing schema", () => {
    expect(sanitizeVerificationView({ hideNim: true, studentNim: "22101001" })).toBeNull();
    expect(sanitizeVerificationView({ hideNim: false, studentNim: "22101001" })).toBe("22101001");
    expect(isSchemaMissingError({ code: "42P01" })).toBe(true);
    expect(isSchemaMissingError({ code: "PGRST205" })).toBe(true);
  });
});
