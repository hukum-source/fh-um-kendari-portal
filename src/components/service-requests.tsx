import { downloadPrivateFile } from "@/lib/private-files.functions";
import { payloadBlob } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";
import { useServerFn } from "@tanstack/react-start";
import { SubmissionEditDialog, type EditableSubmission } from "./submission-edit-dialog";
import { useBuiltinServices } from "@/hooks/use-builtin-services";
import { ServiceResultDownload } from "./service-result-download";
import { ServiceResultUploadDialog, type ResultUploadTarget } from "./service-result-upload-dialog";
import { canUploadServiceResult } from "@/lib/service-result-upload";
import { resolveBuiltinTableColumns, serviceTableValue } from "@/lib/service-table-columns";
import { deriveBuiltinTitle, usesAutoTitle } from "@/lib/builtin-service-settings";
import { readChoices } from "@/lib/custom-service-answers";
import { CustomSubmissionHistory } from "./custom-submission-history";
import { CustomServiceForm } from "./custom-service-form";
import {
  listPublishedCustomServices,
  type PublishedCustomService,
} from "@/lib/service-catalog.functions";
import { ServiceReportControls } from "@/components/service-report-controls";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenCheck,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  History,
  LoaderCircle,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
  Archive,
  ArchiveRestore,
  FileUp,
  type LucideIcon,
} from "lucide-react";
import { printStudentLetterPdf } from "@/lib/student-letter-pdf";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ActionMenu } from "@/components/action-menu";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import {
  buildDocumentChrome,
  letterheadCss as headerCss,
  documentFooterCss,
  reportLetterheadCss,
  pageMarginCss,
  pageSizeCss,
} from "@/lib/letterhead";
const letterheadCss = headerCss + documentFooterCss;
import { confirmAction } from "@/components/confirm-dialog";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { supabase } from "@/integrations/supabase/client";
import { formatWitaDateTime, toWitaInputValue } from "@/lib/portal-dates";
import { groupReport, printHtml, type ReportRow } from "@/lib/service-report";
import { buildServiceReportPdf } from "@/lib/service-report-pdf";
import { getServiceReportPrintChrome } from "@/lib/service-report-pdf.functions";
import { workbook } from "@/lib/report-workbook";
import type { Letterhead, PageOrientation, PaperSize } from "@/lib/letterhead";
import {
  reviewTransitions,
  serviceConfig,
  serviceKeys,
  statusLabels,
  type ServiceKey,
  type ServiceStatus,
} from "@/lib/service-config";
import {
  editServiceRequest,
  deleteServiceRequest,
  reviewServiceRequest,
  submitServiceRequest,
  listMyServiceRequests,
  setServiceRequestArchived,
  type ServiceRequestRow,
} from "@/lib/services.functions";

const serviceIcons: Record<ServiceKey, LucideIcon> = {
  judul_skripsi: BookOpenCheck,
  cek_plagiasi: FileCheck2,
  validasi_jurnal: FileText,
};
const statusStyles: Record<ServiceStatus, string> = {
  submitted: "bg-muted text-foreground",
  in_review: "bg-campus-gold/25 text-foreground",
  revision: "bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  rejected: "bg-destructive/10 text-destructive",
};

