import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, EBIMBINGAN_BACKUP_TABLES, FROZEN_EBIMBINGAN_TABLES } from "./backup";
import { dashboardMenu } from "./dashboard-menu";
import type { GuidanceReportRow } from "./ebimbingan-database";
import {
  buildCompletionCertificateHtml,
  buildGuidanceControlCardHtml,
  buildGuidanceWorkbookGroups,
  buildStageReportHtml,
} from "./ebimbingan-reports";
import {
  aggregateUnreadByProjectAndStage,
  canAccessEbimbinganModule,
  canArchiveGuidanceProject,
  canCancelDeanDecision,
  canFinalizeCompletionCertificate,
  canRequestCompletionCertificate,
  computeUnreadMessageCount,
  extractReadByIds,
  formatSequentialGuidanceNumber,
  getDefaultAcademicYear,
  HIGHLIGHT_COLOR_OPTIONS,
  isAssignmentActiveAt,
  isDeanDecisionDue,
  isPermissionCurrentlyValid,
  isSchemaMissingError,
  isTimestampAtOrBeforeCutoff,
  normalizeHighlightColor,
  normalizeTemplatesConfig,
  resolveStageAccess,
  resolveStageReadCutoff,
  sanitizeVerificationView,
  validateAnnotationMutation,
  validateCertificateChecklist,
  validateCertificateTransition,
  validateDocumentStageOwnership,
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

  it("menjaga urutan parent-first pada backup E-Bimbingan serta menandai tabel histori beku", () => {
    const names = EBIMBINGAN_BACKUP_TABLES.map((t) => t.name);
    expect(names.indexOf("guidance_projects")).toBeLessThan(names.indexOf("dean_decisions"));
    expect(names.indexOf("dean_decisions")).toBeLessThan(names.indexOf("supervisor_assignments"));
    expect(names.indexOf("guidance_documents")).toBeLessThan(
      names.indexOf("guidance_document_versions"),
    );
    expect(names.indexOf("guidance_document_versions")).toBeLessThan(
      names.indexOf("document_annotations"),
    );
    expect(names.indexOf("guidance_reports")).toBeLessThan(
      names.indexOf("guidance_report_signatures"),
    );
    expect(FROZEN_EBIMBINGAN_TABLES.has("dean_decisions")).toBe(true);
    expect(FROZEN_EBIMBINGAN_TABLES.has("guidance_reports")).toBe(true);
    expect(BACKUP_TABLES.some((t) => (t.name as string) === "guidance_projects")).toBe(false);
  });

  it("merender riwayat versi dokumen dan anotasi revisi pada HTML laporan tahapan", async () => {
    const report: GuidanceReportRow = {
      id: "rep-1",
      project_id: "proj-1",
      report_type: "stage_1",
      stage_number: 1,
      cycle: 1,
      document_number: "LAP-B1/FH-UMK/202606/PROJ1",
      verification_code: "abcdef1234567890abcdef1234567890",
      snapshot: {
        title: "Perlindungan Hukum Konsumen Digital",
        document_type: "Skripsi",
        student_name: "Andi Pratama",
        student_nim: "22101001",
        study_program: "S1 Ilmu Hukum",
        supervisor_name: "Dr. Budi Santoso",
        supervisor_nidn: "0901018001",
        validation_summary: "Layak dilanjutkan ke Tahap 2.",
        validated_at: "2026-06-01T10:00:00Z",
        sessions: [],
        documents: [{ title: "Bab I-III", category: "naskah", created_at: "2026-05-10T00:00:00Z" }],
        versions: [
          {
            document_title: "Bab I-III",
            version_number: 2,
            file_name: "bab1-3-v2.pdf",
            note: "Perbaikan rumusan masalah",
            created_at: "2026-05-20T00:00:00Z",
          },
        ],
        annotations: [
          {
            document_title: "Bab I-III",
            version_number: 1,
            page_number: 3,
            selected_text: "Rumusan masalah belum fokus",
            comment: "Sempitkan ruang lingkup ke UU PDP",
            status: "resolved",
            author_name: "Dr. Budi Santoso",
            replies: [{ author_name: "Andi Pratama", body: "Sudah diperbaiki pada v2." }],
          },
        ],
      },
      status: "valid",
      draft_file_path: null,
      signed_file_path: null,
      admin_note: "",
      issued_by: "lec-1",
      verified_by: "lec-1",
      issued_at: "2026-06-01T10:00:00Z",
      verified_at: "2026-06-01T10:00:00Z",
      created_at: "2026-06-01T10:00:00Z",
      updated_at: "2026-06-01T10:00:00Z",
    };

    const html = await buildStageReportHtml({
      report,
      letterhead: null,
      origin: "https://fh.umkendari.ac.id",
    });
    expect(html).toContain("Riwayat Versi Dokumen (1 Versi)");
    expect(html).toContain("bab1-3-v2.pdf");
    expect(html).toContain("Catatan Revisi Dosen &amp; Tanggapan (1 Catatan)");
    expect(html).toContain("Sempitkan ruang lingkup ke UU PDP");
    expect(html).toContain("Sudah diperbaiki pada v2.");
    expect(html).not.toContain("Siklus 2");
    expect(FROZEN_EBIMBINGAN_TABLES.has("guidance_document_versions")).toBe(true);

    const repeatCycleHtml = await buildStageReportHtml({
      report: { ...report, cycle: 2 },
      letterhead: null,
      origin: "https://fh.umkendari.ac.id",
    });
    expect(repeatCycleHtml).toContain("— Siklus 2");
  });
});

