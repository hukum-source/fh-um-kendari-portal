import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileCheck2, Download, LoaderCircle, Save, FileUp, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LetterTemplate } from "./letter-templates";
import { promptInput } from "./confirm-dialog";
import { statusLabels, type ServiceStatus } from "@/lib/service-config";
import { listLetterTemplates, listOutgoingNumberingSchemes } from "@/lib/letters.functions";
import {
  previewNextOutgoingNumber,
  type OutgoingNumberingScheme,
} from "@/lib/outgoing-letter-config";
import {
  getStudentLetterWorkspace,
  getStudentLetterDownload,
  issueStudentLetter,
  saveStudentLetterSettings,
  reviewStudentLetter,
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
import { buildStudentLetterPdfHtml, printStudentLetterPdf } from "@/lib/student-letter-pdf";

type Workspace = Awaited<ReturnType<typeof getStudentLetterWorkspace>>;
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
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [schemes, setSchemes] = useState<OutgoingNumberingScheme[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [ready, setReady] = useState<{ id: string; blob: Blob; filename: string } | null>(null);
  const [customServices, setCustomServices] = useState<PublishedCustomService[]>(
    initialCustomServices ?? [],
  );
  const [selectedCustomSlug, setSelectedCustomSlug] = useState("");
  const [customHistoryVersion, setCustomHistoryVersion] = useState(0);
  const loadTemplates = useServerFn(listLetterTemplates);
  const loadSchemes = useServerFn(listOutgoingNumberingSchemes);
  const loadCustomServices = useServerFn(listPublishedCustomServices);
  const reload = useServerFn(getStudentLetterWorkspace);
  const issue = useSavingServerFn(issueStudentLetter);
  const saveSettings = useSavingServerFn(saveStudentLetterSettings);
  const getFile = useServerFn(getStudentLetterDownload);
  const loadPrintableLetterhead = useServerFn(getPrintableLetterhead);
  const review = useSavingServerFn(reviewStudentLetter);
  useEffect(() => {
    if (initialCustomServices) setCustomServices(initialCustomServices);
  }, [initialCustomServices]);
  useEffect(() => {
    if (workspace.staff) {
      void loadTemplates()
        .then((r) => setTemplates(r.templates))
        .catch(() => setMessage("Template belum dapat dimuat."));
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
  }, [
    initialCustomServices,
    loadCustomServices,
    loadSchemes,
    loadTemplates,
    view,
    workspace.staff,
  ]);

  const activeCustomLetters = !workspace.staff
    ? groupCustomServiceTabs(customServices).activeLetters
    : [];
  const activeCustomLetter =
    activeCustomLetters.find((item) => item.slug === selectedCustomSlug) ??
    activeCustomLetters[0] ??
    null;

  async function prepare(id: string) {
    const file = await getFile({ data: { id } });
    const binary = atob(file.base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    setReady({
      id,
      blob: new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      filename: file.filename,
    });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setReady(null);
    const id = requestId ?? crypto.randomUUID();
    setRequestId(id);
    try {
      const result = await issue({ data: { request_id: id, answers } });
      setWorkspace(await reload());
      setRequestId(null);
      if (result.automatic) await prepare(result.id);
      setMessage(
        result.automatic
          ? "Surat berhasil dibuat dan siap diunduh."
          : "Pengajuan surat terkirim ke Admin untuk ditinjau.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Surat belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      await saveSettings({ data: settings });
      setWorkspace(await reload());
      setMessage("Pengaturan surat tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pengaturan belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function printPdf(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const letter = workspace.letters.find((item) => item.id === id);
      if (!letter) throw new Error("Data surat tidak ditemukan. Muat ulang halaman.");
      const { letterhead } = await loadPrintableLetterhead();
      const answers =
        letter.answers && typeof letter.answers === "object" && !Array.isArray(letter.answers)
          ? (letter.answers as Record<string, unknown>)
          : {};
      const html = buildStudentLetterPdfHtml({
        answers,
        letterhead,
        origin: window.location.origin,
        createdAt: letter.created_at,
      });
      if (!printStudentLetterPdf(html)) throw new Error("Jendela cetak tidak dapat dibuka.");
      setMessage("Pratinjau cetak dibuka. Pilih “Simpan sebagai PDF” pada tujuan printer untuk menyimpan surat PDF.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "PDF belum dapat disiapkan.");
    } finally {
      setBusy(false);
    }
  }
  async function prepareHistory(id: string) {
    setBusy(true);
    setMessage("");
    setReady(null);
    try {
      await prepare(id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unduhan belum tersedia.");
    } finally {
      setBusy(false);
    }
  }
  async function reviewManual(id: string, status: "in_review" | "rejected", file?: File) {
    let note = "";
    if (status === "rejected") {
      const answer = await promptInput("Catatan penolakan surat", {
        placeholder: "Alasan penolakan",
      });
      if (!answer) return;
      note = answer;
    }
    setBusy(true);
    setMessage("");
    try {
      let base64: string | undefined;
      if (file) {
        if (!file.name.toLowerCase().endsWith(".docx") || file.size > 10 * 1024 * 1024)
          throw new Error("Gunakan Word .docx maksimal 10 MB.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 8192)
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        base64 = btoa(binary);
      }
      await review({
        data: {
          id,
          status: file ? "approved" : status,
          note,
          ...(base64 ? { document_base64: base64 } : {}),
        },
      });
      setWorkspace(await reload());
      setMessage(
        file ? "Hasil surat sudah tersedia bagi mahasiswa." : "Status pengajuan diperbarui.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Status belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  const hasIdentity = Boolean(
    workspace.identity.name && workspace.identity.nim && workspace.identity.program,
  );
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
                        {statusLabels[letter.status as ServiceStatus] ?? letter.status}
                        {letter.admin_note && (
                          <p className="text-xs text-muted-foreground">{letter.admin_note}</p>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {letter.status === "approved" && letter.file_path ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void prepareHistory(letter.id)}
                          >
                            <Download />
                            Siapkan unduhan
                          </Button>
                        ) : (
                          "Belum tersedia"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {ready && (
              <div className="flex flex-wrap items-center gap-3 border-l-4 border-campus-gold bg-muted/40 p-4">
                <FileCheck2 className="text-primary" />
                <span className="font-medium">Surat siap diunduh</span>
                <Button onClick={() => void deliverFile(ready.blob, ready.filename)}>
                  <Download />
                  Unduh surat Word
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void printPdf(ready.id)}>
                  <Printer />
                  Cetak / Simpan PDF
                </Button>
              </div>
            )}
          </section>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FileCheck2 />
        </span>
        <h2 className="text-xl font-bold">Surat Keterangan Aktif Kuliah</h2>
      </div>
      {view !== "submissions" &&
        (workspace.staff ? (
          <>
            <section className="space-y-4 border-t pt-5">
              <h3 className="font-semibold">Pengaturan surat aktif kuliah</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                    className="size-4 rounded border"
                  />
                  Aktifkan layanan Surat Keterangan Aktif Kuliah
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Template hasil surat
                  <select
                    aria-label="Template hasil surat"
                    value={settings.template_id ?? ""}
                    onFocus={() => {
                      void loadTemplates()
                        .then((r) => setTemplates(r.templates))
                        .catch(() => setMessage("Template belum dapat dimuat."));
                      void loadSchemes()
                        .then((r) => setSchemes(r.schemes))
                        .catch(() => undefined);
                    }}
                    onChange={(e) => {
                      const tplId = e.target.value || null;
                      const tpl = templates.find((t) => t.id === tplId);
                      const linkedSchemeId =
                        tpl?.meta?.numbering_scheme_id ?? settings.numbering_scheme_id ?? null;
                      const linkedScheme = schemes.find((s) => s.id === linkedSchemeId);
                      setSettings({
                        ...settings,
                        template_id: tplId,
                        numbering_scheme_id: linkedSchemeId,
                        number_prefix:
                          !settings.number_prefix.trim() && linkedScheme
                            ? linkedScheme.code
                            : settings.number_prefix,
                        signer_name:
                          !settings.signer_name.trim() && tpl?.meta?.default_signer_name
                            ? tpl.meta.default_signer_name
                            : settings.signer_name,
                        signer_title:
                          !settings.signer_title.trim() && tpl?.meta?.default_signer_title
                            ? tpl.meta.default_signer_title
                            : settings.signer_title,
                      });
                    }}
                    className="h-10 w-full rounded-md border bg-background px-3"
                  >
                    <option value="">Tanpa template — ditinjau Admin</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.meta?.letter_type ? ` (${t.meta.letter_type})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Skema penomoran surat (dari Manajemen Penomoran)
                  <select
                    aria-label="Skema penomoran surat"
                    value={settings.numbering_scheme_id ?? ""}
                    onChange={(e) => {
                      const schemeId = e.target.value || null;
                      const scheme = schemes.find((s) => s.id === schemeId);
                      setSettings({
                        ...settings,
                        numbering_scheme_id: schemeId,
                        number_prefix: scheme ? scheme.code : settings.number_prefix,
                      });
                    }}
                    className="h-10 w-full rounded-md border bg-background px-3"
                  >
                    <option value="">Gunakan awalan nomor manual di bawah</option>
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
                      Nomor otomatis berikutnya:{" "}
                      <strong className="font-mono">
                        {(() => {
                          const found = schemes.find((s) => s.id === settings.numbering_scheme_id);
                          return found ? previewNextOutgoingNumber(found) : "—";
                        })()}
                      </strong>
                    </span>
                  )}
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Awalan nomor surat {settings.numbering_scheme_id ? "(cadangan / kode)" : ""}
                  <Input
                    value={settings.number_prefix}
                    maxLength={60}
                    onChange={(e) => setSettings({ ...settings, number_prefix: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Nama penandatangan
                  <Input
                    value={settings.signer_name}
                    maxLength={200}
                    onChange={(e) => setSettings({ ...settings, signer_name: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Jabatan penandatangan
                  <Input
                    value={settings.signer_title}
                    maxLength={200}
                    onChange={(e) => setSettings({ ...settings, signer_title: e.target.value })}
                  />
                </label>
              </div>
              <Button disabled={busy} onClick={() => void save()}>
                {busy ? <LoaderCircle className="animate-spin" /> : <Save />}Simpan pengaturan
              </Button>
            </section>
          </>
        ) : !workspace.enabled ? (
          <p role="alert" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Layanan Surat Keterangan Aktif Kuliah sedang dinonaktifkan. Hubungi Admin Fakultas untuk informasi lebih lanjut.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <dl className="grid gap-4 border-y py-4 sm:grid-cols-3">
              {[
                ["Nama mahasiswa", workspace.identity.name],
                ["NIM", workspace.identity.nim],
                ["Program studi", workspace.identity.program],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words font-medium">{value || "Belum diisi"}</dd>
                </div>
              ))}
            </dl>
            {!hasIdentity && (
              <p role="alert" className="text-sm text-destructive">
                Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {workspace.fields.map((field) => (
                <label key={field.key} className="grid gap-1.5 text-sm font-medium">
                  <span>
                    {field.label}
                    {field.required && <span className="ml-1 text-destructive">*</span>}
                  </span>
                  {field.type === "select" ? (
                    <select
                      required={field.required}
                      value={answers[field.key] ?? ""}
                      onChange={(e) => {
                        setAnswers({ ...answers, [field.key]: e.target.value });
                        setRequestId(null);
                      }}
                      className="h-10 rounded-md border bg-background px-3 text-sm font-normal"
                    >
                      <option value="">Pilih {field.label.toLowerCase()}</option>
                      {field.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "textarea" ? (
                    <textarea
                      required={field.required}
                      maxLength={5000}
                      rows={4}
                      value={answers[field.key] ?? ""}
                      onChange={(e) => {
                        setAnswers({ ...answers, [field.key]: e.target.value });
                        setRequestId(null);
                      }}
                      className="min-h-24 rounded-md border bg-background px-3 py-2 text-sm font-normal"
                    />
                  ) : (
                    <Input
                      type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
                      required={field.required}
                      maxLength={field.type === "number" ? undefined : 5000}
                      value={answers[field.key] ?? ""}
                      onChange={(e) => {
                        setAnswers({ ...answers, [field.key]: e.target.value });
                        setRequestId(null);
                      }}
                    />
                  )}
                  {field.helpText && (
                    <span className="text-xs font-normal text-muted-foreground">{field.helpText}</span>
                  )}
                </label>
              ))}
            </div>
            <Button type="submit" disabled={busy || !hasIdentity}>
              {busy ? <LoaderCircle className="animate-spin" /> : <FileCheck2 />}
              {workspace.available ? "Buat surat" : "Kirim pengajuan surat"}
            </Button>
          </form>
        ))}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {ready && (
        <div className="flex flex-wrap items-center gap-3 border-l-4 border-campus-gold bg-muted/40 p-4">
          <FileCheck2 className="text-primary" />
          <span className="font-medium">Surat siap diunduh</span>
          <Button onClick={() => void deliverFile(ready.blob, ready.filename)}>
            <Download />
            Unduh surat Word
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void printPdf(ready.id)}>
            <Printer />
            Cetak / Simpan PDF
          </Button>
        </div>
      )}
      {view !== "settings" && (
        <section className="space-y-3 border-t pt-5">
          <h3 className="font-semibold">
            {workspace.staff ? "Riwayat surat mahasiswa" : "Surat saya"}
          </h3>
          {!workspace.letters.length ? (
            <p className="py-5 text-sm text-muted-foreground">Belum ada surat aktif kuliah.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-3 text-left">Nomor surat / pengajuan</th>
                    <th className="p-3 text-left">Tanggal</th>
                    <th className="p-3 text-left">Status</th>
                    <th className="p-3 text-right">Dokumen / aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {workspace.letters.map((letter) => {
                    return (
                      <tr key={letter.id} className="border-t">
                        <td className="max-w-64 break-all p-3">{letter.letter_number}</td>
                        <td className="whitespace-nowrap p-3">
                          {new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "medium",
                            timeZone: "Asia/Makassar",
                          }).format(new Date(letter.created_at))}
                        </td>
                        <td className="p-3">
                          {statusLabels[letter.status as ServiceStatus] ?? letter.status}
                          {letter.admin_note && (
                            <p className="text-xs text-muted-foreground">{letter.admin_note}</p>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          {letter.status === "approved" && letter.file_path ? (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => void prepareHistory(letter.id)}
                            >
                              <Download />
                              Siapkan unduhan
                            </Button>
                          ) : workspace.staff &&
                            ["submitted", "in_review"].includes(letter.status) ? (
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy || letter.status === "in_review"}
                                onClick={() => void reviewManual(letter.id, "in_review")}
                              >
                                Proses
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void reviewManual(letter.id, "rejected")}
                              >
                                Tolak
                              </Button>
                              <Button asChild size="sm" variant="outline">
                                <label className="cursor-pointer">
                                  <FileUp />
                                  Unggah hasil Word
                                  <input
                                    type="file"
                                    className="sr-only"
                                    accept=".docx"
                                    disabled={busy}
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) void reviewManual(letter.id, "in_review", file);
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                              </Button>
                            </div>
                          ) : (
                            "Belum tersedia"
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
    </div>
  );
}
