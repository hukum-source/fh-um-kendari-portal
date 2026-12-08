import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Eye,
  FileDown,
  FileText,
  LoaderCircle,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  Trash2,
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
import { confirmAction } from "@/components/confirm-dialog";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { supabase } from "@/integrations/supabase/client";
import { deliverFile } from "@/lib/file-download";
import { fillTemplate } from "@/lib/letter-template";
import { type Letterhead } from "@/lib/letterhead";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";
import {
  deleteLetter,
  deleteRegisteredStudentLetter,
  listRegisteredLetterNumbers,
  saveLetter,
  updateRegisteredStudentLetter,
  type RegisteredLetterNumberRow,
} from "@/lib/letters.functions";
import {
  buildPrintableOutgoingLetterHtml,
  buildTemplateFillContext,
  buildVerificationUrl,
  generateQrSvg,
  printHtmlDocument,
} from "@/lib/outgoing-letter-document";
import type { OutgoingNumberingScheme } from "@/lib/outgoing-letter-config";
import type { LetterTemplate } from "@/components/letter-templates";
import { getStudentLetterDownload } from "@/lib/student-letters.functions";

const STATUS_LABELS: Record<string, string> = {
  draft: "Draf",
  received: "Diterima",
  processed: "Diproses",
  dispositioned: "Didisposisikan",
  submitted: "Diajukan",
  in_review: "Diproses",
  revision: "Perlu Revisi",
  approved: "Disetujui",
  rejected: "Ditolak",
  completed: "Selesai",
  issued: "Diterbitkan",
  revoked: "Dibatalkan",
};

const SYSTEM_ANSWER_KEYS = new Set([
  "nomor_surat",
  "perihal",
  "jenis_surat",
  "tanggal",
  "penerima",
  "identitas_penerima",
  "penandatangan",
  "jabatan_penandatangan",
  "isi_surat",
  "kode_verifikasi",
  "url_verifikasi",
]);

type EditDraft = {
  row: RegisteredLetterNumberRow;
  letter_number: string;
  letter_type: string;
  subject: string;
  recipient_name: string;
  recipient_identifier: string;
  signer_name: string;
  signer_title: string;
  status: string;
  body: string;
  admin_note: string;
  answers: Record<string, string>;
};