describe("template, penomoran, pembatalan jadwal Dekan, checklist, anotasi & tanda baca chat", () => {
  it("menormalisasi konfigurasi template dan memformat nomor surat berurutan", () => {
    const tpl = normalizeTemplatesConfig({
      stage_report_title: "  Laporan Bimbingan Khusus ",
      next_stage1_seq: 12,
      number_padding: 4,
      admin_checklist_items: ["Item A", "  ", "Item B"],
    });
    expect(tpl.stage_report_title).toBe("Laporan Bimbingan Khusus");
    expect(tpl.next_stage1_seq).toBe(12);
    expect(tpl.number_padding).toBe(4);
    expect(tpl.admin_checklist_items).toEqual(["Item A", "Item B"]);

    const formatted = formatSequentialGuidanceNumber(
      "SKB/FH-UMK/",
      7,
      new Date("2026-12-06T00:00:00Z"),
      4,
    );
    expect(formatted).toBe("SKB/FH-UMK/202612/0007");
  });

  it("mengatur batas pembatalan keputusan Dekan terjadwal", () => {
    const now = new Date("2026-12-06T00:00:00Z");
    expect(
      canCancelDeanDecision(
        { approval_status: "approved", effective_at: "2026-12-10T00:00:00Z" },
        now,
      ).allowed,
    ).toBe(true);
    expect(
      canCancelDeanDecision(
        { approval_status: "executed", effective_at: "2026-12-10T00:00:00Z" },
        now,
      ).allowed,
    ).toBe(false);
    expect(
      canCancelDeanDecision(
        { approval_status: "cancelled", effective_at: "2026-12-10T00:00:00Z" },
        now,
      ).allowed,
    ).toBe(false);
    expect(
      canCancelDeanDecision(
        { approval_status: "approved", effective_at: "2026-12-05T00:00:00Z" },
        now,
      ).allowed,
    ).toBe(false);
  });

  it("memvalidasi checklist administrasi dan hak mutasi anotasi revisi", () => {
    expect(
      validateCertificateChecklist({
        requireAdminCheck: true,
        requiredItems: ["Cek 1", "Cek 2"],
        checkedItems: ["Cek 1"],
      }),
    ).toEqual({ complete: false, missing: ["Cek 2"] });

    expect(
      validateCertificateChecklist({
        requireAdminCheck: true,
        requiredItems: ["Cek 1", "Cek 2"],
        checkedItems: ["Cek 1", "Cek 2"],
      }),
    ).toEqual({ complete: true, missing: [] });

    expect(
      validateAnnotationMutation({
        stageAllowed: false,
        stageStatus: "locked",
        isOwnerStudent: true,
        isActiveSupervisor: false,
        action: "reply",
      }),
    ).toBeTruthy();
    expect(
      validateAnnotationMutation({
        stageAllowed: true,
        stageStatus: "in_progress",
        isOwnerStudent: false,
        isActiveSupervisor: false,
        action: "reply",
      }),
    ).toBeTruthy();
    expect(
      validateAnnotationMutation({
        stageAllowed: true,
        stageStatus: "validated",
        isOwnerStudent: false,
        isActiveSupervisor: true,
        action: "resolve",
      }),
    ).toBeTruthy();
    expect(
      validateAnnotationMutation({
        stageAllowed: true,
        stageStatus: "in_progress",
        isOwnerStudent: true,
        isActiveSupervisor: false,
        action: "reply",
      }),
    ).toBeNull();
  });

  it("menghitung pesan belum dibaca dan merender surat keterangan dengan template kustom serta status dibatalkan", async () => {
    expect(extractReadByIds(["u1", "", 123, "u2"])).toEqual(["u1", "u2"]);
    expect(
      computeUnreadMessageCount(
        [
          { room_id: "r1", sender_id: "u1", read_by: ["u1"] },
          { room_id: "r1", sender_id: "u2", read_by: ["u2"] },
          { room_id: "r1", sender_id: "u2", read_by: ["u2", "u1"] },
          { room_id: "r2", sender_id: "u2", read_by: [] },
        ],
        "u1",
        "r1",
      ),
    ).toBe(1);

    const groupedUnread = aggregateUnreadByProjectAndStage(
      [
        { id: "r1", project_id: "proj-1", stage_number: 1 },
        { id: "r2", project_id: "proj-1", stage_number: 2 },
        { id: "r3", project_id: "proj-2", stage_number: 1 },
      ],
      [
        { room_id: "r1", sender_id: "u2", read_by: [] },
        { room_id: "r1", sender_id: "u1", read_by: [] },
        { room_id: "r2", sender_id: "u3", read_by: [] },
        { room_id: "r2", sender_id: "u3", read_by: ["u1"] },
        { room_id: "r3", sender_id: "u4", read_by: [] },
        { room_id: "r3", sender_id: "u4", read_by: [] },
      ],
      "u1",
    );
    expect(groupedUnread.get("proj-1")).toEqual({ stage1: 1, stage2: 1, total: 2 });
    expect(groupedUnread.get("proj-2")).toEqual({ stage1: 2, stage2: 0, total: 2 });

    const certReport: GuidanceReportRow = {
      id: "cert-1",
      project_id: "proj-1",
      report_type: "completion_certificate",
      stage_number: null,
      cycle: 1,
      document_number: "SKB/FH-UMK/202612/0001",
      verification_code: "1234567890abcdef1234567890abcdef",
      snapshot: {
        student_name: "Andi Pratama",
        student_nim: "22101001",
        study_program: "S1 Ilmu Hukum",
        document_type: "Skripsi",
        title: "Analisis Hukum Digital",
        period_start: "2026-01-10T00:00:00Z",
        period_end: "2026-06-20T00:00:00Z",
        pembimbing_1_name: "Dr. Budi Santoso",
        pembimbing_2_name: "Dr. Rina Wijaya",
      },
      status: "revoked",
      draft_file_path: null,
      signed_file_path: null,
      admin_note: "Nomor surat diperbaiki",
      issued_by: "admin-1",
      verified_by: null,
      issued_at: "2026-12-06T00:00:00Z",
      verified_at: null,
      created_at: "2026-12-06T00:00:00Z",
      updated_at: "2026-12-06T00:00:00Z",
    };

    const html = await buildCompletionCertificateHtml({
      report: certReport,
      signatures: [],
      letterhead: null,
      origin: "https://fh.umkendari.ac.id",
      templates: {
        certificate_title: "Surat Keterangan Khusus",
        certificate_city: "Bau-Bau",
        certificate_dean_name_override: "Prof. Dr. Dekan Uji",
      },
    });
    expect(html).toContain("Surat Keterangan Khusus");
    expect(html).toContain("Bau-Bau,");
    expect(html).toContain("Prof. Dr. Dekan Uji");
    expect(html).toContain("SURAT KETERANGAN INI TELAH DIBATALKAN");
    expect(html).toContain("Nomor surat diperbaiki");
  });
});

