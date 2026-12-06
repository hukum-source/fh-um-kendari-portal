import { useRef, useState } from "react";
import { FileUp, LoaderCircle, RefreshCw, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/confirm-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { autoFields, extractTemplateOverview } from "@/lib/letter-template";
import {
  deleteLetterTemplate,
  saveLetterTemplate,
  updateLetterTemplateConfig,
} from "@/lib/letters.functions";
import {
  previewNextOutgoingNumber,
  type ConfiguredTemplateField,
  type OutgoingNumberingScheme,
  type TemplateFieldType,
  type TemplateMeta,
} from "@/lib/outgoing-letter-config";

export type LetterTemplate = {
  id: string;
  name: string;
  file_path: string;
  fields: ConfiguredTemplateField[];
  meta?: TemplateMeta;
};

type TemplateDraft = {
  id?: string;
  name: string;
  file?: File;
  file_path?: string;
  fields: ConfiguredTemplateField[];
  detectedAutoKeys: string[];
  meta: TemplateMeta;
};

const FIELD_TYPE_LABELS: Record<TemplateFieldType, string> = {
  text: "Teks singkat",
  textarea: "Paragraf / panjang",
  date: "Tanggal",
  number: "Angka",
  select: "Pilihan (Dropdown)",
};

const EMPTY_META: TemplateMeta = {
  letter_type: "",
  numbering_scheme_id: null,
  default_subject: "",
  default_signer_name: "",
  default_signer_title: "",
};

export function LetterTemplates({
  templates,
  numberingSchemes = [],
  onChange,
}: {
  templates: LetterTemplate[];
  numberingSchemes?: OutgoingNumberingScheme[];
  onChange: (t: LetterTemplate[]) => void;
}) {
  const save = useSavingServerFn(saveLetterTemplate);
  const updateConfig = useSavingServerFn(updateLetterTemplateConfig);
  const remove = useSavingServerFn(deleteLetterTemplate);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<TemplateDraft | null>(null);

  async function inspectUpload(file: File | undefined) {
    if (!file) return;
    setMessage("");
    if (!file.name.toLowerCase().endsWith(".docx") || file.size > 10 * 1024 * 1024) {
      setMessage("Gunakan file Word .docx, maksimal 10 MB.");
      return;
    }
    const title = name.trim() || file.name.replace(/\.docx$/i, "");
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      let overview: ReturnType<typeof extractTemplateOverview>;
      try {
        overview = extractTemplateOverview(buffer);
      } catch {
        throw new Error("File Word tidak dapat dibaca. Simpan ulang sebagai .docx.");
      }
      const fields: ConfiguredTemplateField[] = overview.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: "text",
        required: true,
        options: [],
        enabled: true,
        helpText: "",
      }));
      setDraft({
        name: title,
        file,
        fields,
        detectedAutoKeys: overview.detectedAutoKeys,
        meta: { ...EMPTY_META },
      });
      setMessage(
        `Template "${title}" berhasil diurai: ditemukan ${fields.length} kolom isian dan ${overview.detectedAutoKeys.length} tag otomatis. Tentukan kolom input di bawah lalu simpan.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Template belum dapat dibaca.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function openConfigureExisting(t: LetterTemplate) {
    setMessage("");
    setDraft({
      id: t.id,
      name: t.name,
      file_path: t.file_path,
      fields: t.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type ?? "text",
        required: f.required ?? false,
        options: f.options ?? [],
        enabled: f.enabled !== false,
        helpText: f.helpText ?? "",
      })),
      detectedAutoKeys: [],
      meta: { ...EMPTY_META, ...(t.meta ?? {}) },
    });
  }

  async function reparseExistingDocx() {
    if (!draft?.file_path) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.storage
        .from("letter-templates")
        .download(draft.file_path);
      if (error || !data) throw new Error("Berkas template tidak ditemukan.");
      const overview = extractTemplateOverview(await data.arrayBuffer());
      const existingByKey = new Map(draft.fields.map((f) => [f.key, f]));
      const merged: ConfiguredTemplateField[] = overview.fields.map((f) => {
        const old = existingByKey.get(f.key);
        return (
          old ?? {
            key: f.key,
            label: f.label,
            type: "text",
            required: true,
            options: [],
            enabled: true,
            helpText: "",
          }
        );
      });
      setDraft({
        ...draft,
        fields: merged,
        detectedAutoKeys: overview.detectedAutoKeys,
      });
      setMessage(
        `Urai ulang berhasil: ${merged.length} kolom isian dan ${overview.detectedAutoKeys.length} tag otomatis terdeteksi.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Template belum dapat diurai ulang.");
    } finally {
      setBusy(false);
    }
  }

  async function commitDraft() {
    if (!draft) return;
    const cleanName = draft.name.trim();
    if (cleanName.length < 2) {
      setMessage("Nama template minimal 2 karakter.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (draft.id) {
        await updateConfig({
          data: {
            id: draft.id,
            name: cleanName,
            fields: draft.fields,
            meta: draft.meta,
          },
        });
        const updated: LetterTemplate = {
          id: draft.id,
          name: cleanName,
          file_path: draft.file_path ?? "",
          fields: draft.fields,
          meta: draft.meta,
        };
        onChange(
          templates
            .map((t) => (t.id === draft.id ? updated : t))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
        setDraft(null);
        setMessage(`Konfigurasi template "${cleanName}" diperbarui.`);
      } else if (draft.file) {
        const path = `${crypto.randomUUID()}.docx`;
        const { error } = await supabase.storage.from("letter-templates").upload(path, draft.file, {
          contentType:
            draft.file.type ||
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        if (error) throw new Error("Template belum dapat diunggah.");
        const res = await save({
          data: {
            name: cleanName,
            file_path: path,
            fields: draft.fields,
            meta: draft.meta,
          },
        });
        const created: LetterTemplate = {
          id: res.id,
          name: cleanName,
          file_path: path,
          fields: draft.fields,
          meta: res.meta ?? draft.meta,
        };
        onChange([...templates, created].sort((a, b) => a.name.localeCompare(b.name)));
        setName("");
        setDraft(null);
        setMessage(
          `Template "${cleanName}" tersimpan dengan ${draft.fields.filter((f) => f.enabled !== false).length} kolom input aktif.`,
        );
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Template belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  function updateDraftField(idx: number, patch: Partial<ConfiguredTemplateField>) {
    if (!draft) return;
    setDraft({
      ...draft,
      fields: draft.fields.map((field, i) => (i === idx ? { ...field, ...patch } : field)),
    });
  }

  async function del(t: LetterTemplate) {
    if (
      !(await confirmAction(`Hapus template "${t.name}"?`, {
        description: "Surat yang sudah dibuat tetap tersimpan.",
      }))
    )
      return;
    try {
      await remove({ data: { id: t.id } });
      onChange(templates.filter((x) => x.id !== t.id));
      if (draft?.id === t.id) setDraft(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Template belum dapat dihapus.");
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-6">
      <h3 className="font-semibold">Template &amp; Pengurai Isian Surat (.docx)</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Unggah file Word (.docx) dengan tag{" "}
        <code className="rounded bg-muted px-1">{"{{nama_isian}}"}</code>. Sistem mengurai seluruh
        isian sehingga Anda dapat menentukan jenis kolom input, kewajiban isi, serta jenis penomoran
        surat keluar per template. Tag otomatis:{" "}
        {Object.keys(autoFields)
          .map((k) => `{{${k}}}`)
          .join(", ")}
        .
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={160}
          placeholder="Nama template (opsional)"
          className="max-w-xs"
          aria-label="Nama template"
        />
        <input
          ref={input}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="sr-only"
          id="tpl-file"
          onChange={(e) => void inspectUpload(e.target.files?.[0])}
        />
        <Button type="button" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />} Unggah &amp; urai template
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {message}
        </p>
      )}

      {draft && (
        <div className="mt-4 space-y-4 rounded-xl border border-campus-gold/50 bg-campus-gold/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold">
                {draft.id ? `Pengaturan Kolom Input: ${draft.name}` : `Hasil Urai Template Baru`}
              </h4>
              <p className="text-xs text-muted-foreground">
                Tentukan data apa saja yang perlu diisi melalui kolom input saat membuat surat.
              </p>
            </div>
            {draft.id && draft.file_path && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void reparseExistingDocx()}
              >
                <RefreshCw className="size-3.5" />
                Urai ulang .docx
              </Button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid gap-1 text-xs font-medium">
              Nama template
              <Input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                maxLength={160}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              Jenis surat default
              <Input
                value={draft.meta.letter_type ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, meta: { ...draft.meta, letter_type: e.target.value } })
                }
                placeholder="Mis. Surat Keterangan"
                maxLength={120}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              Jenis penomoran surat keluar (otomatis)
              <select
                value={draft.meta.numbering_scheme_id ?? ""}
                onChange={(e) => {
                  const selectedId = e.target.value || null;
                  const prevScheme = numberingSchemes.find(
                    (s) => s.id === draft.meta.numbering_scheme_id,
                  );
                  const scheme = numberingSchemes.find((s) => s.id === selectedId);
                  const shouldSyncType =
                    !draft.meta.letter_type ||
                    (prevScheme && draft.meta.letter_type === prevScheme.letter_type);
                  setDraft({
                    ...draft,
                    meta: {
                      ...draft.meta,
                      numbering_scheme_id: selectedId,
                      letter_type: shouldSyncType
                        ? (scheme?.letter_type ?? "")
                        : draft.meta.letter_type,
                    },
                  });
                }}
                className="h-9 rounded-md border bg-background px-3 text-sm font-normal"
              >
                <option value="">Tidak ditentukan</option>
                {numberingSchemes
                  .filter((s) => s.is_active)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.code}) — {previewNextOutgoingNumber(s)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-medium">
              Default perihal (opsional)
              <Input
                value={draft.meta.default_subject ?? ""}
                onChange={(e) =>
                  setDraft({ ...draft, meta: { ...draft.meta, default_subject: e.target.value } })
                }
                placeholder="Mis. Surat Keterangan Aktif Mengajar"
                maxLength={300}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              Default nama penandatangan
              <Input
                value={draft.meta.default_signer_name ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    meta: { ...draft.meta, default_signer_name: e.target.value },
                  })
                }
                maxLength={200}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium">
              Default jabatan penandatangan
              <Input
                value={draft.meta.default_signer_title ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    meta: { ...draft.meta, default_signer_title: e.target.value },
                  })
                }
                placeholder="Mis. Dekan Fakultas Hukum"
                maxLength={200}
              />
            </label>
          </div>

          {draft.detectedAutoKeys.length > 0 && (
            <div className="rounded-lg border bg-background/80 p-2.5 text-xs">
              <span className="font-medium">Tag otomatis terdeteksi di file: </span>
              {draft.detectedAutoKeys.map((k) => (
                <code key={k} className="mr-1.5 rounded bg-muted px-1.5 py-0.5">
                  {`{{${k}}}`}
                </code>
              ))}
            </div>
          )}

          {draft.fields.length === 0 ? (
            <p className="rounded-lg border border-dashed bg-background/70 p-3 text-xs text-muted-foreground">
              Tidak ada placeholder khusus tambahan di template ini (hanya tag otomatis atau teks
              statis).
            </p>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold">
                Kolom Input Data Hasil Uraian ({draft.fields.length}):
              </p>
              {draft.fields.map((field, idx) => (
                <div
                  key={field.key}
                  className="grid gap-2.5 rounded-lg border bg-background p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-3">
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={field.enabled !== false}
                        onChange={(e) => updateDraftField(idx, { enabled: e.target.checked })}
                        className="size-4 rounded border"
                      />
                      <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                        {`{{${field.key}}}`}
                      </code>
                    </label>
                  </div>
                  <label className="grid gap-1 text-xs font-medium sm:col-span-3">
                    Label kolom input
                    <Input
                      value={field.label}
                      onChange={(e) => updateDraftField(idx, { label: e.target.value })}
                      maxLength={120}
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-medium sm:col-span-3">
                    Tipe kolom
                    <select
                      value={field.type ?? "text"}
                      onChange={(e) =>
                        updateDraftField(idx, { type: e.target.value as TemplateFieldType })
                      }
                      className="h-9 rounded-md border bg-background px-2 text-xs font-normal"
                    >
                      {Object.entries(FIELD_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 pb-2 text-xs font-medium sm:col-span-3">
                    <input
                      type="checkbox"
                      checked={Boolean(field.required)}
                      onChange={(e) => updateDraftField(idx, { required: e.target.checked })}
                      className="size-4 rounded border"
                    />
                    Wajib diisi
                  </label>
                  {field.type === "select" && (
                    <label className="grid gap-1 text-xs font-medium sm:col-span-6">
                      Opsi pilihan (pisahkan dengan koma)
                      <Input
                        value={(field.options ?? []).join(", ")}
                        onChange={(e) =>
                          updateDraftField(idx, {
                            options: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="Mis. Aktif, Cuti Akademik, Lulus"
                      />
                    </label>
                  )}
                  <label
                    className={`grid gap-1 text-xs font-medium ${field.type === "select" ? "sm:col-span-6" : "sm:col-span-12"}`}
                  >
                    Petunjuk isian (opsional)
                    <Input
                      value={field.helpText ?? ""}
                      onChange={(e) => updateDraftField(idx, { helpText: e.target.value })}
                      placeholder="Contoh atau format pengisian…"
                      maxLength={240}
                    />
                  </label>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={() => void commitDraft()}>
              {busy ? "Menyimpan…" : "Simpan template & kolom input"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
              Batal
            </Button>
          </div>
        </div>
      )}

      {templates.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Belum ada template.</p>
      ) : (
        <ul className="mt-3 divide-y rounded-xl border">
          {templates.map((t) => {
            const activeFields = t.fields.filter((f) => f.enabled !== false);
            const linkedScheme = t.meta?.numbering_scheme_id
              ? numberingSchemes.find((s) => s.id === t.meta?.numbering_scheme_id)
              : undefined;
            return (
              <li key={t.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium">{t.name}</p>
                    {t.meta?.letter_type && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                        {t.meta.letter_type}
                      </span>
                    )}
                    {linkedScheme ? (
                      <span className="rounded-full bg-campus-gold/20 px-2 py-0.5 text-[11px] font-medium text-foreground">
                        Nomor: {linkedScheme.name} ({linkedScheme.code})
                      </span>
                    ) : (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        Belum terhubung penomoran
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {activeFields.length
                      ? `${activeFields.length} kolom: ${activeFields.map((f) => f.label).join(", ")}`
                      : "Tanpa isian tambahan"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Urai & atur kolom input template"
                    aria-label={`Atur kolom template ${t.name}`}
                    onClick={() => void openConfigureExisting(t)}
                  >
                    <SlidersHorizontal className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Hapus template ${t.name}`}
                    onClick={() => void del(t)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
