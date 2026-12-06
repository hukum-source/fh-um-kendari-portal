import type { PortalRole } from "./access-rules";

export type GuidancePermissionRecord = {
  user_id: string;
  permission_type: "dekan";
  is_active: boolean;
  valid_from: string;
  valid_until: string | null;
};

export type GuidanceStageRecord = {
  stage_number: 1 | 2;
  cycle: number;
  status: "locked" | "in_progress" | "validated";
  validated_at: string | null;
};

export type SupervisorAssignmentRecord = {
  id: string;
  project_id: string;
  stage_number: 1 | 2;
  lecturer_id: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
};

export type ReportSignatureRecord = {
  party_role: "pembimbing_1" | "pembimbing_2" | "dekan";
  signer_user_id: string;
  confirmed: boolean;
};

export type NormalizedRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export const GUIDANCE_BUCKET = "guidance-files";
export const MAX_GUIDANCE_FILE_BYTES = 20 * 1024 * 1024;
export const GUIDANCE_ALLOWED_MIME = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
]);

export function isPermissionCurrentlyValid(
  permission: Pick<GuidancePermissionRecord, "is_active" | "valid_from" | "valid_until">,
  now = new Date(),
): boolean {
  if (!permission.is_active) return false;
  const from = new Date(permission.valid_from).getTime();
  if (Number.isNaN(from) || from > now.getTime()) return false;
  if (permission.valid_until) {
    const until = new Date(permission.valid_until).getTime();
    if (Number.isNaN(until) || until < now.getTime()) return false;
  }
  return true;
}

export function canAccessEbimbinganModule(input: {
  roles: readonly PortalRole[];
  isDean: boolean;
  hasSupervisorAssignment: boolean;
}): boolean {
  if (input.isDean || input.hasSupervisorAssignment) return true;
  return input.roles.some((r) => r === "super_admin" || r === "lecturer" || r === "student");
}

export function resolveStageAccess(
  stages: readonly GuidanceStageRecord[],
  targetStage: 1 | 2,
): { allowed: boolean; currentCycle: number; reason?: string } {
  const stage1 = [...stages]
    .filter((s) => s.stage_number === 1)
    .sort((a, b) => b.cycle - a.cycle)[0];
  const stage2 = [...stages]
    .filter((s) => s.stage_number === 2)
    .sort((a, b) => b.cycle - a.cycle)[0];

  if (targetStage === 1) {
    if (!stage1 || stage1.status === "locked") {
      return {
        allowed: false,
        currentCycle: stage1?.cycle ?? 1,
        reason: "Tahap 1 menunggu penetapan dosen pembimbing oleh Dekan.",
      };
    }
    return { allowed: true, currentCycle: stage1.cycle };
  }

  if (!stage1 || stage1.status !== "validated") {
    return {
      allowed: false,
      currentCycle: stage2?.cycle ?? 1,
      reason: "Tahap 2 terkunci sebelum Tahap 1 diselesaikan dan divalidasi oleh Pembimbing 1.",
    };
  }
  if (!stage2 || stage2.status === "locked") {
    return {
      allowed: false,
      currentCycle: stage2?.cycle ?? 1,
      reason: "Tahap 2 belum dibuka.",
    };
  }
  return { allowed: true, currentCycle: stage2.cycle };
}

export function validateSupervisorPair(input: {
  studentId: string;
  pembimbing1Id: string | null;
  pembimbing2Id: string | null;
}): string | null {
  if (input.pembimbing1Id && input.pembimbing1Id === input.studentId) {
    return "Mahasiswa tidak dapat ditetapkan sebagai pembimbingnya sendiri.";
  }
  if (input.pembimbing2Id && input.pembimbing2Id === input.studentId) {
    return "Mahasiswa tidak dapat ditetapkan sebagai pembimbingnya sendiri.";
  }
  if (input.pembimbing1Id && input.pembimbing2Id && input.pembimbing1Id === input.pembimbing2Id) {
    return "Pembimbing 1 dan Pembimbing 2 harus merupakan dua dosen yang berbeda.";
  }
  return null;
}

export function isAssignmentActiveAt(
  assignment: Pick<SupervisorAssignmentRecord, "is_active" | "effective_from" | "effective_to">,
  now = new Date(),
): boolean {
  if (!assignment.is_active) return false;
  const start = new Date(assignment.effective_from).getTime();
  if (Number.isNaN(start) || start > now.getTime()) return false;
  if (assignment.effective_to) {
    const end = new Date(assignment.effective_to).getTime();
    if (!Number.isNaN(end) && end < now.getTime()) return false;
  }
  return true;
}

export function canRequestCompletionCertificate(stages: readonly GuidanceStageRecord[]): {
  eligible: boolean;
  reason?: string;
} {
  const s1 = [...stages].filter((s) => s.stage_number === 1).sort((a, b) => b.cycle - a.cycle)[0];
  const s2 = [...stages].filter((s) => s.stage_number === 2).sort((a, b) => b.cycle - a.cycle)[0];
  if (!s1 || s1.status !== "validated") {
    return { eligible: false, reason: "Tahap Pembimbing 1 belum selesai dan tervalidasi." };
  }
  if (!s2 || s2.status !== "validated") {
    return { eligible: false, reason: "Tahap Pembimbing 2 belum selesai dan tervalidasi." };
  }
  return { eligible: true };
}

export function canFinalizeCompletionCertificate(input: {
  signatures: readonly ReportSignatureRecord[];
  signedFilePath: string | null;
}): { canFinalize: boolean; missing: string[] } {
  const missing: string[] = [];
  const requiredParties: Array<{ role: ReportSignatureRecord["party_role"]; label: string }> = [
    { role: "pembimbing_1", label: "Konfirmasi tanda tangan Pembimbing 1" },
    { role: "pembimbing_2", label: "Konfirmasi tanda tangan Pembimbing 2" },
    { role: "dekan", label: "Konfirmasi tanda tangan Dekan" },
  ];
  for (const req of requiredParties) {
    const sig = input.signatures.find((s) => s.party_role === req.role);
    if (!sig?.confirmed) missing.push(req.label);
  }
  if (!input.signedFilePath) {
    missing.push("Unggahan PDF hasil pindai yang sudah ditandatangani");
  }
  return { canFinalize: missing.length === 0, missing };
}

export function validateGuidanceUpload(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  maxMb?: number;
  pdfOnly?: boolean;
}): string | null {
  const maxBytes = (input.maxMb ?? 20) * 1024 * 1024;
  if (input.sizeBytes <= 0) return "Berkas kosong tidak dapat diunggah.";
  if (input.sizeBytes > maxBytes) {
    return `Ukuran berkas melebihi batas maksimal ${input.maxMb ?? 20} MB.`;
  }
  const lower = input.fileName.toLowerCase();
  if (input.pdfOnly) {
    if (input.mimeType !== "application/pdf" && !lower.endsWith(".pdf")) {
      return "Hanya berkas PDF yang diizinkan.";
    }
    return null;
  }
  const validExt = lower.endsWith(".pdf") || lower.endsWith(".docx") || lower.endsWith(".doc");
  if (!GUIDANCE_ALLOWED_MIME.has(input.mimeType) && !validExt) {
    return "Format berkas harus PDF, DOC, atau DOCX.";
  }
  return null;
}

export function isSchemaMissingError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("does not exist")) ||
    Boolean(error.message?.includes("schema cache"))
  );
}

export function sanitizeVerificationView(input: {
  hideNim: boolean;
  studentNim: string | null;
}): string | null {
  return input.hideNim ? null : input.studentNim;
}
