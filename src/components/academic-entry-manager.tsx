import { downloadPrivateFile } from "@/lib/private-files.functions";
import { payloadBlob } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import type { getLecturerWorkspace, ScholarSyncInfo } from "@/lib/lecturer.functions";
import {
  deleteAcademicEntry,
  importAcademicEntries,
  reviewAcademicEntry,
  saveAcademicEntry,
  syncGoogleScholar,
} from "@/lib/lecturer.functions";
import { formatWitaDateTime } from "@/lib/portal-dates";
import {
  entryDetails,
  getLecturerCategory,
  lecturerCategories,
  reviewStatusLabels,
  type LecturerCategory,
  type ReviewStatus,
} from "@/lib/lecturer";
import {
  buildAcademicTemplateCsv,
  buildAcademicTemplateXlsx,
  getAcademicTemplateHeaders,
  MAX_IMPORT_ROWS,
  parseAcademicImportFile,
  type ParsedSheet,
} from "@/lib/lecturer-import";
import { ActionMenu } from "@/components/action-menu";
import { PaginationBar, usePagination } from "@/components/paged-list";

type Workspace = Awaited<ReturnType<typeof getLecturerWorkspace>>;
type Profile = Workspace["profiles"][number];
type Entry = Workspace["entries"][number];
type EntryDraft = {
  id?: string;
  category: LecturerCategory;
  title: string;
  year: string;
  details: Record<string, string>;
  public_url: string;
  evidence_path: string | null;
};

function blankEntry(category: LecturerCategory): EntryDraft {
  return { category, title: "", year: "", details: {}, public_url: "", evidence_path: null };
}

function toDraft(entry: Entry): EntryDraft {
  return {
    id: entry.id,
    category: entry.category as LecturerCategory,
    title: entry.title,
    year: entry.year?.toString() ?? "",
    details: entryDetails(entry.details),
    public_url: entry.public_url ?? "",
    evidence_path: entry.evidence_path,
  };
}

function statusLabel(status: string) {
  return reviewStatusLabels[status as ReviewStatus] ?? status;
}

function safeFileName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(-120);
}

