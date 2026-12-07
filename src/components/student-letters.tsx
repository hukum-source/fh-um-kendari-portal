import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileDown,
  FileUp,
  History,
  Info,
  LoaderCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { promptInput } from "./confirm-dialog";
import { SuketTemplateSettings } from "./suket-template-settings";
import { CustomServiceForm } from "./custom-service-form";
import { CustomSubmissionHistory } from "./custom-submission-history";
import { DocumentPreviewDialog, type DocumentPreviewData } from "./document-preview-dialog";
import { statusLabels, type ServiceStatus } from "@/lib/service-config";
import { previewNextOutgoingNumber } from "@/lib/outgoing-letter-config";
import {
  getStudentLetterDownload,
  getStudentLetterPreview,
  getStudentLetterWorkspace,
  issueStudentLetter,
  resubmitStudentLetter,
  reviewStudentLetter,
  uploadSuketAttachment,
  type SuketLetterRowItem,
} from "@/lib/student-letters.functions";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { deliverFile } from "@/lib/file-download";
import {
  listPublishedCustomServices,
  type PublishedCustomService,
} from "@/lib/service-catalog.functions";
import { groupCustomServiceTabs } from "@/lib/service-tab-groups";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import {
  buildStudentLetterPdfHtml,
  printPdfBlob,
  printStudentLetterPdf,
} from "@/lib/student-letter-pdf";

type Workspace = Awaited<ReturnType<typeof getStudentLetterWorkspace>>;
type WorkspaceField = Workspace["fields"][number] & {
  type?: "text" | "textarea" | "date" | "number" | "select";
  required?: boolean;
  options?: string[];
  helpText?: string;
};
type WorkspaceIdentity = Workspace["identity"] & {
  faculty?: string;
  semester?: string;
  academicYear?: string;
  academicStatus?: string;
  nimVerified?: boolean;
};

function base64ToBlob(base64: string, mime: string) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeZone: "Asia/Makassar",
  }).format(new Date(iso));
}

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Makassar",
  }).format(new Date(iso));
}

function statusBadgeClass(status: string) {
  if (status === "approved") {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
  }
  if (status === "revision") {
    return "bg-orange-500/15 text-orange-700 dark:text-orange-300";
  }
  if (status === "in_review") {
    return "bg-blue-500/15 text-blue-700 dark:text-blue-300";
  }
  if (status === "rejected") {
    return "bg-destructive/15 text-destructive";
  }
  return "bg-amber-500/15 text-amber-800 dark:text-amber-300";
}

function readSnapshotString(obj: unknown, keys: string[]): string {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
  const record = obj as Record<string, unknown>;
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return "";
}

