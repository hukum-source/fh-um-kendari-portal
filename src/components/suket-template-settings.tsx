// @ts-nocheck -- unfinished work-in-progress module; depends on APIs not implemented yet.
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileUp,
  History,
  Info,
  LoaderCircle,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { confirmAction } from "@/components/confirm-dialog";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { deliverFile } from "@/lib/file-download";
import {
  previewNextOutgoingNumber,
  type ConfiguredTemplateField,
} from "@/lib/outgoing-letter-config";
import { statusLabels, type ServiceStatus } from "@/lib/service-config";
import {
  SUKET_PLACEHOLDER_DICTIONARY,
  emptyActiveLetterSettings,
  type ActiveLetterSettings,
  type SuketPlaceholderDiagnostics,
} from "@/lib/student-letter-schema";
import {
  activateSuketTemplate,
  deleteSuketTemplateVersion,
  getStudentLetterWorkspace,
  previewSuketTemplate,
  saveStudentLetterSettings,
  uploadSuketTemplate,
  type SuketTemplateVersionItem,
} from "@/lib/student-letters.functions";

type Workspace = Awaited<ReturnType<typeof getStudentLetterWorkspace>>;

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Makassar",
  }).format(new Date(iso));
}

function base64ToBlob(base64: string, mime: string) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

async function readFileArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error("Berkas template belum dapat dibaca."));
      }
    };
    reader.onerror = () => reject(new Error("Berkas template belum dapat dibaca."));
    reader.readAsArrayBuffer(file);
  });
}