export function LetterNumberRegistry({
  schemes,
  templates = [],
  letterhead: initialLetterhead = null,
  refreshTrigger = 0,
  onChanged,
}: {
  schemes: OutgoingNumberingScheme[];
  templates?: LetterTemplate[] | undefined;
  letterhead?: Letterhead | null | undefined;
  refreshTrigger?: number | undefined;
  onChanged?: (() => void) | undefined;
}) {
  const loadRegistry = useServerFn(listRegisteredLetterNumbers);
  const loadKop = useServerFn(getPrintableLetterhead);
  const downloadStudentDocx = useServerFn(getStudentLetterDownload);
  const saveAdminLetter = useSavingServerFn(saveLetter);
  const deleteAdminLetter = useSavingServerFn(deleteLetter);
  const saveStudentLetter = useSavingServerFn(updateRegisteredStudentLetter);
  const removeStudentLetter = useSavingServerFn(deleteRegisteredStudentLetter);

  const [entries, setEntries] = useState<RegisteredLetterNumberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [message, setMessage] = useState("");
  const [letterhead, setLetterhead] = useState<Letterhead | null>(initialLetterhead);

  const [previewState, setPreviewState] = useState<{
    row: RegisteredLetterNumberRow;
    html: string;
  } | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [editError, setEditError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadRegistry();
      setEntries(res.entries ?? []);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Daftar nomor surat belum dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [loadRegistry]);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshTrigger]);

  useEffect(() => {
    if (initialLetterhead) setLetterhead(initialLetterhead);
  }, [initialLetterhead]);

  async function ensureLetterhead(): Promise<Letterhead | null> {
    if (letterhead) return letterhead;
    try {
      const res = await loadKop();
      setLetterhead(res.letterhead);
      return res.letterhead;
    } catch {
      return null;
    }
  }

  const groupedByType = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("id-ID");
    const filtered = entries.filter(
      (item) =>
        !q ||
        [
          item.letter_number,
          item.letter_type,
          item.subject,
          item.applicant_name,
          item.applicant_identifier,
        ].some((v) => v.toLocaleLowerCase("id-ID").includes(q)),
    );

    const groups = new Map<string, { label: string; rows: RegisteredLetterNumberRow[] }>();
    for (const row of filtered) {
      const displayType = row.letter_type.trim() || "Lainnya";
      const key = displayType.toLocaleLowerCase("id-ID");
      const existing = groups.get(key);
      if (existing) {
        existing.rows.push(row);
      } else {
        groups.set(key, { label: displayType, rows: [row] });
      }
    }

    if (!q) {
      for (const scheme of schemes) {
        const displayType = scheme.letter_type.trim();
        if (!displayType) continue;
        const key = displayType.toLocaleLowerCase("id-ID");
        if (!groups.has(key)) {
          groups.set(key, { label: displayType, rows: [] });
        }
      }
    }

    return [...groups.entries()]
      .map(([key, group]) => ({
        key,
        label: group.label,
        rows: [...group.rows].sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        ),
      }))
      .sort((a, b) => {
        const aTime = a.rows[0] ? new Date(a.rows[0].created_at).getTime() : 0;
        const bTime = b.rows[0] ? new Date(b.rows[0].created_at).getTime() : 0;
        if (bTime !== aTime) return bTime - aTime;
        return a.label.localeCompare(b.label, "id-ID");
      });
  }, [entries, schemes, search]);

  const visibleGroups = useMemo(
    () =>
      selectedType === "all" ? groupedByType : groupedByType.filter((g) => g.key === selectedType),
    [groupedByType, selectedType],
  );

  async function openPreview(row: RegisteredLetterNumberRow) {
    try {
      const kop = await ensureLetterhead();
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const qrSvg = row.code
        ? await generateQrSvg(buildVerificationUrl(origin, row.code), 120)
        : "";
      const tpl = row.template_id ? templates.find((t) => t.id === row.template_id) : undefined;
      const html = buildPrintableOutgoingLetterHtml({
        letter: {
          id: row.id,
          code: row.code,
          letter_number: row.letter_number,
          letter_type: row.letter_type,
          subject: row.subject,
          direction: "outgoing",
          recipient_name: row.recipient_name || row.applicant_name,
          recipient_identifier: row.recipient_identifier || row.applicant_identifier,
          body: row.body,
          signer_name: row.signer_name,
          signer_title: row.signer_title,
          status: row.status,
          issued_at: row.letter_date,
          created_at: row.created_at,
          template_data: row.template_data,
        },
        templateFields: tpl?.fields ?? [],
        letterhead: kop,
        origin,
        qrSvg,
      });
      setPreviewState({ row, html });
    } catch {
      setMessage("Pratinjau isi surat belum dapat dibuka.");
    }
  }

  async function downloadEntryDocx(row: RegisteredLetterNumberRow) {
    try {
      if (row.source === "student") {
        const res = await downloadStudentDocx({ data: { id: row.id, format: "docx" } });
        const binary = atob(res.base64);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        await deliverFile(
          new Blob([bytes], {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          }),
          res.filename,
        );
        return;
      }

      const tpl = templates.find((t) => t.id === row.template_id);
      if (!tpl) {
        setMessage("Template surat ini sudah tidak tersedia.");
        return;
      }
      const { data, error } = await supabase.storage
        .from("letter-templates")
        .download(tpl.file_path);
      if (error || !data) throw new Error();
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const blob = fillTemplate(
        await data.arrayBuffer(),
        buildTemplateFillContext(
          {
            id: row.id,
            code: row.code,
            letter_number: row.letter_number,
            letter_type: row.letter_type,
            subject: row.subject,
            direction: "outgoing",
            recipient_name: row.recipient_name,
            recipient_identifier: row.recipient_identifier,
            body: row.body,
            signer_name: row.signer_name,
            signer_title: row.signer_title,
            status: row.status,
            issued_at: row.letter_date,
            created_at: row.created_at,
            template_data: row.template_data,
          },
          origin,
        ),
      );
      await deliverFile(blob, `${(row.letter_number || "surat").replace(/[^\w.-]+/g, "-")}.docx`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Dokumen Word surat belum dapat diunduh.");
    }
  }

  async function downloadEntryPdf(row: RegisteredLetterNumberRow) {
    try {
      const res = await downloadStudentDocx({ data: { id: row.id, format: "pdf" } });
      const binary = atob(res.base64);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      await deliverFile(
        new Blob([bytes], { type: "application/pdf" }),
        res.filename || `${(row.letter_number || "surat").replace(/[^\w.-]+/g, "-")}.pdf`,
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Dokumen PDF surat belum dapat diunduh.");
    }
  }

  function startEdit(row: RegisteredLetterNumberRow) {
    setEditError("");
    setEditDraft({
      row,
      letter_number: row.letter_number,
      letter_type: row.letter_type,
      subject: row.subject,
      recipient_name: row.recipient_name,
      recipient_identifier: row.recipient_identifier,
      signer_name: row.signer_name,
      signer_title: row.signer_title,
      status: row.status,
      body: row.body,
      admin_note: row.admin_note,
      answers: { ...row.template_data },
    });
  }

  async function submitEdit() {
    if (!editDraft) return;
    setBusy(true);
    setEditError("");
    try {
      const { row } = editDraft;
      if (row.source === "admin") {
        await saveAdminLetter({
          data: {
            id: row.id,
            letter_number: editDraft.letter_number,
            letter_type: editDraft.letter_type,
            subject: editDraft.subject,
            direction: "outgoing",
            numbering_mode: "manual",
            numbering_scheme_id: null,
            recipient_name: editDraft.recipient_name,
            recipient_identifier: editDraft.recipient_identifier,
            body: editDraft.body,
            signer_name: editDraft.signer_name,
            signer_title: editDraft.signer_title,
            document_url: row.document_url,
            disposition_note: row.disposition_note,
            status: editDraft.status as
              | "draft"
              | "received"
              | "processed"
              | "dispositioned"
              | "approved"
              | "rejected"
              | "completed"
              | "issued"
              | "revoked",
            template_id: row.template_id,
            template_data: editDraft.answers,
          },
        });
      } else {
        await saveStudentLetter({
          data: {
            id: row.id,
            letter_number: editDraft.letter_number,
            letter_type: editDraft.letter_type,
            subject: editDraft.subject,
            signer_name: editDraft.signer_name,
            signer_title: editDraft.signer_title,
            status: editDraft.status as "submitted" | "in_review" | "approved" | "rejected",
            admin_note: editDraft.admin_note,
            answers: editDraft.answers,
          },
        });
      }
      setEditDraft(null);
      setMessage(`Data surat "${editDraft.letter_number}" berhasil diperbarui.`);
      await refresh();
      onChanged?.();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Perubahan surat belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function removeEntry(row: RegisteredLetterNumberRow) {
    if (
      !(await confirmAction(`Hapus surat nomor "${row.letter_number}"?`, {
        description:
          row.source === "student"
            ? "Surat pengajuan mahasiswa dan berkas hasilnya akan dihapus permanen."
            : "Surat keluar dan riwayat aktivitasnya akan dihapus permanen.",
      }))
    ) {
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (row.source === "admin") {
        await deleteAdminLetter({ data: { id: row.id } });
      } else {
        await removeStudentLetter({ data: { id: row.id } });
      }
      setMessage(`Surat "${row.letter_number}" dihapus.`);
      await refresh();
      onChanged?.();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Surat belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-4 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">
            Register Nomor Surat Terdata per Jenis Surat ({entries.length} nomor)
          </h4>
          <p className="text-xs text-muted-foreground">
            Menampilkan seluruh nomor surat keluar buatan Admin dan pengajuan mahasiswa, diurutkan
            dari yang terbaru untuk mencegah duplikasi.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => void refresh()}
        >
          <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
          Muat ulang
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-52 flex-1">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-2.5 size-4 text-muted-foreground"
          />
          <input
            aria-label="Cari register nomor surat"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor surat, pengaju, atau perihal…"
            className="h-9 w-full rounded-md border bg-background pl-9 pr-3 text-sm"
          />
        </label>
        <select
          aria-label="Filter jenis surat"
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="h-9 rounded-md border bg-background px-3 text-sm"
        >
          <option value="all">Semua jenis surat ({groupedByType.length})</option>
          {groupedByType.map((group) => (
            <option key={group.key} value={group.key}>
              {group.label} ({group.rows.length})
            </option>
          ))}
        </select>
      </div>

      {message && (
        <p role="status" className="text-sm text-primary">
          {message}
        </p>
      )}

      {loading && entries.length === 0 ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          Memuat register nomor surat…
        </div>
      ) : visibleGroups.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Belum ada nomor surat yang tercatat.
        </p>
      ) : (
        <div className="space-y-4">
          {visibleGroups.map((group) => (
            <section
              key={group.key}
              aria-label={`Tabel nomor ${group.label}`}
              className="overflow-hidden rounded-xl border bg-background"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <FileText className="size-4 text-primary" />
                  <h5 className="text-sm font-semibold">{group.label}</h5>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                    {group.rows.length} surat
                  </span>
                </div>
                {group.rows[0] && (
                  <span className="text-xs text-muted-foreground">
                    Nomor terbaru:{" "}
                    <strong className="font-mono text-foreground">
                      {group.rows[0].letter_number}
                    </strong>
                  </span>
                )}
              </div>

              {group.rows.length === 0 ? (
                <p className="px-4 py-5 text-center text-xs text-muted-foreground">
                  Belum ada surat terbit untuk jenis {group.label}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b bg-muted/20 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">No.</th>
                        <th className="px-3 py-2 font-medium">Nomor Surat</th>
                        <th className="px-3 py-2 font-medium">Yang Mengajukan / Tujuan</th>
                        <th className="px-3 py-2 font-medium">Perihal Surat</th>
                        <th className="px-3 py-2 font-medium">Tanggal &amp; Status</th>
                        <th className="px-3 py-2 text-right font-medium">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {group.rows.map((row, index) => (
                        <tr key={`${row.source}-${row.id}`} className="hover:bg-muted/20">
                          <td className="px-3 py-2.5 text-xs text-muted-foreground">{index + 1}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold">
                                {row.letter_number}
                              </span>
                              {index === 0 && (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  Terbaru
                                </span>
                              )}
                            </div>
                            <span
                              className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                row.source === "student"
                                  ? "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
                                  : "bg-slate-100 text-slate-700 dark:bg-[#1D202C] dark:text-[#A6A9B3]"
                              }`}
                            >
                              {row.source === "student" ? "Pengajuan Mahasiswa" : "Admin"}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium">{row.applicant_name || "—"}</p>
                            {row.applicant_identifier && (
                              <p className="text-xs text-muted-foreground">
                                {row.applicant_identifier}
                              </p>
                            )}
                          </td>
                          <td className="max-w-xs px-3 py-2.5">
                            <p className="line-clamp-2 text-sm">{row.subject}</p>
                            {row.signer_name && (
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                TTD: {row.signer_name}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                            <div>
                              {new Intl.DateTimeFormat("id-ID", {
                                dateStyle: "medium",
                                timeZone: "Asia/Makassar",
                              }).format(new Date(row.letter_date))}
                            </div>
                            <span className="mt-0.5 inline-block rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                              {STATUS_LABELS[row.status] ?? row.status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex justify-end gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Preview isi surat"
                                aria-label={`Preview isi surat ${row.letter_number}`}
                                onClick={() => void openPreview(row)}
                              >
                                <Eye className="size-4" />
                                <span className="sr-only sm:not-sr-only sm:ml-1">Preview</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Edit surat"
                                aria-label={`Edit surat ${row.letter_number}`}
                                onClick={() => startEdit(row)}
                              >
                                <Pencil className="size-4" />
                                <span className="sr-only sm:not-sr-only sm:ml-1">Edit</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                title="Hapus surat"
                                aria-label={`Hapus surat ${row.letter_number}`}
                                disabled={busy}
                                onClick={() => void removeEntry(row)}
                              >
                                <Trash2 className="size-4 text-destructive" />
                                <span className="sr-only sm:not-sr-only sm:ml-1">Hapus</span>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <Dialog
        open={previewState !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewState(null);
        }}
      >
        <DialogContent className="portal-dialog max-w-4xl">
          {previewState && (
            <>
              <DialogHeader>
                <DialogTitle>Preview Isi Surat — {previewState.row.letter_number}</DialogTitle>
                <DialogDescription>
                  {previewState.row.letter_type} · {previewState.row.subject} (
                  {previewState.row.source === "student" ? "Pengajuan Mahasiswa" : "Admin"})
                </DialogDescription>
              </DialogHeader>
              <iframe
                title={`Preview ${previewState.row.letter_number}`}
                srcDoc={previewState.html}
                sandbox="allow-same-origin"
                className="h-[60vh] w-full rounded-xl border bg-white"
              />
              <DialogFooter className="flex-wrap gap-2">
                {((previewState.row.source === "student" &&
                  (previewState.row.status === "approved" ||
                    previewState.row.status === "completed") &&
                  Boolean(previewState.row.file_path) &&
                  !previewState.row.file_path.toLowerCase().endsWith(".pdf")) ||
                  (previewState.row.source === "admin" &&
                    Boolean(previewState.row.template_id))) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void downloadEntryDocx(previewState.row)}
                  >
                    <FileDown className="size-4" />
                    Simpan Word
                  </Button>
                )}
                {previewState.row.source === "student" &&
                  (previewState.row.status === "approved" ||
                    previewState.row.status === "completed") && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void downloadEntryPdf(previewState.row)}
                    >
                      <FileText className="size-4" />
                      Simpan PDF
                    </Button>
                  )}
                <Button
                  type="button"
                  onClick={() => {
                    printHtmlDocument(previewState.html);
                  }}
                >
                  <Printer className="size-4" />
                  Cetak
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={editDraft !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setEditDraft(null);
        }}
      >
        <DialogContent className="portal-dialog max-h-[88vh] max-w-2xl overflow-y-auto">
          {editDraft && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submitEdit();
              }}
            >
              <DialogHeader>
                <DialogTitle>Edit Data &amp; Nomor Surat</DialogTitle>
                <DialogDescription>
                  Sumber:{" "}
                  {editDraft.row.source === "student"
                    ? `Pengajuan Mahasiswa (${editDraft.row.applicant_name})`
                    : "Surat Keluar Admin"}
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium">
                  Nomor surat *
                  <Input
                    required
                    maxLength={120}
                    value={editDraft.letter_number}
                    onChange={(e) => setEditDraft({ ...editDraft, letter_number: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Jenis surat *
                  <Input
                    required
                    maxLength={120}
                    value={editDraft.letter_type}
                    onChange={(e) => setEditDraft({ ...editDraft, letter_type: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Perihal surat *
                  <Input
                    required
                    maxLength={300}
                    value={editDraft.subject}
                    onChange={(e) => setEditDraft({ ...editDraft, subject: e.target.value })}
                  />
                </label>
                {editDraft.row.source === "admin" && (
                  <>
                    <label className="grid gap-1.5 text-sm font-medium">
                      Penerima
                      <Input
                        maxLength={200}
                        value={editDraft.recipient_name}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, recipient_name: e.target.value })
                        }
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm font-medium">
                      Identitas / instansi
                      <Input
                        maxLength={60}
                        value={editDraft.recipient_identifier}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, recipient_identifier: e.target.value })
                        }
                      />
                    </label>
                  </>
                )}
                <label className="grid gap-1.5 text-sm font-medium">
                  Nama penandatangan
                  <Input
                    maxLength={200}
                    value={editDraft.signer_name}
                    onChange={(e) => setEditDraft({ ...editDraft, signer_name: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Jabatan penandatangan
                  <Input
                    maxLength={200}
                    value={editDraft.signer_title}
                    onChange={(e) => setEditDraft({ ...editDraft, signer_title: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Status surat
                  <select
                    value={editDraft.status}
                    onChange={(e) => setEditDraft({ ...editDraft, status: e.target.value })}
                    className="h-10 rounded-md border bg-background px-3 text-sm font-normal"
                  >
                    {(editDraft.row.source === "student"
                      ? ["submitted", "in_review", "approved", "rejected"]
                      : [
                          "draft",
                          "received",
                          "processed",
                          "dispositioned",
                          "approved",
                          "rejected",
                          "completed",
                          "issued",
                          "revoked",
                        ]
                    ).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s] ?? s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {editDraft.row.source === "admin" ? (
                <label className="grid gap-1.5 text-sm font-medium">
                  Ringkasan / isi surat
                  <Textarea
                    rows={4}
                    maxLength={20000}
                    value={editDraft.body}
                    onChange={(e) => setEditDraft({ ...editDraft, body: e.target.value })}
                  />
                </label>
              ) : (
                <label className="grid gap-1.5 text-sm font-medium">
                  Catatan petugas
                  <Textarea
                    rows={2}
                    maxLength={3000}
                    value={editDraft.admin_note}
                    onChange={(e) => setEditDraft({ ...editDraft, admin_note: e.target.value })}
                  />
                </label>
              )}

              {Object.keys(editDraft.answers).filter((k) => !SYSTEM_ANSWER_KEYS.has(k)).length >
                0 && (
                <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">
                    Isian data surat
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(editDraft.answers)
                      .filter(([key]) => !SYSTEM_ANSWER_KEYS.has(key))
                      .map(([key, val]) => (
                        <label key={key} className="grid gap-1 text-xs font-medium">
                          {key.replace(/[_-]+/g, " ")}
                          <Input
                            value={val}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                answers: { ...editDraft.answers, [key]: e.target.value },
                              })
                            }
                          />
                        </label>
                      ))}
                  </div>
                </div>
              )}

              {editError && (
                <p role="alert" className="text-sm text-destructive">
                  {editError}
                </p>
              )}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setEditDraft(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? <LoaderCircle className="animate-spin" /> : null}
                  Simpan perubahan
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
