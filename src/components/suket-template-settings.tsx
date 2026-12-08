import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  FileUp,
  Info,
  LoaderCircle,
  Power,
  Save,
  ShieldAlert,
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
import { SUKET_PLACEHOLDER_CATALOG, type SuketTemplateInspection } from "@/lib/letter-template";
import {
  previewNextOutgoingNumber,
  type OutgoingNumberingScheme,
} from "@/lib/outgoing-letter-config";
import type { ActiveLetterSettings } from "@/lib/student-letter-schema";
import {
  activateSuketTemplateVersion,
  deleteSuketTemplateVersion,
  previewSuketTemplate,
  saveStudentLetterSettings,
  toggleSuketTemplateActive,
  uploadSuketTemplate,
  type SuketTemplateVersionSummary,
} from "@/lib/student-letters.functions";

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (!(result instanceof ArrayBuffer)) {
        reject(new Error("Berkas tidak dapat dibaca."));
        return;
      }
      const bytes = new Uint8Array(result);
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

export function SuketTemplateSettings({
  superAdmin,
  settings,
  onSettingsChange,
  schemes,
  versions,
  onReload,
}: {
  superAdmin: boolean;
  settings: ActiveLetterSettings;
  onSettingsChange: (next: ActiveLetterSettings) => void;
  schemes: OutgoingNumberingScheme[];
  versions: SuketTemplateVersionSummary[];
  onReload: () => Promise<void>;
}) {
  const saveFn = useSavingServerFn(saveStudentLetterSettings);
  const uploadFn = useSavingServerFn(uploadSuketTemplate);
  const activateFn = useSavingServerFn(activateSuketTemplateVersion);
  const toggleActiveFn = useSavingServerFn(toggleSuketTemplateActive);
  const deleteFn = useSavingServerFn(deleteSuketTemplateVersion);
  const previewFn = useServerFn(previewSuketTemplate);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Template upload state
  const [templateName, setTemplateName] = useState("Template Resmi Suket Aktif Kuliah");
  const [templateNotes, setTemplateNotes] = useState("");
  const [activateOnUpload, setActivateOnUpload] = useState(true);
  const [lastInspection, setLastInspection] = useState<SuketTemplateInspection | null>(null);

  // Preview dialog state
  const [previewMode, setPreviewMode] = useState<"pdf" | "word">("pdf");
  const [previewState, setPreviewState] = useState<{
    versionId?: string | undefined;
    filename: string;
    html: string;
    pdfBase64?: string | undefined;
    inspection: SuketTemplateInspection;
    canActivate: boolean;
  } | null>(null);

  const previewPdfUrl = useMemo(() => {
    if (!previewState?.pdfBase64) return null;
    try {
      const binary = atob(previewState.pdfBase64);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    } catch {
      return null;
    }
  }, [previewState?.pdfBase64]);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const activeVersion = versions.find((v) => v.is_active) ?? null;

  async function saveGeneralSettings() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await saveFn({ data: settings });
      await onReload();
      setNotice("Pengaturan penerbitan dan penandatangan Suket Aktif tersimpan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pengaturan belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(file: File) {
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setError("Gunakan file template Microsoft Word (.docx).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Ukuran template maksimal 10 MB.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const base64 = await fileToBase64(file);
      const res = await uploadFn({
        data: {
          name: templateName.trim() || file.name.replace(/\.docx$/i, ""),
          filename: file.name,
          file_base64: base64,
          notes: templateNotes.trim(),
          activate: activateOnUpload,
        },
      });
      setLastInspection(res.inspection);
      setTemplateNotes("");
      await onReload();
      setNotice(
        res.activated
          ? `Template versi v${res.version} berhasil diunggah dan diaktifkan.`
          : `Template versi v${res.version} berhasil diunggah sebagai arsip. Klik Pratinjau untuk memeriksa sebelum mengaktifkan.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Template DOCX belum dapat diunggah.");
    } finally {
      setBusy(false);
    }
  }

  async function openPreview(versionId?: string) {
    setBusy(true);
    setError("");
    try {
      const res = await previewFn({
        data: {
          ...(versionId ? { versionId } : {}),
          origin: typeof window !== "undefined" ? window.location.origin : "",
        },
      });
      const ver = versionId ? versions.find((v) => v.id === versionId) : activeVersion;
      setPreviewMode(res.pdfBase64 ? "pdf" : "word");
      setPreviewState({
        versionId,
        filename: res.filename,
        html: res.html,
        pdfBase64: res.pdfBase64,
        inspection: res.inspection,
        canActivate: Boolean(versionId && ver && !ver.is_active),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pratinjau template belum dapat dimuat.");
    } finally {
      setBusy(false);
    }
  }

  async function activateVersion(versionId: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await activateFn({ data: { versionId } });
      await onReload();
      setPreviewState(null);
      setNotice(`Template versi v${res.version} diaktifkan sebagai template default Suket Aktif.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Versi template belum dapat diaktifkan.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleTemplateStatus(nextActive: boolean) {
    if (!nextActive && !activeVersion) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await toggleActiveFn({
        data: {
          active: nextActive,
          ...(nextActive && versions[0] ? { versionId: versions[0].id } : {}),
        },
      });
      await onReload();
      setNotice(
        nextActive
          ? "Template Suket Aktif kembali diaktifkan."
          : "Template Suket Aktif dinonaktifkan.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status template belum dapat diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteVersion(ver: SuketTemplateVersionSummary) {
    const ok = await confirmAction(`Hapus arsip template v${ver.version}?`, {
      description:
        "Versi yang belum pernah digunakan untuk menerbitkan surat dapat dihapus permanen.",
      confirmLabel: "Hapus arsip",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await deleteFn({ data: { versionId: ver.id } });
      await onReload();
      setNotice(`Template arsip v${ver.version} dihapus.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Arsip template tidak dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }

  function copyPlaceholder(key: string) {
    const token = `{{${key}}}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(token).then(() => {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 1800);
      });
    }
  }

  return (
    <div className="space-y-6">
      {!superAdmin && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Akses Pengaturan Khusus Super Admin</p>
            <p className="mt-0.5 text-amber-900">
              Anda masuk sebagai Admin. Hanya <strong>Super Admin</strong> yang dapat mengunggah,
              mengaktifkan, atau mengubah mekanisme penerbitan template Surat Keterangan Aktif
              Kuliah. Anda tetap dapat meninjau pengajuan mahasiswa pada tab Riwayat Pengajuan.
            </p>
          </div>
        </div>
      )}

      {notice && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          <AlertTriangle className="size-4 shrink-0" />
          {error}
        </p>
      )}

      {/* Section 1: Issuance Mechanism & Signer Settings */}
      <section className="space-y-4 rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">
              Mekanisme Penerbitan, Penomoran, &amp; Penandatangan
            </h3>
            <p className="text-xs text-muted-foreground">
              Tentukan apakah surat terbit otomatis saat diajukan atau memerlukan verifikasi Admin
              terlebih dahulu.
            </p>
          </div>
          {superAdmin && activeVersion && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void toggleTemplateStatus(false)}
            >
              <Power className="size-4" />
              Nonaktifkan Template Aktif
            </Button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <span className="text-sm font-medium">Mekanisme Penerbitan Surat</span>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    value: "automatic",
                    title: "Otomatis (Langsung Terbit)",
                    desc: "Mahasiswa melengkapi keperluan, sistem mengalokasikan nomor surat berurutan dan menghasilkan Word & PDF seketika.",
                  },
                  {
                    value: "admin_verification",
                    title: "Verifikasi Admin",
                    desc: "Pengajuan masuk antrean peninjauan. Petugas memeriksa data lalu menerbitkan surat dari template atau mengunggah dokumen.",
                  },
                ] as const
              ).map((option) => {
                const selected = (settings.issuance_mode ?? "automatic") === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={!superAdmin || busy}
                    onClick={() => onSettingsChange({ ...settings, issuance_mode: option.value })}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "border-border hover:bg-muted/40"
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{option.title}</span>
                      <span
                        className={`size-3 rounded-full border ${
                          selected ? "border-primary bg-primary" : "border-muted-foreground/40"
                        }`}
                      />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{option.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="grid gap-1.5 text-sm font-medium">
            Skema Penomoran Surat Otomatis
            <select
              aria-label="Skema Penomoran Surat Otomatis"
              disabled={!superAdmin || busy}
              value={settings.numbering_scheme_id ?? ""}
              onChange={(e) => {
                const schemeId = e.target.value || null;
                const scheme = schemes.find((s) => s.id === schemeId);
                onSettingsChange({
                  ...settings,
                  numbering_scheme_id: schemeId,
                  number_prefix: scheme ? scheme.code : settings.number_prefix,
                });
              }}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-60"
            >
              <option value="">Gunakan awalan cadangan manual di samping</option>
              {schemes
                .filter((s) => s.is_active)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.letter_type} ({previewNextOutgoingNumber(s)})
                  </option>
                ))}
            </select>
            {settings.numbering_scheme_id && (
              <span className="text-xs font-normal text-primary">
                Nomor berikutnya:{" "}
                <strong className="font-mono">
                  {(() => {
                    const found = schemes.find((s) => s.id === settings.numbering_scheme_id);
                    return found ? previewNextOutgoingNumber(found) : "—";
                  })()}
                </strong>
              </span>
            )}
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Awalan Nomor Cadangan / Kode
            <Input
              disabled={!superAdmin || busy}
              value={settings.number_prefix}
              placeholder="Contoh: SK atau KET"
              maxLength={60}
              onChange={(e) => onSettingsChange({ ...settings, number_prefix: e.target.value })}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Nama Pejabat Penandatangan (Wajib)
            <Input
              disabled={!superAdmin || busy}
              value={settings.signer_name}
              placeholder="Contoh: Dr. H. Ahmad Hidayat, S.H., M.H."
              maxLength={200}
              onChange={(e) => onSettingsChange({ ...settings, signer_name: e.target.value })}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Jabatan Pejabat (Wajib)
            <Input
              disabled={!superAdmin || busy}
              value={settings.signer_title}
              placeholder="Contoh: Dekan Fakultas Hukum"
              maxLength={200}
              onChange={(e) => onSettingsChange({ ...settings, signer_title: e.target.value })}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            NIP / NBM Pejabat (Opsional)
            <Input
              disabled={!superAdmin || busy}
              value={settings.signer_nip}
              placeholder="Contoh: 197805122005011002"
              maxLength={80}
              onChange={(e) => onSettingsChange({ ...settings, signer_nip: e.target.value })}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Pangkat / Golongan (Opsional)
            <Input
              disabled={!superAdmin || busy}
              value={settings.signer_rank}
              placeholder="Contoh: Pembina Tingkat I / IV.b"
              maxLength={120}
              onChange={(e) => onSettingsChange({ ...settings, signer_rank: e.target.value })}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Nama Fakultas Resmi
            <Input
              disabled={!superAdmin || busy}
              value={settings.faculty_name}
              maxLength={200}
              onChange={(e) => onSettingsChange({ ...settings, faculty_name: e.target.value })}
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium">
            Tahun Akademik Berjalan Default (Opsional)
            <Input
              disabled={!superAdmin || busy}
              value={settings.default_academic_year}
              placeholder="Contoh: 2025/2026 (jika diisi, mahasiswa tidak perlu mengetik ulang)"
              maxLength={40}
              onChange={(e) =>
                onSettingsChange({ ...settings, default_academic_year: e.target.value })
              }
            />
          </label>

          <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
            Persyaratan &amp; Panduan Singkat untuk Mahasiswa (Opsional)
            <Textarea
              disabled={!superAdmin || busy}
              rows={2}
              value={settings.requirements_text}
              placeholder="Contoh: Pastikan data nama, NIM, dan program studi pada profil sudah benar sebelum mengajukan surat."
              maxLength={3000}
              onChange={(e) => onSettingsChange({ ...settings, requirements_text: e.target.value })}
            />
          </label>
        </div>

        {superAdmin && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="button" disabled={busy} onClick={() => void saveGeneralSettings()}>
              {busy ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              Simpan Pengaturan Suket Aktif
            </Button>
            {settings.template_id && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => void openPreview()}
              >
                <Eye className="size-4" />
                Pratinjau Template Aktif
              </Button>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Upload / Replace Template DOCX */}
      {superAdmin && (
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <div>
            <h3 className="text-base font-semibold">Unggah &amp; Kelola Template Surat (.DOCX)</h3>
            <p className="text-xs text-muted-foreground">
              Unggah file template resmi Word (.docx) dengan Kop Surat, logo, margin, dan posisi
              tanda tangan kampus. Sistem otomatis menyatukan placeholder{" "}
              <code className="rounded bg-muted px-1 py-0.5">{"{{...}}"}</code> yang terpecah dalam
              runs XML Word.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              Nama Template
              <Input
                value={templateName}
                maxLength={120}
                onChange={(e) => setTemplateName(e.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Catatan Versi (Opsional)
              <Input
                value={templateNotes}
                placeholder="Contoh: Pembaruan pejabat Dekan semester genap"
                maxLength={500}
                onChange={(e) => setTemplateNotes(e.target.value)}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed bg-muted/20 p-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={activateOnUpload}
                onChange={(e) => setActivateOnUpload(e.target.checked)}
                className="size-4 rounded border"
              />
              Langsung aktifkan sebagai template default setelah diunggah
            </label>

            <Button asChild type="button" disabled={busy}>
              <label className="cursor-pointer">
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <FileUp className="size-4" />
                )}
                Pilih &amp; Unggah File .DOCX
                <input
                  type="file"
                  accept=".docx"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </Button>
          </div>

          {lastInspection && lastInspection.warnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="size-4 text-amber-700" />
                Peringatan Inspeksi Template
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {lastInspection.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Section 3: Template Version History */}
      <section className="space-y-3 rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold">Riwayat Versi Template Suket Aktif</h3>
            <p className="text-xs text-muted-foreground">
              Satu versi aktif digunakan sebagai template default. Surat lama tetap menyimpan
              identitas versi template saat diterbitkan.
            </p>
          </div>
          <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-medium">
            {versions.length} versi tersimpan
          </span>
        </div>

        {!versions.length ? (
          <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
            Belum ada versi template khusus yang diunggah. Unggah file DOCX di atas untuk memulai.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/70">
                <tr>
                  <th className="p-3 text-left">Versi</th>
                  <th className="p-3 text-left">Nama Template</th>
                  <th className="p-3 text-left">Nama File</th>
                  <th className="p-3 text-left">Diunggah</th>
                  <th className="p-3 text-left">Status</th>
                  <th className="p-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((ver) => (
                  <tr key={ver.id} className="border-t">
                    <td className="p-3 font-mono font-semibold">v{ver.version}</td>
                    <td className="p-3">
                      <p className="font-medium">{ver.name}</p>
                      {ver.notes && <p className="text-xs text-muted-foreground">{ver.notes}</p>}
                      {ver.inspection?.unknownPlaceholders &&
                        ver.inspection.unknownPlaceholders.length > 0 && (
                          <p className="mt-1 text-xs text-amber-700">
                            Placeholder tambahan:{" "}
                            {ver.inspection.unknownPlaceholders.map((k) => `{{${k}}}`).join(", ")}
                          </p>
                        )}
                    </td>
                    <td className="max-w-48 truncate p-3 font-mono text-xs">
                      {ver.original_filename || "template.docx"}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      <p>
                        {new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Makassar",
                        }).format(new Date(ver.created_at))}
                      </p>
                      <p>{ver.uploaded_by_name || "Super Admin"}</p>
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                          ver.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {ver.is_active ? "Aktif (Default)" : "Arsip"}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      {superAdmin ? (
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void openPreview(ver.id)}
                          >
                            <Eye className="size-3.5" />
                            Pratinjau
                          </Button>
                          {!ver.is_active && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy}
                                onClick={() => void activateVersion(ver.id)}
                              >
                                Aktifkan
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                aria-label={`Hapus versi ${ver.version}`}
                                onClick={() => void deleteVersion(ver)}
                              >
                                <Trash2 className="size-3.5 text-destructive" />
                              </Button>
                            </>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Khusus Super Admin</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 4: Supported Placeholder Catalog */}
      <section className="space-y-3 rounded-xl border bg-card p-5">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 size-4 shrink-0 text-primary" />
          <div>
            <h3 className="text-base font-semibold">Panduan Placeholder Otomatis DOCX</h3>
            <p className="text-xs text-muted-foreground">
              Klik placeholder untuk menyalin tag ke clipboard lalu tempel ke dokumen Microsoft Word
              Anda.
            </p>
          </div>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {SUKET_PLACEHOLDER_CATALOG.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => copyPlaceholder(item.key)}
              className="flex flex-col justify-between rounded-lg border bg-background p-3 text-left transition hover:border-primary/60 hover:bg-muted/30"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <code className="rounded bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">
                    {`{{${item.key}}}`}
                  </code>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Copy className="size-3" />
                    {copiedKey === item.key ? "Disalin!" : item.source}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium">{item.label}</p>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                {item.description}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Pre-activation Preview Modal */}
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
                <DialogTitle>Pratinjau Template — {previewState.filename}</DialogTitle>
                <DialogDescription>
                  Pratinjau menggunakan data contoh mahasiswa, nomor surat contoh, serta Kop Surat
                  &amp; Footer resmi portal.
                </DialogDescription>
              </DialogHeader>

              {previewState.inspection.warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <p className="font-semibold">Periksa sebelum mengaktifkan:</p>
                  <ul className="list-disc pl-5">
                    {previewState.inspection.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {previewPdfUrl && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={previewMode === "pdf" ? "default" : "outline"}
                    onClick={() => setPreviewMode("pdf")}
                  >
                    <FileText className="size-4" />
                    Pratinjau PDF
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={previewMode === "word" ? "default" : "outline"}
                    onClick={() => setPreviewMode("word")}
                  >
                    <FileText className="size-4" />
                    Pratinjau Word (DOCX)
                  </Button>
                </div>
              )}

              {previewMode === "pdf" && previewPdfUrl ? (
                <iframe
                  title={`Pratinjau PDF ${previewState.filename}`}
                  src={previewPdfUrl}
                  className="h-[60vh] w-full rounded-xl border bg-white"
                />
              ) : (
                <iframe
                  title={`Pratinjau ${previewState.filename}`}
                  srcDoc={previewState.html}
                  sandbox="allow-same-origin"
                  className="h-[60vh] w-full rounded-xl border bg-white"
                />
              )}

              <DialogFooter className="flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => setPreviewState(null)}>
                  Tutup
                </Button>
                {previewState.canActivate && previewState.versionId && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void activateVersion(previewState.versionId!)}
                  >
                    {busy && <LoaderCircle className="size-4 animate-spin" />}
                    Aktifkan Template Ini
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
