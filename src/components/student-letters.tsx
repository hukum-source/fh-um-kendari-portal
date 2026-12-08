import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileCheck2,
  FileDown,
  FileText,
  FileUp,
  Info,
  LoaderCircle,
  Pencil,
  Printer,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  isIssuedLetterStatus,
  studentLetterStatusLabels,
  type StudentLetterStatus,
} from "@/lib/service-config";
import { listOutgoingNumberingSchemes } from "@/lib/letters.functions";
import { type OutgoingNumberingScheme } from "@/lib/outgoing-letter-config";
import {
  getStudentLetterWorkspace,
  getStudentLetterDownload,
  getStudentLetterPrintPreview,
  issueStudentLetter,
  reviewStudentLetter,
  reviseStudentLetter,
} from "@/lib/student-letters.functions";
import { emptyActiveLetterSettings } from "@/lib/student-letter-schema";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { deliverFile } from "@/lib/file-download";
import { CustomServiceForm } from "./custom-service-form";
import { CustomSubmissionHistory } from "./custom-submission-history";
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
import { SuketTemplateSettings } from "./suket-template-settings";
import { DocumentPreviewDialog, type DocumentPreviewData } from "./document-preview-dialog";

type Workspace = Awaited<ReturnType<typeof getStudentLetterWorkspace>>;
type LetterRow = Workspace["letters"][number];

function badgeStyle(status: string): string {
  if (status === "approved" || status === "completed") return "bg-emerald-100 text-emerald-800";
  if (status === "rejected") return "bg-red-100 text-red-800";
  if (status === "revision") return "bg-amber-100 text-amber-800";
  if (status === "in_review") return "bg-sky-100 text-sky-800";
  return "bg-muted text-muted-foreground";
}