function StatusBadge({ status }: { status: ServiceStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status]}`}
    >
      {statusLabels[status]}
    </span>
  );
}

async function openFile(path: string) {
  try {
    const data = await downloadPrivateFile({ data: { bucket: "service-files", path } });
    await deliverFile(payloadBlob(data), data.filename);
  } catch {
    await confirmAction("Berkas tidak tersedia atau akses ditolak.", { confirmLabel: "Tutup" });
  }
}

function Timeline({ row }: { row: ServiceRequestRow }) {
  return (
    <ol className="space-y-2 border-l-2 border-campus-gold/50 pl-4">
      {row.events.map((e) => (
        <li key={e.id} className="text-sm">
          <span className="font-semibold">
            {statusLabels[e.status as ServiceStatus] ?? e.status}
          </span>
          <span className="ml-2 text-xs text-muted-foreground">
            {formatWitaDateTime(e.created_at)}
          </span>
          {e.note && <p className="text-muted-foreground">{e.note}</p>}
        </li>
      ))}
    </ol>
  );
}

function Details({
  row,
  configOverride,
}: {
  row: ServiceRequestRow;
  configOverride?: (typeof serviceConfig)[ServiceKey];
}) {
  const config = configOverride ?? serviceConfig[row.service];
  const configuredKeys = new Set(config.fields.map((f) => f.key));
  const archivedDetails = Object.entries(row.details).filter(
    ([key, val]) => !configuredKeys.has(key) && Boolean(val),
  );
  return (
    <dl className="grid gap-2 text-sm">
      {config.fields.map((f) => {
        const raw = row.details[f.key];
        if (!raw) return null;
        const display = f.type === "checkboxes" ? readChoices(raw).join("; ") : raw;
        return display ? (
          <div key={f.key}>
            <dt className="text-xs font-semibold uppercase text-muted-foreground">{f.label}</dt>
            <dd className="whitespace-pre-wrap break-words">{display}</dd>
          </div>
        ) : null;
      })}
      {archivedDetails.map(([key, raw]) => (
        <div key={key}>
          <dt className="text-xs font-semibold uppercase text-muted-foreground">
            {key.replaceAll("_", " ")}
          </dt>
          <dd className="whitespace-pre-wrap break-words">
            {raw.startsWith("[") && raw.endsWith("]") ? readChoices(raw).join("; ") : raw}
          </dd>
        </div>
      ))}
      {row.result_value && (
        <div>
          <dt className="text-xs font-semibold uppercase text-muted-foreground">
            {config.resultLabel}
          </dt>
          <dd className="font-semibold text-primary">{row.result_value}</dd>
        </div>
      )}
      {row.result_file_path && row.status === "approved" && (
        <div>
          <dt className="text-xs font-semibold text-muted-foreground">Hasil layanan</dt>
          <dd className="mt-2">
            <ServiceResultDownload id={row.id} kind="builtin" filePath={row.result_file_path} />
          </dd>
        </div>
      )}
      {row.admin_note && (
        <div className="rounded-xl bg-campus-gold/10 p-3">
          <dt className="text-xs font-semibold uppercase text-muted-foreground">Catatan petugas</dt>
          <dd className="whitespace-pre-wrap">{row.admin_note}</dd>
        </div>
      )}
      {row.file_path && (
        <div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full"
            onClick={() => row.file_path && void openFile(row.file_path)}
          >
            <Paperclip className="text-campus-gold" /> Buka berkas
          </Button>
        </div>
      )}
    </dl>
  );
}

function useLetterheadState() {
  const load = useServerFn(getPrintableLetterhead);
  const [state, setState] = useState<{ kop: string; letterhead: Letterhead | null }>({
    kop: "",
    letterhead: null,
  });

  const refresh = useCallback(async (): Promise<Letterhead | null> => {
    try {
      const r = await load();
      const chrome = buildDocumentChrome(r.letterhead, window.location.origin, "portrait");
      setState({
        kop: `${chrome.headHtml}${chrome.footerHtml}`,
        letterhead: r.letterhead,
      });
      return r.letterhead;
    } catch {
      const chrome = buildDocumentChrome(null, "", "portrait");
      setState((prev) =>
        prev.letterhead
          ? prev
          : {
              kop: `${chrome.headHtml}${chrome.footerHtml}`,
              letterhead: null,
            },
      );
      return null;
    }
  }, [load]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimePortalSync(
    () => {
      void refresh();
    },
    {
      tables: ["portal_settings"],
      pollIntervalMs: 0,
    },
  );

  return { ...state, refresh };
}

function downloadReportBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function toReportRows(list: ServiceRequestRow[]): ReportRow[] {
  return list.map((r) => ({
    service: r.service,
    code: r.code,
    student_name: r.student_name ?? r.details["nama_lengkap"] ?? "",
    student_nim: r.student_nim ?? r.details["nim"] ?? null,
    title: r.title,
    details: r.details,
    status: r.status,
    result_value: r.result_value,
    admin_note: r.admin_note,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}

function buildRequestReceiptHtml(
  row: ServiceRequestRow,
  kop: string,
  configOverride?: (typeof serviceConfig)[ServiceKey],
  letterheadOverride?: Letterhead | null,
  orientation: PageOrientation = "portrait",
): string {
  const config = configOverride ?? serviceConfig[row.service];
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = [
    ["Kode pengajuan", row.code],
    ["Layanan", config.label],
    ["Mahasiswa", `${row.student_name ?? ""} ${row.student_nim ? `(${row.student_nim})` : ""}`],
    [config.titleLabel, row.title],
    ...config.fields.map((f) => [
      f.label,
      f.type === "checkboxes"
        ? readChoices(row.details[f.key] ?? "").join("; ")
        : (row.details[f.key] ?? ""),
    ]),
    ["Status", statusLabels[row.status]],
    [config.resultLabel, row.result_value],
    ["Catatan petugas", row.admin_note],
    ["Diajukan", formatWitaDateTime(row.created_at)],
    ["Diperbarui", formatWitaDateTime(row.updated_at)],
  ].filter(([, v]) => v);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const chrome = buildDocumentChrome(letterheadOverride ?? null, origin, orientation);
  const resolvedHead = letterheadOverride ? chrome.headHtml : kop || chrome.headHtml;
  const resolvedFooter = letterheadOverride
    ? chrome.footerHtml
    : /class\s*=\s*["'][^"']*\bdocument-footer\b/.test(resolvedHead)
      ? ""
      : '<footer class="document-footer report-footer"><p>Bukti Pengajuan Layanan Akademik · Fakultas Hukum Universitas Muhammadiyah Kendari</p></footer>';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Bukti ${esc(row.code)}</title><style>@page{size:${pageSizeCss("A4", orientation)};${pageMarginCss}}body{font-family:Roboto,Arial,sans-serif;margin:0;padding:12px 18px 2cm;color:#222;background:#fff}${letterheadCss}${reportLetterheadCss(orientation)}h2{font-size:14px;margin:4px 0 16px;text-align:center;text-transform:uppercase}table{border-collapse:collapse;width:100%}td{border:1px solid #ddd;padding:8px;font-size:13px;vertical-align:top}td:first-child{width:35%;background:#faf5f0;font-weight:600}@media print{html,body{height:auto;min-height:0}body{padding:0 0 1.2cm}}</style></head><body>${resolvedHead}<h2>Bukti ${esc(config.label)}</h2><table>${rows.map(([k, v]) => `<tr><td>${esc(k!)}</td><td>${esc(v!).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>${resolvedFooter}</body></html>`;
}

type ReceiptPreviewState = {
  title: string;
  html: string;
  orientation?: PageOrientation;
  render?: (orientation: PageOrientation) => string;
};

function ReceiptPreviewDialog({
  preview,
  onClose,
}: {
  preview: ReceiptPreviewState | null;
  onClose: () => void;
}) {
  const [orientation, setOrientation] = useState<PageOrientation>("portrait");
  useEffect(() => {
    setOrientation(preview?.orientation ?? "portrait");
  }, [preview]);

  const activeHtml = preview?.render ? preview.render(orientation) : (preview?.html ?? "");

  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="portal-dialog max-w-4xl">
        {preview && (
          <>
            <DialogHeader>
              <DialogTitle>Pratinjau — {preview.title}</DialogTitle>
              <DialogDescription>
                Periksa bukti pengajuan beserta kop dan footer sebelum mencetak atau menyimpan PDF.
              </DialogDescription>
            </DialogHeader>
            {preview.render && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Orientasi:</span>
                <Button
                  type="button"
                  size="sm"
                  variant={orientation === "portrait" ? "default" : "outline"}
                  onClick={() => setOrientation("portrait")}
                >
                  Portrait
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={orientation === "landscape" ? "default" : "outline"}
                  onClick={() => setOrientation("landscape")}
                >
                  Landscape
                </Button>
              </div>
            )}
            <iframe
              title={`Pratinjau ${preview.title}`}
              srcDoc={activeHtml}
              sandbox="allow-same-origin"
              className="h-[60vh] w-full rounded-xl border bg-white"
            />
            <DialogFooter className="flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Tutup
              </Button>
              <Button type="button" onClick={() => void printStudentLetterPdf(activeHtml)}>
                <Printer className="size-4" />
                Cetak / Simpan PDF
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Popup Form Layanan Bawaan ---------------- */

export function BuiltinServicePopupForm({
  userId,
  serviceKey,
  profile,
  onClose,
  onSubmitted,
}: {
  userId: string;
  serviceKey: ServiceKey;
  profile?: { display_name: string | null; nim: string | null } | null;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const {
    config: allConfig,
    settings,
    ready: servicesReady,
    error: servicesError,
  } = useBuiltinServices();
  const save = useSavingServerFn(submitServiceRequest);
  const serviceSettings = settings.find((item) => item.service === serviceKey);
  const config = allConfig[serviceKey];

  const [title, setTitle] = useState("");
  const [details, setDetails] = useState<Record<string, string>>(() =>
    ["cek_plagiasi", "judul_skripsi"].includes(serviceKey)
      ? {
          nama_lengkap: profile?.display_name ?? "",
          nim: profile?.nim ?? "",
        }
      : {},
  );
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    id: string;
    automatic: boolean;
  } | null>(null);

  useEffect(() => {
    if (!["cek_plagiasi", "judul_skripsi"].includes(serviceKey)) return;
    setDetails((prev) => ({
      ...prev,
      nama_lengkap: profile?.display_name || prev["nama_lengkap"] || "",
      nim: profile?.nim || prev["nim"] || "",
    }));
  }, [profile?.display_name, profile?.nim, serviceKey]);

  if (!servicesReady) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
        <LoaderCircle className="size-4 animate-spin text-primary" /> Memuat formulir layanan…
      </div>
    );
  }

  if (servicesError || (serviceSettings && !serviceSettings.enabled)) {
    return (
      <div className="space-y-3 py-2">
        <p role="alert" className="text-sm text-destructive">
          {servicesError || "Layanan ini sedang dinonaktifkan."}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          Tutup
        </Button>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="space-y-4 rounded-xl border border-emerald-600/20 bg-emerald-600/5 p-4">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {submitted.automatic
                ? "Pengajuan disetujui otomatis dan dokumen hasil siap."
                : "Pengajuan berhasil dikirim."}
            </p>
            <p className="text-xs text-muted-foreground">
              {submitted.automatic
                ? "Anda dapat langsung melihat pratinjau, menyimpan PDF/Word, atau mencetak hasilnya sekarang."
                : "Admin akan meninjau pengajuan Anda. Pantau statusnya melalui Dashboard Mahasiswa."}
            </p>
          </div>
        </div>
        {submitted.automatic && <ServiceResultDownload id={submitted.id} kind="builtin" />}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
        </DialogFooter>
      </div>
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const cleanedDetails = Object.fromEntries(
      Object.entries(details).map(([k, v]) => [k, v.trim()]),
    );
    const autoTitle = deriveBuiltinTitle(serviceKey, config, cleanedDetails, title);
    if (!autoTitle) {
      setError(`${config.titleLabel} wajib diisi.`);
      return;
    }
    for (const f of config.fields) {
      const value = cleanedDetails[f.key] ?? "";
      if (f.required && (f.type === "checkboxes" ? readChoices(value).length === 0 : !value)) {
        setError(`${f.label} wajib diisi.`);
        return;
      }
    }
    if (config.fileRequired && !file) {
      setError(`${config.fileLabel} wajib diunggah.`);
      return;
    }
    if (file && file.size > 10 * 1024 * 1024) {
      setError("Ukuran berkas maksimal 10 MB.");
      return;
    }

    setBusy(true);
    let uploaded: string | null = null;
    try {
      let filePath: string | null = null;
      if (file) {
        const clean = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        filePath = `${userId}/${crypto.randomUUID()}-${clean}`;
        const up = await supabase.storage.from("service-files").upload(filePath, file);
        if (up.error) throw new Error("Berkas belum dapat diunggah.");
        uploaded = filePath;
      }
      const res = await save({
        data: {
          service: serviceKey,
          title: autoTitle,
          details: cleanedDetails,
          file_path: filePath,
        },
      });
      setSubmitted({ id: res.id, automatic: Boolean(res.automatic) });
      onSubmitted?.();
    } catch (e) {
      if (uploaded) void supabase.storage.from("service-files").remove([uploaded]);
      setError(e instanceof Error ? e.message : "Pengajuan belum dapat dikirim.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Isi data dengan benar. Kolom bertanda * wajib diisi.
      </p>
      {!usesAutoTitle(serviceKey, config.fields) && (
        <div className="grid gap-1.5">
          <Label htmlFor={`popup-svc-title-${serviceKey}`}>{config.titleLabel} *</Label>
          <Textarea
            id={`popup-svc-title-${serviceKey}`}
            required
            maxLength={500}
            rows={2}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
      )}
      {config.fields.map((f) => (
        <div key={f.key} className="grid gap-1.5">
          <Label htmlFor={`popup-svc-${f.key}`}>
            {f.label}
            {f.required ? " *" : ""}
          </Label>
          {f.helpText && <p className="text-xs text-muted-foreground">{f.helpText}</p>}
          {f.type === "textarea" ? (
            <Textarea
              id={`popup-svc-${f.key}`}
              required={f.required}
              maxLength={f.max}
              rows={3}
              value={details[f.key] ?? ""}
              onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
            />
          ) : f.type === "select" ? (
            <select
              id={`popup-svc-${f.key}`}
              required={f.required}
              value={details[f.key] ?? ""}
              onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
              className="h-9 rounded-md border bg-background px-2 text-sm"
            >
              <option value="">Pilih…</option>
              {f.options?.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : f.type === "checkboxes" ? (
            <div className="space-y-2 rounded-md border bg-background p-3">
              {f.options?.map((option) => {
                const selected = readChoices(details[f.key] ?? "");
                return (
                  <label key={option} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selected.includes(option)}
                      onChange={(e) =>
                        setDetails({
                          ...details,
                          [f.key]: JSON.stringify(
                            e.target.checked
                              ? [...selected, option]
                              : selected.filter((item) => item !== option),
                          ),
                        })
                      }
                    />
                    {option}
                  </label>
                );
              })}
            </div>
          ) : (
            <Input
              id={`popup-svc-${f.key}`}
              required={f.required}
              type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
              min={f.type === "number" ? 1 : undefined}
              max={f.type === "number" ? 999999999 : undefined}
              step={f.type === "number" ? 1 : undefined}
              readOnly={
                ["cek_plagiasi", "judul_skripsi"].includes(serviceKey) &&
                ((f.key === "nama_lengkap" && Boolean(profile?.display_name)) ||
                  (f.key === "nim" && Boolean(profile?.nim)))
              }
              maxLength={f.max}
              value={details[f.key] ?? ""}
              onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
            />
          )}
        </div>
      ))}
      <div className="grid gap-1.5">
        <Label htmlFor={`popup-svc-file-${serviceKey}`}>
          {config.fileLabel}
          {config.fileRequired ? " *" : ""}
        </Label>
        <Input
          id={`popup-svc-file-${serviceKey}`}
          type="file"
          required={config.fileRequired}
          accept=".pdf,.doc,.docx"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          Batal
        </Button>
        <Button type="submit" disabled={busy} className="portal-gradient">
          {busy ? <LoaderCircle className="animate-spin" /> : <Send />} Kirim
        </Button>
      </DialogFooter>
    </form>
  );
}

/* ---------------- Mahasiswa ---------------- */

export function StudentServices({
  userId,
  initialRequests,
  publicService,
  profile,
  initialCustomServices,
}: {
  userId: string;
  initialRequests: ServiceRequestRow[];
  publicService?: ServiceKey;
  profile?: { display_name: string | null; nim: string | null } | null;
  initialCustomServices?: PublishedCustomService[];
}) {
  const {
    config: serviceConfig,
    settings,
    ready: servicesReady,
    error: servicesError,
  } = useBuiltinServices();
  const readCustomServices = useServerFn(listPublishedCustomServices);
  const [customServices, setCustomServices] = useState<PublishedCustomService[]>(
    initialCustomServices ?? [],
  );
  const [activeCustomForm, setActiveCustomForm] = useState<PublishedCustomService | null>(null);
  const [customHistoryVersion, setCustomHistoryVersion] = useState(0);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreviewState | null>(null);
  useEffect(() => {
    if (initialCustomServices) setCustomServices(initialCustomServices);
  }, [initialCustomServices]);
  useEffect(() => {
    if (publicService) return;
    let active = true;
    void readCustomServices?.()
      .then((res) => {
        if (active && res?.services) setCustomServices(res.services);
      })
      .catch(() => {
        /* Custom services may be unavailable in partial setups. */
      });
    return () => {
      active = false;
    };
  }, [publicService, readCustomServices]);
  const {
    kop,
    letterhead: studentLetterhead,
    refresh: refreshStudentLetterhead,
  } = useLetterheadState();
  const identity = (service: ServiceKey, details: Record<string, string> = {}) =>
    ["cek_plagiasi", "judul_skripsi"].includes(service)
      ? {
          ...details,
          nama_lengkap: profile?.display_name || details["nama_lengkap"] || "",
          nim: profile?.nim || details["nim"] || "",
        }
      : details;
  const [requests, setRequests] = useState(initialRequests);
  const [statusFilter, setStatusFilter] = useState<ServiceStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    setRequests(initialRequests);
  }, [initialRequests]);
  const visibleRequests = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("id-ID");
    return requests.filter(
      (request) =>
        (statusFilter === "all" || request.status === statusFilter) &&
        (!query ||
          [request.code, request.title, serviceConfig[request.service].label].some((value) =>
            value.toLocaleLowerCase("id-ID").includes(query),
          )),
    );
  }, [requests, statusFilter, searchQuery, serviceConfig]);
  const statusCounts = useMemo(
    () => ({
      all: requests.length,
      submitted: requests.filter((request) => request.status === "submitted").length,
      in_review: requests.filter((request) => request.status === "in_review").length,
      revision: requests.filter((request) => request.status === "revision").length,
      completed: requests.filter(
        (request) => request.status === "approved" || request.status === "rejected",
      ).length,
    }),
    [requests],
  );
  const [form, setForm] = useState<{
    id?: string;
    service: ServiceKey;
    title: string;
    details: Record<string, string>;
    file_path: string | null;
  } | null>(() =>
    publicService
      ? { service: publicService, title: "", details: identity(publicService), file_path: null }
      : null,
  );
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<ServiceRequestRow | null>(null);
  const submit = useSavingServerFn(submitServiceRequest);
  const refresh = useServerFn(listMyServiceRequests);
  const scopedRequests = publicService
    ? visibleRequests.filter((r) => r.service === publicService)
    : visibleRequests;
  const pager = usePagination(scopedRequests, 10);

  function start(service: ServiceKey, row?: ServiceRequestRow) {
    if (!row && !settings.find((item) => item.service === service)?.enabled) return;
    setError(null);
    setFile(null);
    setForm(
      row
        ? {
            id: row.id,
            service: row.service,
            title: row.title,
            details: identity(service, row.details),
            file_path: row.file_path,
          }
        : { service, title: "", details: identity(service), file_path: null },
    );
  }

  async function send() {
    if (!form || (!form.id && !settings.find((item) => item.service === form.service)?.enabled))
      return;
    setBusy(true);
    setError(null);
    let uploaded: string | null = null;
    try {
      let filePath = form.file_path;
      if (file) {
        if (!file.size) throw new Error("Berkas kosong tidak dapat diunggah.");
        if (file.size > 10 * 1024 * 1024) throw new Error("Ukuran berkas maksimal 10 MB.");
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "pdf";
        if (!["pdf", "doc", "docx"].includes(ext))
          throw new Error("Berkas harus PDF, DOC, atau DOCX.");
        uploaded = `${userId}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage
          .from("service-files")
          .upload(uploaded, file, { contentType: file.type });
        if (up.error) throw new Error("Berkas belum dapat diunggah.");
        filePath = uploaded;
      }
      const activeConfig = serviceConfig[form.service];
      for (const f of activeConfig.fields) {
        if (
          f.type === "checkboxes" &&
          f.required &&
          readChoices(form.details[f.key] ?? "").length === 0
        ) {
          throw new Error(`${f.label} wajib diisi.`);
        }
      }
      const title = deriveBuiltinTitle(form.service, activeConfig, form.details, form.title);
      const result = await submit({
        data: {
          ...(form.id ? { id: form.id } : {}),
          service: form.service,
          title,
          details: form.details,
          file_path: filePath,
        },
      });
      if (uploaded && form.file_path)
        void supabase.storage.from("service-files").remove([form.file_path]);
      const now = new Date().toISOString();
      setRequests((current) =>
        form.id
          ? current.map((r) =>
              r.id === form.id
                ? {
                    ...r,
                    title,
                    details: form.details,
                    file_path: filePath,
                    status: result.status,
                    admin_note: result.automatic
                      ? "Hasil diterbitkan otomatis dari template layanan."
                      : r.admin_note,
                    updated_at: now,
                    events: [
                      ...r.events,
                      {
                        id: now,
                        status: result.status,
                        note: result.automatic
                          ? "Hasil diterbitkan otomatis dari template layanan."
                          : "Revisi dikirim mahasiswa.",
                        created_at: now,
                      },
                    ],
                  }
                : r,
            )
          : current,
      );
      setMessage(
        result.automatic
          ? "Hasil layanan sudah tersedia. Buka detail pengajuan untuk mengunduh surat."
          : form.id
            ? "Revisi terkirim ke Admin."
            : "Pengajuan terkirim ke Admin untuk ditinjau.",
      );
      setFile(null);
      setForm(
        publicService
          ? { service: publicService, title: "", details: identity(publicService), file_path: null }
          : null,
      );
      try {
        setRequests((await refresh()).requests);
      } catch {
        setMessage("Pengajuan terkirim. Muat ulang halaman untuk memperbarui riwayat.");
      }
    } catch (e) {
      if (uploaded) void supabase.storage.from("service-files").remove([uploaded]);
      setError(e instanceof Error ? e.message : "Pengajuan belum dapat dikirim.");
    } finally {
      setBusy(false);
    }
  }

  const activeForm =
    form && (form.id || settings.find((item) => item.service === form.service)?.enabled);
  const config = activeForm && servicesReady ? serviceConfig[form.service] : null;
  return (
    <section aria-labelledby="svc-title" className="space-y-5">
      {servicesError && (
        <p role="alert" className="text-sm text-destructive">
          {servicesError}
        </p>
      )}
      {servicesReady &&
        publicService &&
        !settings.find((item) => item.service === publicService)?.enabled && (
          <p role="status" className="text-sm text-muted-foreground">
            Layanan ini sudah dinonaktifkan. Riwayat pengajuan tetap tersedia.
          </p>
        )}
      <div className="rounded-2xl border bg-gradient-to-br from-card via-card to-muted/60 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              Ruang layanan akademik
            </p>
            <h2 id="svc-title" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">
              Layanan Mahasiswa
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Ajukan kebutuhan akademik, pantau proses, dan tindak lanjuti permintaan revisi dari
              petugas dalam satu tempat.
            </p>
          </div>
          <span className="rounded-xl bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">
            {requests.length} pengajuan
          </span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl border bg-background/80 p-3">
            <p className="text-xs text-muted-foreground">Diajukan</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{statusCounts.submitted}</p>
          </div>
          <div className="rounded-xl border bg-background/80 p-3">
            <p className="text-xs text-muted-foreground">Diproses</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{statusCounts.in_review}</p>
          </div>
          <div className="rounded-xl border bg-background/80 p-3">
            <p className="text-xs text-muted-foreground">Perlu revisi</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{statusCounts.revision}</p>
          </div>
          <div className="rounded-xl border bg-background/80 p-3">
            <p className="text-xs text-muted-foreground">Selesai / ditolak</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{statusCounts.completed}</p>
          </div>
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-sm font-semibold text-foreground">
          Pilih layanan yang ingin diajukan
        </h3>
        <div className="grid grid-cols-2 gap-3">
          {(publicService ? [publicService] : serviceKeys)
            .filter(
              (key) => servicesReady && settings.find((item) => item.service === key)?.enabled,
            )
            .map((key) => {
              const Icon = serviceIcons[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => start(key)}
                  className="group flex items-start gap-2.5 rounded-2xl border bg-card p-3 text-left shadow-sm transition hover:border-primary/40 hover:shadow-md sm:gap-3 sm:p-4"
                >
                  <span className="portal-gradient flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-10">
                    <Icon className="size-4 text-campus-gold sm:size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground sm:text-base">
                      {serviceConfig[key].label}
                    </span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary">
                      <Plus className="size-3" /> Ajukan
                    </span>
                  </span>
                </button>
              );
            })}
          {!publicService &&
            customServices.map((service) => (
              <button
                key={service.id}
                type="button"
                onClick={() => setActiveCustomForm(service)}
                className="group flex items-start gap-2.5 rounded-2xl border bg-card p-3 text-left shadow-sm transition hover:border-primary/40 hover:shadow-md sm:gap-3 sm:p-4"
              >
                <span className="portal-gradient flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-10">
                  <FileText className="size-4 text-campus-gold sm:size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground sm:text-base">
                    {service.title}
                  </span>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    <Plus className="size-3" /> Ajukan
                  </span>
                </span>
              </button>
            ))}
        </div>
      </div>
      {message && (
        <p
          role="status"
          className="rounded-xl border border-emerald-600/20 bg-emerald-600/5 px-4 py-3 text-sm text-foreground"
        >
          {message}
        </p>
      )}
      {!publicService && <ServiceReportControls scope="mine" />}
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              pager.setPage(1);
            }}
            placeholder="Cari kode, judul, atau jenis layanan…"
            className="pl-9"
            aria-label="Cari pengajuan layanan"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as ServiceStatus | "all");
            pager.setPage(1);
          }}
          className="h-10 rounded-md border bg-background px-3 text-sm"
          aria-label="Filter status pengajuan"
        >
          <option value="all">Semua status ({statusCounts.all})</option>
          {(["submitted", "in_review", "revision", "approved", "rejected"] as ServiceStatus[]).map(
            (value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ),
          )}
        </select>
      </div>
      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader className="portal-gradient">
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-primary-foreground">Kode</TableHead>
              <TableHead className="text-primary-foreground">Layanan</TableHead>
              <TableHead className="text-primary-foreground">Judul</TableHead>
              <TableHead className="text-primary-foreground">Status</TableHead>
              <TableHead className="text-primary-foreground">Diajukan</TableHead>
              <TableHead className="text-primary-foreground">Hasil layanan</TableHead>
              <TableHead className="w-24 text-primary-foreground">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pager.pageItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                    <span className="flex size-11 items-center justify-center rounded-full bg-muted">
                      <FileText className="size-5 text-muted-foreground" />
                    </span>
                    <span className="font-semibold text-foreground">
                      {requests.length === 0
                        ? "Belum ada pengajuan layanan"
                        : "Pengajuan tidak ditemukan"}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {requests.length === 0
                        ? "Pilih salah satu layanan di atas untuk memulai pengajuan pertama Anda."
                        : "Ubah kata kunci atau filter status untuk melihat pengajuan lainnya."}
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              pager.pageItems.map((r) => (
                <TableRow key={r.id} className="odd:bg-background even:bg-muted/40">
                  <TableCell className="font-mono text-xs">{r.code}</TableCell>
                  <TableCell className="text-sm">{serviceConfig[r.service].label}</TableCell>
                  <TableCell className="max-w-xs text-sm font-medium">{r.title}</TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatWitaDateTime(r.created_at)}
                  </TableCell>
                  <TableCell>
                    {r.status === "approved" && r.result_file_path ? (
                      <ServiceResultDownload
                        id={r.id}
                        kind="builtin"
                        filePath={r.result_file_path}
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground">Belum tersedia</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ActionMenu
                      label={r.code}
                      items={[
                        { label: "Lihat detail", icon: History, onSelect: () => setDetail(r) },
                        {
                          label: "Perbaiki & kirim ulang",
                          icon: Pencil,
                          hidden: r.status !== "revision",
                          onSelect: () => start(r.service, r),
                        },
                        {
                          label: "Cetak bukti (PDF)",
                          icon: Download,
                          onSelect: () => {
                            void (async () => {
                              const activeLetterhead =
                                studentLetterhead ?? (await refreshStudentLetterhead());
                              const cfg = serviceConfig[r.service];
                              setReceiptPreview({
                                title: `Bukti ${r.code}`,
                                orientation: "portrait",
                                html: buildRequestReceiptHtml(
                                  r,
                                  kop,
                                  cfg,
                                  activeLetterhead,
                                  "portrait",
                                ),
                                render: (orient) =>
                                  buildRequestReceiptHtml(r, kop, cfg, activeLetterhead, orient),
                              });
                            })();
                          },
                        },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <PaginationBar {...pager} onPage={pager.setPage} label="pengajuan" />
      {!publicService && <CustomSubmissionHistory refreshToken={customHistoryVersion} />}

      {(() => {
        const fields = form && config && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="space-y-4"
          >
            {publicService ? (
              <div>
                <h3 className="text-lg font-bold">
                  {form.id ? "Perbaiki pengajuan" : config.label}
                </h3>
                <p className="text-sm text-muted-foreground">
                  Isi data dengan benar. Kolom bertanda * wajib diisi.
                </p>
              </div>
            ) : (
              <DialogHeader>
                <DialogTitle>{form.id ? "Perbaiki pengajuan" : config.label}</DialogTitle>
                <DialogDescription>
                  Isi data dengan benar. Kolom bertanda * wajib diisi.
                </DialogDescription>
              </DialogHeader>
            )}
            {!usesAutoTitle(form.service, config.fields) && (
              <div className="grid gap-1.5">
                <Label htmlFor="svc-title-input">{config.titleLabel} *</Label>
                <Textarea
                  id="svc-title-input"
                  required
                  maxLength={500}
                  rows={2}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
            )}
            {config.fields.map((f) => (
              <div key={f.key} className="grid gap-1.5">
                <Label htmlFor={`svc-${f.key}`}>
                  {f.label}
                  {f.required ? " *" : ""}
                </Label>
                {f.helpText && <p className="text-xs text-muted-foreground">{f.helpText}</p>}
                {f.type === "textarea" ? (
                  <Textarea
                    id={`svc-${f.key}`}
                    required={f.required}
                    maxLength={f.max}
                    rows={3}
                    value={form.details[f.key] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, details: { ...form.details, [f.key]: e.target.value } })
                    }
                  />
                ) : f.type === "select" ? (
                  <select
                    id={`svc-${f.key}`}
                    required={f.required}
                    value={form.details[f.key] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, details: { ...form.details, [f.key]: e.target.value } })
                    }
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                  >
                    <option value="">Pilih…</option>
                    {f.options?.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : f.type === "checkboxes" ? (
                  <div className="space-y-2 rounded-md border bg-background p-3">
                    {f.options?.map((option) => {
                      const selected = readChoices(form.details[f.key] ?? "");
                      return (
                        <label key={option} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={selected.includes(option)}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                details: {
                                  ...form.details,
                                  [f.key]: JSON.stringify(
                                    e.target.checked
                                      ? [...selected, option]
                                      : selected.filter((item) => item !== option),
                                  ),
                                },
                              })
                            }
                          />
                          {option}
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <Input
                    id={`svc-${f.key}`}
                    required={f.required}
                    type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                    min={f.type === "number" ? 1 : undefined}
                    max={f.type === "number" ? 999999999 : undefined}
                    step={f.type === "number" ? 1 : undefined}
                    readOnly={
                      ["cek_plagiasi", "judul_skripsi"].includes(form.service) &&
                      ((f.key === "nama_lengkap" && Boolean(profile?.display_name)) ||
                        (f.key === "nim" && Boolean(profile?.nim)))
                    }
                    maxLength={f.max}
                    value={form.details[f.key] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, details: { ...form.details, [f.key]: e.target.value } })
                    }
                  />
                )}
              </div>
            ))}
            <div className="grid gap-1.5">
              <Label htmlFor="svc-file">
                {config.fileLabel}
                {config.fileRequired ? " *" : ""}
              </Label>
              <Input
                id="svc-file"
                type="file"
                required={config.fileRequired && !form.file_path}
                accept=".pdf,.doc,.docx"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {form.file_path && !file && (
                <p className="text-xs text-muted-foreground">
                  Berkas sebelumnya tetap dipakai bila tidak memilih berkas baru.
                </p>
              )}
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setFile(null);
                  setError(null);
                  setForm(
                    publicService
                      ? {
                          service: publicService,
                          title: "",
                          details: identity(publicService),
                          file_path: null,
                        }
                      : null,
                  );
                }}
              >
                {publicService ? "Reset" : "Batal"}
              </Button>
              <Button type="submit" disabled={busy} className="portal-gradient">
                {busy ? <LoaderCircle className="animate-spin" /> : <Send />} Kirim
              </Button>
            </DialogFooter>
          </form>
        );
        return publicService ? (
          <div className="rounded-2xl border bg-card p-5">{fields}</div>
        ) : (
          <Dialog
            open={form !== null}
            onOpenChange={(o) => {
              if (!o && !busy) setForm(null);
            }}
          >
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
              {fields}
            </DialogContent>
          </Dialog>
        );
      })()}
      <DetailDialog row={detail} configMap={serviceConfig} onClose={() => setDetail(null)} />
      <Dialog
        open={activeCustomForm !== null}
        onOpenChange={(open) => {
          if (!open) setActiveCustomForm(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {activeCustomForm && (
            <>
              <DialogHeader>
                <DialogTitle>{activeCustomForm.title}</DialogTitle>
                <DialogDescription>
                  {activeCustomForm.description ||
                    "Isi formulir pengajuan layanan sesuai data yang diminta."}
                </DialogDescription>
              </DialogHeader>
              <CustomServiceForm
                key={activeCustomForm.id}
                service={activeCustomForm}
                embedded
                onSubmitted={() => setCustomHistoryVersion((v) => v + 1)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
      <ReceiptPreviewDialog preview={receiptPreview} onClose={() => setReceiptPreview(null)} />
    </section>
  );
}

function DetailDialog({
  row,
  configMap,
  onClose,
}: {
  row: ServiceRequestRow | null;
  configMap: Record<ServiceKey, (typeof serviceConfig)[ServiceKey]>;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={row !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {row && (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle>{row.title}</DialogTitle>
              <DialogDescription>
                {configMap[row.service].label} · {row.code}
              </DialogDescription>
            </DialogHeader>
            <StatusBadge status={row.status} />
            <Details row={row} configOverride={configMap[row.service]} />
            <div>
              <h3 className="mb-2 text-sm font-semibold">Riwayat</h3>
              <Timeline row={row} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Admin ---------------- */

export function AdminServices({
  initialRequests,
  selectedService,
}: {
  initialRequests: ServiceRequestRow[];
  selectedService: ServiceKey;
}) {
  const { config: serviceConfig } = useBuiltinServices();
  const [uploadTarget, setUploadTarget] = useState<ResultUploadTarget | null>(null);
  const [editing, setEditing] = useState<EditableSubmission | null>(null);
  const [editingService, setEditingService] = useState<ServiceKey>("judul_skripsi");
  const edit = useSavingServerFn(editServiceRequest);
  const [requests, setRequests] = useState(initialRequests);
  useEffect(() => {
    setRequests(initialRequests);
  }, [initialRequests]);
  const service = selectedService;
  const [status, setStatus] = useState<ServiceStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [review, setReview] = useState<{
    row: ServiceRequestRow;
    status: ServiceStatus;
    note: string;
    result: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const save = useSavingServerFn(reviewServiceRequest);
  const remove = useSavingServerFn(deleteServiceRequest);
  const setArchived = useSavingServerFn(setServiceRequestArchived);
  const [showArchived, setShowArchived] = useState(false);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreviewState | null>(null);
  const { kop, letterhead, refresh: refreshLetterhead } = useLetterheadState();
  const fetchPrintChrome = useServerFn(getServiceReportPrintChrome);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkPaperSize, setBulkPaperSize] = useState<PaperSize>("A4");
  const [bulkOrientation, setBulkOrientation] = useState<PageOrientation>("landscape");
  const effectiveBulkOrientation: PageOrientation =
    service === "judul_skripsi" ? "landscape" : bulkOrientation;
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkPrintPreview, setBulkPrintPreview] = useState<{ title: string; html: string } | null>(
    null,
  );
  useEffect(() => {
    setSelectedIds(new Set());
    if (service === "judul_skripsi") {
      setBulkOrientation("landscape");
    }
  }, [service, showArchived]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return requests.filter(
      (r) =>
        Boolean(r.archived_at) === showArchived &&
        r.service === service &&
        (status === "all" || r.status === status) &&
        (!q ||
          [r.code, r.title, r.student_name ?? "", r.student_nim ?? ""].some((v) =>
            v.toLowerCase().includes(q),
          )),
    );
  }, [requests, service, status, query, showArchived]);
  const selectedRows = useMemo(
    () => filtered.filter((r) => selectedIds.has(r.id)),
    [filtered, selectedIds],
  );
  const pager = usePagination(filtered, 10);
  const activeRequests = requests.filter((r) => r.service === service && !r.archived_at);
  const archivedRequests = requests.filter((r) => r.service === service && Boolean(r.archived_at));
  const visibleScopeRequests = showArchived ? archivedRequests : activeRequests;
  const counts = (s: ServiceStatus) => visibleScopeRequests.filter((r) => r.status === s).length;

  async function runBulkExport(format: "xlsx" | "pdf" | "print") {
    if (!selectedRows.length) return;
    setBulkBusy(true);
    setMessage(null);
    try {
      const groups = groupReport(toReportRows(selectedRows), "", {
        [service]: serviceConfig[service].fields,
      });
      if (!groups.length) return;
      const now = new Date().toISOString();
      const baseName = `rekap-terpilih-${service.replaceAll("_", "-")}-${toWitaInputValue(now).slice(0, 10)}`;
      const caption = `${selectedRows.length} pengajuan terpilih · Dicetak ${formatWitaDateTime(now)}`;

      if (format === "xlsx") {
        downloadReportBlob(
          new Blob([workbook(groups)], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
          `${baseName}.xlsx`,
        );
        setMessage(`${selectedRows.length} pengajuan terpilih berhasil diekspor ke Excel.`);
      } else {
        const freshLetterhead = (await refreshLetterhead()) ?? letterhead;
        if (format === "pdf") {
          const pdfBytes = await buildServiceReportPdf({
            groups,
            caption,
            letterhead: freshLetterhead,
            origin: window.location.origin,
            paperSize: bulkPaperSize,
            orientation: effectiveBulkOrientation,
          });
          const pdfBuffer = new ArrayBuffer(pdfBytes.byteLength);
          new Uint8Array(pdfBuffer).set(pdfBytes);
          const orientLabel = effectiveBulkOrientation === "landscape" ? "Landscape" : "Portrait";
          downloadReportBlob(
            new Blob([pdfBuffer], { type: "application/pdf" }),
            `${baseName}-${bulkPaperSize.toLowerCase()}-${effectiveBulkOrientation}.pdf`,
          );
          setMessage(
            `${selectedRows.length} pengajuan terpilih berhasil diekspor ke PDF (${bulkPaperSize} ${orientLabel}).`,
          );
        } else {
          const orientLabel = effectiveBulkOrientation === "landscape" ? "Landscape" : "Portrait";
          const serverChrome = await fetchPrintChrome({
            data: { orientation: effectiveBulkOrientation },
          }).catch(() => null);
          setBulkPrintPreview({
            title: `Rekap Terpilih ${serviceConfig[service].label} (${bulkPaperSize} ${orientLabel})`,
            html: printHtml(groups, caption, "", {
              paperSize: bulkPaperSize,
              orientation: effectiveBulkOrientation,
              letterhead: freshLetterhead,
              origin: window.location.origin,
              ...(serverChrome?.headHtml ? { customHeadHtml: serverChrome.headHtml } : {}),
              ...(serverChrome?.footerHtml ? { customFooterHtml: serverChrome.footerHtml } : {}),
            }),
          });
        }
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Ekspor data terpilih belum dapat dibuat.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function submitReview() {
    if (!review) return;
    setBusy(true);
    setError(null);
    try {
      await save({
        data: {
          id: review.row.id,
          status: review.status,
          note: review.note,
          result_value: review.result,
        },
      });
      const now = new Date().toISOString();
      setRequests((c) =>
        c.map((r) =>
          r.id === review.row.id
            ? {
                ...r,
                status: review.status,
                admin_note: review.note,
                result_value: review.result,
                reviewed_at: now,
                updated_at: now,
                events: [
                  ...r.events,
                  { id: now, status: review.status, note: review.note, created_at: now },
                ],
              }
            : r,
        ),
      );
      setMessage(`Status ${review.row.code} menjadi ${statusLabels[review.status]}.`);
      setReview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      const result = await edit({ data: editing });
      setRequests((current) =>
        current.map((row) =>
          row.id === editing.id ? { ...row, title: result.title, details: result.details } : row,
        ),
      );
      setEditing(null);
      setMessage("Pengajuan berhasil disimpan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pengajuan gagal disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function removeRow(row: ServiceRequestRow) {
    if (
      !(await confirmAction(`Hapus pengajuan ${row.code}?`, {
        description: "Pengajuan, riwayat, dan berkasnya akan dihapus permanen.",
      }))
    )
      return;
    try {
      await remove({ data: { id: row.id } });
      setRequests((c) => c.filter((r) => r.id !== row.id));
      setMessage("Pengajuan dihapus.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Pengajuan belum dapat dihapus.");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex gap-2 rounded-xl border bg-muted/50 p-1.5">
        <button
          type="button"
          onClick={() => {
            setShowArchived(false);
            pager.setPage(1);
          }}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${!showArchived ? "portal-gradient text-primary-foreground" : "text-muted-foreground"}`}
        >
          Aktif
        </button>
        <button
          type="button"
          onClick={() => {
            setShowArchived(true);
            pager.setPage(1);
          }}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${showArchived ? "portal-gradient text-primary-foreground" : "text-muted-foreground"}`}
        >
          Arsip ({archivedRequests.length})
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(["submitted", "in_review", "revision", "approved", "rejected"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setStatus(status === s ? "all" : s);
              pager.setPage(1);
            }}
            className={`rounded-xl border p-3 text-left transition ${status === s ? "border-primary bg-primary/5" : "bg-card hover:border-primary/30"}`}
          >
            <span className="block text-2xl font-bold text-foreground">{counts(s)}</span>
            <span className="text-xs text-muted-foreground">{statusLabels[s]}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              pager.setPage(1);
            }}
            placeholder="Cari kode, judul, nama, NIM"
            aria-label="Cari pengajuan"
            className="rounded-full pl-9"
          />
        </div>
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
      </div>
      <ServiceReportControls scope="admin" service={service} status={status} query={query} />
      {[service].map((tableService) => {
        const supportsBulk = tableService === "judul_skripsi";
        const columns = resolveBuiltinTableColumns(
          tableService,
          serviceConfig[tableService].fields,
        );
        const rows = pager.pageItems.filter((r) => r.service === tableService);
        const allPageSelected =
          supportsBulk && rows.length > 0 && rows.every((r) => selectedIds.has(r.id));
        const togglePageRows = (checked: boolean) => {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const row of rows) {
              if (checked) next.add(row.id);
              else next.delete(row.id);
            }
            return next;
          });
        };
        const toggleSingleRow = (id: string, checked: boolean) => {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (checked) next.add(id);
            else next.delete(id);
            return next;
          });
        };
        return (
          <section key={tableService} className="space-y-3">
            {supportsBulk && selectedRows.length > 0 && (
              <div
                aria-label="Aksi ekspor massal pengajuan terpilih"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-foreground">
                    {selectedRows.length} pengajuan dipilih
                  </span>
                  {filtered.length > selectedRows.length && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedIds(new Set(filtered.map((r) => r.id)))}
                    >
                      Pilih semua ({filtered.length})
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedIds(new Set())}
                  >
                    Batal pilih
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Ukuran kertas ekspor terpilih"
                    className="rounded-md border bg-background px-3 py-1.5 text-sm"
                    value={bulkPaperSize}
                    onChange={(e) => setBulkPaperSize(e.target.value as PaperSize)}
                  >
                    <option value="A4">Kertas A4</option>
                    <option value="F4">Kertas F4</option>
                  </select>
                  <select
                    aria-label="Orientasi ekspor terpilih"
                    className="rounded-md border bg-background px-3 py-1.5 text-sm"
                    value={effectiveBulkOrientation}
                    disabled={service === "judul_skripsi"}
                    title={
                      service === "judul_skripsi"
                        ? "Pendaftaran Judul Tugas Akhir otomatis menggunakan mode Landscape"
                        : undefined
                    }
                    onChange={(e) => setBulkOrientation(e.target.value as PageOrientation)}
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={bulkBusy}
                    onClick={() => void runBulkExport("xlsx")}
                  >
                    <Download aria-hidden="true" />
                    Ekspor Excel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={bulkBusy}
                    onClick={() => void runBulkExport("pdf")}
                  >
                    <FileText aria-hidden="true" />
                    Ekspor PDF
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={bulkBusy}
                    onClick={() => void runBulkExport("print")}
                  >
                    <Printer aria-hidden="true" />
                    Cetak
                  </Button>
                </div>
              </div>
            )}
            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table aria-label={serviceConfig[tableService].label}>
                <TableHeader className="portal-gradient">
                  <TableRow className="hover:bg-transparent">
                    {supportsBulk && (
                      <TableHead className="w-10 text-primary-foreground">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua pengajuan di halaman ini"
                          checked={allPageSelected}
                          disabled={!rows.length}
                          onChange={(e) => togglePageRows(e.target.checked)}
                          className="size-4 cursor-pointer rounded border-white/70 accent-white"
                        />
                      </TableHead>
                    )}
                    {columns.map((column) => (
                      <TableHead
                        key={column.key}
                        className="whitespace-nowrap text-primary-foreground"
                      >
                        {column.label}
                      </TableHead>
                    ))}
                    <TableHead className="w-16 text-primary-foreground">
                      <span className="sr-only">Aksi</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!rows.length ? (
                    <TableRow>
                      <TableCell
                        colSpan={columns.length + (supportsBulk ? 2 : 1)}
                        className="py-10 text-center text-sm text-muted-foreground"
                      >
                        Belum ada pengajuan yang sesuai.
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((r) => (
                      <TableRow key={r.id} className="odd:bg-background even:bg-muted/40">
                        {supportsBulk && (
                          <TableCell className="w-10 align-top">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${r.code}`}
                              checked={selectedIds.has(r.id)}
                              onChange={(e) => toggleSingleRow(r.id, e.target.checked)}
                              className="mt-0.5 size-4 cursor-pointer rounded accent-primary"
                            />
                          </TableCell>
                        )}
                        {columns.map((column) => (
                          <TableCell
                            key={column.key}
                            className="min-w-36 max-w-xs whitespace-pre-wrap break-words align-top text-sm"
                          >
                            {column.key === "identity" ? (
                              <>
                                <p className="font-semibold">
                                  {r.student_name || r.details["nama_lengkap"] || "—"}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {r.student_nim || r.details["nim"] || "—"}
                                </p>
                              </>
                            ) : column.key === "attachment" ? (
                              r.file_path ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    if (r.file_path) void openFile(r.file_path);
                                  }}
                                >
                                  <Download className="size-4" />
                                  Unduh dokumen
                                </Button>
                              ) : (
                                "—"
                              )
                            ) : column.key === "url_artikel" &&
                              /^https:\/\//i.test(serviceTableValue(column.key, r)) ? (
                              <a
                                href={serviceTableValue(column.key, r)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary underline"
                              >
                                {serviceTableValue(column.key, r)}
                              </a>
                            ) : (
                              serviceTableValue(column.key, r) || "—"
                            )}
                          </TableCell>
                        ))}
                        <TableCell>
                          <ActionMenu
                            label={r.code}
                            items={[
                              {
                                label: "Unggah hasil layanan",
                                icon: FileUp,
                                hidden: !canUploadServiceResult(
                                  r.status,
                                  r.result_file_path ?? null,
                                ),
                                onSelect: () =>
                                  setUploadTarget({ id: r.id, kind: "builtin", label: r.title }),
                              },
                              {
                                label: "Lihat detail / hasil",
                                icon: History,
                                onSelect: () => {
                                  setError(null);
                                  setReview({
                                    row: r,
                                    status: reviewTransitions[r.status][0] ?? r.status,
                                    note: r.admin_note,
                                    result: r.result_value,
                                  });
                                },
                              },
                              {
                                label: "Edit",
                                icon: Pencil,
                                onSelect: () => {
                                  setError(null);
                                  setEditingService(r.service);
                                  setEditing({
                                    id: r.id,
                                    code: r.code,
                                    title: r.title,
                                    details: { ...r.details },
                                  });
                                },
                              },
                              {
                                label: "Tinjau",
                                icon: History,
                                hidden: showArchived,
                                onSelect: () => {
                                  setError(null);
                                  setReview({
                                    row: r,
                                    status: reviewTransitions[r.status][0] ?? r.status,
                                    note: r.admin_note,
                                    result: r.result_value,
                                  });
                                },
                              },
                              {
                                label: "Cetak bukti (PDF)",
                                icon: Download,
                                onSelect: () => {
                                  void (async () => {
                                    const activeLetterhead =
                                      letterhead ?? (await refreshLetterhead());
                                    const cfg = serviceConfig[r.service];
                                    setReceiptPreview({
                                      title: `Bukti ${r.code}`,
                                      orientation: "portrait",
                                      html: buildRequestReceiptHtml(
                                        r,
                                        kop,
                                        cfg,
                                        activeLetterhead,
                                        "portrait",
                                      ),
                                      render: (orient) =>
                                        buildRequestReceiptHtml(
                                          r,
                                          kop,
                                          cfg,
                                          activeLetterhead,
                                          orient,
                                        ),
                                    });
                                  })();
                                },
                              },
                              {
                                label: showArchived ? "Pulihkan" : "Arsipkan",
                                icon: showArchived ? ArchiveRestore : Archive,
                                onSelect: () =>
                                  void (async () => {
                                    try {
                                      await setArchived({
                                        data: { id: r.id, archived: !showArchived },
                                      });
                                      setRequests((c) =>
                                        c.map((x) =>
                                          x.id === r.id
                                            ? {
                                                ...x,
                                                archived_at: showArchived
                                                  ? null
                                                  : new Date().toISOString(),
                                                archived_by: null,
                                              }
                                            : x,
                                        ),
                                      );
                                      setMessage(
                                        showArchived
                                          ? "Pengajuan dipulihkan."
                                          : "Pengajuan diarsipkan.",
                                      );
                                    } catch (e) {
                                      setMessage(
                                        e instanceof Error
                                          ? e.message
                                          : "Status arsip gagal diubah.",
                                      );
                                    }
                                  })(),
                              },
                              {
                                label: "Hapus permanen",
                                icon: Trash2,
                                destructive: true,
                                onSelect: () => void removeRow(r),
                              },
                            ]}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        );
      })}
      <PaginationBar {...pager} onPage={pager.setPage} label="pengajuan" />

      <ServiceResultUploadDialog
        target={uploadTarget}
        onClose={() => setUploadTarget(null)}
        onSaved={(resultPath) => {
          const uploadedId = uploadTarget?.id;
          const now = new Date().toISOString();
          if (uploadedId) {
            setRequests((current) =>
              current.map((row) =>
                row.id === uploadedId
                  ? {
                      ...row,
                      status: "approved",
                      result_file_path: resultPath ?? "uploaded.pdf",
                      admin_note: "Hasil layanan diunggah oleh petugas.",
                      reviewed_at: now,
                      updated_at: now,
                      events: [
                        ...row.events,
                        {
                          id: now,
                          status: "approved",
                          note: "Hasil layanan diunggah oleh petugas.",
                          created_at: now,
                        },
                      ],
                    }
                  : row,
              ),
            );
          }
          setMessage("Hasil layanan sudah tersedia bagi mahasiswa.");
        }}
      />
      <SubmissionEditDialog
        value={editing}
        fields={serviceConfig[editingService].fields}
        {...(!usesAutoTitle(editingService, serviceConfig[editingService].fields)
          ? { titleLabel: serviceConfig[editingService].titleLabel }
          : {})}
        onChange={setEditing}
        onSave={() => void saveEdit()}
        busy={busy}
        error={error ?? ""}
      />
      <Dialog
        open={review !== null}
        onOpenChange={(o) => {
          if (!o && !busy) setReview(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {review && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitReview();
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>{review.row.title}</DialogTitle>
                <DialogDescription>
                  {serviceConfig[review.row.service].label} · {review.row.code} ·{" "}
                  {review.row.student_name}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-4">
                  <StatusBadge status={review.row.status} />
                  <Details row={review.row} configOverride={serviceConfig[review.row.service]} />
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Riwayat</h3>
                  <Timeline row={review.row} />
                </div>
              </div>
              {reviewTransitions[review.row.status].length === 0 ? (
                <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
                  Pengajuan ini sudah final.
                </p>
              ) : (
                <div className="grid gap-3 border-t pt-4">
                  <div className="grid gap-1.5">
                    <Label htmlFor="rv-status">Ubah status</Label>
                    <select
                      id="rv-status"
                      value={review.status}
                      onChange={(e) =>
                        setReview({ ...review, status: e.target.value as ServiceStatus })
                      }
                      className="h-9 rounded-md border bg-background px-2 text-sm"
                    >
                      {reviewTransitions[review.row.status].map((s) => (
                        <option key={s} value={s}>
                          {statusLabels[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="rv-result">
                      {serviceConfig[review.row.service].resultLabel}
                    </Label>
                    <Input
                      id="rv-result"
                      maxLength={300}
                      value={review.result}
                      onChange={(e) => setReview({ ...review, result: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="rv-note">
                      Catatan untuk mahasiswa
                      {review.status === "revision" || review.status === "rejected" ? " *" : ""}
                    </Label>
                    <Textarea
                      id="rv-note"
                      rows={3}
                      maxLength={3000}
                      value={review.note}
                      onChange={(e) => setReview({ ...review, note: e.target.value })}
                    />
                  </div>
                </div>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setReview(null)}
                >
                  Tutup
                </Button>
                {reviewTransitions[review.row.status].length > 0 && (
                  <Button type="submit" disabled={busy} className="portal-gradient">
                    {busy && <LoaderCircle className="animate-spin" />} Simpan status
                  </Button>
                )}
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ReceiptPreviewDialog preview={receiptPreview} onClose={() => setReceiptPreview(null)} />
      <Dialog
        open={bulkPrintPreview !== null}
        onOpenChange={(open) => {
          if (!open) setBulkPrintPreview(null);
        }}
      >
        <DialogContent className="portal-dialog max-w-4xl">
          {bulkPrintPreview && (
            <>
              <DialogHeader>
                <DialogTitle>Pratinjau Cetak — {bulkPrintPreview.title}</DialogTitle>
                <DialogDescription>
                  Periksa tata letak kop, tabel, dan footer sebelum mencetak.
                </DialogDescription>
              </DialogHeader>
              <iframe
                title={`Pratinjau ${bulkPrintPreview.title}`}
                srcDoc={bulkPrintPreview.html}
                sandbox="allow-same-origin"
                className="h-[60vh] w-full rounded-xl border bg-white"
              />
              <DialogFooter className="flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setBulkPrintPreview(null)}>
                  Tutup
                </Button>
                <Button
                  type="button"
                  onClick={() => void printStudentLetterPdf(bulkPrintPreview.html)}
                >
                  <Printer className="size-4" />
                  Cetak
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