export function AcademicEntryManager({
  profile,
  entries,
  reviewer,
  currentUserId,
  scholarSync = null,
  onEntriesChange,
  onScholarSynced,
}: {
  profile: Profile;
  entries: Entry[];
  reviewer: boolean;
  currentUserId: string;
  scholarSync?: ScholarSyncInfo | null;
  onEntriesChange: (entries: Entry[]) => void;
  onScholarSynced?: (result: { googleScholarUrl: string; syncInfo: ScholarSyncInfo }) => void;
}) {
  const [category, setCategory] = useState<LecturerCategory>("research");
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importSheets, setImportSheets] = useState<ParsedSheet[]>([]);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [scholarUrlInput, setScholarUrlInput] = useState("");
  const [savedScholarUrl, setSavedScholarUrl] = useState(profile.google_scholar_url ?? "");
  const [localScholarSync, setLocalScholarSync] = useState<ScholarSyncInfo | null>(
    scholarSync ?? null,
  );
  const [syncingScholar, setSyncingScholar] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);
  const getFile = useServerFn(downloadPrivateFile);
  const save = useSavingServerFn(saveAcademicEntry);
  const importBatch = useSavingServerFn(importAcademicEntries);
  const syncScholar = useSavingServerFn(syncGoogleScholar);
  const review = useSavingServerFn(reviewAcademicEntry);
  const remove = useSavingServerFn(deleteAcademicEntry);
  const definition = getLecturerCategory(category);
  const visibleEntries = entries.filter((entry) => entry.category === category);
  const entryPager = usePagination(visibleEntries, 8);
  const templateHeaders = getAcademicTemplateHeaders(category);
  const activeSheet =
    importSheets.find((sheet) => sheet.name === selectedSheet) ?? importSheets[0] ?? null;
  const parsedRows = activeSheet?.rows ?? [];
  const validImportRows = parsedRows.filter((row) => row.errors.length === 0);
  const invalidImportRows = parsedRows.filter((row) => row.errors.length > 0);
  const tooManyRows = validImportRows.length > MAX_IMPORT_ROWS;

  function resetImportState() {
    setImportFileName(null);
    setImportSheets([]);
    setSelectedSheet("");
    setImportError(null);
    if (importFileRef.current) importFileRef.current.value = "";
  }

  useEffect(() => {
    resetImportState();
  }, [profile.id, category]);

  useEffect(() => {
    setSavedScholarUrl(profile.google_scholar_url ?? "");
    setScholarUrlInput("");
  }, [profile.id, profile.google_scholar_url]);

  useEffect(() => {
    setLocalScholarSync(scholarSync ?? null);
  }, [profile.id, scholarSync]);

  async function handleSyncScholar() {
    const trimmedSaved = savedScholarUrl.trim();
    const trimmedInput = scholarUrlInput.trim();
    if (!trimmedSaved && !trimmedInput) {
      setMessage("Masukkan URL profil Google Scholar terlebih dahulu.");
      return;
    }
    setSyncingScholar(true);
    setMessage(null);
    try {
      const result = await syncScholar({
        data: {
          lecturer_id: profile.id,
          ...(!trimmedSaved ? { google_scholar_url: trimmedInput } : {}),
        },
      });
      const updatedMap = new Map(result.updated.map((item) => [item.id, item]));
      const updatedExisting = entries.map((entry) => updatedMap.get(entry.id) ?? entry);
      onEntriesChange([...result.inserted, ...updatedExisting]);
      setSavedScholarUrl(result.google_scholar_url);
      setScholarUrlInput("");
      setLocalScholarSync(result.syncInfo);
      onScholarSynced?.({
        googleScholarUrl: result.google_scholar_url,
        syncInfo: result.syncInfo,
      });
      setMessage("Data Google Scholar berhasil diperbarui.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Data Google Scholar belum dapat diperbarui.",
      );
    } finally {
      setSyncingScholar(false);
    }
  }

  async function handleDownloadTemplate(format: "xlsx" | "csv") {
    const slug = safeFileName(definition.label.toLowerCase()).replace(/^-+|-+$/g, "");
    if (format === "xlsx") {
      const bytes = buildAcademicTemplateXlsx(category);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      await deliverFile(
        new Blob([copy], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `template-${slug}.xlsx`,
      );
      return;
    }
    const csv = buildAcademicTemplateCsv(category);
    await deliverFile(new Blob([csv], { type: "text/csv;charset=utf-8" }), `template-${slug}.csv`);
  }

  async function handleImportFileChange(selectedFile: File | null) {
    if (!selectedFile) {
      resetImportState();
      return;
    }
    setImportError(null);
    setMessage(null);
    try {
      const parsed = await parseAcademicImportFile(selectedFile, category);
      setImportFileName(selectedFile.name);
      setImportSheets(parsed.sheets);
      setSelectedSheet(parsed.selectedSheet);
      const sheet =
        parsed.sheets.find((item) => item.name === parsed.selectedSheet) ?? parsed.sheets[0];
      if (!sheet || sheet.rows.length === 0) {
        setImportError(
          `Berkas tidak berisi baris data untuk tab ${definition.label}. Pastikan baris pertama berisi nama kolom.`,
        );
      }
    } catch (error) {
      resetImportState();
      setImportError(
        error instanceof Error ? error.message : "Berkas Excel/CSV belum dapat dibaca.",
      );
    }
  }

  async function submitImport(action: "draft" | "publish") {
    if (validImportRows.length === 0 || tooManyRows) return;
    setImporting(true);
    setImportError(null);
    setMessage(null);
    try {
      const result = await importBatch({
        data: {
          lecturer_id: profile.id,
          category,
          action,
          entries: validImportRows.map((row) => ({
            title: row.title,
            year: row.year,
            details: row.details,
            public_url: row.public_url,
          })),
        },
      });
      onEntriesChange([...result.inserted, ...entries]);
      resetImportState();
      setImportOpen(false);
      setMessage(
        action === "publish"
          ? `Berhasil mengimpor dan menerbitkan ${result.count} entri ke tab ${definition.label}.`
          : `Berhasil mengimpor ${result.count} entri sebagai draf ke tab ${definition.label}.`,
      );
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Impor data akademik belum dapat disimpan.",
      );
    } finally {
      setImporting(false);
    }
  }

  function editEntry(entry: Entry) {
    setDraft(toDraft(entry));
    setFile(null);
    setMessage(null);
  }

  async function openEvidence(path: string) {
    try {
      const data = await getFile({ data: { bucket: "lecturer-evidence", path } });
      await deliverFile(payloadBlob(data), data.filename);
    } catch {
      setMessage("Berkas bukti tidak tersedia atau akses ditolak.");
    }
  }

  async function submit(action: "draft" | "publish") {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    let uploadedPath: string | null = null;
    try {
      if (file) {
        if (file.size > 10 * 1024 * 1024) throw new Error("Ukuran bukti maksimal 10 MB.");
        if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type))
          throw new Error("Bukti harus berupa PDF, JPG, PNG, atau WebP.");
        uploadedPath = `${currentUserId}/${crypto.randomUUID()}/${safeFileName(file.name)}`;
        const upload = await supabase.storage.from("lecturer-evidence").upload(uploadedPath, file);
        if (upload.error) throw new Error("Berkas bukti belum dapat diunggah.");
      }
      const previousPath = draft.evidence_path;
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          lecturer_id: profile.id,
          category: draft.category,
          title: draft.title,
          year: draft.year ? Number(draft.year) : null,
          details: draft.details,
          public_url: draft.public_url || null,
          evidence_path: uploadedPath ?? previousPath,
          action,
        },
      });
      if (previousPath && uploadedPath && previousPath !== uploadedPath)
        await supabase.storage.from("lecturer-evidence").remove([previousPath]);
      onEntriesChange([saved, ...entries.filter((entry) => entry.id !== saved.id)]);
      setDraft(toDraft(saved));
      setFile(null);
      setMessage(
        action === "publish"
          ? "Entri akademik berhasil disimpan dan langsung diterbitkan ke profil publik."
          : "Draf entri tersimpan.",
      );
    } catch (error) {
      if (uploadedPath) await supabase.storage.from("lecturer-evidence").remove([uploadedPath]);
      setMessage(error instanceof Error ? error.message : "Entri akademik belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function submitReview(entry: Entry, action: "publish" | "revise") {
    setSaving(true);
    setMessage(null);
    try {
      const note = reviewNotes[entry.id] ?? entry.review_note;
      const saved = await review({ data: { id: entry.id, action, note } });
      onEntriesChange(entries.map((item) => (item.id === saved.id ? saved : item)));
      setReviewNotes((current) => ({ ...current, [entry.id]: saved.review_note }));
      setMessage(
        action === "publish" ? "Entri akademik diterbitkan." : "Catatan revisi dikirim ke dosen.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Peninjauan belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(entry: Entry) {
    if (!(await confirmAction(`Hapus entri ${entry.title}?`))) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: entry.id } });
      if (entry.evidence_path)
        await supabase.storage.from("lecturer-evidence").remove([entry.evidence_path]);
      onEntriesChange(entries.filter((item) => item.id !== entry.id));
      if (draft?.id === entry.id) setDraft(null);
      setMessage("Entri akademik dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Entri akademik belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-10 border-t pt-8" aria-labelledby="academic-entries-title">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="academic-entries-title" className="text-lg font-semibold">
            Delapan tab akademik
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {reviewer
              ? `Mengelola entri milik ${profile.full_name}.`
              : "Kelola entri akademik Anda. Perubahan yang disimpan langsung diterbitkan tanpa persetujuan admin."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={importOpen ? "secondary" : "outline"}
            onClick={() => {
              setImportOpen((open) => !open);
              setDraft(null);
              setMessage(null);
            }}
          >
            <FileSpreadsheet aria-hidden="true" /> Impor Excel / CSV
          </Button>
          {!reviewer && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setImportOpen(false);
                setDraft(blankEntry(category));
                setFile(null);
                setMessage(null);
              }}
            >
              <Plus aria-hidden="true" /> Tambah entri
            </Button>
          )}
        </div>
      </div>
      <div
        className="flex gap-1 overflow-x-auto border-b pb-px"
        role="tablist"
        aria-label="Kategori akademik"
      >
        {lecturerCategories.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={category === item.key}
            onClick={() => {
              setCategory(item.key);
              setDraft(null);
              setMessage(null);
              resetImportState();
            }}
            className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${category === item.key ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {message && (
        <p
          role="status"
          className="mt-4 border-l-2 border-primary/30 bg-muted/50 px-4 py-3 text-sm text-muted-foreground"
        >
          {message}
        </p>
      )}
      {importOpen && (
        <div className="mt-5 rounded-xl border bg-muted/20 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="font-semibold text-foreground">
                Impor Excel / CSV — Tab {definition.label}
              </h4>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Unggah berkas <span className="font-medium">.xlsx</span> atau{" "}
                <span className="font-medium">.csv</span> sesuai kolom tab{" "}
                <span className="font-medium">{definition.label}</span>
                {reviewer ? ` untuk ${profile.full_name}` : ""}. Maksimal {MAX_IMPORT_ROWS} baris
                per impor.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setImportOpen(false);
                resetImportState();
              }}
            >
              Tutup
            </Button>
          </div>
          <div className="mt-3 rounded-lg border bg-background/80 p-3">
            <p className="text-xs font-medium text-foreground">
              Kolom yang dikenali untuk tab {definition.label}:
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {templateHeaders.map((header, index) => (
                <span key={header}>
                  {index > 0 ? " · " : ""}
                  <span className={index === 0 ? "font-semibold text-foreground" : ""}>
                    {header}
                    {index === 0 ? " (Wajib)" : ""}
                  </span>
                </span>
              ))}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleDownloadTemplate("xlsx")}
              >
                <Download aria-hidden="true" className="size-3.5" /> Unduh Template Excel (.xlsx)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleDownloadTemplate("csv")}
              >
                <Download aria-hidden="true" className="size-3.5" /> Unduh Template CSV (.csv)
              </Button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor={`academic-import-file-${category}`}>
                Pilih berkas Excel (.xlsx) atau CSV (.csv)
              </Label>
              <Input
                ref={importFileRef}
                id={`academic-import-file-${category}`}
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={importing}
                onChange={(event) => void handleImportFileChange(event.target.files?.[0] ?? null)}
              />
            </div>
            {importSheets.length > 1 && (
              <div className="grid gap-1.5">
                <Label htmlFor="academic-import-sheet">Lembar kerja (Sheet)</Label>
                <select
                  id="academic-import-sheet"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={selectedSheet}
                  onChange={(event) => setSelectedSheet(event.target.value)}
                >
                  {importSheets.map((sheet) => (
                    <option key={sheet.name} value={sheet.name}>
                      {sheet.name} ({sheet.rows.length} baris)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {importError && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{importError}</span>
            </p>
          )}
          {importFileName && parsedRows.length > 0 && (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="font-medium text-foreground">
                  Pratinjau <span className="text-primary">{importFileName}</span>:{" "}
                  <span className="text-foreground">{validImportRows.length} baris valid</span>
                  {invalidImportRows.length > 0 && (
                    <span className="text-destructive">
                      {" "}
                      · {invalidImportRows.length} baris bermasalah (dilewati)
                    </span>
                  )}
                </p>
                {tooManyRows && (
                  <p className="text-destructive">
                    Maksimal {MAX_IMPORT_ROWS} baris valid dalam sekali impor.
                  </p>
                )}
              </div>
              <div className="max-h-64 overflow-auto rounded-lg border bg-background">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 border-b bg-muted/70 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Baris</th>
                      <th className="px-3 py-2 font-medium">{definition.titleLabel}</th>
                      <th className="px-3 py-2 font-medium">Tahun</th>
                      <th className="px-3 py-2 font-medium">Rincian</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsedRows.slice(0, 25).map((row) => {
                      const hasError = row.errors.length > 0;
                      const detailSummary = definition.fields
                        .map((field) =>
                          row.details[field.key] ? `${field.label}: ${row.details[field.key]}` : "",
                        )
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <tr
                          key={row.rowNumber}
                          className={hasError ? "bg-destructive/5" : "hover:bg-muted/30"}
                        >
                          <td className="px-3 py-2 align-top text-muted-foreground">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2 align-top font-medium text-foreground">
                            {row.title || <span className="italic text-muted-foreground">—</span>}
                          </td>
                          <td className="px-3 py-2 align-top text-muted-foreground">
                            {row.year ?? "—"}
                          </td>
                          <td className="px-3 py-2 align-top text-muted-foreground">
                            {detailSummary || "—"}
                          </td>
                          <td className="px-3 py-2 align-top">
                            {hasError ? (
                              <span className="text-destructive">{row.errors.join(" ")}</span>
                            ) : (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                Siap impor
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {parsedRows.length > 25 && (
                  <p className="border-t bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    Menampilkan 25 dari {parsedRows.length} baris.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={importing || validImportRows.length === 0 || tooManyRows}
                  onClick={() => void submitImport("publish")}
                >
                  {importing ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Upload aria-hidden="true" />
                  )}{" "}
                  Impor &amp; Terbitkan ({validImportRows.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={importing || validImportRows.length === 0 || tooManyRows}
                  onClick={() => void submitImport("draft")}
                >
                  <Check aria-hidden="true" /> Impor sebagai Draf ({validImportRows.length})
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      <div
        className={`mt-6 grid gap-8 ${draft ? "2xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]" : ""}`}
      >
        <div>
          {category === "journals" && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div className="flex flex-wrap items-center gap-2">
                {!savedScholarUrl.trim() && (
                  <Input
                    type="url"
                    aria-label="URL Google Scholar"
                    placeholder="Tempel URL Google Scholar (sekali saja)"
                    value={scholarUrlInput}
                    disabled={syncingScholar}
                    onChange={(event) => setScholarUrlInput(event.target.value)}
                    className="h-8 w-64 text-xs sm:w-72"
                  />
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={syncingScholar}
                  onClick={() => void handleSyncScholar()}
                >
                  {syncingScholar ? (
                    <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw aria-hidden="true" className="size-3.5" />
                  )}
                  Sinkronkan Data Terbaru
                </Button>
              </div>
              {(localScholarSync?.last_synced_at ||
                localScholarSync?.citations !== null ||
                localScholarSync?.h_index !== null ||
                localScholarSync?.i10_index !== null) && (
                <p className="text-xs text-muted-foreground">
                  {[
                    localScholarSync?.last_synced_at
                      ? `Sinkron terakhir: ${formatWitaDateTime(localScholarSync.last_synced_at)}`
                      : null,
                    localScholarSync?.citations !== null &&
                    localScholarSync?.citations !== undefined
                      ? `Sitasi: ${localScholarSync.citations}`
                      : null,
                    localScholarSync?.h_index !== null && localScholarSync?.h_index !== undefined
                      ? `h-index: ${localScholarSync.h_index}`
                      : null,
                    localScholarSync?.i10_index !== null &&
                    localScholarSync?.i10_index !== undefined
                      ? `i10-index: ${localScholarSync.i10_index}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          )}
          {visibleEntries.length === 0 ? (
            <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
              Belum ada entri pada tab {definition.label}.
            </p>
          ) : (
            <div className="divide-y border-y">
              {entryPager.pageItems.map((entry) => {
                const details = entryDetails(entry.details);
                const entryDefinition = getLecturerCategory(entry.category);
                return (
                  <article key={entry.id} className="py-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-foreground">{entry.title}</h4>
                          <Badge variant={entry.status === "published" ? "default" : "outline"}>
                            {statusLabel(entry.status)}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {entry.year ?? "Tahun belum diisi"}
                        </p>
                      </div>
                      {!reviewer && (
                        <ActionMenu
                          label={entry.title}
                          disabled={saving}
                          items={[
                            { label: "Edit", icon: Pencil, onSelect: () => editEntry(entry) },
                            {
                              label: "Hapus",
                              icon: Trash2,
                              destructive: true,
                              onSelect: () => void deleteEntry(entry),
                            },
                          ]}
                        />
                      )}
                    </div>
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      {entryDefinition.fields
                        .filter((field) => details[field.key])
                        .map((field) => (
                          <div key={field.key}>
                            <dt className="text-xs text-muted-foreground">{field.label}</dt>
                            <dd>{details[field.key]}</dd>
                          </div>
                        ))}
                    </dl>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {entry.public_url && (
                        <Button asChild type="button" size="sm" variant="link" className="px-0">
                          <a href={entry.public_url} target="_blank" rel="noreferrer">
                            Buka tautan <ExternalLink aria-hidden="true" />
                          </a>
                        </Button>
                      )}
                      {entry.evidence_path && (
                        <Button
                          type="button"
                          size="sm"
                          variant="link"
                          className="px-0"
                          onClick={() => void openEvidence(entry.evidence_path ?? "")}
                        >
                          Buka bukti privat <FileUp aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    {entry.review_note && (
                      <p className="mt-3 border-l-2 border-primary/30 bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
                        Catatan peninjau: {entry.review_note}
                      </p>
                    )}
                    {reviewer && (
                      <div className="mt-4 grid gap-2 border-t pt-4">
                        <Label htmlFor={`entry-note-${entry.id}`}>Catatan peninjau</Label>
                        <Textarea
                          id={`entry-note-${entry.id}`}
                          rows={2}
                          maxLength={2000}
                          value={reviewNotes[entry.id] ?? entry.review_note}
                          onChange={(event) =>
                            setReviewNotes((current) => ({
                              ...current,
                              [entry.id]: event.target.value,
                            }))
                          }
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={saving}
                            onClick={() => void submitReview(entry, "publish")}
                          >
                            <Check aria-hidden="true" /> Terbitkan
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              saving || !(reviewNotes[entry.id] ?? entry.review_note).trim()
                            }
                            onClick={() => void submitReview(entry, "revise")}
                          >
                            Perlu revisi
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={saving}
                            onClick={() => void deleteEntry(entry)}
                          >
                            <Trash2 aria-hidden="true" /> Hapus
                          </Button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          <PaginationBar {...entryPager} onPage={entryPager.setPage} label="entri akademik" />
        </div>

        {draft && !reviewer && (
          <div className="border-t pt-5 2xl:border-l 2xl:border-t-0 2xl:pl-6 2xl:pt-0">
            <div className="mb-4 flex items-center justify-between">
              <h4 className="font-semibold">
                {draft.id ? "Edit entri" : `Entri ${definition.label}`}
              </h4>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                Batal
              </Button>
            </div>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="academic-title">{definition.titleLabel}</Label>
                <Textarea
                  id="academic-title"
                  rows={2}
                  maxLength={500}
                  value={draft.title}
                  onChange={(event) =>
                    setDraft((current) =>
                      current ? { ...current, title: event.target.value } : current,
                    )
                  }
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="academic-year">Tahun</Label>
                <Input
                  id="academic-year"
                  type="number"
                  min={1000}
                  max={9999}
                  value={draft.year}
                  onChange={(event) =>
                    setDraft((current) =>
                      current ? { ...current, year: event.target.value } : current,
                    )
                  }
                />
              </div>
              {definition.fields.map((field) => (
                <div className="grid gap-2" key={field.key}>
                  <Label htmlFor={`academic-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`academic-${field.key}`}
                    maxLength={2000}
                    value={draft.details[field.key] ?? ""}
                    onChange={(event) =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              details: { ...current.details, [field.key]: event.target.value },
                            }
                          : current,
                      )
                    }
                  />
                </div>
              ))}
              <div className="grid gap-2">
                <Label htmlFor="academic-url">{definition.urlLabel} (HTTPS)</Label>
                <Input
                  id="academic-url"
                  type="url"
                  value={draft.public_url}
                  onChange={(event) =>
                    setDraft((current) =>
                      current ? { ...current, public_url: event.target.value } : current,
                    )
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="academic-evidence">
                  Bukti privat (PDF/JPG/PNG/WebP, maksimal 10 MB)
                </Label>
                <Input
                  id="academic-evidence"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                {draft.evidence_path && !file && (
                  <p className="text-xs text-muted-foreground">
                    Bukti sudah tersimpan. Pilih berkas baru untuk menggantinya.
                  </p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Menyimpan &amp; menerbitkan perubahan akan langsung memperbarui data di profil
                publik Anda.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={saving || !draft.title.trim()}
                  onClick={() => void submit("publish")}
                >
                  {saving ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                  ) : (
                    <Send aria-hidden="true" />
                  )}{" "}
                  Simpan &amp; Terbitkan
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || !draft.title.trim()}
                  onClick={() => void submit("draft")}
                >
                  <Check aria-hidden="true" /> Simpan draf
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
