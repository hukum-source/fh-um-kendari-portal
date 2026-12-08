import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Archive,
  ArchiveRestore,
  Award,
  Ban,
  Bell,
  BookOpenCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { confirmAction, promptInput } from "@/components/confirm-dialog";
import { EbimbinganChat } from "@/components/ebimbingan-chat";
import { EbimbinganPdfReviewer } from "@/components/ebimbingan-pdf-reviewer";
import type { GuidanceReportRow } from "@/lib/ebimbingan-database";
import {
  buildCompletionCertificateHtml,
  buildGuidanceControlCardHtml,
  buildStageReportHtml,
  downloadHtmlDocument,
  exportGuidanceMonitoringWorkbook,
  printHtmlDocument,
} from "@/lib/ebimbingan-reports";
import {
  canArchiveGuidanceProject,
  canCancelDeanDecision,
  canFinalizeCompletionCertificate,
  canRequestCompletionCertificate,
  DEFAULT_GUIDANCE_TEMPLATES,
  formatSequentialGuidanceNumber,
  getDefaultAcademicYear,
  isAssignmentActiveAt,
  isDeanDecisionDue,
  normalizeTemplatesConfig,
  resolveStageAccess,
  type GuidanceStageRecord,
  type GuidanceTemplatesConfig,
} from "@/lib/ebimbingan-rules";
import {
  archiveGuidanceProject,
  cancelDeanDecision,
  confirmCertificateSignature,
  createGuidanceProject,
  deleteGuidanceSession,
  executeDeanDecision,
  finalizeCompletionCertificate,
  getEbimbinganAuditLogs,
  getEbimbinganOverview,
  getGuidanceProjectDetail,
  getGuidanceSignedUrl,
  issueDeanDecision,
  prepareCompletionCertificate,
  recordGuidanceSession,
  requestCompletionCertificate,
  revokeGuidanceReport,
  saveGuidanceTemplates,
  sendGuidanceReminder,
  setDeanPermission,
  setEbimbinganActivation,
  syncDueDeanDecisions,
  updateGuidanceProjectTitle,
  updateGuidanceSettings,
  uploadGuidanceDocument,
  uploadScannedCertificate,
  validateGuidanceStage,
  withdrawGuidanceProject,
} from "@/lib/ebimbingan.functions";
import { filePayload } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";
import type { Letterhead, PageOrientation, PaperSize } from "@/lib/letterhead";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import { markNotificationRead } from "@/lib/announcements.functions";

type OverviewData = Awaited<ReturnType<typeof getEbimbinganOverview>>;
type ProjectDetailData = Awaited<ReturnType<typeof getGuidanceProjectDetail>>;
type RoleTab = "student" | "lecturer" | "dekan" | "super_admin";

const projectStatusLabel: Record<string, string> = {
  awaiting_assignment: "Menunggu Penetapan Pembimbing",
  stage_1: "Bimbingan Tahap 1",
  stage_2: "Bimbingan Tahap 2",
  completed: "Selesai Bimbingan",
  certified: "Surat Keterangan Sah",
  archived: "Diarsipkan",
};

const certStatusLabel: Record<string, string> = {
  draft: "Draf Pengajuan",
  pending_signatures: "Menunggu 3 Tanda Tangan",
  scanned: "Hasil Pindai Diunggah",
  valid: "Sah & Terarsip",
  revoked: "Dibatalkan",
};

const decisionKindLabel: Record<string, string> = {
  assign_both: "Penetapan Pembimbing 1 & 2",
  replace_p1: "Pergantian Pembimbing 1",
  replace_p2: "Pergantian Pembimbing 2",
  replace_both: "Pergantian Pembimbing 1 & 2",
};

function fmtDateTime(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(d) + " WITA"
  );
}

function toLocalDateTimeInput(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseDocTypes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const items = raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    if (items.length > 0) return items;
  }
  return ["Skripsi", "Proposal", "Hasil Penelitian", "Jurnal", "Legal Memorandum"];
}

function parseGuidanceNotificationTarget(href: string | null | undefined): {
  projectId: string;
  stage?: 1 | 2;
} | null {
  if (!href || !href.includes("menu=ebimbingan")) return null;
  const qIdx = href.indexOf("?");
  if (qIdx < 0) return null;
  const params = new URLSearchParams(href.slice(qIdx + 1));
  const projectId = params.get("projectId")?.trim();
  if (!projectId) return null;
  const rawStage = params.get("stage");
  const stage = rawStage === "1" ? 1 : rawStage === "2" ? 2 : undefined;
  return { projectId, ...(stage ? { stage } : {}) };
}