function readAnswerStr(answers: unknown, ...keys: string[]): string {
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return "";
  const map = answers as Record<string, unknown>;
  for (const k of keys) {
    const v = map[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result;
      if (!(res instanceof ArrayBuffer)) {
        reject(new Error("Berkas tidak dapat dibaca."));
        return;
      }
      const bytes = new Uint8Array(res);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      resolve(btoa(binary));
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas."));
    reader.readAsArrayBuffer(file);
  });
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
  const [workspace, setWorkspace] = useState(initialData);
  const [settings, setSettings] = useState(initialData.settings ?? emptyActiveLetterSettings);
  const [schemes, setSchemes] = useState<OutgoingNumberingScheme[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [latestIssuedId, setLatestIssuedId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewLetterId, setPreviewLetterId] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<DocumentPreviewData | null>(null);

  // Revision modal state (student)
  const [reviseTarget, setReviseTarget] = useState<{
    letter: LetterRow;
    answers: Record<string, string>;
  } | null>(null);

  // Staff filter & review modal state
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [reviewModal, setReviewModal] = useState<{
    letter: LetterRow;
    status: "in_review" | "revision" | "approved" | "completed" | "rejected";
    note: string;
    letter_number: string;
    numbering_scheme_id: string;
    file: File | null;
  } | null>(null);

  // Custom service fallback tabs
  const [customServices, setCustomServices] = useState<PublishedCustomService[]>(
    initialCustomServices ?? [],
  );
  const [selectedCustomSlug, setSelectedCustomSlug] = useState("");
  const [customHistoryVersion, setCustomHistoryVersion] = useState(0);

  const loadSchemes = useServerFn(listOutgoingNumberingSchemes);
  const loadCustomServices = useServerFn(listPublishedCustomServices);
  const reload = useServerFn(getStudentLetterWorkspace);
  const issue = useSavingServerFn(issueStudentLetter);
  const reviseFn = useSavingServerFn(reviseStudentLetter);
  const getFile = useServerFn(getStudentLetterDownload);
  const getPrintPreview = useServerFn(getStudentLetterPrintPreview);
  const loadPrintableLetterhead = useServerFn(getPrintableLetterhead);
  const review = useSavingServerFn(reviewStudentLetter);

  const refreshWorkspace = useCallback(async () => {
    const next = await reload();
    setWorkspace(next);
    if (next.settings) setSettings(next.settings);
  }, [reload]);

  useEffect(() => {
    if (initialCustomServices) setCustomServices(initialCustomServices);
  }, [initialCustomServices]);

  useEffect(() => {
    if (workspace.staff) {
      void loadSchemes()
        .then((r) => setSchemes(r.schemes))
        .catch(() => undefined);
    } else if (view === "all" && !initialCustomServices) {
      void loadCustomServices?.()
        .then((r) => {
          if (r?.services) setCustomServices(r.services);
        })
        .catch(() => {
          /* Fallback to native student letter form when catalog is unavailable. */
        });
    }
  }, [initialCustomServices, loadCustomServices, loadSchemes, view, workspace.staff]);

  const activeCustomLetters = !workspace.staff
    ? groupCustomServiceTabs(customServices).activeLetters
    : [];
  const activeCustomLetter =
    activeCustomLetters.find((item) => item.slug === selectedCustomSlug) ??
    activeCustomLetters[0] ??
    null;

  const hasIdentity = Boolean(
    workspace.identity.name && workspace.identity.nim && workspace.identity.program,
  );

  async function downloadFormat(id: string, format: "docx" | "pdf") {
    setBusy(true);
    setErrorMessage("");
    setMessage("");
    try {
      const res = await getFile({ data: { id, format } });
      const binary = atob(res.base64);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      await deliverFile(
        new Blob([bytes], {
          type:
            res.mime ??
            (format === "pdf"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        }),
        res.filename || `surat-aktif-kuliah-${id}.${format}`,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : `Dokumen ${format.toUpperCase()} belum dapat diunduh.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(id: string, title = "Surat Keterangan Aktif Kuliah") {
    setPreviewLetterId(id);
    setPreviewOpen(true);
    setPreviewLoading(true);
    setErrorMessage("");
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      if (typeof getPrintPreview === "function") {
        const res = await getPrintPreview({ data: { id, origin } });
        setPreviewData({
          title,
          subtitle: res.filename,
          pdfBase64: "pdfBase64" in res ? res.pdfBase64 : undefined,
          htmlPreview: "html" in res ? res.html : undefined,
          hasDocx: "hasDocx" in res ? Boolean(res.hasDocx) : false,
        });
        return;
      }
      const letter = workspace.letters.find((item) => item.id === id);
      if (!letter) throw new Error("Data surat tidak ditemukan.");
      const { letterhead } = await loadPrintableLetterhead();
      const letterAnswers =
        letter.answers && typeof letter.answers === "object" && !Array.isArray(letter.answers)
          ? (letter.answers as Record<string, unknown>)
          : {};
      const html = buildStudentLetterPdfHtml({
        answers: letterAnswers,
        letterhead,
        origin,
        createdAt: letter.created_at,
      });
      setPreviewData({
        title,
        subtitle: letter.letter_number || "Surat Keterangan Aktif Kuliah",
        htmlPreview: html,
        hasDocx: Boolean(letter.file_path?.toLowerCase().endsWith(".docx")),
      });
    } catch (error) {
      setPreviewOpen(false);
      setErrorMessage(
        error instanceof Error ? error.message : "Pratinjau surat belum dapat dimuat.",
      );
    } finally {
      setPreviewLoading(false);
    }
  }

  async function printLetter(id: string) {
    setBusy(true);
    setErrorMessage("");
    setMessage("");
    try {
      if (typeof getPrintPreview === "function") {
        const res = await getPrintPreview({
          data: {
            id,
            origin: typeof window !== "undefined" ? window.location.origin : "",
          },
        });
        if ("pdfBase64" in res && res.pdfBase64) {
          const bytes = Uint8Array.from(atob(res.pdfBase64), (c) => c.charCodeAt(0));
          const blob = new Blob([bytes], { type: "application/pdf" });
          if (!printPdfBlob(blob)) {
            await deliverFile(blob, res.filename || `surat-aktif-kuliah-${id}.pdf`);
          }
          return;
        }
        if ("html" in res && res.html) {
          const ok = await printStudentLetterPdf(res.html);
          if (!ok) throw new Error("Jendela cetak tidak dapat dibuka.");
          return;
        }
      }
      // Fallback HTML renderer for mocked tests without getStudentLetterPrintPreview
      const letter = workspace.letters.find((item) => item.id === id);
      if (!letter) throw new Error("Data surat tidak ditemukan.");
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
      if (!(await printStudentLetterPdf(html))) {
        throw new Error("Jendela cetak tidak dapat dibuka.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Surat belum dapat dicetak.");
    } finally {
      setBusy(false);
    }
  }

  function handleOpenSubmitConfirm(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage("");
    setMessage("");
    if (!hasIdentity) {
      setErrorMessage("Lengkapi nama, NIM, dan program studi pada profil terlebih dahulu.");
      return;
    }
    for (const field of workspace.fields) {
      if (!answers[field.key]?.trim()) {
        setErrorMessage(`${field.label} wajib diisi.`);
        return;
      }
    }
    setConfirmOpen(true);
  }

  async function confirmSubmit() {
    setBusy(true);
    setErrorMessage("");
    setMessage("");
    setLatestIssuedId(null);
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    try {
      const result = await issue({ data: { request_id: id, answers } });
      await refreshWorkspace();
      setRequestId(null);
      setAnswers({});
      setConfirmOpen(false);
      if (result.automatic) {
        setLatestIssuedId(result.id);
        setMessage(
          "Surat Keterangan Aktif Kuliah berhasil diterbitkan otomatis. Silakan simpan Word, simpan PDF, atau cetak.",
        );
      } else {
        setMessage("Pengajuan Surat Keterangan Aktif Kuliah terkirim ke Admin untuk diverifikasi.");
      }
    } catch (error) {
      setConfirmOpen(false);
      setErrorMessage(error instanceof Error ? error.message : "Surat belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!reviseTarget) return;
    setBusy(true);
    setErrorMessage("");
    setMessage("");
    try {
      await reviseFn({
        data: {
          id: reviseTarget.letter.id,
          answers: reviseTarget.answers,
        },
      });
      setReviseTarget(null);
      await refreshWorkspace();
      setMessage("Perbaikan pengajuan telah dikirim ulang untuk ditinjau Admin.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Perbaikan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewModal) return;
    setBusy(true);
    setErrorMessage("");
    setMessage("");
    try {
      let base64: string | undefined;
      if (reviewModal.file) {
        const lower = reviewModal.file.name.toLowerCase();
        if (!lower.endsWith(".docx") && !lower.endsWith(".pdf")) {
          throw new Error("Gunakan berkas Word (.docx) atau PDF (.pdf).");
        }
        if (reviewModal.file.size > 10 * 1024 * 1024) {
          throw new Error("Ukuran berkas hasil maksimal 10 MB.");
        }
        base64 = await fileToBase64(reviewModal.file);
      }
      await review({
        data: {
          id: reviewModal.letter.id,
          status: reviewModal.status,
          note: reviewModal.note.trim(),
          ...(base64 ? { document_base64: base64, file_name: reviewModal.file?.name } : {}),
          ...(reviewModal.letter_number.trim()
            ? { letter_number: reviewModal.letter_number.trim() }
            : {}),
          ...(reviewModal.numbering_scheme_id
            ? { numbering_scheme_id: reviewModal.numbering_scheme_id }
            : {}),
        },
      });
      setReviewModal(null);
      await refreshWorkspace();
      setMessage("Status pengajuan Surat Keterangan Aktif Kuliah diperbarui.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Status belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  const filteredLetters = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return workspace.letters.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      const studentName = readAnswerStr(item.answers, "nama", "nama_mahasiswa", "nama_lengkap");
      const nim = readAnswerStr(item.answers, "nim");
      const purpose = readAnswerStr(item.answers, "keperluan", "maksud", "tujuan");
      return [item.letter_number, studentName, nim, purpose].some((v) =>
        v.toLowerCase().includes(q),
      );
    });
  }, [searchTerm, statusFilter, workspace.letters]);

  const kpiCounts = useMemo(() => {
    let pending = 0;
    let revision = 0;
    let issued = 0;
    for (const l of workspace.letters) {
      if (l.status === "submitted" || l.status === "in_review") pending += 1;
      else if (l.status === "revision") revision += 1;
      else if (isIssuedLetterStatus(l.status)) issued += 1;
    }
    return { total: workspace.letters.length, pending, revision, issued };
  }, [workspace.letters]);

  function renderLetterDocumentActions(letter: LetterRow) {
    const isPdfOnly = Boolean(letter.file_path && letter.file_path.toLowerCase().endsWith(".pdf"));
    const hasWord = Boolean(letter.file_path && letter.file_path.toLowerCase().endsWith(".docx"));
    return (
      <div className="flex flex-wrap justify-end gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() =>
            void openPreview(
              letter.id,
              letter.letter_number
                ? `Surat Keterangan Aktif Kuliah — ${letter.letter_number}`
                : "Surat Keterangan Aktif Kuliah",
            )
          }
        >
          <Eye className="size-3.5" />
          Pratinjau
        </Button>
        {!isPdfOnly && hasWord && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void downloadFormat(letter.id, "docx")}
          >
            <FileDown className="size-3.5" />
            Simpan Word
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void downloadFormat(letter.id, "pdf")}
        >
          <FileText className="size-3.5" />
          Simpan PDF
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void printLetter(letter.id)}
        >
          <Printer className="size-3.5" />
          Cetak
        </Button>
      </div>
    );
  }

  if (view === "all" && activeCustomLetter) {
    return (
      <div className="space-y-6">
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
        {activeCustomLetters.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {activeCustomLetters.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant={item.slug === activeCustomLetter.slug ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedCustomSlug(item.slug)}
              >
                {item.title}
              </Button>
            ))}
          </div>
        )}
        <CustomServiceForm
          key={activeCustomLetter.id}
          service={activeCustomLetter}
          embedded
          onSubmitted={() => setCustomHistoryVersion((v) => v + 1)}
        />
        <CustomSubmissionHistory
          refreshToken={customHistoryVersion}
          filterSlugs={activeCustomLetters.map((item) => item.slug)}
          title="Riwayat pengajuan aktif kuliah"
          emptyText="Belum ada pengajuan aktif kuliah."
        />
        {workspace.letters.length > 0 && (
          <section className="space-y-3 border-t pt-5">
            <h3 className="font-semibold">Riwayat surat sebelumnya</h3>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-3 text-left">Nomor surat / pengajuan</th>
                    <th className="p-3 text-left">Tanggal</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-right">Dokumen</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.letters.map((letter) => (
                    <tr key={letter.id} className="border-t">
                      <td className="max-w-64 break-all p-3">{letter.letter_number}</td>
                      <td className="whitespace-nowrap p-3">
                        {new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "medium",
                          timeZone: "Asia/Makassar",
                        }).format(new Date(letter.created_at))}
                      </td>
                      <td className="p-3">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${badgeStyle(letter.status)}`}
                        >
                          {studentLetterStatusLabels[letter.status as StudentLetterStatus] ??
                            letter.status}
                        </span>
                        {letter.admin_note && (
                          <p className="mt-1 text-xs text-muted-foreground">{letter.admin_note}</p>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {isIssuedLetterStatus(letter.status)
                          ? renderLetterDocumentActions(letter)
                          : "Belum tersedia"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileCheck2 />
          </span>
          <div>
            <h2 className="text-xl font-bold">Surat Keterangan Aktif Kuliah</h2>
            <p className="text-xs text-muted-foreground">
              Mekanisme aktif:{" "}
              <strong>
                {workspace.issuanceMode === "automatic" && workspace.available
                  ? "Terbit Otomatis"
                  : "Verifikasi Admin"}
              </strong>
              {workspace.templateName ? ` · Template: ${workspace.templateName}` : ""}
              {workspace.templateVersion ? ` (v${workspace.templateVersion})` : ""}
            </p>
          </div>
        </div>
      </div>

      {view !== "submissions" &&
        (workspace.staff ? (
          <SuketTemplateSettings
            superAdmin={Boolean(workspace.superAdmin)}
            settings={settings}
            onSettingsChange={setSettings}
            schemes={schemes}
            versions={workspace.templateVersions ?? []}
            onReload={refreshWorkspace}
          />
        ) : (
          <form onSubmit={handleOpenSubmitConfirm} className="space-y-5">
            {/* Auto-filled Student Profile Card */}
            <div className="rounded-xl border bg-muted/20 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Data Mahasiswa (Otomatis dari Profil)</h3>
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                  {workspace.identity.academicStatus || "Aktif Kuliah"}
                </span>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-xs text-muted-foreground">Nama Lengkap</dt>
                  <dd className="mt-0.5 font-medium">{workspace.identity.name || "Belum diisi"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">NIM</dt>
                  <dd className="mt-0.5 font-mono font-medium">
                    {workspace.identity.nim || "Belum diisi"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Program Studi</dt>
                  <dd className="mt-0.5 font-medium">
                    {workspace.identity.program
                      ? workspace.identity.degree
                        ? `${workspace.identity.program} (${workspace.identity.degree})`
                        : workspace.identity.program
                      : "Belum diisi"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Fakultas</dt>
                  <dd className="mt-0.5 font-medium">
                    {workspace.identity.faculty || "Fakultas Hukum UM Kendari"}
                  </dd>
                </div>
              </dl>
              {!hasIdentity && (
                <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-destructive">
                  <AlertCircle className="size-4 shrink-0" />
                  Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.
                </p>
              )}
            </div>

            {workspace.requirementsText && (
              <div className="flex items-start gap-2.5 rounded-xl border bg-primary/5 p-3.5 text-sm">
                <Info className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <p className="font-semibold text-primary">Ketentuan &amp; Informasi</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-xs text-foreground/90">
                    {workspace.requirementsText}
                  </p>
                </div>
              </div>
            )}

            {/* Minimal Extra Inputs */}
            <div className="rounded-xl border bg-card p-4">
              <h3 className="mb-3 text-sm font-semibold">Data Tambahan Pengajuan</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                {workspace.fields.map((field) => (
                  <label
                    key={field.key}
                    className={`grid gap-1.5 text-sm font-medium ${
                      field.key === "keperluan" ? "sm:col-span-2" : ""
                    }`}
                  >
                    {field.label}
                    <Input
                      required
                      maxLength={5000}
                      placeholder={
                        field.key === "keperluan"
                          ? "Contoh: Pengajuan Beasiswa / Tunjangan Orang Tua / BPJS"
                          : field.key === "semester"
                            ? "Contoh: VI (Enam)"
                            : field.key === "tahun_akademik"
                              ? "Contoh: 2025/2026"
                              : `Isi ${field.label.toLowerCase()}`
                      }
                      value={answers[field.key] ?? ""}
                      onChange={(e) => {
                        setAnswers({ ...answers, [field.key]: e.target.value });
                        setRequestId(null);
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className="mt-4">
                <Button type="submit" disabled={busy || !hasIdentity}>
                  {busy ? <LoaderCircle className="animate-spin" /> : <FileCheck2 />}
                  {workspace.available && workspace.issuanceMode === "automatic"
                    ? "Buat Surat Sekarang"
                    : "Kirim Pengajuan Surat"}
                </Button>
              </div>
            </div>
          </form>
        ))}

      {message && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          {message}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" />
          {errorMessage}
        </p>
      )}

      {/* Immediate download / print bar for newly issued automatic letter */}
      {latestIssuedId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 border-campus-gold bg-muted/40 p-4">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="text-primary" />
            <div>
              <p className="text-sm font-semibold">Surat Keterangan Aktif Kuliah Siap</p>
              <p className="text-xs text-muted-foreground">
                Pilih simpan berkas Word, simpan PDF resmi, atau cetak langsung.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void openPreview(latestIssuedId)}
            >
              <Eye className="size-4" />
              Pratinjau
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void downloadFormat(latestIssuedId, "docx")}
            >
              <FileDown className="size-4" />
              Simpan Word
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void downloadFormat(latestIssuedId, "pdf")}
            >
              <FileText className="size-4" />
              Simpan PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void printLetter(latestIssuedId)}
            >
              <Printer className="size-4" />
              Cetak
            </Button>
          </div>
        </div>
      )}

      {view !== "settings" && (
        <section className="space-y-4 border-t pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">
              {workspace.staff ? "Daftar Pengajuan & Penerbitan Suket Aktif" : "Riwayat Surat Saya"}
            </h3>
            {workspace.staff && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari nama, NIM, nomor..."
                    className="h-9 w-56 pl-8 text-sm"
                  />
                </div>
                <select
                  aria-label="Filter status pengajuan"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="all">Semua status</option>
                  {Object.entries(studentLetterStatusLabels).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {workspace.staff && (
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                ["Total Pengajuan", kpiCounts.total],
                ["Menunggu / Ditinjau", kpiCounts.pending],
                ["Perlu Revisi", kpiCounts.revision],
                ["Sudah Terbit", kpiCounts.issued],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded-lg border bg-card p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-bold">{val}</p>
                </div>
              ))}
            </div>
          )}

          {!filteredLetters.length ? (
            <p className="py-5 text-sm text-muted-foreground">Belum ada surat aktif kuliah.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-3 text-left">Nomor Surat / Kode</th>
                    {workspace.staff && <th className="p-3 text-left">Mahasiswa</th>}
                    <th className="p-3 text-left">Keperluan &amp; Detail</th>
                    <th className="p-3 text-left">Tanggal</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-right">Dokumen / Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLetters.map((letter) => {
                    const mhsName = readAnswerStr(
                      letter.answers,
                      "nama",
                      "nama_mahasiswa",
                      "nama_lengkap",
                    );
                    const mhsNim = readAnswerStr(letter.answers, "nim");
                    const mhsProdi = readAnswerStr(letter.answers, "program_studi", "prodi");
                    const purpose = readAnswerStr(letter.answers, "keperluan", "maksud", "tujuan");
                    const sem = readAnswerStr(letter.answers, "semester");
                    return (
                      <tr key={letter.id} className="border-t">
                        <td className="max-w-56 break-all p-3 font-mono text-xs">
                          <p className="font-semibold text-foreground">{letter.letter_number}</p>
                          {letter.template_version && (
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              Template v{letter.template_version}
                            </p>
                          )}
                        </td>
                        {workspace.staff && (
                          <td className="p-3">
                            <p className="font-medium">{mhsName || "—"}</p>
                            <p className="text-xs text-muted-foreground">
                              {mhsNim}
                              {mhsProdi ? ` · ${mhsProdi}` : ""}
                            </p>
                          </td>
                        )}
                        <td className="max-w-60 p-3 text-xs">
                          <p className="font-medium text-foreground">{purpose || "—"}</p>
                          {sem && <p className="text-muted-foreground">Semester: {sem}</p>}
                        </td>
                        <td className="whitespace-nowrap p-3 text-xs">
                          {new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "medium",
                            timeZone: "Asia/Makassar",
                          }).format(new Date(letter.created_at))}
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${badgeStyle(letter.status)}`}
                          >
                            {studentLetterStatusLabels[letter.status as StudentLetterStatus] ??
                              letter.status}
                          </span>
                          {letter.admin_note && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              {letter.admin_note}
                            </p>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          {isIssuedLetterStatus(letter.status) ? (
                            renderLetterDocumentActions(letter)
                          ) : !workspace.staff && letter.status === "revision" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                const editable: Record<string, string> = {};
                                for (const f of workspace.fields) {
                                  editable[f.key] = readAnswerStr(letter.answers, f.key);
                                }
                                setReviseTarget({ letter, answers: editable });
                              }}
                            >
                              <Pencil className="size-3.5" />
                              Perbaiki
                            </Button>
                          ) : workspace.staff &&
                            ["submitted", "in_review", "revision"].includes(letter.status) ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                setReviewModal({
                                  letter,
                                  status: "approved",
                                  note: letter.admin_note || "",
                                  letter_number: /^PENGAJUAN\//i.test(letter.letter_number)
                                    ? ""
                                    : letter.letter_number,
                                  numbering_scheme_id:
                                    settings.numbering_scheme_id ?? "surat-keterangan",
                                  file: null,
                                })
                              }
                            >
                              <ClipboardCheck className="size-3.5" />
                              Tinjau / Terbitkan
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">Menunggu proses</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Student Confirmation Summary Modal */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="portal-dialog max-w-lg">
          <DialogHeader>
            <DialogTitle>Konfirmasi Data Pengajuan</DialogTitle>
            <DialogDescription>
              Periksa kembali data profil dan keperluan sebelum mengirim pengajuan.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid gap-2 rounded-lg border bg-muted/20 p-3.5 text-sm">
            {[
              ["Nama", workspace.identity.name],
              ["NIM", workspace.identity.nim],
              ["Program Studi", workspace.identity.program],
              ["Fakultas", workspace.identity.faculty],
              ...workspace.fields.map((f) => [f.label, answers[f.key] ?? ""]),
            ].map(([label, val]) => (
              <div key={label} className="grid grid-cols-3 gap-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="col-span-2 font-medium">{val || "—"}</dd>
              </div>
            ))}
          </dl>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Ubah Data
            </Button>
            <Button type="button" disabled={busy} onClick={() => void confirmSubmit()}>
              {busy && <LoaderCircle className="size-4 animate-spin" />}
              {workspace.available && workspace.issuanceMode === "automatic"
                ? "Terbitkan Surat"
                : "Kirim Pengajuan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Student Revision Modal */}
      <Dialog
        open={reviseTarget !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setReviseTarget(null);
        }}
      >
        <DialogContent className="portal-dialog max-w-lg">
          {reviseTarget && (
            <form onSubmit={submitRevision} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Perbaiki Pengajuan — {reviseTarget.letter.letter_number}</DialogTitle>
                <DialogDescription>
                  Catatan petugas: {reviseTarget.letter.admin_note || "Perbaiki data pengajuan."}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                {workspace.fields.map((field) => (
                  <label key={field.key} className="grid gap-1.5 text-sm font-medium">
                    {field.label}
                    <Input
                      required
                      maxLength={5000}
                      value={reviseTarget.answers[field.key] ?? ""}
                      onChange={(e) =>
                        setReviseTarget({
                          ...reviseTarget,
                          answers: { ...reviseTarget.answers, [field.key]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setReviseTarget(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy && <LoaderCircle className="size-4 animate-spin" />}
                  Kirim Perbaikan
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Staff Review / Approval Modal */}
      <Dialog
        open={reviewModal !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setReviewModal(null);
        }}
      >
        <DialogContent className="portal-dialog max-w-xl">
          {reviewModal && (
            <form onSubmit={submitReview} className="space-y-4">
              <DialogHeader>
                <DialogTitle>
                  Verifikasi Suket Aktif — {reviewModal.letter.letter_number}
                </DialogTitle>
                <DialogDescription>
                  Pemohon:{" "}
                  {readAnswerStr(
                    reviewModal.letter.answers,
                    "nama",
                    "nama_mahasiswa",
                    "nama_lengkap",
                  )}{" "}
                  ({readAnswerStr(reviewModal.letter.answers, "nim")})
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <label className="grid gap-1.5 font-medium sm:col-span-2">
                  Keputusan Tinjauan
                  <select
                    aria-label="Keputusan tinjauan"
                    value={reviewModal.status}
                    onChange={(e) =>
                      setReviewModal({
                        ...reviewModal,
                        status: e.target.value as typeof reviewModal.status,
                      })
                    }
                    className="h-10 rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="approved">Setujui &amp; Terbitkan Surat</option>
                    <option value="completed">Selesai (Diterbitkan)</option>
                    <option value="in_review">Sedang Ditinjau</option>
                    <option value="revision">Kembalikan untuk Revisi Mahasiswa</option>
                    <option value="rejected">Tolak Pengajuan</option>
                  </select>
                </label>

                {(reviewModal.status === "approved" || reviewModal.status === "completed") && (
                  <>
                    <label className="grid gap-1.5 font-medium">
                      Skema Nomor Otomatis
                      <select
                        value={reviewModal.numbering_scheme_id}
                        onChange={(e) =>
                          setReviewModal({
                            ...reviewModal,
                            numbering_scheme_id: e.target.value,
                          })
                        }
                        className="h-10 rounded-md border bg-background px-3 text-sm"
                      >
                        <option value="">Penomoran bawaan Suket</option>
                        {schemes
                          .filter((s) => s.is_active)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="grid gap-1.5 font-medium">
                      Nomor Surat Manual (Opsional)
                      <Input
                        value={reviewModal.letter_number}
                        placeholder="Kosongkan untuk nomor otomatis"
                        onChange={(e) =>
                          setReviewModal({ ...reviewModal, letter_number: e.target.value })
                        }
                      />
                    </label>
                    <label className="grid gap-1.5 font-medium sm:col-span-2">
                      Unggah Dokumen Word/PDF (Opsional)
                      <div className="flex items-center gap-3 rounded-lg border border-dashed p-3">
                        <FileUp className="size-4 shrink-0 text-muted-foreground" />
                        <div className="flex-1 text-xs text-muted-foreground">
                          {reviewModal.file
                            ? `Terpilih: ${reviewModal.file.name}`
                            : "Jika dikosongkan, sistem otomatis membuat surat Word & PDF memakai template aktif + Kop Surat."}
                        </div>
                        <Button asChild type="button" size="sm" variant="outline">
                          <label className="cursor-pointer">
                            Pilih File
                            <input
                              type="file"
                              accept=".docx,.pdf"
                              className="sr-only"
                              onChange={(e) =>
                                setReviewModal({
                                  ...reviewModal,
                                  file: e.target.files?.[0] ?? null,
                                })
                              }
                            />
                          </label>
                        </Button>
                      </div>
                    </label>
                  </>
                )}

                <label className="grid gap-1.5 font-medium sm:col-span-2">
                  Catatan Petugas{" "}
                  {reviewModal.status === "rejected" || reviewModal.status === "revision"
                    ? "(Wajib)"
                    : "(Opsional)"}
                  <Textarea
                    rows={3}
                    required={
                      reviewModal.status === "rejected" || reviewModal.status === "revision"
                    }
                    value={reviewModal.note}
                    onChange={(e) => setReviewModal({ ...reviewModal, note: e.target.value })}
                    placeholder="Tulis catatan verifikasi, perbaikan, atau alasan penolakan..."
                  />
                </label>
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setReviewModal(null)}>
                  Batal
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy && <LoaderCircle className="size-4 animate-spin" />}
                  Simpan Keputusan
                </Button>
              </DialogFooter>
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
        onSavePdf={previewLetterId ? () => void downloadFormat(previewLetterId, "pdf") : undefined}
        onPrint={previewLetterId ? () => void printLetter(previewLetterId) : undefined}
        onDownloadWord={
          previewLetterId && previewData?.hasDocx
            ? () => void downloadFormat(previewLetterId, "docx")
            : undefined
        }
      />
    </div>
  );
}