export function StudentLetters({
  initialData,
  view = "all",
  customServices: initialCustomServices,
}: {
  initialData: Workspace;
  view?: "all" | "settings" | "submissions";
  customServices?: PublishedCustomService[];
}) {
  const [workspace, setWorkspace] = useState<Workspace>(initialData);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attachmentPath, setAttachmentPath] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [ready, setReady] = useState<{
    id: string;
    blob: Blob;
    filename: string;
    isPdf: boolean;
  } | null>(null);

  // Filter & search for Admin queue
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Detail & timeline dialog
  const [detailLetter, setDetailLetter] = useState<SuketLetterRowItem | null>(null);

  // Revision dialog for student
  const [revisionTarget, setRevisionTarget] = useState<SuketLetterRowItem | null>(null);
  const [revisionAnswers, setRevisionAnswers] = useState<Record<string, string>>({});
  const [revisionAttachmentPath, setRevisionAttachmentPath] = useState<string | null>(null);
  const [revisionAttachmentName, setRevisionAttachmentName] = useState("");

  // Admin approval modal
  const [approvalTarget, setApprovalTarget] = useState<SuketLetterRowItem | null>(null);
  const [approvalNumber, setApprovalNumber] = useState("");
  const [approvalSchemeId, setApprovalSchemeId] = useState("");
  const [approvalNote, setApprovalNote] = useState("");
  const [approvalFile, setApprovalFile] = useState<File | null>(null);

  // Popup & document preview states
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [customDialogOpen, setCustomDialogOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewTargetId, setPreviewTargetId] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<DocumentPreviewData | null>(null);

  // Custom service compatibility
  const [customServices, setCustomServices] = useState<PublishedCustomService[]>(
    initialCustomServices ?? [],
  );
  const [selectedCustomSlug, setSelectedCustomSlug] = useState("");
  const [customHistoryVersion, setCustomHistoryVersion] = useState(0);

  const loadCustomServices = useServerFn(listPublishedCustomServices);
  const reload = useServerFn(getStudentLetterWorkspace);
  const issue = useSavingServerFn(issueStudentLetter);
  const resubmit = useSavingServerFn(resubmitStudentLetter);
  const uploadAttachmentFn = useServerFn(uploadSuketAttachment);
  const getFile = useServerFn(getStudentLetterDownload);
  const getPreview = useServerFn(getStudentLetterPreview);
  const loadPrintableLetterhead = useServerFn(getPrintableLetterhead);
  const review = useSavingServerFn(reviewStudentLetter);

  useEffect(() => {
    setWorkspace(initialData);
  }, [initialData]);

  useEffect(() => {
    if (initialCustomServices) setCustomServices(initialCustomServices);
  }, [initialCustomServices]);

  useEffect(() => {
    if (!workspace.staff && view === "all" && !initialCustomServices) {
      void loadCustomServices?.()
        .then((r) => {
          if (r?.services) setCustomServices(r.services);
        })
        .catch(() => {
          /* Fallback to native Suket Aktif form */
        });
    }
  }, [initialCustomServices, loadCustomServices, view, workspace.staff]);

  if (view === "settings") {
    return <SuketTemplateSettings initialData={workspace} />;
  }

  const activeCustomLetters = !workspace.staff
    ? groupCustomServiceTabs(customServices).activeLetters
    : [];
  const activeCustomLetter =
    activeCustomLetters.find((item) => item.slug === selectedCustomSlug) ??
    activeCustomLetters[0] ??
    null;

  const identity = workspace.identity as WorkspaceIdentity;
  const serviceEnabled = workspace.enabled ?? true;
  const issuanceMode =
    workspace.issuanceMode ?? (workspace.available ? "automatic" : "admin_verification");
  const normalizedFields: WorkspaceField[] = (workspace.fields ?? []).map((f) => ({
    ...f,
    type: (f as WorkspaceField).type ?? (f.key === "keperluan" ? "textarea" : "text"),
    required: (f as WorkspaceField).required ?? true,
    options: (f as WorkspaceField).options ?? [],
    helpText: (f as WorkspaceField).helpText ?? "",
  }));

  const hasIdentity = Boolean(
    identity.name?.trim() && identity.nim?.trim() && identity.program?.trim(),
  );
  const missingRequiredFields = normalizedFields.filter(
    (f) => f.required !== false && !(answers[f.key] ?? "").trim(),
  );
  const missingAttachment = Boolean(workspace.attachmentRequired && !attachmentPath);

  async function prepare(id: string, format?: "pdf" | "docx") {
    const file = await getFile({ data: { id, ...(format ? { format } : {}) } });
    const mime =
      (file as { mime?: string }).mime ||
      (file.filename.toLowerCase().endsWith(".pdf")
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const blob = base64ToBlob(file.base64, mime);
    const isPdf = mime === "application/pdf" || file.filename.toLowerCase().endsWith(".pdf");
    setReady({ id, blob, filename: file.filename, isPdf });
    return { blob, filename: file.filename, isPdf };
  }

  async function handleDownload(id: string, format: "pdf" | "docx") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const prepared = await prepare(id, format);
      await deliverFile(prepared.blob, prepared.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dokumen belum dapat diunduh.");
    } finally {
      setBusy(false);
    }
  }

  async function printPdf(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      try {
        const prepared = await prepare(id, "pdf");
        if (prepared.isPdf && printPdfBlob(prepared.blob)) {
          setMessage("Jendela cetak PDF dibuka.");
          return;
        }
      } catch {
        /* Fallback to printable HTML if PDF binary unavailable */
      }

      const letter = workspace.letters.find((item) => item.id === id);
      if (!letter) throw new Error("Data surat tidak ditemukan. Muat ulang halaman.");
      const { letterhead } = await loadPrintableLetterhead();
      const letterAnswers =
        letter.answers && typeof letter.answers === "object" && !Array.isArray(letter.answers)
          ? (letter.answers as Record<string, unknown>)
          : {};
      const html = buildStudentLetterPdfHtml({
        answers: letterAnswers,
        letterhead,
        origin: window.location.origin,
        createdAt: letter.created_at,
      });
      if (!printStudentLetterPdf(html)) throw new Error("Jendela cetak tidak dapat dibuka.");
      setMessage("Jendela cetak surat dibuka.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dokumen cetak belum dapat disiapkan.");
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(id: string, label?: string) {
    setPreviewTargetId(id);
    setPreviewOpen(true);
    setPreviewLoading(true);
    setError("");
    try {
      const res = await getPreview({ data: { id } });
      setPreviewData({
        title: res.templateName || "Surat Keterangan Aktif Kuliah",
        ...(label || res.letterNumber ? { subtitle: label || res.letterNumber } : {}),
        ...(res.pdfBase64 ? { pdfBase64: res.pdfBase64 } : {}),
        ...(res.htmlPreview ? { htmlPreview: res.htmlPreview } : {}),
        hasDocx: res.hasDocx,
      });
    } catch (err) {
      setPreviewOpen(false);
      setPreviewData(null);
      setError(err instanceof Error ? err.message : "Pratinjau surat belum dapat dimuat.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleUploadAttachment(
    file: File,
    onDone: (res: { path: string; fileName: string }) => void,
  ) {
    if (file.size > 5 * 1024 * 1024) {
      setError("Ukuran lampiran maksimal 5 MB.");
      return;
    }
    setUploadingAttachment(true);
    setError("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      const res = await uploadAttachmentFn({
        data: {
          file_name: file.name,
          content_type: file.type || "application/octet-stream",
          base64: btoa(binary),
        },
      });
      onDone(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lampiran belum dapat diunggah.");
    } finally {
      setUploadingAttachment(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setReady(null);
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    try {
      const result = await issue({
        data: {
          request_id: id,
          answers,
          ...(attachmentPath ? { attachment_path: attachmentPath } : {}),
        },
      });
      setWorkspace(await reload());
      setRequestId(null);
      setAnswers({});
      setAttachmentPath(null);
      setAttachmentName("");
      setCreateDialogOpen(false);
      if (result.automatic) {
        await prepare(result.id, "pdf");
      }
      setMessage(
        result.automatic
          ? "Surat berhasil dibuat dan siap diunduh."
          : "Pengajuan surat terkirim ke Admin untuk ditinjau.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Surat belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }

  function openRevisionModal(letter: SuketLetterRowItem) {
    const rawAnswers =
      letter.answers && typeof letter.answers === "object" && !Array.isArray(letter.answers)
        ? (letter.answers as Record<string, unknown>)
        : {};
    const initial: Record<string, string> = {};
    for (const f of normalizedFields) {
      const val = rawAnswers[f.key];
      initial[f.key] = typeof val === "string" || typeof val === "number" ? String(val) : "";
    }
    setRevisionAnswers(initial);
    setRevisionAttachmentPath(letter.attachment_path ?? null);
    setRevisionAttachmentName("");
    setRevisionTarget(letter);
  }

  async function submitRevision(event: React.FormEvent) {
    event.preventDefault();
    if (!revisionTarget) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await resubmit({
        data: {
          id: revisionTarget.id,
          answers: revisionAnswers,
          ...(revisionAttachmentPath !== undefined
            ? { attachment_path: revisionAttachmentPath }
            : {}),
        },
      });
      setRevisionTarget(null);
      setWorkspace(await reload());
      setMessage("Perbaikan pengajuan berhasil dikirim ulang ke petugas.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Perbaikan belum dapat dikirim ulang.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewManual(
    id: string,
    status: "in_review" | "revision" | "rejected" | "approved",
    options?: { file?: File; note?: string; letterNumber?: string; schemeId?: string },
  ) {
    let note = options?.note ?? "";
    if (status === "rejected" && !note) {
      const answer = await promptInput("Catatan penolakan surat", {
        placeholder: "Alasan penolakan",
      });
      if (!answer) return;
      note = answer;
    }
    if (status === "revision" && !note) {
      const answer = await promptInput("Catatan perbaikan untuk mahasiswa", {
        placeholder: "Jelaskan bagian yang perlu diperbaiki mahasiswa",
      });
      if (!answer) return;
      note = answer;
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      let base64: string | undefined;
      if (options?.file) {
        if (
          !options.file.name.toLowerCase().endsWith(".docx") ||
          options.file.size > 10 * 1024 * 1024
        ) {
          throw new Error("Gunakan Word .docx maksimal 10 MB.");
        }
        const bytes = new Uint8Array(await options.file.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        base64 = btoa(binary);
      }

      await review({
        data: {
          id,
          status: options?.file ? "approved" : status,
          note,
          ...(base64 ? { document_base64: base64 } : {}),
          ...(options?.letterNumber ? { letter_number: options.letterNumber } : {}),
          ...(options?.schemeId ? { numbering_scheme_id: options.schemeId } : {}),
        },
      });
      setApprovalTarget(null);
      setApprovalFile(null);
      setApprovalNote("");
      setApprovalNumber("");
      setApprovalSchemeId("");
      setWorkspace(await reload());
      setMessage(
        status === "approved" || options?.file
          ? "Surat disetujui dan file PDF/Word sudah tersedia bagi mahasiswa."
          : "Status pengajuan diperbarui.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  // Fallback to custom service active-letter ONLY if native Suket template is not active
  if (view === "all" && !workspace.available && activeCustomLetter) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FileCheck2 />
            </span>
            <div>
              <h2 className="text-xl font-bold">{activeCustomLetter.title}</h2>
              {activeCustomLetter.description && (
                <p className="text-sm text-muted-foreground">{activeCustomLetter.description}</p>
              )}
            </div>
          </div>
          <Button
            type="button"
            className="portal-gradient"
            onClick={() => setCustomDialogOpen(true)}
          >
            <Plus className="size-4" />
            Ajukan {activeCustomLetter.title}
          </Button>
        </div>
        {activeCustomLetters.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {activeCustomLetters.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant={item.slug === activeCustomLetter.slug ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setSelectedCustomSlug(item.slug);
                  setCustomDialogOpen(true);
                }}
              >
                {item.title}
              </Button>
            ))}
          </div>
        )}
        <CustomSubmissionHistory
          refreshToken={customHistoryVersion}
          filterSlugs={activeCustomLetters.map((item) => item.slug)}
          title="Riwayat pengajuan aktif kuliah"
          emptyText="Belum ada pengajuan aktif kuliah."
        />
        <Dialog open={customDialogOpen} onOpenChange={setCustomDialogOpen}>
          <DialogContent className="portal-dialog max-h-[90vh] max-w-xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{activeCustomLetter.title}</DialogTitle>
              <DialogDescription>
                {activeCustomLetter.description ||
                  "Isi formulir pengajuan surat keterangan aktif kuliah."}
              </DialogDescription>
            </DialogHeader>
            <CustomServiceForm
              key={activeCustomLetter.id}
              service={activeCustomLetter}
              embedded
              onSubmitted={() => setCustomHistoryVersion((v) => v + 1)}
            />
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const lettersList = workspace.letters as SuketLetterRowItem[];
  const filteredLetters = lettersList.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const studentName =
      readSnapshotString(item.student_snapshot, ["nama"]) ||
      readSnapshotString(item.answers, ["nama", "nama_mahasiswa", "nama_lengkap"]);
    const studentNim =
      readSnapshotString(item.student_snapshot, ["nim"]) ||
      readSnapshotString(item.answers, ["nim"]);
    const purpose = item.purpose || readSnapshotString(item.answers, ["keperluan"]);
    return `${item.letter_number} ${item.request_code ?? ""} ${studentName} ${studentNim} ${purpose}`
      .toLowerCase()
      .includes(q);
  });

  const stats = workspace.stats ?? {
    total: lettersList.length,
    submitted: lettersList.filter((l) => l.status === "submitted").length,
    in_review: lettersList.filter((l) => l.status === "in_review").length,
    revision: lettersList.filter((l) => l.status === "revision").length,
    approved: lettersList.filter((l) => l.status === "approved").length,
    rejected: lettersList.filter((l) => l.status === "rejected").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileCheck2 className="size-5" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-foreground">Surat Keterangan Aktif Kuliah</h2>
            <p className="text-xs text-muted-foreground">
              {workspace.staff
                ? "Kelola pengajuan Surat Keterangan Aktif Kuliah mahasiswa dan penerbitan dokumen resmi PDF."
                : issuanceMode === "automatic" && workspace.available
                  ? "Penerbitan otomatis: surat resmi & PDF diterbitkan langsung setelah pengajuan valid."
                  : "Verifikasi Admin: pengajuan diperiksa petugas sebelum surat PDF resmi diterbitkan."}
            </p>
          </div>
        </div>

        {workspace.isSuperAdmin && view === "submissions" && (
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard" search={{ menu: "suket-templates" }}>
              Pengaturan Template Surat
            </Link>
          </Button>
        )}
      </div>

      {/* STUDENT POPUP TRIGGER & MECHANISM SUMMARY */}
      {view !== "submissions" && !workspace.staff && (
        <>
          {!serviceEnabled ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200"
            >
              Layanan pengajuan Surat Keterangan Aktif Kuliah saat ini sedang dinonaktifkan
              sementara. Riwayat surat yang pernah Anda ajukan tetap dapat diakses di bawah.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-4 text-sm">
                <div className="flex flex-1 items-start gap-3">
                  {issuanceMode === "automatic" && workspace.available ? (
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
                  ) : (
                    <Clock className="mt-0.5 size-4 shrink-0 text-primary" />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">
                      {issuanceMode === "automatic" && workspace.available
                        ? "Mekanisme Penerbitan Otomatis Aktif"
                        : "Mekanisme Verifikasi Admin"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {issuanceMode === "automatic" && workspace.available
                        ? "Data profil Anda diambil otomatis. Setelah mengirim formulir, nomor surat keluar dialokasikan secara otomatis dan surat PDF resmi langsung tersedia untuk dipratinjau, disimpan PDF, atau dicetak."
                        : "Data profil Anda diambil otomatis. Setelah pengajuan dikirim, petugas administrasi akan memverifikasi dan menerbitkan dokumen PDF resmi."}
                    </p>
                    {workspace.requirementsText && (
                      <p className="mt-1.5 rounded-md bg-background/80 p-2.5 text-xs text-foreground">
                        <strong>Ketentuan:</strong> {workspace.requirementsText}
                      </p>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  className="portal-gradient shrink-0"
                  onClick={() => setCreateDialogOpen(true)}
                >
                  <Plus className="size-4" />
                  Ajukan Surat Aktif Kuliah
                </Button>
              </div>

              {!hasIdentity && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                >
                  <span>
                    Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.
                  </span>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/dashboard" search={{ menu: "profile" }}>
                      Lengkapi Profil
                    </Link>
                  </Button>
                </div>
              )}

              <Dialog
                open={createDialogOpen}
                onOpenChange={(open) => {
                  if (!open && !busy) setCreateDialogOpen(false);
                }}
              >
                <DialogContent className="portal-dialog max-h-[90vh] max-w-2xl overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Ajukan Surat Keterangan Aktif Kuliah</DialogTitle>
                    <DialogDescription>
                      Periksa data profil otomatis Anda dan lengkapi data tambahan pengajuan.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={(e) => void submit(e)} className="space-y-5">
                    {/* 1. Data Mahasiswa Otomatis dari Profil */}
                    <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-foreground">
                            1. Data Akademik Otomatis (dari Profil Anda)
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            Informasi di bawah ini terisi otomatis dan tidak perlu diketik ulang.
                          </p>
                        </div>
                        {!hasIdentity && (
                          <Button asChild size="sm" variant="outline">
                            <Link to="/dashboard" search={{ menu: "profile" }}>
                              Lengkapi Profil
                            </Link>
                          </Button>
                        )}
                      </div>

                      <dl className="grid gap-3 border-t pt-3 sm:grid-cols-3">
                        <div>
                          <dt className="text-xs text-muted-foreground">Nama lengkap</dt>
                          <dd className="mt-0.5 break-words text-sm font-semibold">
                            {identity.name || "Belum diisi"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">NIM</dt>
                          <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                            <span>{identity.nim || "Belum diisi"}</span>
                            {identity.nimVerified && (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                                Terverifikasi
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Program studi</dt>
                          <dd className="mt-0.5 break-words text-sm font-semibold">
                            {identity.program || "Belum diisi"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted-foreground">Fakultas</dt>
                          <dd className="mt-0.5 text-sm font-medium">
                            {identity.faculty || "Fakultas Hukum"}
                          </dd>
                        </div>
                        {identity.semester && (
                          <div>
                            <dt className="text-xs text-muted-foreground">Semester berjalan</dt>
                            <dd className="mt-0.5 text-sm font-medium">
                              Semester {identity.semester}
                            </dd>
                          </div>
                        )}
                        {identity.academicYear && (
                          <div>
                            <dt className="text-xs text-muted-foreground">Tahun akademik</dt>
                            <dd className="mt-0.5 text-sm font-medium">{identity.academicYear}</dd>
                          </div>
                        )}
                        <div>
                          <dt className="text-xs text-muted-foreground">Status akademik</dt>
                          <dd className="mt-0.5 text-sm font-medium">
                            {identity.academicStatus || "Aktif Kuliah"}
                          </dd>
                        </div>
                      </dl>

                      {!hasIdentity && (
                        <p role="alert" className="text-sm font-medium text-destructive">
                          Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.
                        </p>
                      )}
                    </section>

                    {/* 2. Data Tambahan Pengajuan */}
                    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
                      <div>
                        <h3 className="text-sm font-bold text-foreground">
                          2. Data Tambahan Pengajuan
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Isi keperluan dan keterangan tambahan yang diperlukan untuk penerbitan
                          surat.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        {normalizedFields.map((field) => {
                          const isWide = field.type === "textarea" || normalizedFields.length === 1;
                          return (
                            <label
                              key={field.key}
                              className={`grid gap-1.5 text-sm font-medium ${isWide ? "sm:col-span-2" : ""}`}
                            >
                              <span>
                                {field.label}
                                {field.required !== false && (
                                  <span className="text-destructive"> *</span>
                                )}
                              </span>
                              {field.type === "textarea" ? (
                                <Textarea
                                  rows={3}
                                  required={field.required !== false}
                                  maxLength={5000}
                                  value={answers[field.key] ?? ""}
                                  placeholder={field.helpText || undefined}
                                  onChange={(e) => {
                                    setAnswers({ ...answers, [field.key]: e.target.value });
                                    setRequestId(null);
                                  }}
                                />
                              ) : field.type === "select" ? (
                                <select
                                  required={field.required !== false}
                                  className="h-10 rounded-md border bg-background px-3 text-sm"
                                  value={answers[field.key] ?? ""}
                                  onChange={(e) => {
                                    setAnswers({ ...answers, [field.key]: e.target.value });
                                    setRequestId(null);
                                  }}
                                >
                                  <option value="">-- Pilih --</option>
                                  {(field.options ?? []).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <Input
                                  type={
                                    field.type === "date"
                                      ? "date"
                                      : field.type === "number"
                                        ? "number"
                                        : "text"
                                  }
                                  required={field.required !== false}
                                  maxLength={5000}
                                  value={answers[field.key] ?? ""}
                                  placeholder={field.helpText || undefined}
                                  onChange={(e) => {
                                    setAnswers({ ...answers, [field.key]: e.target.value });
                                    setRequestId(null);
                                  }}
                                />
                              )}
                              {field.helpText && (
                                <span className="text-xs font-normal text-muted-foreground">
                                  {field.helpText}
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>

                      {(workspace.attachmentRequired || workspace.attachmentLabel) && (
                        <div className="space-y-2 border-t pt-3">
                          <Label htmlFor="suket-attachment">
                            {workspace.attachmentLabel || "Dokumen pendukung (opsional)"}
                            {workspace.attachmentRequired && (
                              <span className="text-destructive"> *</span>
                            )}
                          </Label>
                          <div className="flex flex-wrap items-center gap-3">
                            <Input
                              id="suket-attachment"
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
                              disabled={busy || uploadingAttachment}
                              className="max-w-sm"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) {
                                  void handleUploadAttachment(f, (res) => {
                                    setAttachmentPath(res.path);
                                    setAttachmentName(res.fileName);
                                  });
                                }
                              }}
                            />
                            {uploadingAttachment && (
                              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <LoaderCircle className="size-3.5 animate-spin" />
                                Mengunggah lampiran…
                              </span>
                            )}
                            {attachmentPath && (
                              <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="size-3.5" />
                                {attachmentName || "Lampiran terunggah"}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Format PDF, JPG, atau PNG maksimal 5 MB.
                          </p>
                        </div>
                      )}
                    </section>

                    {/* 3. Ringkasan Data Sebelum Dikirim */}
                    <section className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                          <ClipboardCheck className="size-4 text-primary" />
                          3. Ringkasan Data Sebelum Dikirim
                        </h3>
                        {hasIdentity && missingRequiredFields.length === 0 && !missingAttachment ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="size-3.5" />
                            Siap dikirim
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            <Info className="size-3.5" />
                            Lengkapi data wajib
                          </span>
                        )}
                      </div>

                      <dl className="grid gap-2 text-xs sm:grid-cols-2">
                        <div>
                          <dt className="text-muted-foreground">Identitas Mahasiswa</dt>
                          <dd className="font-medium text-foreground">
                            {identity.name || "—"} ({identity.nim || "—"}) ·{" "}
                            {identity.program || "—"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Mekanisme Penerbitan</dt>
                          <dd className="font-medium text-foreground">
                            {issuanceMode === "automatic" && workspace.available
                              ? "Otomatis — Langsung Terbit PDF"
                              : "Verifikasi Admin"}
                          </dd>
                        </div>
                        {normalizedFields.map((f) => (
                          <div key={f.key} className="sm:col-span-2">
                            <dt className="text-muted-foreground">{f.label}</dt>
                            <dd className="whitespace-pre-wrap font-medium text-foreground">
                              {(answers[f.key] ?? "").trim() || "— (belum diisi)"}
                            </dd>
                          </div>
                        ))}
                        {attachmentName && (
                          <div className="sm:col-span-2">
                            <dt className="text-muted-foreground">Lampiran</dt>
                            <dd className="font-medium text-foreground">{attachmentName}</dd>
                          </div>
                        )}
                      </dl>

                      <div className="flex flex-wrap justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setCreateDialogOpen(false)}
                        >
                          Batal
                        </Button>
                        <Button
                          type="submit"
                          disabled={
                            busy || uploadingAttachment || !hasIdentity || missingAttachment
                          }
                        >
                          {busy ? <LoaderCircle className="animate-spin" /> : <Send />}
                          {workspace.available && issuanceMode === "automatic"
                            ? "Buat surat"
                            : "Kirim pengajuan surat"}
                        </Button>
                      </div>
                    </section>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          )}
        </>
      )}

      {message && (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:text-emerald-200"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm font-medium text-destructive"
        >
          {error}
        </p>
      )}

      {ready && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-campus-gold/50 border-l-4 bg-muted/40 p-4">
          <FileCheck2 className="text-primary" />
          <span className="font-medium">Surat siap diunduh</span>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void openPreview(ready.id, ready.filename)}
          >
            <Eye className="size-4" />
            Pratinjau
          </Button>
          <Button size="sm" disabled={busy} onClick={() => void handleDownload(ready.id, "pdf")}>
            <FileDown className="size-4" />
            Simpan PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void printPdf(ready.id)}
          >
            <Printer className="size-4" />
            Cetak
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void handleDownload(ready.id, "docx")}
          >
            <Download className="size-4" />
            Unduh surat Word
          </Button>
        </div>
      )}

      {/* HISTORY & STAFF QUEUE SECTION */}
      <section className="space-y-4 border-t pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold">
            {workspace.staff
              ? "Antrean & Riwayat Pengajuan Suket Aktif"
              : "Riwayat Pengajuan & Surat Saya"}
          </h3>

          {workspace.staff && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-muted px-2 py-1 font-medium">
                Total: {stats.total}
              </span>
              <span className="rounded-md bg-amber-500/15 px-2 py-1 font-medium text-amber-800 dark:text-amber-300">
                Menunggu: {stats.submitted}
              </span>
              <span className="rounded-md bg-blue-500/15 px-2 py-1 font-medium text-blue-700 dark:text-blue-300">
                Diproses: {stats.in_review}
              </span>
              <span className="rounded-md bg-orange-500/15 px-2 py-1 font-medium text-orange-700 dark:text-orange-300">
                Perbaikan: {stats.revision}
              </span>
              <span className="rounded-md bg-emerald-500/15 px-2 py-1 font-medium text-emerald-700 dark:text-emerald-300">
                Terbit: {stats.approved}
              </span>
            </div>
          )}
        </div>

        {workspace.staff && lettersList.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Cari nama mahasiswa, NIM, nomor surat..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              aria-label="Filter status pengajuan"
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">Semua status</option>
              <option value="submitted">Diajukan</option>
              <option value="in_review">Diproses</option>
              <option value="revision">Perlu Revisi</option>
              <option value="approved">Disetujui</option>
              <option value="rejected">Ditolak</option>
            </select>
          </div>
        )}

        {!filteredLetters.length ? (
          <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
            Belum ada data pengajuan surat aktif kuliah.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[740px] text-sm">
              <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-3 text-left">Nomor Surat / Pengajuan</th>
                  {workspace.staff && <th className="p-3 text-left">Mahasiswa</th>}
                  <th className="p-3 text-left">Keperluan & Template</th>
                  <th className="p-3 text-left">Tanggal</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-right">Dokumen / Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredLetters.map((letter) => {
                  const studentName =
                    readSnapshotString(letter.student_snapshot, ["nama"]) ||
                    readSnapshotString(letter.answers, ["nama", "nama_mahasiswa", "nama_lengkap"]);
                  const studentNim =
                    readSnapshotString(letter.student_snapshot, ["nim"]) ||
                    readSnapshotString(letter.answers, ["nim"]);
                  const purpose =
                    letter.purpose || readSnapshotString(letter.answers, ["keperluan", "maksud"]);
                  const isApprovedWithDoc =
                    letter.status === "approved" &&
                    Boolean(letter.file_path || letter.pdf_file_path);

                  return (
                    <tr key={letter.id} className="border-t align-top">
                      <td className="max-w-56 break-all p-3">
                        <p className="font-mono text-xs font-semibold text-foreground">
                          {letter.letter_number}
                        </p>
                        {letter.issuance_mode === "automatic" && (
                          <span className="mt-1 inline-block rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            Otomatis
                          </span>
                        )}
                      </td>
                      {workspace.staff && (
                        <td className="p-3">
                          <p className="font-medium text-foreground">
                            {studentName || "Mahasiswa"}
                          </p>
                          <p className="text-xs text-muted-foreground">{studentNim || "—"}</p>
                        </td>
                      )}
                      <td className="max-w-64 p-3">
                        <p className="line-clamp-2 text-xs text-foreground">{purpose || "—"}</p>
                        {letter.template_name && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {letter.template_name}
                            {letter.template_version ? ` (v${letter.template_version})` : ""}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap p-3 text-xs">
                        {formatDate(letter.created_at)}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClass(letter.status)}`}
                        >
                          {statusLabels[letter.status as ServiceStatus] ?? letter.status}
                        </span>
                        {letter.admin_note && (
                          <p className="mt-1.5 max-w-56 text-xs text-muted-foreground">
                            {letter.admin_note}
                          </p>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Lihat rincian & riwayat"
                            onClick={() => setDetailLetter(letter)}
                          >
                            <Eye className="size-3.5" />
                            Rincian
                          </Button>

                          {!workspace.staff && letter.status === "revision" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => openRevisionModal(letter)}
                            >
                              <RotateCcw className="size-3.5" />
                              Perbaiki & Kirim Ulang
                            </Button>
                          )}

                          {isApprovedWithDoc && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => void openPreview(letter.id, letter.letter_number)}
                              >
                                <Eye className="size-3.5" />
                                Pratinjau
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleDownload(letter.id, "pdf")}
                              >
                                <FileDown className="size-3.5" />
                                Simpan PDF
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void printPdf(letter.id)}
                              >
                                <Printer className="size-3.5" />
                                Cetak
                              </Button>
                            </>
                          )}

                          {workspace.staff &&
                            ["submitted", "in_review", "revision"].includes(letter.status) && (
                              <>
                                {letter.status === "submitted" && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() => void reviewManual(letter.id, "in_review")}
                                  >
                                    Proses
                                  </Button>
                                )}
                                {letter.status !== "revision" && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() => void reviewManual(letter.id, "revision")}
                                  >
                                    Minta Perbaikan
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => {
                                    setApprovalTarget(letter);
                                    setApprovalNumber("");
                                    setApprovalSchemeId("");
                                    setApprovalNote("");
                                    setApprovalFile(null);
                                  }}
                                >
                                  <CheckCircle2 className="size-3.5" />
                                  Setujui & Terbitkan
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  disabled={busy}
                                  onClick={() => void reviewManual(letter.id, "rejected")}
                                >
                                  Tolak
                                </Button>
                                <Button asChild size="sm" variant="outline">
                                  <label className="cursor-pointer">
                                    <FileUp className="size-3.5" />
                                    Unggah hasil Word
                                    <input
                                      type="file"
                                      className="sr-only"
                                      accept=".docx"
                                      disabled={busy}
                                      onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file)
                                          void reviewManual(letter.id, "approved", { file });
                                        e.target.value = "";
                                      }}
                                    />
                                  </label>
                                </Button>
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* DIALOG RINCIAN & TIMELINE */}
      <Dialog
        open={detailLetter !== null}
        onOpenChange={(open) => {
          if (!open) setDetailLetter(null);
        }}
      >
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          {detailLetter && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>Rincian Surat Keterangan Aktif Kuliah</DialogTitle>
                <DialogDescription>{detailLetter.letter_number}</DialogDescription>
              </DialogHeader>

              <div className="grid gap-3 rounded-xl border bg-muted/30 p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">Status</p>
                  <p className="mt-0.5 font-semibold">
                    {statusLabels[detailLetter.status as ServiceStatus] ?? detailLetter.status}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Mekanisme</p>
                  <p className="mt-0.5 font-semibold">
                    {detailLetter.issuance_mode === "automatic" ? "Otomatis" : "Verifikasi Admin"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Template Digunakan</p>
                  <p className="mt-0.5 font-medium">
                    {detailLetter.template_name || "—"}
                    {detailLetter.template_version ? ` (v${detailLetter.template_version})` : ""}
                  </p>
                </div>
                {detailLetter.verification_code && (
                  <div>
                    <p className="text-muted-foreground">Verifikasi Keaslian</p>
                    <Link
                      to="/verifikasi-surat/$code"
                      params={{ code: detailLetter.verification_code }}
                      className="mt-0.5 inline-flex items-center gap-1 font-medium text-primary underline"
                    >
                      Cek Verifikasi QR
                      <ExternalLink className="size-3" />
                    </Link>
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-xl border p-4">
                <h4 className="text-sm font-bold">Data Pengajuan</h4>
                <dl className="grid gap-2 text-xs sm:grid-cols-2">
                  {[
                    [
                      "Nama Mahasiswa",
                      readSnapshotString(detailLetter.student_snapshot, ["nama"]) ||
                        readSnapshotString(detailLetter.answers, ["nama", "nama_mahasiswa"]),
                    ],
                    [
                      "NIM",
                      readSnapshotString(detailLetter.student_snapshot, ["nim"]) ||
                        readSnapshotString(detailLetter.answers, ["nim"]),
                    ],
                    [
                      "Program Studi",
                      readSnapshotString(detailLetter.student_snapshot, ["program_studi"]) ||
                        readSnapshotString(detailLetter.answers, ["program_studi"]),
                    ],
                    [
                      "Fakultas",
                      readSnapshotString(detailLetter.student_snapshot, ["fakultas"]) ||
                        readSnapshotString(detailLetter.answers, ["fakultas"]),
                    ],
                    [
                      "Semester",
                      detailLetter.semester ||
                        readSnapshotString(detailLetter.student_snapshot, ["semester"]) ||
                        readSnapshotString(detailLetter.answers, ["semester"]),
                    ],
                    [
                      "Tahun Akademik",
                      detailLetter.academic_year ||
                        readSnapshotString(detailLetter.student_snapshot, ["tahun_akademik"]) ||
                        readSnapshotString(detailLetter.answers, ["tahun_akademik"]),
                    ],
                    [
                      "Keperluan",
                      detailLetter.purpose ||
                        readSnapshotString(detailLetter.answers, ["keperluan", "maksud"]),
                    ],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="font-medium text-foreground">{v || "—"}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {(detailLetter.events ?? []).length > 0 && (
                <div className="space-y-2 rounded-xl border p-4">
                  <h4 className="flex items-center gap-1.5 text-sm font-bold">
                    <History className="size-4 text-primary" />
                    Riwayat Proses Surat
                  </h4>
                  <ul className="space-y-2 text-xs">
                    {detailLetter.events!.map((ev) => (
                      <li key={ev.id} className="border-l-2 border-primary/40 pl-3">
                        <p className="font-semibold text-foreground">
                          {statusLabels[ev.status as ServiceStatus] ?? ev.status} · {ev.actor_name}
                        </p>
                        <p className="text-muted-foreground">{formatDateTime(ev.created_at)}</p>
                        {ev.note && <p className="mt-0.5 text-foreground">{ev.note}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {detailLetter.status === "approved" && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void openPreview(detailLetter.id, detailLetter.letter_number)}
                  >
                    <Eye className="size-4" />
                    Pratinjau
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => void handleDownload(detailLetter.id, "pdf")}
                  >
                    <FileDown className="size-4" />
                    Simpan PDF
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void printPdf(detailLetter.id)}
                  >
                    <Printer className="size-4" />
                    Cetak
                  </Button>
                  {detailLetter.file_path && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void handleDownload(detailLetter.id, "docx")}
                    >
                      <Download className="size-4" />
                      Unduh surat Word
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG PERBAIKAN MAHASISWA */}
      <Dialog
        open={revisionTarget !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setRevisionTarget(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          {revisionTarget && (
            <form onSubmit={(e) => void submitRevision(e)} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Perbaiki & Kirim Ulang Pengajuan</DialogTitle>
                <DialogDescription>{revisionTarget.letter_number}</DialogDescription>
              </DialogHeader>

              {revisionTarget.admin_note && (
                <div className="rounded-lg border border-orange-500/40 bg-orange-500/10 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-orange-800 dark:text-orange-200">
                    <AlertTriangle className="size-4" />
                    Catatan Perbaikan dari Petugas:
                  </p>
                  <p className="mt-1 text-foreground">{revisionTarget.admin_note}</p>
                </div>
              )}

              <div className="space-y-3">
                {normalizedFields.map((field) => (
                  <label key={field.key} className="grid gap-1.5 text-sm font-medium">
                    {field.label}
                    {field.type === "textarea" ? (
                      <Textarea
                        rows={3}
                        required={field.required !== false}
                        value={revisionAnswers[field.key] ?? ""}
                        onChange={(e) =>
                          setRevisionAnswers({ ...revisionAnswers, [field.key]: e.target.value })
                        }
                      />
                    ) : (
                      <Input
                        required={field.required !== false}
                        value={revisionAnswers[field.key] ?? ""}
                        onChange={(e) =>
                          setRevisionAnswers({ ...revisionAnswers, [field.key]: e.target.value })
                        }
                      />
                    )}
                  </label>
                ))}

                {(workspace.attachmentRequired || workspace.attachmentLabel) && (
                  <div className="space-y-1.5">
                    <Label>Perbarui Dokumen Pendukung (opsional)</Label>
                    <Input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      disabled={busy || uploadingAttachment}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void handleUploadAttachment(f, (res) => {
                            setRevisionAttachmentPath(res.path);
                            setRevisionAttachmentName(res.fileName);
                          });
                        }
                      }}
                    />
                    {revisionAttachmentName && (
                      <p className="text-xs text-emerald-700">{revisionAttachmentName}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setRevisionTarget(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy || uploadingAttachment}>
                  {busy && <LoaderCircle className="animate-spin" />}
                  Kirim Ulang Pengajuan
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* DIALOG PERSETUJUAN & PENERBITAN ADMIN */}
      <Dialog
        open={approvalTarget !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setApprovalTarget(null);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          {approvalTarget && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void reviewManual(approvalTarget.id, "approved", {
                  ...(approvalFile ? { file: approvalFile } : {}),
                  ...(approvalNote ? { note: approvalNote } : {}),
                  ...(approvalNumber.trim() ? { letterNumber: approvalNumber.trim() } : {}),
                  ...(approvalSchemeId ? { schemeId: approvalSchemeId } : {}),
                });
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>Setujui & Terbitkan Suket Aktif</DialogTitle>
                <DialogDescription>
                  {readSnapshotString(approvalTarget.student_snapshot, ["nama"]) ||
                    readSnapshotString(approvalTarget.answers, ["nama", "nama_mahasiswa"])}{" "}
                  · {approvalTarget.letter_number}
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                <p className="font-medium text-foreground">
                  {workspace.available
                    ? `Surat PDF dan Word akan otomatis dibuat menggunakan template aktif (${workspace.templateName}).`
                    : "Belum ada template DOCX aktif. Unggah file hasil Word (.docx) secara manual di bawah ini."}
                </p>
              </div>

              {(workspace.schemes ?? []).length > 0 && (
                <label className="grid gap-1.5 text-sm font-medium">
                  Skema Penomoran Surat (opsional)
                  <select
                    className="h-10 rounded-md border bg-background px-3 text-sm"
                    value={approvalSchemeId}
                    onChange={(e) => setApprovalSchemeId(e.target.value)}
                  >
                    <option value="">Gunakan skema bawaan Suket Aktif</option>
                    {(workspace.schemes ?? [])
                      .filter((s) => s.is_active)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({previewNextOutgoingNumber(s)})
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <label className="grid gap-1.5 text-sm font-medium">
                Nomor Surat Manual (opsional — kosongkan untuk otomatis)
                <Input
                  value={approvalNumber}
                  maxLength={120}
                  onChange={(e) => setApprovalNumber(e.target.value)}
                  placeholder="Biarkan kosong untuk penomoran otomatis"
                />
              </label>

              <label className="grid gap-1.5 text-sm font-medium">
                Unggah File Word Pengganti (.docx, opsional)
                <Input
                  type="file"
                  accept=".docx"
                  onChange={(e) => setApprovalFile(e.target.files?.[0] ?? null)}
                />
              </label>

              <label className="grid gap-1.5 text-sm font-medium">
                Catatan untuk Mahasiswa (opsional)
                <Textarea
                  rows={2}
                  maxLength={1000}
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                  placeholder="Contoh: Surat telah ditandatangani dan siap diunduh."
                />
              </label>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setApprovalTarget(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy || (!workspace.available && !approvalFile)}>
                  {busy ? <LoaderCircle className="animate-spin" /> : <Upload className="size-4" />}
                  Terbitkan Surat PDF
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        preview={previewData}
        loading={previewLoading}
        busy={busy}
        onSavePdf={() => {
          if (previewTargetId) void handleDownload(previewTargetId, "pdf");
        }}
        onPrint={() => {
          if (previewTargetId) void printPdf(previewTargetId);
        }}
        onDownloadWord={() => {
          if (previewTargetId) void handleDownload(previewTargetId, "docx");
        }}
      />
    </div>
  );
}