export function SuketTemplateSettings({
  initialData,
  onNavigateSubmissions,
}: {
  initialData: Workspace;
  onNavigateSubmissions?: () => void;
}) {
  const [workspace, setWorkspace] = useState<Workspace>(initialData);
  const [settings, setSettings] = useState<ActiveLetterSettings>(
    initialData.settings ?? emptyActiveLetterSettings,
  );
  const [tab, setTab] = useState("templates");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Upload template form state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadName, setUploadName] = useState("Template Resmi Suket Aktif Kuliah");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [activateOnUpload, setActivateOnUpload] = useState(false);

  // Preview dialog state
  const [previewState, setPreviewState] = useState<{
    open: boolean;
    loading: boolean;
    templateId: string;
    templateName: string;
    versionNumber: number;
    fileName: string;
    diagnostics: SuketPlaceholderDiagnostics | null;
    htmlPreview: string;
    pdfUrl: string;
    pdfBlob: Blob | null;
    mode: "pdf" | "html";
  }>({
    open: false,
    loading: false,
    templateId: "",
    templateName: "",
    versionNumber: 1,
    fileName: "",
    diagnostics: null,
    htmlPreview: "",
    pdfUrl: "",
    pdfBlob: null,
    mode: "pdf",
  });

  // Placeholder filter & copy state
  const [placeholderCategory, setPlaceholderCategory] = useState<string>("all");
  const [placeholderQuery, setPlaceholderQuery] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function copyPlaceholderCode(key: string) {
    const clean = key.replace(/\{\{|\}\}/g, "").trim();
    if (!clean) return;
    const token = `{{${clean}}}`;
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(token);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok && typeof document !== "undefined") {
      try {
        const el = document.createElement("textarea");
        el.value = token;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        ok = document.execCommand("copy");
        document.body.removeChild(el);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(clean);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === clean ? null : prev));
      }, 1600);
    }
  }

  const reloadWorkspace = useServerFn(getStudentLetterWorkspace);
  const saveSettingsFn = useSavingServerFn(saveStudentLetterSettings);
  const uploadTemplateFn = useSavingServerFn(uploadSuketTemplate);
  const previewTemplateFn = useServerFn(previewSuketTemplate);
  const activateTemplateFn = useSavingServerFn(activateSuketTemplate);
  const deleteTemplateFn = useSavingServerFn(deleteSuketTemplateVersion);

  useEffect(() => {
    setWorkspace(initialData);
    if (initialData.settings) {
      setSettings(initialData.settings);
    }
  }, [initialData]);

  useEffect(() => {
    return () => {
      if (previewState.pdfUrl) URL.revokeObjectURL(previewState.pdfUrl);
    };
  }, [previewState.pdfUrl]);

  async function refreshWorkspace() {
    const fresh = await reloadWorkspace();
    setWorkspace(fresh);
    if (fresh.settings) setSettings(fresh.settings);
  }

  if (!workspace.isSuperAdmin) {
    return (
      <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground">Akses Terbatas Super Admin</h2>
            <p className="text-sm text-muted-foreground">
              Hanya Super Admin yang berwenang mengelola template DOCX, pejabat penandatangan,
              placeholder, dan mekanisme penerbitan Surat Keterangan Aktif Kuliah.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const versions = workspace.templateVersions ?? [];
  const schemes = workspace.schemes ?? [];
  const activeVersion = versions.find((v) => v.is_active) ?? null;
  const stats = workspace.stats ?? {
    total: workspace.letters.length,
    submitted: 0,
    in_review: 0,
    revision: 0,
    approved: 0,
    rejected: 0,
  };

  async function handleUploadTemplate(event: React.FormEvent) {
    event.preventDefault();
    if (!uploadFile) {
      setError("Pilih file template Word (.docx) terlebih dahulu.");
      return;
    }
    if (!uploadFile.name.toLowerCase().endsWith(".docx") || uploadFile.size > 10 * 1024 * 1024) {
      setError("Template harus berformat .docx dengan ukuran maksimal 10 MB.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const bytes = new Uint8Array(await readFileArrayBuffer(uploadFile));
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      const uploadedFileName = uploadFile.name;
      const resolvedName = uploadName.trim() || uploadedFileName.replace(/\.docx$/i, "");
      const res = await uploadTemplateFn({
        data: {
          name: resolvedName,
          file_name: uploadedFileName,
          file_base64: btoa(binary),
          activate_immediately: activateOnUpload,
        },
      });
      setUploadFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await refreshWorkspace();
      setMessage(
        activateOnUpload
          ? `Template versi ${res.version_number} berhasil diunggah dan langsung diaktifkan.`
          : `Template versi ${res.version_number} berhasil diunggah. Anda dapat melihat pratinjau sebelum mengaktifkan.`,
      );
      if (!activateOnUpload) {
        void openPreviewById(res.id, resolvedName, res.version_number, uploadedFileName, {
          silentError: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Template gagal diunggah.");
    } finally {
      setBusy(false);
    }
  }

  async function openPreviewById(
    templateId: string,
    templateName: string,
    versionNumber: number,
    fileName: string,
    options?: { silentError?: boolean },
  ) {
    if (previewState.pdfUrl) URL.revokeObjectURL(previewState.pdfUrl);
    setPreviewState({
      open: true,
      loading: true,
      templateId,
      templateName,
      versionNumber,
      fileName,
      diagnostics: null,
      htmlPreview: "",
      pdfUrl: "",
      pdfBlob: null,
      mode: "pdf",
    });
    try {
      const res = await previewTemplateFn({ data: { template_id: templateId } });
      const hasPdf = Boolean(res.pdfBase64);
      const blob = hasPdf ? base64ToBlob(res.pdfBase64, "application/pdf") : null;
      const url = blob ? URL.createObjectURL(blob) : "";
      setPreviewState({
        open: true,
        loading: false,
        templateId,
        templateName: res.templateName,
        versionNumber: res.versionNumber,
        fileName: res.fileName,
        diagnostics: res.diagnostics,
        htmlPreview: res.htmlPreview,
        pdfUrl: url,
        pdfBlob: blob,
        mode: hasPdf ? "pdf" : "html",
      });
    } catch (err) {
      setPreviewState((prev) => ({ ...prev, open: false, loading: false }));
      if (!options?.silentError) {
        setError(err instanceof Error ? err.message : "Pratinjau template gagal dimuat.");
      }
    }
  }

  async function handleToggleActivate(tpl: SuketTemplateVersionItem, active: boolean) {
    if (active && tpl.placeholder_diagnostics?.unknownKeys.length) {
      const proceed = await confirmAction(
        `Aktifkan template v${tpl.version_number} meskipun ada placeholder belum dikenali?`,
        {
          description: `Placeholder berikut belum memiliki sumber data otomatis: ${tpl.placeholder_diagnostics.unknownKeys
            .map((k) => `{{${k}}}`)
            .join(", ")}.`,
          confirmLabel: "Tetap Aktifkan",
          destructive: false,
        },
      );
      if (!proceed) return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await activateTemplateFn({ data: { template_id: tpl.id, active } });
      await refreshWorkspace();
      setMessage(
        active
          ? `Template "${tpl.name}" (v${tpl.version_number}) diaktifkan sebagai template default Suket Aktif.`
          : `Template "${tpl.name}" (v${tpl.version_number}) dinonaktifkan.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status template gagal diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteVersion(tpl: SuketTemplateVersionItem) {
    const ok = await confirmAction(`Hapus arsip template "${tpl.name}" (v${tpl.version_number})?`, {
      description:
        "Template yang pernah dipakai menerbitkan surat tidak dapat dihapus agar riwayat arsip tetap terjaga.",
      confirmLabel: "Hapus Template",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await deleteTemplateFn({ data: { template_id: tpl.id } });
      await refreshWorkspace();
      setMessage(`Arsip template v${tpl.version_number} telah dihapus.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Template belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await saveSettingsFn({ data: settings });
      await refreshWorkspace();
      const warningCount = res.diagnostics?.missingDataWarnings.length ?? 0;
      setMessage(
        warningCount > 0
          ? `Pengaturan tersimpan dengan ${warningCount} catatan placeholder yang perlu dilengkapi.`
          : "Pengaturan layanan, pejabat penandatangan, dan mekanisme penerbitan berhasil disimpan.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pengaturan belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  function addExtraField() {
    const idx = settings.extra_fields.length + 1;
    const next: ConfiguredTemplateField = {
      key: `kolom_tambahan_${idx}`,
      label: `Kolom Tambahan ${idx}`,
      type: "text",
      required: false,
      options: [],
      enabled: true,
      helpText: "",
    };
    setSettings({ ...settings, extra_fields: [...settings.extra_fields, next] });
  }

  function updateExtraField(index: number, patch: Partial<ConfiguredTemplateField>) {
    setSettings({
      ...settings,
      extra_fields: settings.extra_fields.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    });
  }

  function removeExtraField(index: number) {
    setSettings({
      ...settings,
      extra_fields: settings.extra_fields.filter((_, i) => i !== index),
    });
  }

  const extraPlaceholderItems = (settings.extra_fields ?? [])
    .filter(
      (f) => f.enabled !== false && !SUKET_PLACEHOLDER_DICTIONARY.some((d) => d.key === f.key),
    )
    .map((f) => ({
      key: f.key,
      label: f.label,
      description: f.helpText || `Kolom isian tambahan mahasiswa (${f.label}).`,
      source: "Konfigurasi Kolom Tambahan Mahasiswa",
      category: "pengajuan" as const,
    }));

  const allDictionaryItems = [...SUKET_PLACEHOLDER_DICTIONARY, ...extraPlaceholderItems].filter(
    (item) => {
      if (placeholderCategory !== "all" && item.category !== placeholderCategory) return false;
      const q = placeholderQuery.trim().toLowerCase();
      if (!q) return true;
      return `${item.key} ${item.label} ${item.description} ${item.source}`
        .toLowerCase()
        .includes(q);
    },
  );

  const selectedScheme = schemes.find((s) => s.id === settings.numbering_scheme_id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <FileCheck2 className="size-5" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-foreground">
              Pengaturan Template & Penerbitan Suket Aktif
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Kelola template DOCX resmi, pejabat penandatangan, mekanisme penerbitan otomatis atau
              verifikasi admin, serta pemetaan placeholder otomatis.
            </p>
          </div>
        </div>
        {onNavigateSubmissions && (
          <Button variant="outline" onClick={onNavigateSubmissions}>
            Lihat Antrean Pengajuan Mahasiswa
          </Button>
        )}
      </div>

      {/* Ringkasan Statistik Suket Aktif */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Total Pengajuan", value: stats.total, tone: "border-border bg-card" },
          { label: "Menunggu", value: stats.submitted, tone: "border-amber-500/30 bg-amber-500/5" },
          { label: "Diproses", value: stats.in_review, tone: "border-blue-500/30 bg-blue-500/5" },
          {
            label: "Perlu Perbaikan",
            value: stats.revision,
            tone: "border-orange-500/30 bg-orange-500/5",
          },
          {
            label: "Diterbitkan",
            value: stats.approved,
            tone: "border-emerald-500/30 bg-emerald-500/5",
          },
          {
            label: "Ditolak",
            value: stats.rejected,
            tone: "border-destructive/30 bg-destructive/5",
          },
        ].map((card) => (
          <div key={card.label} className={`rounded-xl border p-3 ${card.tone}`}>
            <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Status Konfigurasi Aktif Saat Ini */}
      <div className="grid gap-3 rounded-xl border bg-muted/30 p-4 md:grid-cols-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Status Layanan</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
            {settings.enabled ? (
              <>
                <CheckCircle2 className="size-4 text-emerald-600" />
                Aktif menerima pengajuan
              </>
            ) : (
              <>
                <AlertTriangle className="size-4 text-amber-600" />
                Dinonaktifkan sementara
              </>
            )}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Mekanisme Penerbitan</p>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {settings.issuance_mode === "admin_verification"
              ? "Verifikasi Admin (Persetujuan Petugas)"
              : "Otomatis (Terbit & PDF Instan)"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Template Default Aktif</p>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {activeVersion
              ? `${activeVersion.name} (v${activeVersion.version_number})`
              : workspace.templateName
                ? workspace.templateName
                : "Belum ada template aktif"}
          </p>
        </div>
      </div>

      {/* Peringatan Placeholder Aktif */}
      {workspace.activeDiagnostics &&
        workspace.activeDiagnostics.missingDataWarnings.length > 0 && (
          <div
            role="alert"
            className="space-y-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
          >
            <p className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="size-4 shrink-0" />
              Peringatan Validasi Placeholder Template Aktif
            </p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-amber-800 dark:text-amber-300">
              {workspace.activeDiagnostics.missingDataWarnings.map((warn, idx) => (
                <li key={idx}>{warn}</li>
              ))}
            </ul>
          </div>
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

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/60 p-1">
          <TabsTrigger value="templates">Template DOCX & Versi</TabsTrigger>
          <TabsTrigger value="settings">Mekanisme, Pejabat & Penomoran</TabsTrigger>
          <TabsTrigger value="placeholders">Daftar Placeholder</TabsTrigger>
          <TabsTrigger value="activity">Riwayat Aktivitas</TabsTrigger>
        </TabsList>

        {/* TAB 1: UPLOAD TEMPLATE & RIWAYAT VERSI */}
        <TabsContent value="templates" className="space-y-6">
          <form
            onSubmit={(e) => void handleUploadTemplate(e)}
            className="space-y-4 rounded-xl border bg-card p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">Unggah Template Surat (.docx)</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Format kop surat, logo, tabel, margin, tata letak, dan tanda tangan pada file DOCX
                  akan dipertahankan secara utuh saat menghasilkan PDF akhir.
                </p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="suket-tpl-name">Nama Template</Label>
                <Input
                  id="suket-tpl-name"
                  required
                  minLength={2}
                  maxLength={160}
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  placeholder="Misal: Template Resmi Suket Aktif 2026"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="suket-tpl-file">Berkas Template Word (.docx, maks. 10 MB)</Label>
                <Input
                  ref={fileInputRef}
                  id="suket-tpl-file"
                  type="file"
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={activateOnUpload}
                onChange={(e) => setActivateOnUpload(e.target.checked)}
              />
              Aktifkan langsung sebagai template default setelah diunggah
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={busy || !uploadFile}>
                {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}
                Unggah Template DOCX
              </Button>
              {activeVersion && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void openPreviewById(
                      activeVersion.id,
                      activeVersion.name,
                      activeVersion.version_number,
                      activeVersion.file_name,
                    )
                  }
                >
                  <Eye />
                  Pratinjau Template Aktif (v{activeVersion.version_number})
                </Button>
              )}
            </div>
          </form>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold">Riwayat Versi Template</h3>
              <span className="text-xs text-muted-foreground">
                Total {versions.length} versi tersimpan
              </span>
            </div>
            {versions.length === 0 ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Belum ada template DOCX Suket Aktif yang diunggah. Unggah file DOCX resmi di atas
                untuk memulai.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="p-3 text-left">Versi</th>
                      <th className="p-3 text-left">Nama & Jenis Surat</th>
                      <th className="p-3 text-left">Nama File</th>
                      <th className="p-3 text-left">Tanggal Unggah</th>
                      <th className="p-3 text-left">Pengunggah</th>
                      <th className="p-3 text-left">Status</th>
                      <th className="p-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {versions.map((tpl) => {
                      const hasUnknown = (tpl.placeholder_diagnostics?.unknownKeys.length ?? 0) > 0;
                      return (
                        <tr key={tpl.id} className="border-t">
                          <td className="p-3 font-mono font-semibold">v{tpl.version_number}</td>
                          <td className="p-3">
                            <p className="font-semibold text-foreground">{tpl.name}</p>
                            <p className="text-xs text-muted-foreground">{tpl.letter_type}</p>
                            {hasUnknown && (
                              <p className="mt-1 flex items-center gap-1 text-xs text-amber-600">
                                <AlertTriangle className="size-3.5" />
                                {tpl.placeholder_diagnostics?.unknownKeys.length} placeholder belum
                                dikenali
                              </p>
                            )}
                          </td>
                          <td className="max-w-52 break-all p-3 text-xs">{tpl.file_name}</td>
                          <td className="whitespace-nowrap p-3 text-xs">
                            {formatDateTime(tpl.created_at)}
                          </td>
                          <td className="p-3 text-xs">{tpl.uploaded_by_name}</td>
                          <td className="p-3">
                            {tpl.is_active ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="size-3.5" />
                                Aktif
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                Arsip
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  void openPreviewById(
                                    tpl.id,
                                    tpl.name,
                                    tpl.version_number,
                                    tpl.file_name,
                                  )
                                }
                              >
                                <Eye className="size-3.5" />
                                Pratinjau
                              </Button>
                              {tpl.is_active ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => void handleToggleActivate(tpl, false)}
                                >
                                  Nonaktifkan
                                </Button>
                              ) : (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => void handleToggleActivate(tpl, true)}
                                  >
                                    Aktifkan
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    disabled={busy}
                                    onClick={() => void handleDeleteVersion(tpl)}
                                  >
                                    <Trash2 className="size-3.5" />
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
        </TabsContent>

        {/* TAB 2: MEKANISME PENERBITAN, PEJABAT & PENOMORAN */}
        <TabsContent value="settings">
          <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-6">
            <section className="space-y-4 rounded-xl border bg-card p-5">
              <h3 className="text-base font-bold">1. Status Layanan & Mekanisme Penerbitan</h3>
              <label className="flex items-center gap-2.5 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                />
                Aktifkan layanan pengajuan Surat Keterangan Aktif Kuliah bagi mahasiswa
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    settings.issuance_mode === "automatic"
                      ? "border-primary bg-primary/5"
                      : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="issuance_mode"
                      checked={settings.issuance_mode === "automatic"}
                      onChange={() => setSettings({ ...settings, issuance_mode: "automatic" })}
                    />
                    <Sparkles className="size-4 text-primary" />
                    Penerbitan Otomatis
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Setelah mahasiswa mengirim pengajuan lengkap, sistem langsung mengisi nomor
                    surat otomatis, membuat dokumen PDF dari template aktif, dan menyediakan unduhan
                    instan.
                  </p>
                </label>

                <label
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    settings.issuance_mode === "admin_verification"
                      ? "border-primary bg-primary/5"
                      : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      name="issuance_mode"
                      checked={settings.issuance_mode === "admin_verification"}
                      onChange={() =>
                        setSettings({ ...settings, issuance_mode: "admin_verification" })
                      }
                    />
                    <CheckCircle2 className="size-4 text-primary" />
                    Verifikasi Admin
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Pengajuan masuk ke antrean petugas (Admin/Super Admin). Surat beserta nomor
                    resmi dan file PDF diterbitkan setelah petugas menyetujui pengajuan.
                  </p>
                </label>
              </div>
            </section>

            <section className="space-y-4 rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold">2. Pengaturan Penomoran Surat Terpusat</h3>
                <Button asChild variant="outline" size="sm">
                  <Link to="/dashboard" search={{ menu: "letter-numbering" }}>
                    Kelola Skema Penomoran
                  </Link>
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Skema Penomoran Keluar
                  <select
                    aria-label="Skema penomoran keluar"
                    className="h-10 rounded-md border bg-background px-3 text-sm"
                    value={settings.numbering_scheme_id ?? ""}
                    onChange={(e) => {
                      const schemeId = e.target.value || null;
                      const found = schemes.find((s) => s.id === schemeId);
                      setSettings({
                        ...settings,
                        numbering_scheme_id: schemeId,
                        number_prefix: found ? found.code : settings.number_prefix,
                      });
                    }}
                  >
                    <option value="">Gunakan awalan cadangan manual di bawah</option>
                    {schemes
                      .filter((s) => s.is_active)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} — {s.letter_type} ({previewNextOutgoingNumber(s)})
                        </option>
                      ))}
                  </select>
                  {selectedScheme && (
                    <span className="text-xs font-normal text-primary">
                      Pratinjau nomor terbit berikutnya:{" "}
                      <strong className="font-mono">
                        {previewNextOutgoingNumber(selectedScheme)}
                      </strong>
                    </span>
                  )}
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Awalan / Kode Cadangan Nomor Surat
                  <Input
                    maxLength={60}
                    value={settings.number_prefix}
                    onChange={(e) => setSettings({ ...settings, number_prefix: e.target.value })}
                    placeholder="Contoh: SKAK/FH"
                  />
                </label>
              </div>
            </section>

            <section className="space-y-4 rounded-xl border bg-card p-5">
              <h3 className="text-base font-bold">3. Pengaturan Pejabat Penandatangan</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium">
                  Nama Lengkap Pejabat
                  <Input
                    maxLength={200}
                    value={settings.signer_name}
                    onChange={(e) => setSettings({ ...settings, signer_name: e.target.value })}
                    placeholder="Contoh: Dr. H. Nama Dekan, S.H., M.H."
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Jabatan Pejabat
                  <Input
                    maxLength={200}
                    value={settings.signer_title}
                    onChange={(e) => setSettings({ ...settings, signer_title: e.target.value })}
                    placeholder="Contoh: Dekan Fakultas Hukum"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  NIP / NIDN / NBM
                  <Input
                    maxLength={80}
                    value={settings.signer_nip}
                    onChange={(e) => setSettings({ ...settings, signer_nip: e.target.value })}
                    placeholder="Contoh: 197801012005011001"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Pangkat / Golongan (opsional)
                  <Input
                    maxLength={160}
                    value={settings.signer_rank}
                    onChange={(e) => setSettings({ ...settings, signer_rank: e.target.value })}
                    placeholder="Contoh: Pembina / IV.a"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Kota Terbit Surat
                  <Input
                    maxLength={100}
                    value={settings.issue_city}
                    onChange={(e) => setSettings({ ...settings, issue_city: e.target.value })}
                    placeholder="Kendari"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Keterangan Pengesahan / TTD
                  <Input
                    maxLength={240}
                    value={settings.signer_signature_note}
                    onChange={(e) =>
                      setSettings({ ...settings, signer_signature_note: e.target.value })
                    }
                  />
                </label>
              </div>
            </section>

            <section className="space-y-4 rounded-xl border bg-card p-5">
              <h3 className="text-base font-bold">
                4. Data Akademik Default, Syarat & Kolom Tambahan
              </h3>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="grid gap-1.5 text-sm font-medium">
                  Fakultas Default
                  <Input
                    maxLength={160}
                    value={settings.default_faculty}
                    onChange={(e) => setSettings({ ...settings, default_faculty: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Tahun Akademik Berjalan
                  <Input
                    maxLength={40}
                    value={settings.default_academic_year}
                    onChange={(e) =>
                      setSettings({ ...settings, default_academic_year: e.target.value })
                    }
                    placeholder="Kosongkan jika diisi mahasiswa"
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Status Akademik Default
                  <Input
                    maxLength={80}
                    value={settings.default_academic_status}
                    onChange={(e) =>
                      setSettings({ ...settings, default_academic_status: e.target.value })
                    }
                  />
                </label>
              </div>

              <label className="grid gap-1.5 text-sm font-medium">
                Persyaratan & Panduan Pengajuan untuk Mahasiswa
                <Textarea
                  rows={3}
                  maxLength={4000}
                  value={settings.requirements_text}
                  onChange={(e) => setSettings({ ...settings, requirements_text: e.target.value })}
                  placeholder="Contoh: Pastikan NIM dan Program Studi di Profil Akun sudah benar sebelum mengajukan surat."
                />
              </label>

              <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={settings.attachment_required}
                    onChange={(e) =>
                      setSettings({ ...settings, attachment_required: e.target.checked })
                    }
                  />
                  Wajibkan mahasiswa mengunggah dokumen pendukung
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Label Kolom Lampiran
                  <Input
                    maxLength={160}
                    value={settings.attachment_label}
                    onChange={(e) => setSettings({ ...settings, attachment_label: e.target.value })}
                  />
                </label>
              </div>

              <div className="space-y-3 border-t pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold">Kolom Tambahan Isian Mahasiswa</h4>
                    <p className="text-xs text-muted-foreground">
                      Data profil (Nama, NIM, Program Studi, Fakultas, dan Semester/Tahun Akademik
                      yang sudah tersedia) terisi otomatis dan tidak diminta ulang.
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={addExtraField}>
                    <Plus className="size-4" />
                    Tambah Kolom
                  </Button>
                </div>

                {settings.extra_fields.map((field, index) => (
                  <div
                    key={index}
                    className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-12"
                  >
                    <div className="grid gap-1 text-xs font-medium sm:col-span-3">
                      <Label htmlFor={`suket-extra-key-${index}`} className="text-xs font-medium">
                        Key Placeholder
                      </Label>
                      <Input
                        id={`suket-extra-key-${index}`}
                        value={field.key}
                        placeholder="Contoh: tempat_lahir"
                        maxLength={60}
                        onChange={(e) => {
                          const raw = e.target.value
                            .replace(/\{\{|\}\}/g, "")
                            .trim()
                            .toLowerCase()
                            .replace(/[^a-z0-9_.-]/g, "_")
                            .slice(0, 60);
                          updateExtraField(index, { key: raw });
                        }}
                      />
                      {field.key && (
                        <div className="flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                          <code className="select-all rounded bg-muted px-1 py-0.5 font-mono text-primary">
                            {`{{${field.key}}}`}
                          </code>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                            onClick={() => void copyPlaceholderCode(field.key)}
                            aria-label={`Salin {{${field.key}}}`}
                          >
                            {copiedKey === field.key ? (
                              <>
                                <Check className="size-3" />
                                Tersalin
                              </>
                            ) : (
                              <>
                                <Copy className="size-3" />
                                Salin
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                    <label className="grid gap-1 text-xs font-medium sm:col-span-4">
                      Label di Form
                      <Input
                        value={field.label}
                        onChange={(e) => updateExtraField(index, { label: e.target.value })}
                      />
                    </label>
                    <label className="grid gap-1 text-xs font-medium sm:col-span-2">
                      Tipe Input
                      <select
                        className="h-9 rounded-md border bg-background px-2 text-xs"
                        value={field.type}
                        onChange={(e) =>
                          updateExtraField(index, {
                            type: e.target.value as ConfiguredTemplateField["type"],
                          })
                        }
                      >
                        <option value="text">Teks singkat</option>
                        <option value="textarea">Paragraf</option>
                        <option value="date">Tanggal</option>
                        <option value="number">Angka</option>
                        <option value="select">Pilihan</option>
                      </select>
                    </label>
                    <div className="flex items-end justify-between gap-2 sm:col-span-3">
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) => updateExtraField(index, { required: e.target.checked })}
                        />
                        Wajib
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => removeExtraField(index)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    {field.type === "select" && (
                      <label className="grid gap-1 text-xs font-medium sm:col-span-12">
                        Daftar Pilihan (pisahkan dengan koma)
                        <Input
                          value={(field.options ?? []).join(", ")}
                          onChange={(e) =>
                            updateExtraField(index, {
                              options: e.target.value
                                .split(",")
                                .map((v) => v.trim())
                                .filter(Boolean),
                            })
                          }
                        />
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <Save />}
              Simpan Semua Pengaturan Suket Aktif
            </Button>
          </form>
        </TabsContent>

        {/* TAB 3: REFERENSI PLACEHOLDER */}
        <TabsContent value="placeholders" className="space-y-4">
          <div className="rounded-xl border bg-muted/30 p-4 text-sm">
            <p className="flex items-center gap-2 font-semibold text-foreground">
              <Info className="size-4 text-primary" />
              Cara Menggunakan Placeholder di Microsoft Word (.docx)
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Tulis variabel persis dengan kurung kurawal ganda, misalnya{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">{"{{nama}}"}</code> atau{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">{"{{nomor_surat}}"}</code>.
              Sistem mendukung pengisian di badan surat, tabel, serta header/footer, dan tetap
              mengganti placeholder meskipun terpecah menjadi beberapa formatting runs di Word.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Input
              className="max-w-xs"
              placeholder="Cari placeholder atau sumber data..."
              value={placeholderQuery}
              onChange={(e) => setPlaceholderQuery(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "Semua"],
                  ["surat", "Surat"],
                  ["mahasiswa", "Mahasiswa"],
                  ["pengajuan", "Pengajuan"],
                  ["pejabat", "Pejabat"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={placeholderCategory === key ? "default" : "outline"}
                  onClick={() => setPlaceholderCategory(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="p-3 text-left">Placeholder</th>
                  <th className="p-3 text-left">Nama Data</th>
                  <th className="p-3 text-left">Penjelasan</th>
                  <th className="p-3 text-left">Sumber Data</th>
                </tr>
              </thead>
              <tbody>
                {allDictionaryItems.map((item) => (
                  <tr key={item.key} className="border-t">
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <code className="select-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-primary">
                          {`{{${item.key}}}`}
                        </code>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
                          onClick={() => void copyPlaceholderCode(item.key)}
                          aria-label={`Salin {{${item.key}}}`}
                        >
                          {copiedKey === item.key ? (
                            <>
                              <Check className="size-3.5 text-emerald-600" />
                              <span className="text-emerald-600">Tersalin</span>
                            </>
                          ) : (
                            <>
                              <Copy className="size-3.5" />
                              <span>Salin</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </td>
                    <td className="p-3 font-medium">{item.label}</td>
                    <td className="p-3 text-xs text-muted-foreground">{item.description}</td>
                    <td className="p-3 text-xs">{item.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* TAB 4: RIWAYAT AKTIVITAS */}
        <TabsContent value="activity" className="space-y-4">
          <div className="flex items-center gap-2">
            <History className="size-4 text-primary" />
            <h3 className="text-base font-bold">Aktivitas Penerbitan & Peninjauan Terbaru</h3>
          </div>
          {(workspace.auditActivities ?? []).length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              Belum ada aktivitas terbaru pada Suket Aktif.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-3 text-left">Waktu</th>
                    <th className="p-3 text-left">Aktor</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-left">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {(workspace.auditActivities ?? []).map((ev) => (
                    <tr key={ev.id} className="border-t">
                      <td className="whitespace-nowrap p-3 text-xs">
                        {formatDateTime(ev.created_at)}
                      </td>
                      <td className="p-3 font-medium">{ev.actor_name}</td>
                      <td className="p-3 text-xs">
                        {statusLabels[ev.status as ServiceStatus] ?? ev.status}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">{ev.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* DIALOG PRATINJAU TEMPLATE SEBELUM DIAKTIFKAN */}
      <Dialog
        open={previewState.open}
        onOpenChange={(open) => {
          if (!open) setPreviewState((prev) => ({ ...prev, open: false }));
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Pratinjau Template: {previewState.templateName} (v{previewState.versionNumber})
            </DialogTitle>
            <DialogDescription>{previewState.fileName}</DialogDescription>
          </DialogHeader>

          {previewState.loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin text-primary" />
              Menyiapkan pratinjau PDF & memeriksa placeholder…
            </div>
          ) : (
            <div className="space-y-4">
              {previewState.diagnostics && (
                <div className="space-y-2 rounded-lg border bg-muted/30 p-3 text-xs">
                  <p className="font-semibold">
                    Placeholder terdeteksi ({previewState.diagnostics.allKeys.length}):{" "}
                    <span className="font-mono font-normal">
                      {previewState.diagnostics.allKeys.length
                        ? previewState.diagnostics.allKeys.map((k) => `{{${k}}}`).join(", ")
                        : "Tidak ada placeholder"}
                    </span>
                  </p>
                  {previewState.diagnostics.missingDataWarnings.length > 0 && (
                    <ul className="list-disc space-y-1 pl-5 text-amber-700 dark:text-amber-300">
                      {previewState.diagnostics.missingDataWarnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={!previewState.pdfUrl}
                    variant={previewState.mode === "pdf" ? "default" : "outline"}
                    onClick={() => setPreviewState((p) => ({ ...p, mode: "pdf" }))}
                  >
                    Pratinjau PDF
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={previewState.mode === "html" ? "default" : "outline"}
                    onClick={() => setPreviewState((p) => ({ ...p, mode: "html" }))}
                  >
                    Pratinjau Teks & Tabel
                  </Button>
                </div>
                {previewState.pdfBlob && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void deliverFile(
                        previewState.pdfBlob!,
                        `pratinjau-template-v${previewState.versionNumber}.pdf`,
                      )
                    }
                  >
                    <Download className="size-4" />
                    Unduh PDF Pratinjau
                  </Button>
                )}
              </div>

              {previewState.mode === "pdf" && previewState.pdfUrl ? (
                <div className="h-[520px] overflow-hidden rounded-lg border bg-muted">
                  <object
                    data={previewState.pdfUrl}
                    type="application/pdf"
                    className="h-full w-full"
                  >
                    <iframe
                      title="Pratinjau PDF Template Suket Aktif"
                      src={previewState.pdfUrl}
                      className="h-full w-full border-0"
                    />
                  </object>
                </div>
              ) : (
                <div className="overflow-hidden rounded-lg border bg-white shadow-inner">
                  <iframe
                    title="Pratinjau Teks dan Tabel Template"
                    sandbox=""
                    srcDoc={previewState.htmlPreview}
                    className="h-[520px] w-full border-0"
                  />
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
