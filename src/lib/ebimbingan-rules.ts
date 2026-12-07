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
  schemaReady?: boolean;
  moduleEnabled?: boolean;
}): boolean {
  const schemaReady = input.schemaReady ?? true;
  const moduleEnabled = input.moduleEnabled ?? true;
  if (!schemaReady) {
    return input.roles.includes("super_admin");
  }
  if (!moduleEnabled) {
    return input.roles.includes("super_admin") || input.isDean;
  }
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

export type GuidanceTemplatesConfig = {
  stage_report_title: string;
  stage_report_city: string;
  stage_report_footer_note: string;
  certificate_title: string;
  certificate_opening: string;
  certificate_closing: string;
  certificate_dean_title: string;
  certificate_dean_name_override: string;
  certificate_city: string;
  next_stage1_seq: number;
  next_stage2_seq: number;
  next_certificate_seq: number;
  number_padding: number;
  admin_checklist_items: string[];
};

export const DEFAULT_GUIDANCE_TEMPLATES: GuidanceTemplatesConfig = {
  stage_report_title: "Laporan Hasil Bimbingan Tugas Akhir",
  stage_report_city: "Kendari",
  stage_report_footer_note: "",
  certificate_title: "Surat Keterangan Telah Melaksanakan Bimbingan Tugas Akhir",
  certificate_opening:
    "Dekan Fakultas Hukum Universitas Muhammadiyah Kendari menerangkan bahwa mahasiswa di bawah ini:",
  certificate_closing:
    "Telah melaksanakan dan menyelesaikan seluruh tahapan bimbingan tugas akhir (Tahap Pembimbing 1 dan Tahap Pembimbing 2) sesuai ketentuan akademik yang berlaku pada Fakultas Hukum Universitas Muhammadiyah Kendari. Surat keterangan ini diterbitkan untuk dipergunakan sebagaimana mestinya.",
  certificate_dean_title: "Dekan Fakultas Hukum",
  certificate_dean_name_override: "",
  certificate_city: "Kendari",
  next_stage1_seq: 1,
  next_stage2_seq: 1,
  next_certificate_seq: 1,
  number_padding: 3,
  admin_checklist_items: [
    "Tahap Pembimbing 1 telah tervalidasi dan laporan tahap 1 tersedia",
    "Tahap Pembimbing 2 telah tervalidasi dan laporan tahap 2 tersedia",
    "Seluruh catatan revisi dosen pada dokumen telah ditindaklanjuti",
    "Kelengkapan berkas administrasi program studi terpenuhi",
  ],
};

function cleanStr(val: unknown, fallback: string, maxLen = 1000): string {
  if (typeof val !== "string") return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function cleanSeq(val: unknown, fallback: number, min = 1, max = 999999): number {
  const num = Number(val);
  if (!Number.isInteger(num) || num < min || num > max) return fallback;
  return num;
}

export function normalizeTemplatesConfig(raw: unknown): GuidanceTemplatesConfig {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_GUIDANCE_TEMPLATES,
      admin_checklist_items: [...DEFAULT_GUIDANCE_TEMPLATES.admin_checklist_items],
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawItems = Array.isArray(obj["admin_checklist_items"])
    ? obj["admin_checklist_items"]
        .filter((item): item is string => typeof item === "string" && item.trim().length >= 3)
        .map((item) => item.trim().slice(0, 200))
        .slice(0, 12)
    : [];
  return {
    stage_report_title: cleanStr(
      obj["stage_report_title"],
      DEFAULT_GUIDANCE_TEMPLATES.stage_report_title,
      200,
    ),
    stage_report_city: cleanStr(
      obj["stage_report_city"],
      DEFAULT_GUIDANCE_TEMPLATES.stage_report_city,
      80,
    ),
    stage_report_footer_note:
      typeof obj["stage_report_footer_note"] === "string"
        ? obj["stage_report_footer_note"].trim().slice(0, 500)
        : DEFAULT_GUIDANCE_TEMPLATES.stage_report_footer_note,
    certificate_title: cleanStr(
      obj["certificate_title"],
      DEFAULT_GUIDANCE_TEMPLATES.certificate_title,
      220,
    ),
    certificate_opening: cleanStr(
      obj["certificate_opening"],
      DEFAULT_GUIDANCE_TEMPLATES.certificate_opening,
      1000,
    ),
    certificate_closing: cleanStr(
      obj["certificate_closing"],
      DEFAULT_GUIDANCE_TEMPLATES.certificate_closing,
      2000,
    ),
    certificate_dean_title: cleanStr(
      obj["certificate_dean_title"],
      DEFAULT_GUIDANCE_TEMPLATES.certificate_dean_title,
      120,
    ),
    certificate_dean_name_override:
      typeof obj["certificate_dean_name_override"] === "string"
        ? obj["certificate_dean_name_override"].trim().slice(0, 150)
        : "",
    certificate_city: cleanStr(
      obj["certificate_city"],
      DEFAULT_GUIDANCE_TEMPLATES.certificate_city,
      80,
    ),
    next_stage1_seq: cleanSeq(obj["next_stage1_seq"], 1),
    next_stage2_seq: cleanSeq(obj["next_stage2_seq"], 1),
    next_certificate_seq: cleanSeq(obj["next_certificate_seq"], 1),
    number_padding: cleanSeq(obj["number_padding"], 3, 2, 6),
    admin_checklist_items:
      rawItems.length > 0 ? rawItems : [...DEFAULT_GUIDANCE_TEMPLATES.admin_checklist_items],
  };
}

export function formatSequentialGuidanceNumber(
  prefix: string,
  sequenceNumber: number,
  date = new Date(),
  padding = 3,
): string {
  const ym = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  const seq = String(Math.max(1, Math.floor(sequenceNumber))).padStart(
    Math.min(6, Math.max(2, padding)),
    "0",
  );
  return `${prefix.replace(/\/+$/, "")}/${ym}/${seq}`;
}

export function canCancelDeanDecision(
  decision: { approval_status: string; effective_at: string },
  now = new Date(),
): { allowed: boolean; reason?: string } {
  if (decision.approval_status === "executed") {
    return {
      allowed: false,
      reason:
        "Keputusan yang sudah aktif/diekseskusi tidak dapat dibatalkan; buat keputusan pergantian baru.",
    };
  }
  if (decision.approval_status === "cancelled") {
    return { allowed: false, reason: "Keputusan ini sudah berstatus dibatalkan." };
  }
  if (new Date(decision.effective_at).getTime() <= now.getTime()) {
    return {
      allowed: false,
      reason: "Keputusan telah melewati tanggal efektif dan siap dieksekusi.",
    };
  }
  return { allowed: true };
}

export function validateCertificateChecklist(input: {
  requireAdminCheck: boolean;
  requiredItems: readonly string[];
  checkedItems: readonly string[];
}): { complete: boolean; missing: string[] } {
  if (!input.requireAdminCheck || input.requiredItems.length === 0) {
    return { complete: true, missing: [] };
  }
  const checkedSet = new Set(input.checkedItems.map((item) => item.trim()));
  const missing = input.requiredItems.filter((item) => !checkedSet.has(item.trim()));
  return { complete: missing.length === 0, missing };
}

export function validateAnnotationMutation(input: {
  stageAllowed: boolean;
  stageStatus: string;
  isOwnerStudent: boolean;
  isActiveSupervisor: boolean;
  action: "reply" | "resolve";
}): string | null {
  if (!input.stageAllowed) {
    return "Tahap bimbingan masih terkunci.";
  }
  if (!input.isOwnerStudent && !input.isActiveSupervisor) {
    return "Hanya mahasiswa pemilik atau pembimbing aktif pada tahap ini yang dapat memperbarui catatan revisi.";
  }
  if (input.action === "resolve" && input.stageStatus === "validated") {
    return "Status catatan pada tahap yang sudah tervalidasi tidak dapat diubah.";
  }
  return null;
}

export function extractReadByIds(readBy: unknown): string[] {
  if (!Array.isArray(readBy)) return [];
  return readBy.filter((id): id is string => typeof id === "string" && id.length > 0);
}

export function computeUnreadMessageCount(
  messages: readonly { room_id: string; sender_id: string; read_by?: unknown }[],
  currentUserId: string,
  roomId?: string,
): number {
  let count = 0;
  for (const msg of messages) {
    if (roomId && msg.room_id !== roomId) continue;
    if (msg.sender_id === currentUserId) continue;
    const readers = extractReadByIds(msg.read_by);
    if (!readers.includes(currentUserId)) count++;
  }
  return count;
}

export function aggregateUnreadByProjectAndStage(
  rooms: readonly { id: string; project_id: string; stage_number: number }[],
  messages: readonly { room_id: string; sender_id: string; read_by?: unknown }[],
  currentUserId: string,
): Map<string, { stage1: number; stage2: number; total: number }> {
  const roomMeta = new Map<string, { project_id: string; stage_number: number }>();
  for (const room of rooms) {
    roomMeta.set(room.id, { project_id: room.project_id, stage_number: room.stage_number });
  }
  const counts = new Map<string, { stage1: number; stage2: number; total: number }>();
  for (const msg of messages) {
    if (msg.sender_id === currentUserId) continue;
    const meta = roomMeta.get(msg.room_id);
    if (!meta) continue;
    const readers = extractReadByIds(msg.read_by);
    if (readers.includes(currentUserId)) continue;
    const entry = counts.get(meta.project_id) ?? { stage1: 0, stage2: 0, total: 0 };
    if (meta.stage_number === 1) entry.stage1 += 1;
    else if (meta.stage_number === 2) entry.stage2 += 1;
    entry.total += 1;
    counts.set(meta.project_id, entry);
  }
  return counts;
}

export const HIGHLIGHT_COLOR_OPTIONS = [
  { hex: "#fde047", label: "Kuning (Revisi Umum)" },
  { hex: "#fda4af", label: "Merah Muda (Perbaikan Penting)" },
  { hex: "#93c5fd", label: "Biru (Saran & Referensi)" },
] as const;

const ALLOWED_HIGHLIGHT_HEX = new Set<string>(HIGHLIGHT_COLOR_OPTIONS.map((o) => o.hex));

export function normalizeHighlightColor(color: string | null | undefined): string {
  if (typeof color === "string" && ALLOWED_HIGHLIGHT_HEX.has(color.toLowerCase())) {
    return color.toLowerCase();
  }
  return "#fde047";
}

export function isDeanDecisionDue(
  decision: { approval_status: string; effective_at: string },
  now = new Date(),
): boolean {
  if (decision.approval_status !== "approved") return false;
  const eff = new Date(decision.effective_at).getTime();
  return Number.isFinite(eff) && eff <= now.getTime();
}

export function validateDocumentStageOwnership(
  doc: { project_id: string; stage_number: number; cycle?: number } | null | undefined,
  projectId: string,
  stageNumber: 1 | 2,
  currentCycle?: number,
): string | null {
  if (!doc) return "Dokumen target tidak ditemukan.";
  if (doc.project_id !== projectId || doc.stage_number !== stageNumber) {
    return "Dokumen target tidak sesuai dengan proyek atau tahap bimbingan aktif.";
  }
  if (currentCycle !== undefined && doc.cycle !== currentCycle) {
    return "Dokumen berasal dari siklus sebelumnya. Buat dokumen baru untuk siklus bimbingan aktif.";
  }
  return null;
}

export function validateCertificateTransition(
  status: string,
  action: "prepare" | "confirm_signature" | "upload_scan" | "finalize",
): string | null {
  if (status === "revoked") {
    return "Surat keterangan yang sudah dibatalkan tidak dapat diproses lagi.";
  }
  if (status === "valid") {
    return "Surat keterangan sudah berstatus sah dan terarsip.";
  }
  if (action === "prepare" && status !== "draft") {
    return "Penyiapan penandatangan hanya dapat dilakukan pada surat berstatus draf.";
  }
  if (action === "confirm_signature" && status === "draft") {
    return "Surat keterangan belum disiapkan oleh Super Admin untuk penandatanganan.";
  }
  return null;
}

export function canArchiveGuidanceProject(status: string): boolean {
  return status === "certified" || status === "completed";
}

export function resolveStageReadCutoff(input: {
  isPrivilegedOrStudent: boolean;
  assignments: readonly Pick<
    SupervisorAssignmentRecord,
    "project_id" | "stage_number" | "is_active" | "effective_from" | "effective_to"
  >[];
  projectId: string;
  stageNumber: 1 | 2;
  now?: Date;
}): { allowed: boolean; cutoffIso: string | null } {
  if (input.isPrivilegedOrStudent) {
    return { allowed: true, cutoffIso: null };
  }
  const now = input.now ?? new Date();
  const stageAssigns = input.assignments.filter(
    (a) => a.project_id === input.projectId && a.stage_number === input.stageNumber,
  );
  if (stageAssigns.length === 0) {
    return { allowed: false, cutoffIso: null };
  }
  if (stageAssigns.some((a) => isAssignmentActiveAt(a, now))) {
    return { allowed: true, cutoffIso: null };
  }
  let maxEndMs: number | null = null;
  let maxEndIso: string | null = null;
  for (const a of stageAssigns) {
    if (!a.effective_to) continue;
    const startMs = new Date(a.effective_from).getTime();
    const endMs = new Date(a.effective_to).getTime();
    if (Number.isNaN(endMs)) continue;
    if (!Number.isNaN(startMs) && startMs > endMs) continue;
    if (!Number.isNaN(startMs) && startMs > now.getTime()) continue;
    if (maxEndMs === null || endMs > maxEndMs) {
      maxEndMs = endMs;
      maxEndIso = a.effective_to;
    }
  }
  if (!maxEndIso) {
    return { allowed: false, cutoffIso: null };
  }
  return { allowed: true, cutoffIso: maxEndIso };
}

export function isTimestampAtOrBeforeCutoff(
  timestamp: string | null | undefined,
  cutoffIso: string | null,
): boolean {
  if (!cutoffIso) return true;
  if (!timestamp) return false;
  const ts = new Date(timestamp).getTime();
  const cutoff = new Date(cutoffIso).getTime();
  if (Number.isNaN(ts) || Number.isNaN(cutoff)) return false;
  return ts <= cutoff;
}

export function getDefaultAcademicYear(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return month >= 7 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}