describe("kartu kontrol, ekspor excel, warna sorotan, keputusan jatuh tempo & kepemilikan dokumen", () => {
  it("menormalisasi warna sorotan anotasi dan memvalidasi kepemilikan tahap dokumen", () => {
    expect(HIGHLIGHT_COLOR_OPTIONS.length).toBeGreaterThanOrEqual(3);
    expect(normalizeHighlightColor("#FDA4AF")).toBe("#fda4af");
    expect(normalizeHighlightColor("#93c5fd")).toBe("#93c5fd");
    expect(normalizeHighlightColor("#000000")).toBe("#fde047");
    expect(normalizeHighlightColor(undefined)).toBe("#fde047");

    expect(
      validateDocumentStageOwnership({ project_id: "proj-1", stage_number: 1 }, "proj-1", 1),
    ).toBeNull();
    expect(
      validateDocumentStageOwnership({ project_id: "proj-1", stage_number: 2 }, "proj-1", 1),
    ).toBeTruthy();
    expect(
      validateDocumentStageOwnership({ project_id: "proj-2", stage_number: 1 }, "proj-1", 1),
    ).toBeTruthy();
    expect(validateDocumentStageOwnership(null, "proj-1", 1)).toBeTruthy();
  });

  it("mendeteksi keputusan Dekan yang sudah jatuh tempo efektif", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    expect(
      isDeanDecisionDue({ approval_status: "approved", effective_at: "2026-12-06T11:00:00Z" }, now),
    ).toBe(true);
    expect(
      isDeanDecisionDue({ approval_status: "approved", effective_at: "2026-12-08T00:00:00Z" }, now),
    ).toBe(false);
    expect(
      isDeanDecisionDue({ approval_status: "executed", effective_at: "2026-12-01T00:00:00Z" }, now),
    ).toBe(false);
  });

  it("merender HTML Kartu Kontrol Bimbingan dan menyusun 3 sheet workbook monitoring", () => {
    const html = buildGuidanceControlCardHtml({
      project: {
        id: "proj-1",
        title: "Efektivitas Perlindungan Konsumen <Digital>",
        document_type: "Skripsi",
        academic_year: "2026/2027",
        status: "stage_2",
        student_name: "Andi Pratama",
        student_nim: "0022101001",
        study_program_name: "S1 Ilmu Hukum",
        created_at: "2026-10-01T00:00:00Z",
      },
      pembimbing1Name: "Dr. Budi Santoso",
      pembimbing2Name: "Dr. Rina Wijaya",
      sessions: [
        {
          stage_number: 1,
          session_date: "2026-10-15T00:00:00Z",
          topic: "Penyempurnaan Bab I",
          notes: "Perjelas rumusan masalah",
          recorder_name: "Dr. Budi Santoso",
        },
        {
          stage_number: 2,
          session_date: "2026-11-20T00:00:00Z",
          topic: "Metodologi Empiris",
          notes: "Lengkapi data responden",
          recorder_name: "Dr. Rina Wijaya",
        },
      ],
      documents: [{ id: "doc-1", stage_number: 1, title: "Draft Bab 1", category: "naskah" }],
      versions: [
        {
          id: "ver-1",
          document_id: "doc-1",
          version_number: 1,
          file_name: "bab1.pdf",
          created_at: "2026-10-10T00:00:00Z",
        },
      ],
      annotations: [
        { version_id: "ver-1", status: "open" },
        { version_id: "ver-1", status: "resolved" },
      ],
      decisions: [
        {
          decision_number: "SK/DEKAN/001",
          decision_kind: "initial",
          p1_name: "Dr. Budi Santoso",
          p2_name: "Dr. Rina Wijaya",
          effective_at: "2026-10-02T00:00:00Z",
          approval_status: "executed",
        },
      ],
      letterhead: null,
      origin: "https://fh.umkendari.ac.id",
    });

    expect(html).toContain("Kartu Kontrol Bimbingan Tugas Akhir");
    expect(html).toContain("Efektivitas Perlindungan Konsumen &lt;Digital&gt;");
    expect(html).toContain("Penyempurnaan Bab I");
    expect(html).toContain("Metodologi Empiris");
    expect(html).toContain("SK/DEKAN/001");
    expect(html).toContain("<strong>Catatan Revisi Terbuka:</strong> 1 poin");
    expect(html).toContain("<strong>Catatan Revisi Selesai:</strong> 1 poin");

    const groups = buildGuidanceWorkbookGroups({
      projects: [
        {
          student_name: "Andi Pratama",
          student_nim: "0022101001",
          study_program_name: "S1 Ilmu Hukum",
          document_type: "Skripsi",
          academic_year: "2026/2027",
          title: "Efektivitas Perlindungan Konsumen",
          status: "stage_2",
          pembimbing_1: { name: "Dr. Budi Santoso" },
          pembimbing_2: { name: "Dr. Rina Wijaya" },
        },
      ],
      workloads: [
        {
          display_name: "Dr. Budi Santoso",
          nidn: "0901018001",
          p1_count: 3,
          p2_count: 1,
          total_active: 4,
        },
      ],
      reports: [
        {
          document_number: "LAP-B1/FH-UMK/202612/001",
          report_type: "stage_1",
          student_name: "Andi Pratama",
          project_title: "Efektivitas Perlindungan Konsumen",
          status: "valid",
          verification_code: "abcdef1234567890",
          issued_at: "2026-12-01T00:00:00Z",
        },
      ],
    });

    expect(groups.map((g) => g.name)).toEqual([
      "Proyek Bimbingan",
      "Beban Dosen",
      "Laporan dan Surat",
    ]);
    expect(groups[0]?.rows[0]?.[2]).toBe("0022101001");
    expect(groups[1]?.rows[0]?.[5]).toBe("4");
    expect(groups[2]?.rows[0]?.[1]).toBe("LAP-B1/FH-UMK/202612/001");
  });

  it("menjaga transisi status Surat Keterangan Bimbingan dan kelayakan arsip proyek", () => {
    expect(validateCertificateTransition("draft", "prepare")).toBeNull();
    expect(validateCertificateTransition("draft", "confirm_signature")).toBeTruthy();
    expect(validateCertificateTransition("pending_signatures", "prepare")).toBeTruthy();
    expect(validateCertificateTransition("pending_signatures", "confirm_signature")).toBeNull();
    expect(validateCertificateTransition("pending_signatures", "upload_scan")).toBeNull();
    expect(validateCertificateTransition("scanned", "finalize")).toBeNull();
    expect(validateCertificateTransition("valid", "prepare")).toBeTruthy();
    expect(validateCertificateTransition("valid", "confirm_signature")).toBeTruthy();
    expect(validateCertificateTransition("valid", "upload_scan")).toBeTruthy();
    expect(validateCertificateTransition("valid", "finalize")).toBeTruthy();
    expect(validateCertificateTransition("revoked", "prepare")).toBeTruthy();
    expect(validateCertificateTransition("revoked", "confirm_signature")).toBeTruthy();
    expect(validateCertificateTransition("revoked", "upload_scan")).toBeTruthy();
    expect(validateCertificateTransition("revoked", "finalize")).toBeTruthy();

    expect(canArchiveGuidanceProject("completed")).toBe(true);
    expect(canArchiveGuidanceProject("certified")).toBe(true);
    expect(canArchiveGuidanceProject("awaiting_assignment")).toBe(false);
    expect(canArchiveGuidanceProject("stage_1")).toBe(false);
    expect(canArchiveGuidanceProject("stage_2")).toBe(false);
    expect(canArchiveGuidanceProject("archived")).toBe(false);
  });

  it("membatasi visibilitas menu E-Bimbingan saat skema belum terpasang atau modul belum diaktifkan untuk umum", () => {
    expect(
      canAccessEbimbinganModule({
        roles: ["student"],
        isDean: false,
        hasSupervisorAssignment: false,
        schemaReady: false,
        moduleEnabled: false,
      }),
    ).toBe(false);
    expect(
      canAccessEbimbinganModule({
        roles: ["super_admin"],
        isDean: false,
        hasSupervisorAssignment: false,
        schemaReady: false,
        moduleEnabled: false,
      }),
    ).toBe(true);
    expect(
      canAccessEbimbinganModule({
        roles: ["student"],
        isDean: false,
        hasSupervisorAssignment: false,
        schemaReady: true,
        moduleEnabled: false,
      }),
    ).toBe(false);
    expect(
      canAccessEbimbinganModule({
        roles: ["lecturer"],
        isDean: false,
        hasSupervisorAssignment: true,
        schemaReady: true,
        moduleEnabled: false,
      }),
    ).toBe(false);
    expect(
      canAccessEbimbinganModule({
        roles: ["lecturer"],
        isDean: true,
        hasSupervisorAssignment: false,
        schemaReady: true,
        moduleEnabled: false,
      }),
    ).toBe(true);
    expect(
      canAccessEbimbinganModule({
        roles: ["student"],
        isDean: false,
        hasSupervisorAssignment: false,
        schemaReady: true,
        moduleEnabled: true,
      }),
    ).toBe(true);
  });

  it("membatasi riwayat baca pembimbing lama hingga batas effective_to dan menolak penugasan mendatang", () => {
    const now = new Date("2026-12-06T00:00:00Z");
    const assignments = [
      {
        project_id: "proj-1",
        stage_number: 1 as const,
        is_active: false,
        effective_from: "2026-10-01T00:00:00Z",
        effective_to: "2026-11-15T12:00:00Z",
      },
      {
        project_id: "proj-1",
        stage_number: 2 as const,
        is_active: true,
        effective_from: "2026-12-20T00:00:00Z",
        effective_to: null,
      },
    ];

    const s1 = resolveStageReadCutoff({
      isPrivilegedOrStudent: false,
      assignments,
      projectId: "proj-1",
      stageNumber: 1,
      now,
    });
    expect(s1).toEqual({ allowed: true, cutoffIso: "2026-11-15T12:00:00Z" });
    expect(isTimestampAtOrBeforeCutoff("2026-11-10T08:00:00Z", s1.cutoffIso)).toBe(true);
    expect(isTimestampAtOrBeforeCutoff("2026-11-15T12:00:01Z", s1.cutoffIso)).toBe(false);

    const s2 = resolveStageReadCutoff({
      isPrivilegedOrStudent: false,
      assignments,
      projectId: "proj-1",
      stageNumber: 2,
      now,
    });
    expect(s2).toEqual({ allowed: false, cutoffIso: null });

    const studentAccess = resolveStageReadCutoff({
      isPrivilegedOrStudent: true,
      assignments: [],
      projectId: "proj-1",
      stageNumber: 2,
      now,
    });
    expect(studentAccess).toEqual({ allowed: true, cutoffIso: null });
    expect(isTimestampAtOrBeforeCutoff("2026-12-05T00:00:00Z", studentAccess.cutoffIso)).toBe(true);
  });

  it("menghitung tahun akademik bawaan sesuai bulan berjalan", () => {
    expect(getDefaultAcademicYear(new Date("2026-12-06T00:00:00Z"))).toBe("2026/2027");
    expect(getDefaultAcademicYear(new Date("2026-03-15T00:00:00Z"))).toBe("2025/2026");
  });

  it("menerapkan Kop Surat Portal otomatis sesuai orientasi Portrait/Landscape serta ukuran kertas A4/F4 pada seluruh dokumen E-Bimbingan", async () => {
    const { emptyLetterhead } = await import("./letterhead");
    const dualKop = {
      ...emptyLetterhead,
      portrait_enabled: true,
      landscape_enabled: true,
      template_html: "<p>KOP PORTRAIT BIMBINGAN</p>",
      footer_html: "<p>FOOTER PORTRAIT BIMBINGAN</p>",
      landscape_template_html: "<p>KOP LANDSCAPE BIMBINGAN</p>",
      landscape_footer_html: "<p>FOOTER LANDSCAPE BIMBINGAN</p>",
    };

    const stageReport: GuidanceReportRow = {
      id: "rep-ori-1",
      project_id: "proj-1",
      report_type: "stage_1",
      stage_number: 1,
      cycle: 1,
      document_number: "LAP-B1/FH-UMK/202612/ORI",
      verification_code: "abcdef1234567890abcdef1234567890",
      snapshot: {
        title: "Uji Orientasi Laporan",
        document_type: "Skripsi",
        student_name: "Andi Pratama",
        student_nim: "22101001",
        study_program: "S1 Ilmu Hukum",
        supervisor_name: "Dr. Budi Santoso",
        supervisor_nidn: "0901018001",
        validation_summary: "Disetujui",
        validated_at: "2026-12-07T00:00:00Z",
        sessions: [],
        documents: [],
      },
      status: "valid",
      draft_file_path: null,
      signed_file_path: null,
      admin_note: "",
      issued_by: "lec-1",
      verified_by: "lec-1",
      issued_at: "2026-12-07T00:00:00Z",
      verified_at: "2026-12-07T00:00:00Z",
      created_at: "2026-12-07T00:00:00Z",
      updated_at: "2026-12-07T00:00:00Z",
    };

    const stageLandscape = await buildStageReportHtml({
      report: stageReport,
      letterhead: dualKop,
      origin: "https://fh.umkendari.ac.id",
      orientation: "landscape",
      paperSize: "F4",
    });
    expect(stageLandscape).toContain("@page { size: 330mm 215mm;");
    expect(stageLandscape).toContain('data-report-kop="landscape"');
    expect(stageLandscape).toContain("KOP LANDSCAPE BIMBINGAN");
    expect(stageLandscape).toContain("FOOTER LANDSCAPE BIMBINGAN");
    expect(stageLandscape).not.toContain("KOP PORTRAIT BIMBINGAN");

    const certLandscape = await buildCompletionCertificateHtml({
      report: { ...stageReport, report_type: "completion_certificate", stage_number: null },
      signatures: [],
      letterhead: dualKop,
      origin: "https://fh.umkendari.ac.id",
      orientation: "landscape",
      paperSize: "F4",
    });
    expect(certLandscape).toContain("@page { size: 330mm 215mm;");
    expect(certLandscape).toContain('data-report-kop="landscape"');
    expect(certLandscape).toContain("KOP LANDSCAPE BIMBINGAN");
    expect(certLandscape).toContain("FOOTER LANDSCAPE BIMBINGAN");
    expect(certLandscape).not.toContain("KOP PORTRAIT BIMBINGAN");

    const controlLandscape = buildGuidanceControlCardHtml({
      project: {
        id: "proj-1",
        title: "Uji Orientasi Kartu Kontrol",
        document_type: "Skripsi",
        academic_year: "2026/2027",
        status: "stage_1",
        student_name: "Andi Pratama",
        student_nim: "22101001",
        study_program_name: "S1 Ilmu Hukum",
        created_at: "2026-10-01T00:00:00Z",
      },
      pembimbing1Name: "Dr. Budi Santoso",
      pembimbing2Name: "Dr. Rina Wijaya",
      sessions: [],
      documents: [],
      versions: [],
      annotations: [],
      decisions: [],
      letterhead: dualKop,
      origin: "https://fh.umkendari.ac.id",
      orientation: "landscape",
      paperSize: "F4",
    });
    expect(controlLandscape).toContain("@page { size: 330mm 215mm;");
    expect(controlLandscape).toContain('data-report-kop="landscape"');
    expect(controlLandscape).toContain("KOP LANDSCAPE BIMBINGAN");
    expect(controlLandscape).not.toContain("KOP PORTRAIT BIMBINGAN");
  });
});