export function EbimbinganWorkspace({
  userId,
  initialProjectId,
  initialStage,
}: {
  userId: string;
  initialProjectId?: string | undefined;
  initialStage?: 1 | 2 | undefined;
}) {
  const fetchOverview = useServerFn(getEbimbinganOverview);
  const fetchDetail = useServerFn(getGuidanceProjectDetail);
  const fetchLetterhead = useServerFn(getPrintableLetterhead);

  const fnCreateProject = useServerFn(createGuidanceProject);
  const fnUpdateProject = useServerFn(updateGuidanceProjectTitle);
  const fnWithdrawProject = useServerFn(withdrawGuidanceProject);
  const fnArchiveProject = useServerFn(archiveGuidanceProject);
  const fnIssueDecision = useServerFn(issueDeanDecision);
  const fnExecuteDecision = useServerFn(executeDeanDecision);
  const fnSyncDueDecisions = useServerFn(syncDueDeanDecisions);
  const fnCancelDecision = useServerFn(cancelDeanDecision);
  const fnSetDeanPerm = useServerFn(setDeanPermission);
  const fnSetActivation = useServerFn(setEbimbinganActivation);
  const fnUpdateSettings = useServerFn(updateGuidanceSettings);
  const fnSaveTemplates = useServerFn(saveGuidanceTemplates);
  const fnSendReminder = useServerFn(sendGuidanceReminder);
  const fnUploadDoc = useServerFn(uploadGuidanceDocument);
  const fnRecordSession = useServerFn(recordGuidanceSession);
  const fnDeleteSession = useServerFn(deleteGuidanceSession);
  const fnValidateStage = useServerFn(validateGuidanceStage);
  const fnRequestCert = useServerFn(requestCompletionCertificate);
  const fnPrepareCert = useServerFn(prepareCompletionCertificate);
  const fnConfirmSig = useServerFn(confirmCertificateSignature);
  const fnUploadScan = useServerFn(uploadScannedCertificate);
  const fnFinalizeCert = useServerFn(finalizeCompletionCertificate);
  const fnRevokeReport = useServerFn(revokeGuidanceReport);
  const fnFetchAuditLogs = useServerFn(getEbimbinganAuditLogs);
  const fnGetSignedUrl = useServerFn(getGuidanceSignedUrl);
  const fnMarkNotifRead = useServerFn(markNotificationRead);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [letterhead, setLetterhead] = useState<Letterhead | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [roleTab, setRoleTab] = useState<RoleTab>("student");
  const roleTabInitRef = useRef(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [projectPage, setProjectPage] = useState(1);
  const [adminStatusFilter, setAdminStatusFilter] = useState("all");
  const [lecturerFilter, setLecturerFilter] = useState<"all" | "p1" | "p2" | "completed">("all");
  const [decisionFilter, setDecisionFilter] = useState<"all" | "replacements">("all");
  const [deanReportFilter, setDeanReportFilter] = useState<"all" | "valid" | "pending">("all");
  const [certStatusFilter, setCertStatusFilter] = useState<
    "all" | "draft" | "pending_signatures" | "scanned" | "valid" | "revoked"
  >("all");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProjectDetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reportOrientation, setReportOrientation] = useState<PageOrientation>("portrait");
  const [reportPaperSize, setReportPaperSize] = useState<PaperSize>("A4");
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    html: string;
    orientation: PageOrientation;
    paperSize: PaperSize;
    render: (orientation: PageOrientation, paperSize: PaperSize) => Promise<string> | string;
  } | null>(null);
  const deepLinkHandledRef = useRef("");

  // Create & Edit Project state (Student)
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDocType, setNewDocType] = useState("Skripsi");
  const [newAcadYear, setNewAcadYear] = useState(() => getDefaultAcademicYear());
  const [editingProject, setEditingProject] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDocType, setEditDocType] = useState("Skripsi");
  const [editAcadYear, setEditAcadYear] = useState("");

  // Dean decision form state
  const [decProjectId, setDecProjectId] = useState("");
  const [decKind, setDecKind] = useState<
    "assign_both" | "replace_p1" | "replace_p2" | "replace_both"
  >("assign_both");
  const [decNumber, setDecNumber] = useState("");
  const [decP1, setDecP1] = useState("");
  const [decP2, setDecP2] = useState("");
  const [decReason, setDecReason] = useState("");
  const [decEffectiveAt, setDecEffectiveAt] = useState(() => toLocalDateTimeInput());
  const [decRepeatStage, setDecRepeatStage] = useState<"" | "1" | "2">("");
  const [decFile, setDecFile] = useState<File | null>(null);

  // Super Admin: Settings, Templates, Reminders, Audit Logs & Dean permission
  const [deanUserId, setDeanUserId] = useState("");
  const [deanNote, setDeanNote] = useState("SK Dekan FH UM Kendari");
  const [deanValidUntil, setDeanValidUntil] = useState("");
  const [cfgDocTypes, setCfgDocTypes] = useState("");
  const [cfgS1Prefix, setCfgS1Prefix] = useState("LAP-B1/FH-UMK");
  const [cfgS2Prefix, setCfgS2Prefix] = useState("LAP-B2/FH-UMK");
  const [cfgCertPrefix, setCfgCertPrefix] = useState("SK-BIMB/FH-UMK");
  const [cfgHideNim, setCfgHideNim] = useState(true);
  const [cfgRequireAdminCheck, setCfgRequireAdminCheck] = useState(true);
  const [cfgMaxMb, setCfgMaxMb] = useState(20);
  const [tplDraft, setTplDraft] = useState<GuidanceTemplatesConfig>(DEFAULT_GUIDANCE_TEMPLATES);
  const [tplChecklistRaw, setTplChecklistRaw] = useState(
    DEFAULT_GUIDANCE_TEMPLATES.admin_checklist_items.join("\n"),
  );
  const [remProjectId, setRemProjectId] = useState("");
  const [remTarget, setRemTarget] = useState<
    "student" | "pembimbing_1" | "pembimbing_2" | "dekan" | "all_participants"
  >("all_participants");
  const [remTitle, setRemTitle] = useState("Pengingat Progres E-Bimbingan");
  const [remMessage, setRemMessage] = useState("");
  const [auditLogs, setAuditLogs] = useState<
    Awaited<ReturnType<typeof getEbimbinganAuditLogs>>["logs"]
  >([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);

  // Project Detail sub-states
  const [activeStageTab, setActiveStageTab] = useState<1 | 2>(1);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [upMode, setUpMode] = useState<"new" | string>("new");
  const [upTitle, setUpTitle] = useState("");
  const [upCategory, setUpCategory] = useState("naskah");
  const [upNote, setUpNote] = useState("");
  const [upFile, setUpFile] = useState<File | null>(null);

  // Lecturer session & validation forms
  const [sessDate, setSessDate] = useState(() => toLocalDateTimeInput());
  const [sessTopic, setSessTopic] = useState("");
  const [sessNotes, setSessNotes] = useState("");
  const [sessVersionId, setSessVersionId] = useState<string>("");
  const [valSummary, setValSummary] = useState("");

  // Certificate admin controls & checklist
  const [certDocNum, setCertDocNum] = useState("");
  const [certCheckedItems, setCertCheckedItems] = useState<string[]>([]);
  const [certVerifyNote, setCertVerifyNote] = useState("");
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [finalNote, setFinalNote] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const [ov, lh] = await Promise.all([
        fetchOverview(),
        fetchLetterhead().catch(() => ({ letterhead: null })),
      ]);
      setOverview(ov);
      setLetterhead(lh.letterhead);

      if (ov.schemaReady && ov.settings) {
        setCfgDocTypes(parseDocTypes(ov.settings.document_types).join(", "));
        setCfgS1Prefix(ov.settings.stage1_report_prefix);
        setCfgS2Prefix(ov.settings.stage2_report_prefix);
        setCfgCertPrefix(ov.settings.certificate_prefix);
        setCfgHideNim(ov.settings.hide_nim_on_qr);
        setCfgRequireAdminCheck(ov.settings.require_admin_check);
        setCfgMaxMb(ov.settings.max_file_mb);
        const types = parseDocTypes(ov.settings.document_types);
        if (types[0]) setNewDocType(types[0]);
      }
      if (ov.schemaReady && ov.templates) {
        const norm = normalizeTemplatesConfig(ov.templates);
        setTplDraft(norm);
        setTplChecklistRaw(norm.admin_checklist_items.join("\n"));
      }

      if (!roleTabInitRef.current) {
        roleTabInitRef.current = true;
        if (ov.capabilities.isSuperAdmin) setRoleTab("super_admin");
        else if (ov.capabilities.isDean) setRoleTab("dekan");
        else if (ov.capabilities.isLecturer) setRoleTab("lecturer");
        else if (ov.capabilities.isStudent) setRoleTab("student");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Modul E-Bimbingan belum dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [fetchLetterhead, fetchOverview]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loadDetail = useCallback(
    async (projectId: string, preferredStage?: 1 | 2) => {
      setLoadingDetail(true);
      setErrorMsg("");
      try {
        const res = await fetchDetail({ data: { projectId } });
        setDetail(res);
        setSelectedProjectId(projectId);
        setEditingProject(false);
        setUpMode("new");
        setEditTitle(res.project.title);
        setEditDocType(res.project.document_type);
        setEditAcadYear(res.project.academic_year);

        const existingCert = res.reports.find(
          (r) => r.report_type === "completion_certificate" && r.status !== "revoked",
        );
        setCertDocNum(existingCert?.document_number ?? "");

        const activeP1 = res.assignments.find(
          (a) => a.stage_number === 1 && isAssignmentActiveAt(a),
        );
        const activeP2 = res.assignments.find(
          (a) => a.stage_number === 2 && isAssignmentActiveAt(a),
        );
        const stage2Unlocked = resolveStageAccess(res.stages as GuidanceStageRecord[], 2).allowed;
        const stage1Validated = res.stages.some(
          (s) => s.stage_number === 1 && s.status === "validated",
        );
        const autoStage: 1 | 2 =
          activeP2?.lecturer_id === userId && activeP1?.lecturer_id !== userId
            ? 2
            : stage2Unlocked && stage1Validated
              ? 2
              : 1;
        const preferStage: 1 | 2 = preferredStage ?? autoStage;
        setActiveStageTab(preferStage);
        const stageVer = res.versions.find((v) =>
          res.documents.some((d) => d.id === v.document_id && d.stage_number === preferStage),
        );
        const latestVer = stageVer ?? res.versions[0];
        if (latestVer) {
          setSelectedVersionId(latestVer.id);
          setSessVersionId(latestVer.id);
        } else {
          setSelectedVersionId(null);
          setSessVersionId("");
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Detail proyek belum dapat dimuat.");
      } finally {
        setLoadingDetail(false);
      }
    },
    [fetchDetail, userId],
  );

  const availableRoleTabs = useMemo(() => {
    if (!overview?.schemaReady) return [] as Array<{ key: RoleTab; label: string }>;
    const tabs: Array<{ key: RoleTab; label: string }> = [];
    if (overview.capabilities.isStudent) tabs.push({ key: "student", label: "Mahasiswa" });
    if (
      overview.capabilities.isLecturer ||
      overview.projects.some(
        (p) => p.myRoles.includes("pembimbing_1") || p.myRoles.includes("pembimbing_2"),
      )
    ) {
      tabs.push({ key: "lecturer", label: "Dosen Pembimbing" });
    }
    if (overview.capabilities.isDean) tabs.push({ key: "dekan", label: "Panel Dekan" });
    if (overview.capabilities.isSuperAdmin) tabs.push({ key: "super_admin", label: "Super Admin" });
    return tabs;
  }, [overview]);

  useEffect(() => {
    if (availableRoleTabs.length > 0 && !availableRoleTabs.some((t) => t.key === roleTab)) {
      const first = availableRoleTabs[0];
      if (first) setRoleTab(first.key);
    }
  }, [availableRoleTabs, roleTab]);

  useEffect(() => {
    if (!overview?.schemaReady || !initialProjectId) return;
    const targetKey = `${initialProjectId}:${initialStage ?? ""}`;
    if (deepLinkHandledRef.current === targetKey) return;
    const targetProj = overview.projects.find((p) => p.id === initialProjectId);
    if (!targetProj) return;
    deepLinkHandledRef.current = targetKey;
    if (targetProj.student_id === userId && availableRoleTabs.some((t) => t.key === "student")) {
      setRoleTab("student");
    } else if (
      (targetProj.myRoles.includes("pembimbing_1") ||
        targetProj.myRoles.includes("pembimbing_2")) &&
      availableRoleTabs.some((t) => t.key === "lecturer")
    ) {
      setRoleTab("lecturer");
    }
    void loadDetail(initialProjectId, initialStage);
  }, [availableRoleTabs, initialProjectId, initialStage, loadDetail, overview, userId]);

  const filteredProjects = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLocaleLowerCase("id-ID");
    return overview.projects.filter((p) => {
      if (roleTab === "student" && p.student_id !== userId) return false;
      if (roleTab === "lecturer") {
        if (!p.myRoles.includes("pembimbing_1") && !p.myRoles.includes("pembimbing_2")) {
          return false;
        }
        if (lecturerFilter === "p1" && !p.myRoles.includes("pembimbing_1")) return false;
        if (lecturerFilter === "p2" && !p.myRoles.includes("pembimbing_2")) return false;
        if (
          lecturerFilter === "completed" &&
          p.status !== "completed" &&
          p.status !== "certified"
        ) {
          return false;
        }
      }
      if (!q) return true;
      return `${p.title} ${p.student_name} ${p.student_nim ?? ""} ${p.document_type}`
        .toLocaleLowerCase("id-ID")
        .includes(q);
    });
  }, [lecturerFilter, overview, roleTab, searchQuery, userId]);

  useEffect(() => {
    setProjectPage(1);
  }, [lecturerFilter, roleTab, searchQuery]);

  const projectsPerPage = 10;
  const totalProjectPages = Math.max(1, Math.ceil(filteredProjects.length / projectsPerPage));
  const safeProjectPage = Math.min(projectPage, totalProjectPages);
  const paginatedProjects = useMemo(() => {
    const start = (safeProjectPage - 1) * projectsPerPage;
    return filteredProjects.slice(start, start + projectsPerPage);
  }, [filteredProjects, safeProjectPage]);

  const docTypes = useMemo(
    () => parseDocTypes(overview?.settings?.document_types),
    [overview?.settings?.document_types],
  );

  async function refreshBoth(projectId?: string | null) {
    await loadAll();
    const pid = projectId ?? selectedProjectId;
    if (pid) await loadDetail(pid);
  }

  async function handleCreateProject(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fnCreateProject({
        data: {
          title: newTitle,
          document_type: newDocType,
          academic_year: newAcadYear,
        },
      });
      setNewTitle("");
      setCreateProjectOpen(false);
      setStatusMsg(
        "Proyek tugas akhir berhasil diajukan. Menunggu penetapan pembimbing oleh Dekan.",
      );
      await refreshBoth(res.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Proyek gagal dibuat.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateProject(event: React.FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnUpdateProject({
        data: {
          project_id: detail.project.id,
          title: editTitle,
          document_type: editDocType,
          academic_year: editAcadYear,
        },
      });
      setEditingProject(false);
      setStatusMsg("Pengajuan proyek bimbingan berhasil diperbarui.");
      await refreshBoth(detail.project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Perubahan proyek gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleWithdrawProject(projectId: string, title: string) {
    const ok = await confirmAction("Tarik Pengajuan Proyek Bimbingan?", {
      description: `Pengajuan "${title}" akan ditarik dan dipindahkan ke arsip; riwayatnya tetap tersimpan.`,
      confirmLabel: "Tarik Pengajuan",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnWithdrawProject({ data: { project_id: projectId } });
      setDetail(null);
      setSelectedProjectId(null);
      setStatusMsg("Pengajuan proyek awal berhasil ditarik.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pengajuan proyek gagal ditarik.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveProject(projectId: string, title: string, archive: boolean) {
    const ok = await confirmAction(
      archive ? "Arsipkan Proyek Bimbingan?" : "Pulihkan Proyek dari Arsip?",
      {
        description: archive
          ? `Proyek "${title}" akan dipindahkan ke arsip fakultas.`
          : `Proyek "${title}" akan dipulihkan dari arsip ke daftar aktif.`,
        confirmLabel: archive ? "Arsipkan Proyek" : "Pulihkan Proyek",
        destructive: false,
      },
    );
    if (!ok) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnArchiveProject({ data: { project_id: projectId, archive } });
      setStatusMsg(
        archive
          ? "Proyek bimbingan berhasil diarsipkan."
          : "Proyek berhasil dipulihkan dari arsip.",
      );
      await refreshBoth(selectedProjectId === projectId ? projectId : null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Status arsip proyek gagal diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  async function handleIssueDecision(event: React.FormEvent) {
    event.preventDefault();
    if (!decProjectId) {
      setErrorMsg("Pilih proyek mahasiswa terlebih dahulu.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const decisionFilePayload = decFile ? await filePayload(decFile, decFile.name) : undefined;
      const res = await fnIssueDecision({
        data: {
          project_id: decProjectId,
          decision_number: decNumber.trim(),
          decision_kind: decKind,
          pembimbing_1_id: decKind === "replace_p2" ? null : decP1 || null,
          pembimbing_2_id: decKind === "replace_p1" ? null : decP2 || null,
          reason: decReason,
          effective_at: new Date(decEffectiveAt).toISOString(),
          repeat_stage: decRepeatStage === "1" ? 1 : decRepeatStage === "2" ? 2 : null,
          decision_file: decisionFilePayload
            ? {
                file_name: decisionFilePayload.filename,
                mime_type: decisionFilePayload.mime,
                file_base64: decisionFilePayload.base64,
              }
            : undefined,
        },
      });
      setDecNumber("");
      setDecReason("");
      setDecRepeatStage("");
      setDecFile(null);
      setStatusMsg(
        res.executed
          ? "Keputusan Dekan tercatat dan penugasan pembimbing langsung diaktifkan."
          : "Keputusan Dekan tercatat dan dijadwalkan berlaku pada tanggal efektif yang dipilih.",
      );
      await refreshBoth(decProjectId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Keputusan Dekan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExecuteDecision(decisionId: string) {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnExecuteDecision({ data: { decision_id: decisionId } });
      setStatusMsg("Keputusan Dekan berhasil dieksekusi.");
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Keputusan belum dapat dieksekusi.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncDueDecisions() {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fnSyncDueDecisions();
      await refreshBoth();
      if (res.failed.length > 0) {
        setErrorMsg(
          `Keputusan belum dapat diaktifkan: ${res.failed.map((d) => d.decision_number).join(", ")}. Periksa penugasan dan status proyek, lalu coba kembali.`,
        );
      }
      setStatusMsg(
        res.activated > 0
          ? `${res.activated} keputusan Dekan terjadwal telah diaktifkan.`
          : res.failed.length > 0
            ? "Tidak ada keputusan baru yang berhasil diaktifkan."
            : "Belum ada keputusan terjadwal yang memasuki tanggal efektif.",
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sinkronisasi keputusan gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelDecision(decisionId: string, decNumberLabel: string) {
    const reason = await promptInput(`Batalkan Keputusan Terjadwal ${decNumberLabel}?`, {
      description:
        "Keputusan terjadwal yang belum berlaku efektif akan dibatalkan tanpa mengubah penugasan aktif saat ini.",
      placeholder: "Tuliskan alasan pembatalan keputusan (minimal 3 karakter)…",
    });
    if (!reason || reason.trim().length < 3) {
      if (reason !== null) setErrorMsg("Alasan pembatalan minimal 3 karakter.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnCancelDecision({ data: { decision_id: decisionId, reason: reason.trim() } });
      setStatusMsg(`Keputusan ${decNumberLabel} berhasil dibatalkan.`);
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Keputusan belum dapat dibatalkan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGrantDean(active: boolean, targetId?: string) {
    const uid = targetId ?? deanUserId;
    if (!uid) {
      setErrorMsg("Pilih akun portal terlebih dahulu.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnSetDeanPerm({
        data: {
          user_id: uid,
          is_active: active,
          valid_until: deanValidUntil ? new Date(deanValidUntil).toISOString() : null,
          note: deanNote,
        },
      });
      setStatusMsg(active ? "Kewenangan Dekan diaktifkan." : "Kewenangan Dekan dinonaktifkan.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Kewenangan Dekan gagal diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleActivation(nextEnabled: boolean) {
    const ok = await confirmAction(
      nextEnabled
        ? "Aktifkan Menu E-Bimbingan untuk Mahasiswa & Dosen?"
        : "Nonaktifkan Menu Publik E-Bimbingan?",
      {
        description: nextEnabled
          ? "Setelah diaktifkan, seluruh Mahasiswa dan Dosen dapat melihat menu E-Bimbingan Tugas Akhir di dashboard mereka."
          : "Menu E-Bimbingan akan disembunyikan sementara dari Mahasiswa dan Dosen tanpa menghapus tabel maupun data bimbingan.",
        confirmLabel: nextEnabled ? "Aktifkan untuk Umum" : "Nonaktifkan Menu",
        destructive: !nextEnabled,
      },
    );
    if (!ok) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnSetActivation({ data: { enabled: nextEnabled } });
      setStatusMsg(
        nextEnabled
          ? "Menu E-Bimbingan Tugas Akhir sekarang aktif untuk Mahasiswa & Dosen."
          : "Menu E-Bimbingan Tugas Akhir dinonaktifkan untuk umum (tetap tersedia bagi Super Admin & Dekan).",
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Status aktivasi modul gagal diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(event: React.FormEvent) {
    event.preventDefault();
    const list = cfgDocTypes
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) {
      setErrorMsg("Minimal harus ada satu jenis dokumen.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnUpdateSettings({
        data: {
          document_types: list,
          stage1_report_prefix: cfgS1Prefix,
          stage2_report_prefix: cfgS2Prefix,
          certificate_prefix: cfgCertPrefix,
          hide_nim_on_qr: cfgHideNim,
          max_file_mb: cfgMaxMb,
          require_admin_check: cfgRequireAdminCheck,
        },
      });
      setStatusMsg("Pengaturan sistem E-Bimbingan berhasil disimpan.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pengaturan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTemplates(event: React.FormEvent) {
    event.preventDefault();
    const checklist = tplChecklistRaw
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    if (checklist.length === 0) {
      setErrorMsg("Minimal harus ada satu item checklist kelengkapan surat.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnSaveTemplates({
        data: {
          ...tplDraft,
          admin_checklist_items: checklist,
        },
      });
      setStatusMsg("Template laporan, surat keterangan, dan format penomoran berhasil disimpan.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Template gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendReminder(event: React.FormEvent) {
    event.preventDefault();
    if (!remProjectId || !remMessage.trim()) {
      setErrorMsg("Pilih proyek dan tuliskan pesan pengingat.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fnSendReminder({
        data: {
          project_id: remProjectId,
          target: remTarget,
          title: remTitle,
          message: remMessage.trim(),
        },
      });
      setRemMessage("");
      setStatusMsg(`Pengingat E-Bimbingan berhasil dikirim ke ${res.sentCount} penerima.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pengingat gagal dikirim.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadDoc(event: React.FormEvent) {
    event.preventDefault();
    if (!detail || !upFile) {
      setErrorMsg("Pilih berkas PDF, DOC, atau DOCX terlebih dahulu.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const payload = await filePayload(upFile, upFile.name);
      const existingDoc = upMode !== "new" ? detail.documents.find((d) => d.id === upMode) : null;
      const res = await fnUploadDoc({
        data: {
          project_id: detail.project.id,
          stage_number: activeStageTab,
          document_id: existingDoc ? existingDoc.id : undefined,
          category: existingDoc ? existingDoc.category : upCategory,
          title: existingDoc ? existingDoc.title : upTitle || upFile.name,
          note: upNote,
          file_name: payload.filename,
          mime_type: payload.mime,
          file_base64: payload.base64,
        },
      });
      setUpTitle("");
      setUpNote("");
      setUpFile(null);
      setSelectedVersionId(res.version.id);
      setStatusMsg(
        `Dokumen versi ${res.version.version_number} berhasil diunggah tanpa menimpa versi lama.`,
      );
      await refreshBoth(detail.project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Dokumen gagal diunggah.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordSession(event: React.FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnRecordSession({
        data: {
          project_id: detail.project.id,
          stage_number: activeStageTab,
          session_date: new Date(sessDate).toISOString(),
          topic: sessTopic,
          notes: sessNotes,
          document_version_id: sessVersionId || selectedVersionId || null,
        },
      });
      setSessTopic("");
      setSessNotes("");
      setStatusMsg(`Riwayat konsultasi Tahap ${activeStageTab} berhasil dicatat.`);
      await loadDetail(detail.project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sesi konsultasi gagal dicatat.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteSession(sessionId: string, topic: string) {
    if (!detail) return;
    const ok = await confirmAction("Hapus Catatan Sesi Konsultasi?", {
      description: `Catatan sesi "${topic}" akan dihapus dari riwayat tahap berjalan.`,
      confirmLabel: "Hapus Sesi",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnDeleteSession({ data: { session_id: sessionId } });
      setStatusMsg("Catatan sesi konsultasi berhasil dihapus.");
      await loadDetail(detail.project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Catatan sesi belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }

  async function handleValidateStage() {
    if (!detail) return;
    if (!valSummary.trim()) {
      setErrorMsg("Isi ringkasan hasil validasi tahap terlebih dahulu.");
      return;
    }
    const stageDocIds = new Set(
      detail.documents.filter((d) => d.stage_number === activeStageTab).map((d) => d.id),
    );
    const stageVersionIds = new Set(
      detail.versions.filter((v) => stageDocIds.has(v.document_id)).map((v) => v.id),
    );
    const openAnnCount = detail.annotations.filter(
      (a) => stageVersionIds.has(a.version_id) && a.status === "open",
    ).length;

    const ok = await confirmAction(`Validasi Penyelesaian Tahap ${activeStageTab}?`, {
      description:
        (openAnnCount > 0
          ? `Perhatian: masih ada ${openAnnCount} catatan revisi berstatus Terbuka pada Tahap ${activeStageTab}. `
          : "") +
        (activeStageTab === 1
          ? "Laporan Tahap 1 akan diterbitkan secara otomatis dan Tahap 2 (Pembimbing 2) akan dibuka."
          : "Laporan Tahap 2 akan diterbitkan secara otomatis dan mahasiswa dapat mengajukan Surat Keterangan Bimbingan."),
      confirmLabel: `Validasi Tahap ${activeStageTab}`,
      destructive: false,
    });
    if (!ok) return;

    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnValidateStage({
        data: {
          project_id: detail.project.id,
          stage_number: activeStageTab,
          summary: valSummary.trim(),
        },
      });
      setValSummary("");
      setStatusMsg(
        `Tahap ${activeStageTab} berhasil divalidasi dan Laporan Hasil Bimbingan Tahap ${activeStageTab} telah diterbitkan.`,
      );
      await refreshBoth(detail.project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Validasi tahap gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function ensureEbimbinganLetterhead(): Promise<Letterhead | null> {
    if (letterhead) return letterhead;
    try {
      const lh = await fetchLetterhead();
      setLetterhead(lh.letterhead);
      return lh.letterhead;
    } catch {
      return null;
    }
  }

  async function handlePrintStageReport(report: GuidanceReportRow) {
    const activeKop = await ensureEbimbinganLetterhead();
    const html = await buildStageReportHtml({
      report,
      letterhead: activeKop,
      origin: window.location.origin,
      templates: overview?.templates,
      orientation: reportOrientation,
      paperSize: reportPaperSize,
    });
    printHtmlDocument(html);
  }

  async function handlePreviewStageReport(report: GuidanceReportRow) {
    const activeKop = await ensureEbimbinganLetterhead();
    const render = (orientation: PageOrientation, paperSize: PaperSize) =>
      buildStageReportHtml({
        report,
        letterhead: activeKop,
        origin: window.location.origin,
        templates: overview?.templates,
        orientation,
        paperSize,
      });
    const html = await render(reportOrientation, reportPaperSize);
    setPreviewDoc({
      title: `Laporan Tahap ${report.stage_number ?? 1} — ${report.document_number}`,
      html,
      orientation: reportOrientation,
      paperSize: reportPaperSize,
      render,
    });
  }

  async function handleDownloadStageReport(report: GuidanceReportRow) {
    const activeKop = await ensureEbimbinganLetterhead();
    const html = await buildStageReportHtml({
      report,
      letterhead: activeKop,
      origin: window.location.origin,
      templates: overview?.templates,
      orientation: reportOrientation,
      paperSize: reportPaperSize,
    });
    await downloadHtmlDocument(html, `Laporan-Tahap-${report.stage_number ?? 1}.html`);
  }

  async function handlePrintCertificate(report: GuidanceReportRow) {
    if (!detail) return;
    const activeKop = await ensureEbimbinganLetterhead();
    const sigs = detail.signatures.filter((s) => s.report_id === report.id);
    const html = await buildCompletionCertificateHtml({
      report,
      signatures: sigs,
      letterhead: activeKop,
      origin: window.location.origin,
      templates: overview?.templates,
      orientation: reportOrientation,
      paperSize: reportPaperSize,
    });
    printHtmlDocument(html);
  }

  async function handlePreviewCertificate(report: GuidanceReportRow) {
    if (!detail) return;
    const activeKop = await ensureEbimbinganLetterhead();
    const sigs = detail.signatures.filter((s) => s.report_id === report.id);
    const render = (orientation: PageOrientation, paperSize: PaperSize) =>
      buildCompletionCertificateHtml({
        report,
        signatures: sigs,
        letterhead: activeKop,
        origin: window.location.origin,
        templates: overview?.templates,
        orientation,
        paperSize,
      });
    const html = await render(reportOrientation, reportPaperSize);
    setPreviewDoc({
      title: `Surat Keterangan Bimbingan — ${report.document_number}`,
      html,
      orientation: reportOrientation,
      paperSize: reportPaperSize,
      render,
    });
  }

  async function handleDownloadCertificateDraft(report: GuidanceReportRow) {
    if (!detail) return;
    const activeKop = await ensureEbimbinganLetterhead();
    const sigs = detail.signatures.filter((s) => s.report_id === report.id);
    const html = await buildCompletionCertificateHtml({
      report,
      signatures: sigs,
      letterhead: activeKop,
      origin: window.location.origin,
      templates: overview?.templates,
      orientation: reportOrientation,
      paperSize: reportPaperSize,
    });
    await downloadHtmlDocument(
      html,
      `Draf-Surat-Keterangan-${report.document_number.replace(/[^a-zA-Z0-9_-]/g, "_")}.html`,
    );
  }

  async function buildCurrentControlCardHtml(
    orientation: PageOrientation = reportOrientation,
    paperSize: PaperSize = reportPaperSize,
    kopOverride?: Letterhead | null,
  ): Promise<string | null> {
    if (!detail) return null;
    const activeKop = kopOverride !== undefined ? kopOverride : await ensureEbimbinganLetterhead();
    const currentP1 = detail.assignments.find(
      (a) => a.stage_number === 1 && isAssignmentActiveAt(a),
    );
    const currentP2 = detail.assignments.find(
      (a) => a.stage_number === 2 && isAssignmentActiveAt(a),
    );
    const ovProj = overview?.projects.find((p) => p.id === detail.project.id);
    return buildGuidanceControlCardHtml({
      project: {
        ...detail.project,
        study_program_name: ovProj?.study_program_name ?? "Ilmu Hukum",
      },
      pembimbing1Name: currentP1?.lecturer_name ?? "Belum ditetapkan",
      pembimbing2Name: currentP2?.lecturer_name ?? "Belum ditetapkan",
      sessions: detail.sessions,
      documents: detail.documents,
      versions: detail.versions,
      annotations: detail.annotations,
      decisions: detail.decisions,
      letterhead: activeKop,
      origin: window.location.origin,
      orientation,
      paperSize,
    });
  }

  async function handlePrintControlCard() {
    const html = await buildCurrentControlCardHtml();
    if (html) printHtmlDocument(html);
  }

  async function handlePreviewControlCard() {
    if (!detail) return;
    const activeKop = await ensureEbimbinganLetterhead();
    const render = (orientation: PageOrientation, paperSize: PaperSize) =>
      buildCurrentControlCardHtml(orientation, paperSize, activeKop).then((h) => h ?? "");
    const html = await render(reportOrientation, reportPaperSize);
    if (html) {
      setPreviewDoc({
        title: `Kartu Kontrol Bimbingan — ${detail.project.student_name}`,
        html,
        orientation: reportOrientation,
        paperSize: reportPaperSize,
        render,
      });
    }
  }

  async function handleExportWorkbook() {
    if (!overview) return;
    await exportGuidanceMonitoringWorkbook({
      projects: overview.projects,
      workloads: overview.lecturerWorkloads,
      reports: overview.reports,
    });
    setStatusMsg("Rekap E-Bimbingan (.xlsx) berhasil diunduh.");
  }

  async function handleRequestCertificate() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnRequestCert({ data: { project_id: detail.project.id } });
      setStatusMsg("Pengajuan Surat Keterangan Telah Melaksanakan Bimbingan berhasil dikirim.");
      await refreshBoth(detail.project.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pengajuan surat gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePrepareCert(reportId: string, defaultNum: string) {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnPrepareCert({
        data: {
          report_id: reportId,
          document_number: certDocNum.trim() || defaultNum,
          checked_items: certCheckedItems,
          verification_note: certVerifyNote.trim(),
        },
      });
      setCertCheckedItems([]);
      setCertVerifyNote("");
      setStatusMsg(
        "Verifikasi kelengkapan & daftar 3 penandatangan (P1, P2, Dekan) telah disiapkan.",
      );
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menyiapkan pengesahan surat.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmSignature(
    reportId: string,
    partyRole: "pembimbing_1" | "pembimbing_2" | "dekan",
  ) {
    const ok = await confirmAction("Konfirmasi Tanda Tangan Manual?", {
      description:
        "Pastikan Anda telah membubuhkan tanda tangan basah/manual pada dokumen cetak Surat Keterangan Bimbingan ini.",
      confirmLabel: "Konfirmasi Sudah Menandatangani",
      destructive: false,
    });
    if (!ok) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnConfirmSig({
        data: { report_id: reportId, party_role: partyRole, note: "Dikonfirmasi via E-Bimbingan" },
      });
      setStatusMsg("Konfirmasi tanda tangan Anda berhasil dicatat.");
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Konfirmasi tanda tangan gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadScan(reportId: string) {
    if (!scanFile) {
      setErrorMsg("Pilih berkas PDF hasil pindai terlebih dahulu.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const payload = await filePayload(scanFile, scanFile.name);
      await fnUploadScan({
        data: {
          report_id: reportId,
          file_name: payload.filename,
          mime_type: payload.mime,
          file_base64: payload.base64,
        },
      });
      setScanFile(null);
      setStatusMsg("PDF hasil pindai yang telah ditandatangani berhasil diunggah.");
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "PDF pindai gagal diunggah.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalizeCert(reportId: string) {
    const ok = await confirmAction("Sahkan & Arsipkan Surat Keterangan Final?", {
      description:
        "Setelah disahkan, surat akan berstatus VALID untuk verifikasi QR publik dan dapat diunduh mahasiswa.",
      confirmLabel: "Sahkan & Arsipkan",
      destructive: false,
    });
    if (!ok) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnFinalizeCert({ data: { report_id: reportId, admin_note: finalNote } });
      setFinalNote("");
      setStatusMsg("Surat Keterangan Bimbingan telah resmi disahkan dan diarsipkan.");
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Finalisasi surat gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadSignedCert(projectId: string, filePath: string, docNum: string) {
    try {
      const res = await fnGetSignedUrl({ data: { project_id: projectId, file_path: filePath } });
      const response = await fetch(res.url);
      if (!response.ok) throw new Error("Dokumen belum dapat diunduh. Silakan coba kembali.");
      await deliverFile(
        await response.blob(),
        `Surat-Keterangan-${docNum.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unduhan PDF final belum tersedia.");
    }
  }

  async function handleDownloadDecisionFile(projectId: string, filePath: string, decNum: string) {
    try {
      const res = await fnGetSignedUrl({ data: { project_id: projectId, file_path: filePath } });
      const response = await fetch(res.url);
      if (!response.ok) throw new Error("Dokumen belum dapat diunduh. Silakan coba kembali.");
      await deliverFile(
        await response.blob(),
        `SK-Dekan-${decNum.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lampiran SK Dekan belum dapat diunduh.");
    }
  }

  async function handleRevokeReport(reportId: string, docNum: string) {
    const reason = await promptInput(`Batalkan Dokumen ${docNum}?`, {
      description:
        "Dokumen yang dibatalkan akan tampil sebagai DIBATALKAN pada halaman verifikasi QR publik.",
      placeholder: "Tuliskan alasan pembatalan (minimal 5 karakter)…",
    });
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) setErrorMsg("Alasan pembatalan minimal 5 karakter.");
      return;
    }
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await fnRevokeReport({ data: { report_id: reportId, reason } });
      setStatusMsg(`Dokumen ${docNum} berhasil dibatalkan.`);
      await refreshBoth();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pembatalan dokumen gagal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadAuditLogs() {
    setLoadingAuditLogs(true);
    setErrorMsg("");
    try {
      const res = await fnFetchAuditLogs();
      setAuditLogs(res.logs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Log aktivitas belum dapat dimuat.");
    } finally {
      setLoadingAuditLogs(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <RefreshCw className="size-4 animate-spin" />
        Memuat ruang kerja E-Bimbingan Tugas Akhir…
      </div>
    );
  }

  if (overview && !overview.schemaReady) {
    return (
      <section role="alert" className="space-y-3 py-6">
        <h2 className="text-lg font-bold">E-Bimbingan belum siap digunakan</h2>
        <p className="text-sm text-muted-foreground">
          Pemeriksaan penyimpanan dan akses dokumen belum berhasil. Data bimbingan tetap tersimpan.
        </p>
        <Button type="button" variant="outline" onClick={() => void loadAll()}>
          <RefreshCw className="size-4" /> Periksa Kembali
        </Button>
      </section>
    );
  }

  if (!overview || !overview.capabilities.canAccess) {
    return (
      <div role="alert" className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        Akun Anda tidak memiliki akses ke modul E-Bimbingan Tugas Akhir.
      </div>
    );
  }

  const renderProjectDetail = () => {
    if (!detail) return null;
    const s1Access = resolveStageAccess(detail.stages as GuidanceStageRecord[], 1);
    const s2Access = resolveStageAccess(detail.stages as GuidanceStageRecord[], 2);
    const activeStageAccess = activeStageTab === 1 ? s1Access : s2Access;

    const currentP1 = detail.assignments.find(
      (a) => a.stage_number === 1 && isAssignmentActiveAt(a),
    );
    const currentP2 = detail.assignments.find(
      (a) => a.stage_number === 2 && isAssignmentActiveAt(a),
    );
    const isOwnerStudent = detail.project.student_id === userId;
    const isActiveStageSupervisor =
      (activeStageTab === 1 && currentP1?.lecturer_id === userId) ||
      (activeStageTab === 2 && currentP2?.lecturer_id === userId);

    const stageDocs = detail.documents.filter((d) => d.stage_number === activeStageTab);
    const stageVersions = detail.versions.filter((v) =>
      stageDocs.some((d) => d.id === v.document_id),
    );
    const selectedVersion =
      stageVersions.find((v) => v.id === selectedVersionId) ?? stageVersions[0] ?? null;

    const stageSessions = detail.sessions.filter((s) => s.stage_number === activeStageTab);
    const currentStageRow = [...detail.stages]
      .filter((s) => s.stage_number === activeStageTab)
      .sort((a, b) => b.cycle - a.cycle)[0];
    const currentStage1 = [...detail.stages]
      .filter((s) => s.stage_number === 1)
      .sort((a, b) => b.cycle - a.cycle)[0];
    const currentStage2 = [...detail.stages]
      .filter((s) => s.stage_number === 2)
      .sort((a, b) => b.cycle - a.cycle)[0];
    const currentCycleDocs = stageDocs.filter((d) => d.cycle === currentStageRow?.cycle);

    const stageRoom = detail.rooms.find((r) => r.stage_number === activeStageTab) ?? null;
    const roomMessages = stageRoom ? detail.messages.filter((m) => m.room_id === stageRoom.id) : [];
    const ovProject = overview.projects.find((p) => p.id === detail.project.id);

    const stage1Reports = detail.reports.filter((r) => r.report_type === "stage_1");
    const stage2Reports = detail.reports.filter((r) => r.report_type === "stage_2");
    const completionCert = detail.reports.find(
      (r) => r.report_type === "completion_certificate" && r.status !== "revoked",
    );
    const certEligibility = canRequestCompletionCertificate(detail.stages as GuidanceStageRecord[]);
    const certSigs = completionCert
      ? detail.signatures.filter((s) => s.report_id === completionCert.id)
      : [];
    const certFinalizeCheck = completionCert
      ? canFinalizeCompletionCertificate({
          signatures: certSigs,
          signedFilePath: completionCert.signed_file_path,
        })
      : { canFinalize: false, missing: [] };

    const progressSteps = [
      { label: "Pengajuan", done: true },
      { label: "Penetapan Dekan", done: detail.project.status !== "awaiting_assignment" },
      {
        label: "Tahap 1 (P1)",
        done: currentStage1?.status === "validated",
      },
      {
        label: "Tahap 2 (P2)",
        done: currentStage2?.status === "validated",
      },
      { label: "Surat Keterangan Sah", done: detail.project.status === "certified" },
    ];

    return (
      <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{detail.project.document_type}</Badge>
              <Badge>{projectStatusLabel[detail.project.status] ?? detail.project.status}</Badge>
              {detail.project.academic_year && (
                <span className="text-xs text-muted-foreground">
                  TA {detail.project.academic_year}
                </span>
              )}
            </div>
            <h3 className="text-lg font-bold leading-snug">{detail.project.title}</h3>
            <p className="text-xs text-muted-foreground">
              Mahasiswa: <strong>{detail.project.student_name}</strong>{" "}
              {detail.project.student_nim ? `(NIM ${detail.project.student_nim})` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handlePreviewControlCard}>
              <Eye className="size-3.5" />
              Pratinjau
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handlePrintControlCard}>
              <Printer className="size-3.5" />
              Kartu Kontrol
            </Button>
            {overview.capabilities.isSuperAdmin &&
              (canArchiveGuidanceProject(detail.project.status) ||
                detail.project.status === "archived") && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void handleArchiveProject(
                      detail.project.id,
                      detail.project.title,
                      detail.project.status !== "archived",
                    )
                  }
                >
                  {detail.project.status === "archived" ? (
                    <>
                      <ArchiveRestore className="size-3.5" />
                      Pulihkan dari Arsip
                    </>
                  ) : (
                    <>
                      <Archive className="size-3.5" />
                      Arsipkan Proyek
                    </>
                  )}
                </Button>
              )}
            {isOwnerStudent && detail.project.status === "awaiting_assignment" && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingProject((v) => !v)}
                >
                  <Pencil className="size-3.5" />
                  {editingProject ? "Batal Ubah" : "Ubah Judul / Jenis"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-destructive"
                  disabled={busy}
                  onClick={() =>
                    void handleWithdrawProject(detail.project.id, detail.project.title)
                  }
                >
                  <Trash2 className="size-3.5" />
                  Tarik Pengajuan
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDetail(null);
                setSelectedProjectId(null);
              }}
            >
              Tutup Detail
            </Button>
          </div>
        </div>

        {/* 5-Step Progress Indicator */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {progressSteps.map((step, idx) => (
            <div
              key={step.label}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] ${
                step.done
                  ? "border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-200"
                  : "bg-muted/20 text-muted-foreground"
              }`}
            >
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  step.done ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"
                }`}
              >
                {step.done ? "✓" : idx + 1}
              </span>
              <span className="font-semibold leading-tight">{step.label}</span>
            </div>
          ))}
        </div>

        {/* Student Inline Edit while awaiting_assignment */}
        {editingProject && isOwnerStudent && detail.project.status === "awaiting_assignment" && (
          <form
            onSubmit={(e) => void handleUpdateProject(e)}
            className="space-y-3 rounded-xl border bg-muted/15 p-4"
          >
            <p className="text-xs font-bold">
              Perbarui Pengajuan Awal (Tersedia Sebelum Penetapan Pembimbing)
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Judul Tugas Akhir</Label>
                <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Jenis Dokumen</Label>
                <select
                  value={editDocType}
                  onChange={(e) => setEditDocType(e.target.value)}
                  className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                >
                  {docTypes.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tahun Akademik</Label>
                <Input value={editAcadYear} onChange={(e) => setEditAcadYear(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditingProject(false)}
              >
                Batal
              </Button>
              <Button type="submit" size="sm" disabled={busy} className="portal-gradient">
                Simpan Perubahan
              </Button>
            </div>
          </form>
        )}

        {/* Supervisor & Stage summary cards */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border bg-muted/20 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-primary">Tahap 1 — Pembimbing 1</span>
              <Badge variant={s1Access.allowed ? "default" : "secondary"}>
                {currentStage1?.status === "validated"
                  ? "Tervalidasi"
                  : s1Access.allowed
                    ? "Aktif"
                    : "Menunggu Penetapan"}
              </Badge>
            </div>
            <p className="mt-1 font-medium">
              {currentP1
                ? `${currentP1.lecturer_name} ${currentP1.lecturer_nidn ? `(NIDN ${currentP1.lecturer_nidn})` : ""}`
                : "Belum ditetapkan Dekan"}
            </p>
          </div>
          <div className="rounded-xl border bg-muted/20 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-primary">Tahap 2 — Pembimbing 2</span>
              <Badge variant={s2Access.allowed ? "default" : "secondary"}>
                {!s2Access.allowed ? (
                  <span className="inline-flex items-center gap-1">
                    <Lock className="size-3" /> Terkunci
                  </span>
                ) : currentStage2?.status === "validated" ? (
                  "Tervalidasi"
                ) : (
                  "Terbuka / Aktif"
                )}
              </Badge>
            </div>
            <p className="mt-1 font-medium">
              {currentP2
                ? `${currentP2.lecturer_name} ${currentP2.lecturer_nidn ? `(NIDN ${currentP2.lecturer_nidn})` : ""}`
                : "Belum ditetapkan Dekan"}
            </p>
          </div>
        </div>

        {/* Stage Tabs & Project Workspace */}
        <Tabs
          value={String(activeStageTab)}
          onValueChange={(val) => {
            const next = val === "2" ? 2 : 1;
            setActiveStageTab(next);
            setUpMode("new");
            const firstVer = detail.versions.find((v) =>
              detail.documents.some((d) => d.id === v.document_id && d.stage_number === next),
            );
            setSelectedVersionId(firstVer?.id ?? null);
            setSessVersionId(firstVer?.id ?? "");
          }}
          className="space-y-4"
        >
          <TabsList>
            <TabsTrigger value="1">
              Tahap 1 (Pembimbing 1)
              {ovProject && ovProject.unread_stage1_count > 0 && (
                <Badge variant="destructive" className="ml-1.5 h-5 px-1.5 text-[10px]">
                  {ovProject.unread_stage1_count}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="2">
              {!s2Access.allowed && <Lock className="mr-1.5 size-3.5" />}
              Tahap 2 (Pembimbing 2)
              {ovProject && ovProject.unread_stage2_count > 0 && (
                <Badge variant="destructive" className="ml-1.5 h-5 px-1.5 text-[10px]">
                  {ovProject.unread_stage2_count}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value={String(activeStageTab)} className="space-y-5">
            {!activeStageAccess.allowed ? (
              <div className="flex items-center gap-3 rounded-xl border bg-muted/30 p-5 text-sm text-muted-foreground">
                <Lock className="size-5 shrink-0" />
                <div>
                  <p className="font-semibold text-foreground">
                    Tahap {activeStageTab} Masih Terkunci
                  </p>
                  <p className="text-xs">{activeStageAccess.reason}</p>
                </div>
              </div>
            ) : (
              <>
                {/* Upload new document or revision version (Student only) */}
                {isOwnerStudent && currentStageRow?.status !== "validated" && (
                  <form
                    onSubmit={(e) => void handleUploadDoc(e)}
                    className="space-y-3 rounded-xl border bg-muted/15 p-4"
                  >
                    <h4 className="flex items-center gap-2 text-sm font-bold">
                      <Upload className="size-4 text-primary" />
                      Unggah Dokumen / Revisi Versi Baru (Tahap {activeStageTab})
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Target Dokumen</Label>
                        <select
                          value={upMode}
                          onChange={(e) => setUpMode(e.target.value)}
                          className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                        >
                          <option value="new">+ Buat Dokumen Baru</option>
                          {currentCycleDocs.map((d) => (
                            <option key={d.id} value={d.id}>
                              Revisi: {d.title} (Siklus {d.cycle})
                            </option>
                          ))}
                        </select>
                      </div>
                      {upMode === "new" && (
                        <>
                          <div className="space-y-1">
                            <Label className="text-xs">Judul Dokumen</Label>
                            <Input
                              value={upTitle}
                              onChange={(e) => setUpTitle(e.target.value)}
                              placeholder="Contoh: Bab I-III Proposal"
                              required
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Kategori</Label>
                            <select
                              value={upCategory}
                              onChange={(e) => setUpCategory(e.target.value)}
                              className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                            >
                              <option value="naskah">Naskah Utama</option>
                              <option value="revisi">Naskah Revisi</option>
                              <option value="lampiran">Lampiran Pendukung</option>
                            </select>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs">
                          Berkas (PDF disarankan untuk highlight, maks{" "}
                          {overview.settings?.max_file_mb ?? 20} MB)
                        </Label>
                        <Input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          onChange={(e) => setUpFile(e.target.files?.[0] ?? null)}
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Catatan Versi</Label>
                        <Input
                          value={upNote}
                          onChange={(e) => setUpNote(e.target.value)}
                          placeholder="Ringkasan perbaikan pada versi ini…"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" disabled={busy} className="portal-gradient">
                        <FilePlus2 className="size-4" />
                        Unggah Versi Baru
                      </Button>
                    </div>
                  </form>
                )}

                {/* Document Version Selector & PDF Highlight Reviewer */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold">
                      Arsip Versi Dokumen Tahap {activeStageTab} ({stageVersions.length} Versi)
                    </h4>
                    <div className="flex flex-wrap gap-1.5">
                      {stageVersions.map((ver) => {
                        const parentDoc = stageDocs.find((d) => d.id === ver.document_id);
                        return (
                          <Button
                            key={ver.id}
                            type="button"
                            size="sm"
                            variant={selectedVersion?.id === ver.id ? "default" : "outline"}
                            onClick={() => setSelectedVersionId(ver.id)}
                          >
                            {parentDoc?.title ?? "Dokumen"} (v{ver.version_number})
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  {(() => {
                    const stageVerIds = new Set(stageVersions.map((v) => v.id));
                    const openStageAnns = detail.annotations.filter(
                      (a) => stageVerIds.has(a.version_id) && a.status === "open",
                    );
                    const earlierOpenAnns = selectedVersion
                      ? openStageAnns.filter((a) => {
                          const v = stageVersions.find((sv) => sv.id === a.version_id);
                          return (
                            v &&
                            v.document_id === selectedVersion.document_id &&
                            v.version_number < selectedVersion.version_number
                          );
                        })
                      : [];
                    if (openStageAnns.length === 0) return null;
                    return (
                      <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs dark:bg-amber-950/20">
                        <p className="font-bold text-amber-900 dark:text-amber-200">
                          Catatan Revisi Belum Selesai pada Tahap {activeStageTab} (
                          {openStageAnns.length})
                        </p>
                        {earlierOpenAnns.length > 0 && (
                          <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90">
                            Terdapat {earlierOpenAnns.length} catatan terbuka dari versi lebih awal
                            pada dokumen ini yang perlu diperiksa kesesuaiannya di versi{" "}
                            {selectedVersion?.version_number}.
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          {openStageAnns.slice(0, 6).map((ann) => {
                            const ver = stageVersions.find((v) => v.id === ann.version_id);
                            return (
                              <Button
                                key={ann.id}
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 bg-background text-[11px]"
                                onClick={() => setSelectedVersionId(ann.version_id)}
                              >
                                v{ver?.version_number ?? 1} Hal. {ann.page_number}:{" "}
                                {ann.comment.slice(0, 32)}
                                {ann.comment.length > 32 ? "…" : ""}
                              </Button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {selectedVersion ? (
                    <EbimbinganPdfReviewer
                      projectId={detail.project.id}
                      version={selectedVersion}
                      annotations={detail.annotations}
                      replies={detail.replies}
                      canAnnotate={
                        isActiveStageSupervisor &&
                        currentStageRow?.status !== "validated" &&
                        currentCycleDocs.some((d) => d.id === selectedVersion.document_id)
                      }
                      canParticipate={
                        (isOwnerStudent || isActiveStageSupervisor) &&
                        currentCycleDocs.some((d) => d.id === selectedVersion.document_id)
                      }
                      stageValidated={
                        currentStageRow?.status === "validated" ||
                        !currentCycleDocs.some((d) => d.id === selectedVersion.document_id)
                      }
                      onChanged={() => loadDetail(detail.project.id)}
                    />
                  ) : (
                    <p className="rounded-xl border bg-muted/15 p-6 text-center text-xs text-muted-foreground">
                      Belum ada versi dokumen yang diunggah pada Tahap {activeStageTab}.
                    </p>
                  )}
                </div>

                {/* Chat & Consultation Sessions */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <EbimbinganChat
                    projectId={detail.project.id}
                    stageNumber={activeStageTab}
                    roomId={stageRoom?.id ?? null}
                    currentUserId={userId}
                    messages={roomMessages}
                    locked={!activeStageAccess.allowed}
                    lockReason={activeStageAccess.reason}
                    canSend={isOwnerStudent || isActiveStageSupervisor}
                    onSynced={() => loadDetail(detail.project.id)}
                  />

                  <div className="space-y-3 rounded-xl border bg-card p-4">
                    <h4 className="flex items-center gap-2 text-sm font-bold">
                      <History className="size-4 text-primary" />
                      Log Sesi Konsultasi Tahap {activeStageTab}
                    </h4>

                    {isActiveStageSupervisor && currentStageRow?.status !== "validated" && (
                      <form
                        onSubmit={(e) => void handleRecordSession(e)}
                        className="space-y-2 rounded-lg border bg-muted/20 p-3"
                      >
                        <p className="text-xs font-semibold">Catat Sesi Bimbingan</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <Input
                            type="datetime-local"
                            value={sessDate}
                            onChange={(e) => setSessDate(e.target.value)}
                            required
                          />
                          <Input
                            placeholder="Topik bimbingan…"
                            value={sessTopic}
                            onChange={(e) => setSessTopic(e.target.value)}
                            required
                          />
                        </div>
                        {stageVersions.length > 0 && (
                          <select
                            aria-label="Versi dokumen yang diperiksa"
                            value={sessVersionId}
                            onChange={(e) => setSessVersionId(e.target.value)}
                            className="h-8 w-full rounded-md border bg-background px-2 text-xs"
                          >
                            <option value="">
                              -- Kaitkan versi dokumen diperiksa (opsional) --
                            </option>
                            {stageVersions.map((ver) => {
                              const parentDoc = stageDocs.find((d) => d.id === ver.document_id);
                              return (
                                <option key={ver.id} value={ver.id}>
                                  {parentDoc?.title ?? "Dokumen"} (v{ver.version_number}) —{" "}
                                  {ver.file_name}
                                </option>
                              );
                            })}
                          </select>
                        )}
                        <Textarea
                          rows={2}
                          placeholder="Catatan hasil konsultasi / target revisi…"
                          value={sessNotes}
                          onChange={(e) => setSessNotes(e.target.value)}
                        />
                        <div className="flex justify-end">
                          <Button type="submit" size="sm" variant="outline" disabled={busy}>
                            Simpan Catatan Sesi
                          </Button>
                        </div>
                      </form>
                    )}

                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {stageSessions.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">
                          Belum ada sesi konsultasi tercatat pada Tahap {activeStageTab}.
                        </p>
                      ) : (
                        stageSessions.map((s) => {
                          const linkedVer = s.document_version_id
                            ? detail.versions.find((v) => v.id === s.document_version_id)
                            : null;
                          const linkedDoc = linkedVer
                            ? detail.documents.find((d) => d.id === linkedVer.document_id)
                            : null;
                          return (
                            <div key={s.id} className="rounded-lg border p-2.5 text-xs">
                              <div className="flex items-start justify-between gap-2 font-semibold">
                                <span>{s.topic}</span>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-muted-foreground">
                                    {fmtDateTime(s.session_date)}
                                  </span>
                                  {s.recorded_by === userId &&
                                    isActiveStageSupervisor &&
                                    currentStageRow?.status !== "validated" && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        aria-label={`Hapus sesi ${s.topic}`}
                                        className="h-6 w-6 p-0 text-destructive"
                                        disabled={busy}
                                        onClick={() => void handleDeleteSession(s.id, s.topic)}
                                      >
                                        <Trash2 className="size-3.5" />
                                      </Button>
                                    )}
                                </div>
                              </div>
                              {s.notes && <p className="mt-1 text-muted-foreground">{s.notes}</p>}
                              {linkedVer && (
                                <p className="mt-1 text-[11px] font-medium text-primary">
                                  Versi diperiksa: {linkedDoc?.title ?? "Dokumen"} (v
                                  {linkedVer.version_number})
                                </p>
                              )}
                              <p className="mt-1 text-[10px] text-muted-foreground">
                                Dicatat oleh {s.recorder_name}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Validated stage proof card */}
                    {currentStageRow?.status === "validated" &&
                      (() => {
                        const valRec = detail.validations.find(
                          (v) =>
                            v.stage_number === activeStageTab && v.cycle === currentStageRow.cycle,
                        );
                        if (!valRec) return null;
                        return (
                          <div className="space-y-1 rounded-lg border border-emerald-300 bg-emerald-50/70 p-3 text-xs dark:bg-emerald-950/20">
                            <p className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-300">
                              <CheckCircle2 className="size-4" />
                              Tahap {activeStageTab} Telah Tervalidasi
                            </p>
                            <p className="text-foreground">{valRec.summary}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Divalidasi oleh {valRec.lecturer_name} pada{" "}
                              {fmtDateTime(valRec.validated_at)}
                            </p>
                          </div>
                        );
                      })()}

                    {/* Atomic Stage Validation (Active Stage Supervisor only) */}
                    {isActiveStageSupervisor && currentStageRow?.status !== "validated" && (
                      <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50/60 p-3 dark:bg-emerald-950/20">
                        <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-300">
                          <ClipboardCheck className="size-4" />
                          Validasi Penyelesaian Tahap {activeStageTab}
                        </p>
                        <Textarea
                          rows={2}
                          placeholder={`Tuliskan ringkasan kelayakan Tahap ${activeStageTab} untuk menerbitkan laporan resmi…`}
                          value={valSummary}
                          onChange={(e) => setValSummary(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          className="w-full portal-gradient"
                          onClick={() => void handleValidateStage()}
                        >
                          <CheckCircle2 className="size-4" />
                          Validasi Tahap {activeStageTab} & Terbitkan Laporan
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>

        {/* Reports & Completion Certificate Section */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <span className="text-xs font-semibold text-muted-foreground">
            Format Cetak &amp; Ekspor Dokumen Resmi (Mengikuti Kop Surat Manajemen Persuratan):
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Orientasi dokumen E-Bimbingan"
              value={reportOrientation}
              onChange={(e) => setReportOrientation(e.target.value as PageOrientation)}
              className="h-8 rounded-md border bg-background px-2.5 text-xs"
            >
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
            <select
              aria-label="Ukuran kertas dokumen E-Bimbingan"
              value={reportPaperSize}
              onChange={(e) => setReportPaperSize(e.target.value as PaperSize)}
              className="h-8 rounded-md border bg-background px-2.5 text-xs"
            >
              <option value="A4">Kertas A4</option>
              <option value="F4">Kertas F4</option>
            </select>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border p-4">
            <h4 className="flex items-center gap-2 text-sm font-bold">
              <FileText className="size-4 text-primary" />
              Laporan Hasil Bimbingan Per Tahap
            </h4>
            {[
              { label: "Laporan Tahap 1 (Pembimbing 1)", items: stage1Reports },
              { label: "Laporan Tahap 2 (Pembimbing 2)", items: stage2Reports },
            ].map((grp) => (
              <div key={grp.label} className="space-y-1.5 rounded-lg bg-muted/20 p-3 text-xs">
                <p className="font-semibold">{grp.label}</p>
                {grp.items.length === 0 ? (
                  <p className="text-muted-foreground">
                    Terbit otomatis segera setelah pembimbing terkait memvalidasi tahapnya.
                  </p>
                ) : (
                  grp.items.map((rep) => (
                    <div
                      key={rep.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border bg-card p-2"
                    >
                      <div>
                        <p className="font-semibold">
                          {rep.document_number}{" "}
                          {rep.status === "revoked" && (
                            <Badge variant="destructive" className="ml-1">
                              Dibatalkan
                            </Badge>
                          )}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Terbit {fmtDateTime(rep.issued_at)} • Kode QR {rep.verification_code}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handlePreviewStageReport(rep)}
                        >
                          <Eye className="size-3.5" />
                          Pratinjau
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handlePrintStageReport(rep)}
                        >
                          <Printer className="size-3.5" />
                          Cetak PDF
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDownloadStageReport(rep)}
                        >
                          Unduh
                        </Button>
                        {overview.capabilities.isSuperAdmin && rep.status !== "revoked" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            disabled={busy}
                            onClick={() => void handleRevokeReport(rep.id, rep.document_number)}
                          >
                            <Ban className="size-3.5" />
                            Batalkan
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-xl border p-4">
            <h4 className="flex items-center gap-2 text-sm font-bold">
              <Award className="size-4 text-campus-gold" />
              Surat Keterangan Telah Melaksanakan Bimbingan
            </h4>

            {!completionCert ? (
              <div className="space-y-2 text-xs">
                <p className="text-muted-foreground">
                  {certEligibility.eligible
                    ? "Tahap 1 dan Tahap 2 telah tervalidasi. Mahasiswa dapat mengajukan penerbitan Surat Keterangan Bimbingan."
                    : certEligibility.reason}
                </p>
                {isOwnerStudent && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!certEligibility.eligible || busy}
                    className="portal-gradient"
                    onClick={() => void handleRequestCertificate()}
                  >
                    Ajukan Surat Keterangan Bimbingan
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/20 p-2.5">
                  <div>
                    <p className="font-bold">{completionCert.document_number}</p>
                    <p className="text-muted-foreground">
                      Kode QR: {completionCert.verification_code}
                    </p>
                  </div>
                  <Badge variant={completionCert.status === "valid" ? "default" : "secondary"}>
                    {certStatusLabel[completionCert.status] ?? completionCert.status}
                  </Badge>
                </div>

                {/* 3-Party Signature Progress */}
                <div className="space-y-1.5">
                  <p className="font-semibold">Status Pengesahan 3 Pihak (Tanda Tangan Manual):</p>
                  {(["pembimbing_1", "pembimbing_2", "dekan"] as const).map((roleKey) => {
                    const sig = certSigs.find((s) => s.party_role === roleKey);
                    const label =
                      roleKey === "pembimbing_1"
                        ? "Pembimbing 1"
                        : roleKey === "pembimbing_2"
                          ? "Pembimbing 2"
                          : "Dekan";
                    const canSignThis = sig && sig.signer_user_id === userId && !sig.confirmed;
                    return (
                      <div
                        key={roleKey}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5"
                      >
                        <div>
                          <span className="font-semibold">{label}: </span>
                          <span>{sig?.signer_name ?? "Menunggu penyiapan Super Admin"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={sig?.confirmed ? "default" : "outline"}>
                            {sig?.confirmed ? "Terkonfirmasi" : "Belum"}
                          </Badge>
                          {canSignThis && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                void handleConfirmSignature(completionCert.id, roleKey)
                              }
                            >
                              Konfirmasi TTD
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handlePreviewCertificate(completionCert)}
                  >
                    <Eye className="size-3.5" />
                    Pratinjau
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handlePrintCertificate(completionCert)}
                  >
                    <Printer className="size-3.5" />
                    Cetak Draf / Lembar TTD
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleDownloadCertificateDraft(completionCert)}
                  >
                    <Download className="size-3.5" />
                    Unduh Draf
                  </Button>
                  {completionCert.signed_file_path &&
                    (completionCert.status === "valid" ||
                      overview.capabilities.isSuperAdmin ||
                      overview.capabilities.isDean) && (
                      <Button
                        type="button"
                        size="sm"
                        className="portal-gradient"
                        onClick={() =>
                          void handleDownloadSignedCert(
                            detail.project.id,
                            completionCert.signed_file_path as string,
                            completionCert.document_number,
                          )
                        }
                      >
                        Unduh PDF Final Bertanda Tangan
                      </Button>
                    )}
                  {overview.capabilities.isSuperAdmin && completionCert.status !== "revoked" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-destructive"
                      disabled={busy}
                      onClick={() =>
                        void handleRevokeReport(completionCert.id, completionCert.document_number)
                      }
                    >
                      <Ban className="size-3.5" />
                      Batalkan Surat
                    </Button>
                  )}
                </div>

                {/* Super Admin Certificate Administration */}
                {overview.capabilities.isSuperAdmin && completionCert.status !== "valid" && (
                  <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3">
                    <p className="font-bold text-primary">Kontrol Pengesahan Super Admin</p>
                    {completionCert.status === "draft" && (
                      <div className="space-y-2 rounded-md border bg-background/80 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">
                            Verifikasi Kelengkapan Administrasi Pengajuan Surat
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            onClick={() =>
                              setCertCheckedItems([
                                ...(overview.templates?.admin_checklist_items ??
                                  DEFAULT_GUIDANCE_TEMPLATES.admin_checklist_items),
                              ])
                            }
                          >
                            Centang Semua
                          </Button>
                        </div>
                        <div className="space-y-1">
                          {(
                            overview.templates?.admin_checklist_items ??
                            DEFAULT_GUIDANCE_TEMPLATES.admin_checklist_items
                          ).map((item) => {
                            const checked = certCheckedItems.includes(item);
                            return (
                              <label key={item} className="flex items-start gap-2 text-[11px]">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setCertCheckedItems((prev) =>
                                      e.target.checked
                                        ? [...prev, item]
                                        : prev.filter((x) => x !== item),
                                    )
                                  }
                                />
                                <span>{item}</span>
                              </label>
                            );
                          })}
                        </div>
                        <Input
                          placeholder="Catatan verifikasi administrasi (opsional)…"
                          value={certVerifyNote}
                          onChange={(e) => setCertVerifyNote(e.target.value)}
                          className="h-8 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <Input
                            placeholder={completionCert.document_number}
                            value={certDocNum}
                            onChange={(e) => setCertDocNum(e.target.value)}
                            className="h-8 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void handlePrepareCert(
                                completionCert.id,
                                completionCert.document_number,
                              )
                            }
                          >
                            Verifikasi &amp; Siapkan 3 Penandatangan
                          </Button>
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="file"
                        accept=".pdf"
                        onChange={(e) => setScanFile(e.target.files?.[0] ?? null)}
                        className="h-8 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy || !scanFile}
                        onClick={() => void handleUploadScan(completionCert.id)}
                      >
                        Unggah PDF Pindai
                      </Button>
                    </div>
                    {!certFinalizeCheck.canFinalize && (
                      <p className="text-[11px] text-amber-700">
                        Syarat belum lengkap: {certFinalizeCheck.missing.join("; ")}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Input
                        placeholder="Catatan verifikasi final (opsional)…"
                        value={finalNote}
                        onChange={(e) => setFinalNote(e.target.value)}
                        className="h-8 flex-1"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || !certFinalizeCheck.canFinalize}
                        className="portal-gradient"
                        onClick={() => void handleFinalizeCert(completionCert.id)}
                      >
                        <ShieldCheck className="size-3.5" />
                        Sahkan & Arsipkan PDF
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Historical Supervisor Assignment & Dean Decisions */}
        <div className="space-y-2 border-t pt-4">
          <h4 className="text-sm font-bold">Riwayat Penetapan & Pergantian Pembimbing</h4>
          {detail.decisions.length === 0 ? (
            <p className="text-xs text-muted-foreground">Belum ada keputusan penetapan Dekan.</p>
          ) : (
            <div className="space-y-2">
              {detail.decisions.map((d) => (
                <div key={d.id} className="rounded-lg border bg-muted/15 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      {d.decision_number} — {decisionKindLabel[d.decision_kind] ?? d.decision_kind}
                    </span>
                    <Badge
                      variant={
                        d.approval_status === "executed"
                          ? "default"
                          : d.approval_status === "cancelled"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {d.approval_status === "executed"
                        ? "Berlaku / Aktif"
                        : d.approval_status === "cancelled"
                          ? "Dibatalkan"
                          : "Terjadwal / Disetujui Dekan"}
                    </Badge>
                  </div>
                  <p className="mt-1">
                    P1: <strong>{d.p1_name ?? "-"}</strong> • P2:{" "}
                    <strong>{d.p2_name ?? "-"}</strong>
                  </p>
                  <p className="text-muted-foreground">
                    Alasan: {d.reason} • Berlaku mulai: {fmtDateTime(d.effective_at)}
                    {d.repeat_stage ? ` • Mengulang Tahap ${d.repeat_stage}` : ""}
                  </p>
                  {d.decision_file_path && (
                    <div className="mt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void handleDownloadDecisionFile(
                            d.project_id,
                            d.decision_file_path as string,
                            d.decision_number,
                          )
                        }
                      >
                        <Download className="size-3.5" />
                        Unduh Lampiran SK Dekan (PDF)
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          {statusMsg}
        </div>
      )}

      {/* Pending Signature Notifications for Current User (Pembimbing 1 / Pembimbing 2 / Dekan) */}
      {overview.pendingSignatures.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-amber-300 bg-amber-50/70 p-4 dark:bg-amber-950/20">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900 dark:text-amber-200">
            <Bell className="size-4" />
            Menunggu Konfirmasi Tanda Tangan Anda ({overview.pendingSignatures.length})
          </div>
          <div className="space-y-2">
            {overview.pendingSignatures.map((ps) => (
              <div
                key={ps.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-xs"
              >
                <div>
                  <p className="font-bold">
                    {ps.document_number} —{" "}
                    {ps.party_role === "pembimbing_1"
                      ? "Sebagai Pembimbing 1"
                      : ps.party_role === "pembimbing_2"
                        ? "Sebagai Pembimbing 2"
                        : "Sebagai Dekan"}
                  </p>
                  <p className="text-muted-foreground">
                    Mahasiswa: <strong>{ps.student_name}</strong> • {ps.project_title}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    className="portal-gradient"
                    onClick={() => void handleConfirmSignature(ps.report_id, ps.party_role)}
                  >
                    Konfirmasi TTD
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void loadDetail(ps.project_id)}
                  >
                    Buka Proyek
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Role perspective selector for multi-role accounts (e.g., Lecturer who is also Dean) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap gap-1.5">
          {availableRoleTabs.map((t) => (
            <Button
              key={t.key}
              type="button"
              size="sm"
              variant={roleTab === t.key ? "default" : "outline"}
              className={roleTab === t.key ? "portal-gradient" : ""}
              onClick={() => setRoleTab(t.key)}
            >
              {t.label}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder="Cari judul / mahasiswa / NIM…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-56 pl-8 text-xs"
            />
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => void refreshBoth()}>
            <RefreshCw className="size-4" />
          </Button>
        </div>
      </div>

      {/* E-Bimbingan Notifications Feed */}
      {overview.notifications.length > 0 && (
        <div className="space-y-2 rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary">
              <Bell className="size-3.5" />
              Notifikasi E-Bimbingan ({overview.notifications.filter((n) => !n.read_at).length}{" "}
              belum dibaca)
            </h3>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {overview.notifications.slice(0, 6).map((notif) => {
              const target = parseGuidanceNotificationTarget(notif.href);
              return (
                <div
                  key={notif.id}
                  className={`flex flex-col justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                    notif.read_at
                      ? "bg-muted/10 text-muted-foreground"
                      : "border-primary/30 bg-primary/5"
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-foreground">{notif.title}</p>
                    <p className="line-clamp-2 text-[11px]">{notif.body}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                    <span>{fmtDateTime(notif.created_at)}</span>
                    <div className="flex items-center gap-1">
                      {target && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => {
                            if (!notif.read_at) {
                              void fnMarkNotifRead({ data: { id: notif.id } }).then(() =>
                                loadAll(),
                              );
                            }
                            void loadDetail(target.projectId, target.stage);
                          }}
                        >
                          Buka
                        </Button>
                      )}
                      {!notif.read_at && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => {
                            void fnMarkNotifRead({ data: { id: notif.id } }).then(() => loadAll());
                          }}
                        >
                          Tandai Dibaca
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Project Workspace */}
      {loadingDetail ? (
        <div className="flex items-center gap-2 rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          <RefreshCw className="size-4 animate-spin" />
          Memuat detail bimbingan…
        </div>
      ) : (
        renderProjectDetail()
      )}

      {/* STUDENT VIEW: Student Dashboard Summary + Create new thesis project */}
      {roleTab === "student" && (
        <div className="space-y-4">
          {overview.projects.some((p) => p.student_id === userId) && (
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                {
                  label: "Proyek Bimbingan Saya",
                  val: overview.projects.filter((p) => p.student_id === userId).length,
                },
                {
                  label: "Tahap 1 Tervalidasi",
                  val: overview.projects.filter(
                    (p) =>
                      p.student_id === userId &&
                      p.stages.some((s) => s.stage_number === 1 && s.status === "validated"),
                  ).length,
                },
                {
                  label: "Tahap 2 Tervalidasi",
                  val: overview.projects.filter(
                    (p) =>
                      p.student_id === userId &&
                      p.stages.some((s) => s.stage_number === 2 && s.status === "validated"),
                  ).length,
                },
                {
                  label: "Laporan & Surat Resmi",
                  val: overview.reports.filter((r) =>
                    overview.projects.some(
                      (p) =>
                        p.id === r.project_id && p.student_id === userId && r.status === "valid",
                    ),
                  ).length,
                },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border bg-card p-4">
                  <p className="text-xs text-muted-foreground">{kpi.label}</p>
                  <p className="mt-1 text-2xl font-extrabold text-primary">{kpi.val}</p>
                </div>
              ))}
            </div>
          )}

          {overview.projects.some((p) => p.student_id === userId) && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2.5 rounded-2xl border bg-card p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <UserCheck className="size-4 text-primary" />
                  Informasi Dosen Pembimbing &amp; Status Tahapan
                </h3>
                <div className="space-y-2">
                  {overview.projects
                    .filter((p) => p.student_id === userId)
                    .map((p) => {
                      const s1Done = p.stages.some(
                        (s) => s.stage_number === 1 && s.status === "validated",
                      );
                      const s2Done = p.stages.some(
                        (s) => s.stage_number === 2 && s.status === "validated",
                      );
                      return (
                        <div key={p.id} className="space-y-1.5 rounded-xl border p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-bold line-clamp-1">{p.title}</p>
                            <Badge variant="outline">
                              {projectStatusLabel[p.status] ?? p.status}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">
                            <strong>Pembimbing 1 (Tahap 1):</strong>{" "}
                            {p.pembimbing_1
                              ? `${p.pembimbing_1.name}${p.pembimbing_1.nidn ? ` (${p.pembimbing_1.nidn})` : ""}`
                              : "Menunggu penetapan Dekan"}{" "}
                            • {s1Done ? "Tervalidasi" : "Belum selesai"}
                          </p>
                          <p className="text-muted-foreground">
                            <strong>Pembimbing 2 (Tahap 2):</strong>{" "}
                            {p.pembimbing_2
                              ? `${p.pembimbing_2.name}${p.pembimbing_2.nidn ? ` (${p.pembimbing_2.nidn})` : ""}`
                              : "Menunggu penetapan Dekan"}{" "}
                            • {s2Done ? "Tervalidasi" : s1Done ? "Terbuka" : "Terkunci"}
                          </p>
                          <div className="pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void loadDetail(p.id)}
                            >
                              Buka Ruang Bimbingan
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              <div className="space-y-2.5 rounded-2xl border bg-card p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <Award className="size-4 text-campus-gold" />
                  Riwayat Laporan Bimbingan &amp; Surat Keterangan Resmi
                </h3>
                {(() => {
                  const myReports = overview.reports.filter((r) =>
                    overview.projects.some((p) => p.id === r.project_id && p.student_id === userId),
                  );
                  if (myReports.length === 0) {
                    return (
                      <p className="py-4 text-xs text-muted-foreground">
                        Laporan Tahap 1, Laporan Tahap 2, dan Surat Keterangan Bimbingan akan tampil
                        di sini setelah diterbitkan.
                      </p>
                    );
                  }
                  return (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {myReports.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold">
                              {rep.document_number} (
                              {rep.report_type === "completion_certificate"
                                ? "Surat Keterangan"
                                : `Laporan Tahap ${rep.stage_number ?? 1}`}
                              )
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {certStatusLabel[rep.status] ?? rep.status} • Kode QR{" "}
                              {rep.verification_code}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {rep.report_type !== "completion_certificate" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void handlePrintStageReport(rep)}
                              >
                                <Printer className="size-3.5" />
                                Cetak PDF
                              </Button>
                            )}
                            {rep.report_type === "completion_certificate" &&
                              rep.signed_file_path &&
                              rep.status === "valid" && (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="portal-gradient"
                                  onClick={() =>
                                    void handleDownloadSignedCert(
                                      rep.project_id,
                                      rep.signed_file_path as string,
                                      rep.document_number,
                                    )
                                  }
                                >
                                  <Download className="size-3.5" />
                                  Unduh Surat Sah
                                </Button>
                              )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => void loadDetail(rep.project_id)}
                            >
                              Detail
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-5">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold">
                <BookOpenCheck className="size-4 text-primary" />
                Pengajuan Proyek Bimbingan Tugas Akhir
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Ajukan judul tugas akhir untuk ditetapkan pembimbing oleh Dekan melalui formulir
                popup.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              className="portal-gradient"
              onClick={() => setCreateProjectOpen(true)}
            >
              <BookOpenCheck className="size-4" />
              Ajukan Proyek Bimbingan Baru
            </Button>
          </div>

          <Dialog open={createProjectOpen} onOpenChange={setCreateProjectOpen}>
            <DialogContent className="portal-dialog sm:max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <BookOpenCheck className="size-4 text-primary" />
                  Ajukan Proyek Bimbingan Tugas Akhir Baru
                </DialogTitle>
                <DialogDescription>
                  Lengkapi judul tugas akhir, jenis dokumen, dan tahun akademik.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(e) => void handleCreateProject(e)} className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="eb-new-title" className="text-xs">
                    Judul Tugas Akhir
                  </Label>
                  <Input
                    id="eb-new-title"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Tuliskan judul tugas akhir…"
                    required
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="eb-new-doctype" className="text-xs">
                      Jenis Dokumen
                    </Label>
                    <select
                      id="eb-new-doctype"
                      value={newDocType}
                      onChange={(e) => setNewDocType(e.target.value)}
                      className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      {docTypes.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="eb-new-year" className="text-xs">
                      Tahun Akademik
                    </Label>
                    <Input
                      id="eb-new-year"
                      value={newAcadYear}
                      onChange={(e) => setNewAcadYear(e.target.value)}
                      placeholder={getDefaultAcademicYear()}
                    />
                  </div>
                </div>
                <DialogFooter className="gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setCreateProjectOpen(false)}
                  >
                    Batal
                  </Button>
                  <Button type="submit" size="sm" disabled={busy} className="portal-gradient">
                    Ajukan Proyek Bimbingan
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}

      {/* LECTURER VIEW: Dashboard Pembimbing 1 & Pembimbing 2 */}
      {roleTab === "lecturer" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              {
                label: "Total Mahasiswa Bimbingan",
                val: overview.projects.filter(
                  (p) => p.myRoles.includes("pembimbing_1") || p.myRoles.includes("pembimbing_2"),
                ).length,
              },
              {
                label: "Sebagai Pembimbing 1 (Tahap 1)",
                val: overview.projects.filter((p) => p.myRoles.includes("pembimbing_1")).length,
              },
              {
                label: "Sebagai Pembimbing 2 (Tahap 2)",
                val: overview.projects.filter((p) => p.myRoles.includes("pembimbing_2")).length,
              },
              {
                label: "Menunggu Konfirmasi TTD",
                val: overview.pendingSignatures.filter(
                  (s) => s.party_role === "pembimbing_1" || s.party_role === "pembimbing_2",
                ).length,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{kpi.label}</p>
                <p className="mt-1 text-2xl font-extrabold text-primary">{kpi.val}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-bold">Filter Peran Penugasan Bimbingan</p>
              <p className="text-xs text-muted-foreground">
                Tahap Pembimbing 2 terbuka otomatis setelah Pembimbing 1 memvalidasi Tahap 1.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "all", label: "Semua Bimbingan" },
                  { key: "p1", label: "Pembimbing 1 (Tahap 1)" },
                  { key: "p2", label: "Pembimbing 2 (Tahap 2)" },
                  { key: "completed", label: "Selesai / Tersertifikasi" },
                ] as const
              ).map((f) => (
                <Button
                  key={f.key}
                  type="button"
                  size="sm"
                  variant={lecturerFilter === f.key ? "default" : "outline"}
                  onClick={() => setLecturerFilter(f.key)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>

          {(() => {
            const supervisedProjects = overview.projects.filter(
              (p) => p.myRoles.includes("pembimbing_1") || p.myRoles.includes("pembimbing_2"),
            );
            const supervisedIds = new Set(supervisedProjects.map((p) => p.id));
            const actionItems = supervisedProjects
              .map((p) => {
                const stats = overview.documentStats.find((ds) => ds.project_id === p.id);
                return { project: p, stats };
              })
              .filter(
                ({ project, stats }) =>
                  (stats && (stats.version_count > 0 || stats.open_annotations > 0)) ||
                  project.status === "stage_1" ||
                  project.status === "stage_2",
              );
            const lecturerReports = overview.reports.filter((rep) =>
              supervisedIds.has(rep.project_id),
            );
            return (
              <>
                {actionItems.length > 0 && (
                  <div className="space-y-2 rounded-2xl border bg-card p-4">
                    <h3 className="flex items-center gap-2 text-sm font-bold">
                      <ClipboardCheck className="size-4 text-primary" />
                      Antrean Tindak Lanjut Pembimbing ({actionItems.length})
                    </h3>
                    <div className="grid gap-2 md:grid-cols-2">
                      {actionItems.slice(0, 6).map(({ project, stats }) => (
                        <div
                          key={project.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-bold">{project.student_name}</p>
                            <p className="truncate text-muted-foreground">{project.title}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {stats
                                ? `${stats.doc_count} dokumen • ${stats.version_count} versi • ${stats.open_annotations} revisi terbuka`
                                : (projectStatusLabel[project.status] ?? project.status)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void loadDetail(project.id)}
                          >
                            Tinjau
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {lecturerReports.length > 0 && (
                  <div className="space-y-2 rounded-2xl border bg-card p-4">
                    <h3 className="text-sm font-bold">
                      Riwayat Laporan Bimbingan &amp; Pengesahan Surat ({lecturerReports.length})
                    </h3>
                    <div className="grid gap-2 md:grid-cols-2">
                      {lecturerReports.slice(0, 8).map((rep) => (
                        <div
                          key={rep.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold">
                              {rep.document_number} (
                              {rep.report_type === "completion_certificate"
                                ? "Surat Keterangan"
                                : `Laporan Tahap ${rep.stage_number ?? 1}`}
                              )
                            </p>
                            <p className="truncate text-muted-foreground">
                              {rep.student_name} • {certStatusLabel[rep.status] ?? rep.status}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {rep.report_type !== "completion_certificate" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void handlePrintStageReport(rep)}
                              >
                                <Printer className="size-3.5" />
                                Cetak
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void loadDetail(rep.project_id)}
                            >
                              Buka
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* DEAN VIEW: KPI + Sub-Tabs (Penetapan & Pergantian, Riwayat Keputusan, Monitoring & Pengesahan) */}
      {roleTab === "dekan" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: "Total Proyek", val: overview.projects.length },
              {
                label: "Butuh Penetapan",
                val: overview.projects.filter((p) => p.status === "awaiting_assignment").length,
              },
              {
                label: "Proses Bimbingan",
                val: overview.projects.filter(
                  (p) => p.status === "stage_1" || p.status === "stage_2",
                ).length,
              },
              {
                label: "Selesai / Tersertifikasi",
                val: overview.projects.filter(
                  (p) => p.status === "completed" || p.status === "certified",
                ).length,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{kpi.label}</p>
                <p className="mt-1 text-2xl font-extrabold text-primary">{kpi.val}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {overview.decisions.some((d) => isDeanDecisionDue(d)) && (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSyncDueDecisions()}
                >
                  Aktifkan Keputusan Jatuh Tempo (
                  {overview.decisions.filter((d) => isDeanDecisionDue(d)).length})
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleExportWorkbook()}
              >
                <FileSpreadsheet className="size-3.5" />
                Unduh Rekap Excel (.xlsx)
              </Button>
            </div>
          </div>

          <Tabs defaultValue="assign" className="space-y-4">
            <TabsList>
              <TabsTrigger value="assign">Penetapan &amp; Pergantian</TabsTrigger>
              <TabsTrigger value="history">
                Riwayat Keputusan ({overview.decisions.length})
              </TabsTrigger>
              <TabsTrigger value="monitoring">Monitoring, Laporan &amp; Pengesahan</TabsTrigger>
            </TabsList>

            <TabsContent value="assign" className="space-y-4">
              {overview.projects.some((p) => p.status === "awaiting_assignment") && (
                <div className="space-y-2.5 rounded-2xl border bg-card p-4">
                  <p className="text-xs font-bold text-primary">
                    Antrean Mahasiswa Membutuhkan Penetapan Pembimbing (
                    {overview.projects.filter((p) => p.status === "awaiting_assignment").length})
                  </p>
                  <div className="grid gap-2 md:grid-cols-2">
                    {overview.projects
                      .filter((p) => p.status === "awaiting_assignment")
                      .map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/15 p-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold">
                              {p.student_name} {p.student_nim ? `(${p.student_nim})` : ""}
                            </p>
                            <p className="truncate text-muted-foreground">{p.title}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {p.study_program_name} • {p.document_type}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant={decProjectId === p.id ? "default" : "outline"}
                            onClick={() => {
                              setDecProjectId(p.id);
                              setDecKind("assign_both");
                            }}
                          >
                            Pilih Proyek
                          </Button>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <form
                onSubmit={(e) => void handleIssueDecision(e)}
                className="space-y-3 rounded-2xl border bg-card p-5"
              >
                <h3 className="flex items-center gap-2 text-base font-bold">
                  <UserCheck className="size-4 text-primary" />
                  Keputusan Dekan: Penetapan / Pergantian Pembimbing
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Proyek Mahasiswa</Label>
                    <select
                      value={decProjectId}
                      onChange={(e) => setDecProjectId(e.target.value)}
                      className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                      required
                    >
                      <option value="">-- Pilih Proyek Mahasiswa --</option>
                      {overview.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.student_name} — {p.title.slice(0, 50)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Jenis Keputusan</Label>
                    <select
                      value={decKind}
                      onChange={(e) => setDecKind(e.target.value as typeof decKind)}
                      className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="assign_both">Penetapan Pembimbing 1 &amp; 2</option>
                      <option value="replace_p1">Ganti Pembimbing 1</option>
                      <option value="replace_p2">Ganti Pembimbing 2</option>
                      <option value="replace_both">Ganti Pembimbing 1 &amp; 2</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Nomor Keputusan / SK (opsional)</Label>
                    <Input
                      value={decNumber}
                      onChange={(e) => setDecNumber(e.target.value)}
                      placeholder="Otomatis jika dikosongkan"
                    />
                  </div>
                </div>

                {(() => {
                  const chosen = overview.projects.find((p) => p.id === decProjectId);
                  if (!chosen) return null;
                  return (
                    <div className="rounded-lg border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                      Penugasan aktif saat ini — <strong>P1:</strong>{" "}
                      {chosen.pembimbing_1?.name ?? "Belum ditetapkan"} • <strong>P2:</strong>{" "}
                      {chosen.pembimbing_2?.name ?? "Belum ditetapkan"} (Status:{" "}
                      {projectStatusLabel[chosen.status] ?? chosen.status})
                    </div>
                  );
                })()}

                <div className="grid gap-3 sm:grid-cols-2">
                  {decKind !== "replace_p2" && (
                    <div className="space-y-1">
                      <Label className="text-xs">Dosen Pembimbing 1</Label>
                      <select
                        value={decP1}
                        onChange={(e) => setDecP1(e.target.value)}
                        className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                        required
                      >
                        <option value="">-- Pilih Dosen Pembimbing 1 --</option>
                        {overview.lecturers.map((l) => (
                          <option key={l.user_id} value={l.user_id}>
                            {l.display_name} {l.nidn ? `(${l.nidn})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {decKind !== "replace_p1" && (
                    <div className="space-y-1">
                      <Label className="text-xs">Dosen Pembimbing 2</Label>
                      <select
                        value={decP2}
                        onChange={(e) => setDecP2(e.target.value)}
                        className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                        required
                      >
                        <option value="">-- Pilih Dosen Pembimbing 2 --</option>
                        {overview.lecturers.map((l) => (
                          <option key={l.user_id} value={l.user_id}>
                            {l.display_name} {l.nidn ? `(${l.nidn})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Tanggal Efektif Berlaku</Label>
                    <Input
                      type="datetime-local"
                      value={decEffectiveAt}
                      onChange={(e) => setDecEffectiveAt(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Kebijakan Tahap Saat Pergantian</Label>
                    <select
                      value={decRepeatStage}
                      onChange={(e) => setDecRepeatStage(e.target.value as "" | "1" | "2")}
                      className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="">Pertahankan progres tahap berjalan</option>
                      <option value="1">Ulangi Tahap 1 (siklus baru)</option>
                      <option value="2">Ulangi Tahap 2 (siklus baru)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Alasan Penetapan / Pergantian</Label>
                    <Input
                      value={decReason}
                      onChange={(e) => setDecReason(e.target.value)}
                      placeholder="Contoh: Penetapan awal TA 2025/2026"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Lampiran SK Dekan PDF (opsional)</Label>
                    <Input
                      type="file"
                      accept=".pdf"
                      onChange={(e) => setDecFile(e.target.files?.[0] ?? null)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                {(() => {
                  const chosen = overview.projects.find((p) => p.id === decProjectId);
                  const effP1 = decKind === "replace_p2" ? chosen?.pembimbing_1?.user_id : decP1;
                  const effP2 = decKind === "replace_p1" ? chosen?.pembimbing_2?.user_id : decP2;
                  const hasDupSupervisors = Boolean(effP1 && effP2 && effP1 === effP2);
                  return (
                    <>
                      {hasDupSupervisors && (
                        <p
                          role="alert"
                          className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                        >
                          Pembimbing 1 dan Pembimbing 2 tidak boleh berasal dari dosen yang sama.
                        </p>
                      )}
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          size="sm"
                          disabled={busy || hasDupSupervisors}
                          className="portal-gradient"
                        >
                          Tetapkan Keputusan Dekan
                        </Button>
                      </div>
                    </>
                  );
                })()}
              </form>
            </TabsContent>

            <TabsContent value="history" className="space-y-3 rounded-2xl border bg-card p-5">
              <h3 className="text-sm font-bold">Riwayat Penetapan &amp; Pergantian Pembimbing</h3>
              {overview.decisions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada keputusan Dekan yang tercatat.
                </p>
              ) : (
                <div className="space-y-2">
                  {overview.decisions.map((d) => {
                    const cancelable = canCancelDeanDecision(d).allowed;
                    return (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                      >
                        <div>
                          <p className="font-bold">
                            {d.decision_number} —{" "}
                            {decisionKindLabel[d.decision_kind] ?? d.decision_kind}
                          </p>
                          <p className="text-muted-foreground">
                            P1: {d.p1_name ?? "-"} • P2: {d.p2_name ?? "-"} • Efektif:{" "}
                            {fmtDateTime(d.effective_at)}
                          </p>
                          <p className="text-muted-foreground">Alasan: {d.reason}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              d.approval_status === "executed"
                                ? "default"
                                : d.approval_status === "cancelled"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {d.approval_status === "executed"
                              ? "Berlaku / Aktif"
                              : d.approval_status === "cancelled"
                                ? "Dibatalkan"
                                : "Terjadwal / Disetujui"}
                          </Badge>
                          {cancelable && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-destructive"
                              disabled={busy}
                              onClick={() => void handleCancelDecision(d.id, d.decision_number)}
                            >
                              Batalkan Jadwal
                            </Button>
                          )}
                          {d.decision_file_path && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void handleDownloadDecisionFile(
                                  d.project_id,
                                  d.decision_file_path as string,
                                  d.decision_number,
                                )
                              }
                            >
                              <Download className="size-3.5" />
                              Unduh SK
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void loadDetail(d.project_id)}
                          >
                            Buka Proyek
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="monitoring" className="space-y-4">
              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">
                    Pemeriksaan Laporan, Pengesahan &amp; Arsip Dokumen Disahkan (
                    {overview.reports.length})
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { key: "all", label: "Semua Dokumen" },
                        { key: "valid", label: "Riwayat Dokumen Disahkan" },
                        { key: "pending", label: "Menunggu Pengesahan" },
                      ] as const
                    ).map((df) => (
                      <Button
                        key={df.key}
                        type="button"
                        size="sm"
                        variant={deanReportFilter === df.key ? "default" : "outline"}
                        onClick={() => setDeanReportFilter(df.key)}
                      >
                        {df.label}
                      </Button>
                    ))}
                  </div>
                </div>
                {(() => {
                  const visibleReports = overview.reports.filter((rep) => {
                    if (deanReportFilter === "valid") return rep.status === "valid";
                    if (deanReportFilter === "pending") {
                      return (
                        rep.status === "draft" ||
                        rep.status === "pending_signatures" ||
                        rep.status === "scanned"
                      );
                    }
                    return true;
                  });
                  if (visibleReports.length === 0) {
                    return (
                      <p className="text-xs text-muted-foreground">
                        Tidak ada laporan tahapan atau surat keterangan pada filter ini.
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {visibleReports.map((rep) => (
                        <div
                          key={rep.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                        >
                          <div>
                            <p className="font-bold">
                              {rep.document_number} (
                              {rep.report_type === "completion_certificate"
                                ? "Surat Keterangan"
                                : `Laporan Tahap ${rep.stage_number ?? 1}`}
                              )
                            </p>
                            <p className="text-muted-foreground">
                              {rep.student_name} — {rep.project_title}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={rep.status === "valid" ? "default" : "secondary"}>
                              {certStatusLabel[rep.status] ?? rep.status}
                            </Badge>
                            {rep.report_type !== "completion_certificate" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void handlePrintStageReport(rep)}
                              >
                                <Printer className="size-3.5" />
                                Cetak
                              </Button>
                            )}
                            {rep.signed_file_path && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  void handleDownloadSignedCert(
                                    rep.project_id,
                                    rep.signed_file_path as string,
                                    rep.document_number,
                                  )
                                }
                              >
                                <Download className="size-3.5" />
                                PDF Final
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void loadDetail(rep.project_id)}
                            >
                              Periksa &amp; Sahkan
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <h3 className="text-sm font-bold">Monitoring Beban Bimbingan Dosen</h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left">
                        <th className="p-2">Dosen Pembimbing</th>
                        <th className="p-2">NIDN</th>
                        <th className="p-2 text-center">Aktif P1</th>
                        <th className="p-2 text-center">Aktif P2</th>
                        <th className="p-2 text-center">Total Aktif</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.lecturerWorkloads.map((w) => (
                        <tr key={w.user_id} className="border-b">
                          <td className="p-2 font-medium">{w.display_name}</td>
                          <td className="p-2 text-muted-foreground">{w.nidn ?? "-"}</td>
                          <td className="p-2 text-center">{w.p1_count}</td>
                          <td className="p-2 text-center">{w.p2_count}</td>
                          <td className="p-2 text-center font-bold">{w.total_active}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* SUPER ADMIN VIEW */}
      {roleTab === "super_admin" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: "Total Proyek TA", val: overview.projects.length },
              {
                label: "Menunggu Penetapan",
                val: overview.projects.filter((p) => p.status === "awaiting_assignment").length,
              },
              {
                label: "Sedang Bimbingan",
                val: overview.projects.filter(
                  (p) => p.status === "stage_1" || p.status === "stage_2",
                ).length,
              },
              {
                label: "Surat Keterangan Sah",
                val: overview.reports.filter(
                  (r) => r.report_type === "completion_certificate" && r.status === "valid",
                ).length,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{kpi.label}</p>
                <p className="mt-1 text-2xl font-extrabold text-primary">{kpi.val}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card p-4">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold">Status Aktivasi Menu Umum</p>
                <Badge variant={overview.moduleEnabled ? "default" : "secondary"}>
                  {overview.moduleEnabled
                    ? "Aktif untuk Mahasiswa & Dosen"
                    : "Belum Aktif untuk Umum (Hanya Super Admin & Dekan)"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Pastikan akun Dekan telah ditetapkan dan uji coba selesai sebelum mengaktifkan menu
                E-Bimbingan bagi seluruh Mahasiswa &amp; Dosen.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={overview.moduleEnabled ? "destructive" : "default"}
                className={overview.moduleEnabled ? "" : "portal-gradient"}
                disabled={busy}
                onClick={() => void handleToggleActivation(!overview.moduleEnabled)}
              >
                {overview.moduleEnabled ? "Nonaktifkan Menu Umum" : "Aktifkan untuk Umum"}
              </Button>
              {overview.decisions.some((d) => isDeanDecisionDue(d)) && (
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSyncDueDecisions()}
                >
                  Aktifkan Keputusan Jatuh Tempo (
                  {overview.decisions.filter((d) => isDeanDecisionDue(d)).length})
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleExportWorkbook()}
              >
                <FileSpreadsheet className="size-3.5" />
                Unduh Rekap Excel (.xlsx)
              </Button>
            </div>
          </div>

          <Tabs defaultValue="monitoring" className="space-y-4">
            <TabsList className="flex flex-wrap h-auto gap-1">
              <TabsTrigger value="monitoring">Monitoring &amp; Dokumen</TabsTrigger>
              <TabsTrigger value="workload">Data Mahasiswa &amp; Dosen</TabsTrigger>
              <TabsTrigger value="decisions">Keputusan &amp; Pergantian</TabsTrigger>
              <TabsTrigger value="certificates">Surat Keterangan &amp; Laporan</TabsTrigger>
              <TabsTrigger value="templates">Template &amp; Nomor Surat</TabsTrigger>
              <TabsTrigger value="dean-accounts">Kewenangan Dekan</TabsTrigger>
              <TabsTrigger value="settings">Pengaturan, Notifikasi &amp; Audit</TabsTrigger>
            </TabsList>

            <TabsContent value="monitoring" className="space-y-4">
              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">Monitoring Seluruh Proses &amp; Tahapan</h3>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { key: "all", label: "Semua" },
                      { key: "awaiting_assignment", label: "Menunggu Dekan" },
                      { key: "stage_1", label: "Tahap 1" },
                      { key: "stage_2", label: "Tahap 2" },
                      { key: "completed", label: "Selesai" },
                      { key: "certified", label: "Tersertifikasi" },
                      { key: "archived", label: "Diarsipkan" },
                    ].map((st) => (
                      <Button
                        key={st.key}
                        type="button"
                        size="sm"
                        variant={adminStatusFilter === st.key ? "default" : "outline"}
                        onClick={() => setAdminStatusFilter(st.key)}
                      >
                        {st.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left">
                        <th className="p-2">Mahasiswa</th>
                        <th className="p-2">Judul &amp; Jenis</th>
                        <th className="p-2">Pembimbing 1</th>
                        <th className="p-2">Pembimbing 2</th>
                        <th className="p-2">Tahapan</th>
                        <th className="p-2">Status</th>
                        <th className="p-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.projects
                        .filter(
                          (p) => adminStatusFilter === "all" || p.status === adminStatusFilter,
                        )
                        .map((p) => {
                          const s1Ok = p.stages.some(
                            (s) => s.stage_number === 1 && s.status === "validated",
                          );
                          const s2Ok = p.stages.some(
                            (s) => s.stage_number === 2 && s.status === "validated",
                          );
                          return (
                            <tr key={p.id} className="border-b">
                              <td className="p-2">
                                <p className="font-semibold">{p.student_name}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {p.student_nim ?? "-"}
                                </p>
                              </td>
                              <td className="p-2 max-w-xs">
                                <p className="font-medium line-clamp-2">{p.title}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {p.document_type}
                                </p>
                              </td>
                              <td className="p-2">{p.pembimbing_1?.name ?? "-"}</td>
                              <td className="p-2">{p.pembimbing_2?.name ?? "-"}</td>
                              <td className="p-2 text-[11px]">
                                <span className={s1Ok ? "text-emerald-700 font-semibold" : ""}>
                                  T1: {s1Ok ? "Selesai" : "Proses"}
                                </span>{" "}
                                •{" "}
                                <span className={s2Ok ? "text-emerald-700 font-semibold" : ""}>
                                  T2: {s2Ok ? "Selesai" : s1Ok ? "Aktif" : "Terkunci"}
                                </span>
                              </td>
                              <td className="p-2">
                                <Badge variant="outline">
                                  {projectStatusLabel[p.status] ?? p.status}
                                </Badge>
                              </td>
                              <td className="p-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {(canArchiveGuidanceProject(p.status) ||
                                    p.status === "archived") && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      disabled={busy}
                                      title={
                                        p.status === "archived"
                                          ? "Pulihkan dari arsip"
                                          : "Arsipkan proyek"
                                      }
                                      onClick={() =>
                                        void handleArchiveProject(
                                          p.id,
                                          p.title,
                                          p.status !== "archived",
                                        )
                                      }
                                    >
                                      {p.status === "archived" ? (
                                        <ArchiveRestore className="size-3.5" />
                                      ) : (
                                        <Archive className="size-3.5" />
                                      )}
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => void loadDetail(p.id)}
                                  >
                                    Buka
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <h3 className="text-sm font-bold">
                  Monitoring Dokumen Mahasiswa &amp; Catatan Revisi ({overview.documentStats.length}
                  )
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left">
                        <th className="p-2">Mahasiswa &amp; Proyek</th>
                        <th className="p-2 text-center">Dokumen</th>
                        <th className="p-2 text-center">Total Versi</th>
                        <th className="p-2 text-center">Catatan Terbuka</th>
                        <th className="p-2 text-center">Selesai</th>
                        <th className="p-2">Unggahan Terakhir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.documentStats.map((ds) => (
                        <tr key={ds.project_id} className="border-b">
                          <td className="p-2">
                            <p className="font-semibold">{ds.student_name}</p>
                            <p className="line-clamp-1 text-[11px] text-muted-foreground">
                              {ds.project_title}
                            </p>
                          </td>
                          <td className="p-2 text-center">{ds.doc_count}</td>
                          <td className="p-2 text-center font-semibold">{ds.version_count}</td>
                          <td className="p-2 text-center text-amber-700 font-semibold">
                            {ds.open_annotations}
                          </td>
                          <td className="p-2 text-center text-emerald-700 font-semibold">
                            {ds.resolved_annotations}
                          </td>
                          <td className="p-2 text-[11px] text-muted-foreground">
                            {ds.last_uploaded_at
                              ? `${ds.latest_file_name ?? "-"} (${fmtDateTime(ds.last_uploaded_at)})`
                              : "Belum ada unggahan"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="workload" className="space-y-4">
              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <h3 className="text-sm font-bold">
                  Data Mahasiswa Terdaftar E-Bimbingan ({overview.students.length} Mahasiswa)
                </h3>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left">
                        <th className="p-2">Nama Mahasiswa</th>
                        <th className="p-2">NIM</th>
                        <th className="p-2">Program Studi</th>
                        <th className="p-2 text-center">Jumlah Proyek</th>
                        <th className="p-2">Status Terakhir</th>
                        <th className="p-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.students.map((st) => (
                        <tr key={st.user_id} className="border-b">
                          <td className="p-2 font-medium">{st.display_name}</td>
                          <td className="p-2 text-muted-foreground">{st.nim ?? "-"}</td>
                          <td className="p-2">{st.study_program_name}</td>
                          <td className="p-2 text-center">{st.project_count}</td>
                          <td className="p-2">
                            {st.latest_status ? (
                              <Badge variant="outline">
                                {projectStatusLabel[st.latest_status] ?? st.latest_status}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">Belum mengajukan</span>
                            )}
                          </td>
                          <td className="p-2 text-right">
                            {st.latest_project_id && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void loadDetail(st.latest_project_id as string)}
                              >
                                Buka
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <h3 className="text-sm font-bold">
                  Data &amp; Beban Dosen Pembimbing ({overview.lecturerWorkloads.length} Dosen)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left">
                        <th className="p-2">Nama Dosen</th>
                        <th className="p-2">NIDN</th>
                        <th className="p-2 text-center">Bimbingan Tahap 1 (P1)</th>
                        <th className="p-2 text-center">Bimbingan Tahap 2 (P2)</th>
                        <th className="p-2 text-center">Total Aktif</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.lecturerWorkloads.map((w) => (
                        <tr key={w.user_id} className="border-b">
                          <td className="p-2 font-medium">{w.display_name}</td>
                          <td className="p-2 text-muted-foreground">{w.nidn ?? "-"}</td>
                          <td className="p-2 text-center">{w.p1_count}</td>
                          <td className="p-2 text-center">{w.p2_count}</td>
                          <td className="p-2 text-center font-bold text-primary">
                            {w.total_active}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <h3 className="text-sm font-bold">
                  Data Pembimbing Aktif Per Mahasiswa ({overview.projects.length} Proyek)
                </h3>
                <div className="overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-left">
                        <th className="p-2">Mahasiswa</th>
                        <th className="p-2">Judul Tugas Akhir</th>
                        <th className="p-2">Pembimbing 1</th>
                        <th className="p-2">Pembimbing 2</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.projects.map((p) => (
                        <tr key={p.id} className="border-b">
                          <td className="p-2">
                            <p className="font-medium">{p.student_name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {p.student_nim ?? "-"}
                            </p>
                          </td>
                          <td className="p-2 max-w-xs line-clamp-2">{p.title}</td>
                          <td className="p-2">{p.pembimbing_1?.name ?? "Belum ditetapkan"}</td>
                          <td className="p-2">{p.pembimbing_2?.name ?? "Belum ditetapkan"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="decisions" className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">
                  Administrasi Keputusan Dekan &amp; Riwayat Pergantian (Super Admin hanya
                  mengeksekusi keputusan sah Dekan)
                </h3>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant={decisionFilter === "all" ? "default" : "outline"}
                    onClick={() => setDecisionFilter("all")}
                  >
                    Semua Keputusan
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={decisionFilter === "replacements" ? "default" : "outline"}
                    onClick={() => setDecisionFilter("replacements")}
                  >
                    Riwayat Pergantian Pembimbing
                  </Button>
                </div>
              </div>
              {overview.decisions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada keputusan Dekan yang tercatat.
                </p>
              ) : (
                <div className="space-y-2">
                  {overview.decisions
                    .filter(
                      (d) =>
                        decisionFilter === "all" ||
                        d.decision_kind === "replace_p1" ||
                        d.decision_kind === "replace_p2" ||
                        d.decision_kind === "replace_both",
                    )
                    .map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                      >
                        <div>
                          <p className="font-bold">
                            {d.decision_number} •{" "}
                            {decisionKindLabel[d.decision_kind] ?? d.decision_kind}
                          </p>
                          <p className="text-muted-foreground">
                            P1: {d.p1_name ?? "-"} | P2: {d.p2_name ?? "-"} | Efektif:{" "}
                            {fmtDateTime(d.effective_at)}
                            {d.repeat_stage ? ` | Ulang Tahap ${d.repeat_stage}` : ""}
                          </p>
                          <p className="text-muted-foreground">Alasan: {d.reason}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={
                              d.approval_status === "executed"
                                ? "default"
                                : d.approval_status === "cancelled"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {d.approval_status === "executed"
                              ? "Sudah Aktif"
                              : d.approval_status === "cancelled"
                                ? "Dibatalkan"
                                : "Menunggu Eksekusi"}
                          </Badge>
                          {d.decision_file_path && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void handleDownloadDecisionFile(
                                  d.project_id,
                                  d.decision_file_path as string,
                                  d.decision_number,
                                )
                              }
                            >
                              <Download className="size-3.5" />
                              SK PDF
                            </Button>
                          )}
                          {d.approval_status === "approved" &&
                            (isDeanDecisionDue(d) ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleExecuteDecision(d.id)}
                              >
                                Aktifkan Penugasan
                              </Button>
                            ) : (
                              <Badge variant="outline">Terjadwal (Belum Efektif)</Badge>
                            ))}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void loadDetail(d.project_id)}
                          >
                            Buka Proyek
                          </Button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="certificates" className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">
                  Daftar Pengajuan Surat Keterangan, Verifikasi &amp; Laporan (
                  {overview.reports.length})
                </h3>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { key: "all", label: "Semua" },
                      { key: "draft", label: "Draf / Verifikasi" },
                      { key: "pending_signatures", label: "Menunggu 3 TTD" },
                      { key: "scanned", label: "Pindai Diunggah" },
                      { key: "valid", label: "Sah & Terarsip" },
                      { key: "revoked", label: "Dibatalkan" },
                    ] as const
                  ).map((cf) => (
                    <Button
                      key={cf.key}
                      type="button"
                      size="sm"
                      variant={certStatusFilter === cf.key ? "default" : "outline"}
                      onClick={() => setCertStatusFilter(cf.key)}
                    >
                      {cf.label}
                    </Button>
                  ))}
                </div>
              </div>
              {(() => {
                const filteredReps = overview.reports.filter(
                  (rep) => certStatusFilter === "all" || rep.status === certStatusFilter,
                );
                if (filteredReps.length === 0) {
                  return (
                    <p className="text-xs text-muted-foreground">
                      Tidak ada laporan atau surat keterangan pada status ini.
                    </p>
                  );
                }
                return (
                  <div className="space-y-2">
                    {filteredReps.map((rep) => (
                      <div
                        key={rep.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                      >
                        <div>
                          <p className="font-bold">
                            {rep.document_number} (
                            {rep.report_type === "completion_certificate"
                              ? "Surat Keterangan"
                              : `Laporan Tahap ${rep.stage_number ?? 1}`}
                            )
                          </p>
                          <p className="text-muted-foreground">
                            {rep.student_name} — {rep.project_title}
                          </p>
                          <p className="text-muted-foreground">
                            Kode QR: {rep.verification_code} • Status:{" "}
                            {certStatusLabel[rep.status] ?? rep.status}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {rep.report_type !== "completion_certificate" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handlePrintStageReport(rep)}
                            >
                              <Printer className="size-3.5" />
                              Cetak PDF
                            </Button>
                          )}
                          {rep.signed_file_path && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                void handleDownloadSignedCert(
                                  rep.project_id,
                                  rep.signed_file_path as string,
                                  rep.document_number,
                                )
                              }
                            >
                              <Download className="size-3.5" />
                              Unduh PDF Final
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void loadDetail(rep.project_id)}
                          >
                            Kelola &amp; Verifikasi
                          </Button>
                          {rep.status !== "revoked" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              disabled={busy}
                              onClick={() => void handleRevokeReport(rep.id, rep.document_number)}
                            >
                              <Ban className="size-3.5" />
                              Batalkan
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </TabsContent>

            <TabsContent value="templates" className="rounded-2xl border bg-card p-5">
              <form onSubmit={(e) => void handleSaveTemplates(e)} className="space-y-4">
                <h3 className="text-sm font-bold">
                  Pengelolaan Template Laporan PDF, Surat Keterangan, Nomor Surat &amp; Checklist
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Judul Template Laporan Tahapan</Label>
                    <Input
                      value={tplDraft.stage_report_title}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, stage_report_title: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Kota Penetapan Laporan</Label>
                    <Input
                      value={tplDraft.stage_report_city}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, stage_report_city: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-3">
                    <Label className="text-xs">Catatan Kaki Laporan Tahapan (opsional)</Label>
                    <Input
                      value={tplDraft.stage_report_footer_note}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, stage_report_footer_note: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Judul Template Surat Keterangan Bimbingan</Label>
                    <Input
                      value={tplDraft.certificate_title}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, certificate_title: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Paragraf Pembuka Surat Keterangan</Label>
                    <Textarea
                      rows={2}
                      value={tplDraft.certificate_opening}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, certificate_opening: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Paragraf Penutup Surat Keterangan</Label>
                    <Textarea
                      rows={3}
                      value={tplDraft.certificate_closing}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, certificate_closing: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Jabatan Pengesah (Dekan)</Label>
                    <Input
                      value={tplDraft.certificate_dean_title}
                      onChange={(e) =>
                        setTplDraft((p) => ({ ...p, certificate_dean_title: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Nama Pejabat Dekan (kosong = nama akun Dekan)</Label>
                    <Input
                      value={tplDraft.certificate_dean_name_override}
                      onChange={(e) =>
                        setTplDraft((p) => ({
                          ...p,
                          certificate_dean_name_override: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-3 border-t pt-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">No. Urut Berikut Laporan T1</Label>
                    <Input
                      type="number"
                      min={1}
                      value={tplDraft.next_stage1_seq}
                      onChange={(e) =>
                        setTplDraft((p) => ({
                          ...p,
                          next_stage1_seq: Number(e.target.value) || 1,
                        }))
                      }
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Pratinjau:{" "}
                      {formatSequentialGuidanceNumber(
                        cfgS1Prefix,
                        tplDraft.next_stage1_seq,
                        new Date(),
                        tplDraft.number_padding,
                      )}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">No. Urut Berikut Laporan T2</Label>
                    <Input
                      type="number"
                      min={1}
                      value={tplDraft.next_stage2_seq}
                      onChange={(e) =>
                        setTplDraft((p) => ({
                          ...p,
                          next_stage2_seq: Number(e.target.value) || 1,
                        }))
                      }
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Pratinjau:{" "}
                      {formatSequentialGuidanceNumber(
                        cfgS2Prefix,
                        tplDraft.next_stage2_seq,
                        new Date(),
                        tplDraft.number_padding,
                      )}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">No. Urut Berikut Surat Ket.</Label>
                    <Input
                      type="number"
                      min={1}
                      value={tplDraft.next_certificate_seq}
                      onChange={(e) =>
                        setTplDraft((p) => ({
                          ...p,
                          next_certificate_seq: Number(e.target.value) || 1,
                        }))
                      }
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Pratinjau:{" "}
                      {formatSequentialGuidanceNumber(
                        cfgCertPrefix,
                        tplDraft.next_certificate_seq,
                        new Date(),
                        tplDraft.number_padding,
                      )}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Digit Nomor Urut (2–6)</Label>
                    <Input
                      type="number"
                      min={2}
                      max={6}
                      value={tplDraft.number_padding}
                      onChange={(e) =>
                        setTplDraft((p) => ({
                          ...p,
                          number_padding: Number(e.target.value) || 3,
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="space-y-1 border-t pt-3">
                  <Label className="text-xs">
                    Daftar Checklist Verifikasi Kelengkapan Surat (satu baris per item)
                  </Label>
                  <Textarea
                    rows={4}
                    value={tplChecklistRaw}
                    onChange={(e) => setTplChecklistRaw(e.target.value)}
                  />
                </div>

                <Button type="submit" size="sm" disabled={busy} className="portal-gradient">
                  Simpan Template &amp; Penomoran
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="dean-accounts" className="rounded-2xl border bg-card p-5 space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <Users className="size-4 text-primary" />
                Penetapan Akun Dekan (Tanpa Mengubah Role Dosen / Portal Utama)
              </h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Pilih Akun Dosen / Staf</Label>
                  <select
                    value={deanUserId}
                    onChange={(e) => setDeanUserId(e.target.value)}
                    className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="">-- Pilih Akun --</option>
                    {overview.accounts.map((acc) => (
                      <option key={acc.user_id} value={acc.user_id}>
                        {acc.display_name} {acc.nidn ? `(NIDN ${acc.nidn})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Berlaku Hingga (opsional)</Label>
                  <Input
                    type="datetime-local"
                    value={deanValidUntil}
                    onChange={(e) => setDeanValidUntil(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Catatan / Nomor SK</Label>
                  <Input value={deanNote} onChange={(e) => setDeanNote(e.target.value)} />
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                className="portal-gradient"
                onClick={() => void handleGrantDean(true)}
              >
                Tetapkan sebagai Dekan E-Bimbingan
              </Button>
              <div className="space-y-2 border-t pt-3">
                {overview.deanPermissions.map((perm) => (
                  <div
                    key={perm.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold">{perm.display_name}</p>
                      <p className="text-muted-foreground">
                        {perm.note || "-"} •{" "}
                        {perm.valid_until
                          ? `s.d. ${fmtDateTime(perm.valid_until)}`
                          : "Tanpa batas waktu"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={perm.is_active ? "default" : "secondary"}>
                        {perm.is_active ? "Aktif" : "Nonaktif"}
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleGrantDean(!perm.is_active, perm.user_id)}
                      >
                        {perm.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="settings" className="space-y-4">
              <form
                onSubmit={(e) => void handleSaveSettings(e)}
                className="space-y-3 rounded-2xl border bg-card p-5"
              >
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <Settings className="size-4 text-primary" />
                  Pengaturan Modul E-Bimbingan
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Daftar Jenis Dokumen (pisahkan dengan koma)</Label>
                    <Input value={cfgDocTypes} onChange={(e) => setCfgDocTypes(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Prefix Nomor Laporan Tahap 1</Label>
                    <Input value={cfgS1Prefix} onChange={(e) => setCfgS1Prefix(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Prefix Nomor Laporan Tahap 2</Label>
                    <Input value={cfgS2Prefix} onChange={(e) => setCfgS2Prefix(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Prefix Nomor Surat Keterangan</Label>
                    <Input
                      value={cfgCertPrefix}
                      onChange={(e) => setCfgCertPrefix(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Batas Ukuran File (MB)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      value={cfgMaxMb}
                      onChange={(e) => setCfgMaxMb(Number(e.target.value) || 20)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={cfgHideNim}
                      onChange={(e) => setCfgHideNim(e.target.checked)}
                    />
                    Sembunyikan NIM pada halaman publik verifikasi QR Code
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={cfgRequireAdminCheck}
                      onChange={(e) => setCfgRequireAdminCheck(e.target.checked)}
                    />
                    Wajibkan checklist verifikasi kelengkapan sebelum penyiapan Surat Keterangan
                  </label>
                </div>
                <Button type="submit" size="sm" disabled={busy} className="portal-gradient">
                  Simpan Pengaturan
                </Button>
              </form>

              <form
                onSubmit={(e) => void handleSendReminder(e)}
                className="space-y-3 rounded-2xl border bg-card p-5"
              >
                <h3 className="flex items-center gap-2 text-sm font-bold">
                  <Bell className="size-4 text-primary" />
                  Kirim Notifikasi Pengingat E-Bimbingan
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Proyek Bimbingan</Label>
                    <select
                      value={remProjectId}
                      onChange={(e) => setRemProjectId(e.target.value)}
                      className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                      required
                    >
                      <option value="">-- Pilih Proyek --</option>
                      {overview.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.student_name} — {p.title.slice(0, 42)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Target Penerima</Label>
                    <select
                      value={remTarget}
                      onChange={(e) => setRemTarget(e.target.value as typeof remTarget)}
                      className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="all_participants">Semua Peserta Terkait</option>
                      <option value="student">Mahasiswa</option>
                      <option value="pembimbing_1">Pembimbing 1</option>
                      <option value="pembimbing_2">Pembimbing 2</option>
                      <option value="dekan">Dekan</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Judul Notifikasi</Label>
                    <Input
                      value={remTitle}
                      onChange={(e) => setRemTitle(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <Textarea
                  rows={2}
                  placeholder="Tuliskan pesan pengingat tindak lanjut revisi, validasi, atau tanda tangan…"
                  value={remMessage}
                  onChange={(e) => setRemMessage(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" disabled={busy} variant="outline">
                  Kirim Notifikasi Pengingat
                </Button>
              </form>

              <div className="space-y-3 rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-bold">
                    <History className="size-4 text-primary" />
                    Audit Log Aktivitas E-Bimbingan
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loadingAuditLogs}
                    onClick={() => void handleLoadAuditLogs()}
                  >
                    <RefreshCw className={`size-3.5 ${loadingAuditLogs ? "animate-spin" : ""}`} />
                    Muat Log Aktivitas
                  </Button>
                </div>
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Klik &ldquo;Muat Log Aktivitas&rdquo; untuk menampilkan riwayat audit
                    E-Bimbingan.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto space-y-2">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="rounded-lg border p-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold">{log.action}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {fmtDateTime(log.created_at)}
                          </span>
                        </div>
                        <p className="text-muted-foreground">
                          Pelaku: {log.actor_name} • Entitas: {log.entity}
                        </p>
                        {log.summary && (
                          <p className="mt-1 truncate text-[11px] text-muted-foreground">
                            {log.summary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* PROJECT LIST (Shared, filtered & paginated per active role tab) */}
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">
            Daftar Proyek Bimbingan ({filteredProjects.length})
          </h3>
          {totalProjectPages > 1 && (
            <span className="text-xs text-muted-foreground">
              Halaman {safeProjectPage} dari {totalProjectPages}
            </span>
          )}
        </div>
        {filteredProjects.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Belum ada proyek bimbingan pada tampilan ini.
          </p>
        ) : (
          <div className="space-y-2.5">
            {paginatedProjects.map((p) => {
              const stats = overview.documentStats.find((ds) => ds.project_id === p.id);
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors hover:bg-muted/20"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{p.document_type}</Badge>
                      <Badge>{projectStatusLabel[p.status] ?? p.status}</Badge>
                      {p.unread_chat_count > 0 && (
                        <Badge variant="destructive">{p.unread_chat_count} pesan baru</Badge>
                      )}
                    </div>
                    <p className="font-semibold text-foreground">{p.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Mahasiswa: <strong>{p.student_name}</strong>{" "}
                      {p.student_nim ? `(${p.student_nim})` : ""} • Prodi: {p.study_program_name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      P1: {p.pembimbing_1?.name ?? "Belum ditetapkan"} • P2:{" "}
                      {p.pembimbing_2?.name ?? "Belum ditetapkan"}
                      {stats && stats.doc_count > 0
                        ? ` • ${stats.doc_count} dokumen (${stats.version_count} versi)${
                            stats.open_annotations > 0
                              ? ` • ${stats.open_annotations} revisi terbuka`
                              : ""
                          }`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={selectedProjectId === p.id ? "default" : "outline"}
                    onClick={() => void loadDetail(p.id)}
                  >
                    Buka Ruang Bimbingan
                  </Button>
                </div>
              );
            })}
            {totalProjectPages > 1 && (
              <div className="flex items-center justify-between border-t pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={safeProjectPage <= 1}
                  onClick={() => setProjectPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-3.5" />
                  Sebelumnya
                </Button>
                <span className="text-xs text-muted-foreground">
                  Halaman {safeProjectPage} / {totalProjectPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={safeProjectPage >= totalProjectPages}
                  onClick={() => setProjectPage((p) => Math.min(totalProjectPages, p + 1))}
                >
                  Berikutnya
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <Dialog open={Boolean(previewDoc)} onOpenChange={(open) => !open && setPreviewDoc(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>{previewDoc?.title ?? "Pratinjau Dokumen"}</DialogTitle>
            <DialogDescription>
              Pratinjau dokumen cetak resmi E-Bimbingan menggunakan Kop Surat aktif sebelum dicetak
              atau diunduh.
            </DialogDescription>
          </DialogHeader>
          {previewDoc && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Orientasi:</span>
                  {(["portrait", "landscape"] as const).map((orient) => (
                    <Button
                      key={orient}
                      type="button"
                      size="sm"
                      variant={previewDoc.orientation === orient ? "default" : "outline"}
                      onClick={() => {
                        const targetPaper = previewDoc.paperSize;
                        const fn = previewDoc.render;
                        void Promise.resolve(fn(orient, targetPaper)).then((nextHtml) => {
                          setPreviewDoc((curr) =>
                            curr ? { ...curr, orientation: orient, html: nextHtml } : null,
                          );
                        });
                      }}
                    >
                      {orient === "portrait" ? "Portrait" : "Landscape"}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Kertas:</span>
                  {(["A4", "F4"] as const).map((paper) => (
                    <Button
                      key={paper}
                      type="button"
                      size="sm"
                      variant={previewDoc.paperSize === paper ? "default" : "outline"}
                      onClick={() => {
                        const targetOrient = previewDoc.orientation;
                        const fn = previewDoc.render;
                        void Promise.resolve(fn(targetOrient, paper)).then((nextHtml) => {
                          setPreviewDoc((curr) =>
                            curr ? { ...curr, paperSize: paper, html: nextHtml } : null,
                          );
                        });
                      }}
                    >
                      {paper}
                    </Button>
                  ))}
                </div>
              </div>
              <iframe
                title={previewDoc.title}
                srcDoc={previewDoc.html}
                sandbox="allow-same-origin"
                className="h-[72dvh] w-full rounded-lg border bg-white"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => printHtmlDocument(previewDoc.html)}
                >
                  <Printer className="size-3.5" />
                  Cetak PDF
                </Button>
                <Button type="button" size="sm" onClick={() => setPreviewDoc(null)}>
                  Tutup
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
