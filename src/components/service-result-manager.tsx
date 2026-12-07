import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileUp, Save, LoaderCircle } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { LetterTemplates } from "./letter-templates";
import {
  getResultTemplateSettings,
  saveResultTemplateSettings,
} from "@/lib/service-results.functions";
import { saveLetterTemplate } from "@/lib/letters.functions";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { extractFields } from "@/lib/letter-template";
import {
  automaticResultKeys,
  emptyResultSettings,
  type ResultSettings,
} from "@/lib/service-result-schema";
import { supabase } from "@/integrations/supabase/client";
type Data = Awaited<ReturnType<typeof getResultTemplateSettings>>;
export function ServiceResultManager() {
  const load = useServerFn(getResultTemplateSettings),
    save = useSavingServerFn(saveResultTemplateSettings),
    saveTemplate = useSavingServerFn(saveLetterTemplate);
  const [data, setData] = useState<Data | null>(null),
    [service, setService] = useState("validasi_jurnal"),
    [value, setValue] = useState<ResultSettings>(emptyResultSettings),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    void load()
      .then((r) => {
        setData(r);
        setValue(
          r.settings.find((s) => s.service === "validasi_jurnal")?.value ?? emptyResultSettings,
        );
      })
      .catch(() => setError("Template hasil belum dapat dimuat."));
  }, [load]);
  const active = data?.services.find((s) => s.key === service);
  const template = data?.templates.find((t) => t.id === value.template_id);
  function selectService(key: string) {
    setService(key);
    setValue(data?.settings.find((s) => s.service === key)?.value ?? emptyResultSettings);
    setError("");
    setMessage("");
  }
  function selectTemplate(id: string) {
    const t = data?.templates.find((t) => t.id === id);
    const mapping = Object.fromEntries(
      (t?.fields ?? [])
        .filter((f) => active?.fields.some((s) => s.key === f.key))
        .map((f) => [f.key, f.key]),
    );
    setValue({ ...value, template_id: id || null, field_mapping: mapping, constants: {} });
  }
  async function persist() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await save({ data: { service, value } });
      const r = await load();
      setData(r);
      setMessage(
        value.template_id
          ? "Template hasil tersimpan; pengajuan berikutnya selesai otomatis."
          : "Tanpa template hasil, pengajuan diteruskan ke Admin.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pengaturan belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function setupJournalTemplate() {
    setBusy(true);
    setError("");
    let path = "";
    try {
      const response = await fetch("/downloads/template-suket-validasi-jurnal.docx");
      if (!response.ok) throw new Error("Template belum dapat diunduh.");
      const blob = await response.blob(),
        fields = extractFields(await blob.arrayBuffer());
      path = `${crypto.randomUUID()}.docx`;
      const up = await supabase.storage.from("letter-templates").upload(path, blob, {
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      if (up.error) throw new Error("Template belum dapat diunggah.");
      const saved = await saveTemplate({
        data: { name: "Suket Validasi Jurnal", file_path: path, fields },
      });
      setData(await load());
      setService("validasi_jurnal");
      setValue({
        ...emptyResultSettings,
        template_id: saved.id,
        field_mapping: Object.fromEntries(
          fields
            .filter((f) =>
              ["nama_jurnal", "peringkat", "issn", "terbitan", "url_artikel"].includes(f.key),
            )
            .map((f) => [f.key, f.key]),
        ),
      });
      setMessage(
        "Template Validasi Jurnal tersedia. Lengkapi penandatangan dan simpan pengaturan.",
      );
    } catch (e) {
      if (path) await supabase.storage.from("letter-templates").remove([path]);
      setError(e instanceof Error ? e.message : "Template belum dapat disiapkan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5 border-t pt-5">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <a
            href="/downloads/template-suket-validasi-jurnal.docx"
            download="template-suket-validasi-jurnal.docx"
          >
            <Download />
            Unduh template Validasi Jurnal
          </a>
        </Button>
        <Button disabled={busy} variant="outline" onClick={() => void setupJournalTemplate()}>
          <FileUp />
          Gunakan template Validasi Jurnal
        </Button>
      </div>
      {data && (
        <>
          <LetterTemplates
            templates={data.templates}
            onChange={() => {
              void load().then(setData);
            }}
          />
          <label className="grid gap-1.5 text-sm font-medium">
            Layanan untuk template hasil
            <select
              aria-label="Layanan untuk template hasil"
              className="h-10 rounded-md border bg-background px-3"
              value={service}
              onChange={(e) => selectService(e.target.value)}
            >
              {data.services.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
              Template hasil layanan
              <select
                aria-label="Template hasil layanan"
                value={value.template_id ?? ""}
                className="h-10 rounded-md border bg-background px-3"
                onChange={(e) => selectTemplate(e.target.value)}
              >
                <option value="">Tanpa template — ditinjau Admin</option>
                {data.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            {value.template_id && (
              <>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Skema nomor surat dari Manajemen Surat
                  <select
                    aria-label="Skema nomor surat hasil layanan"
                    value={value.numbering_scheme_id ?? ""}
                    className="h-10 rounded-md border bg-background px-3"
                    onChange={(e) =>
                      setValue({ ...value, numbering_scheme_id: e.target.value || null })
                    }
                  >
                    <option value="">Pilih skema penomoran</option>
                    {(data?.numberingSchemes ?? []).map((scheme) => (
                      <option key={scheme.id} value={scheme.id}>
                        {scheme.name} — {scheme.letter_type}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-muted-foreground">
                    Nomor hasil akan mengikuti nomor urut dan pola resmi yang dikelola pada
                    Manajemen Surat.
                  </span>
                </label>
                <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                  Awalan nomor cadangan (untuk konfigurasi lama)
                  <Input
                    value={value.number_prefix}
                    maxLength={60}
                    onChange={(e) => setValue({ ...value, number_prefix: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Penandatangan hasil
                  <Input
                    value={value.signer_name}
                    maxLength={200}
                    onChange={(e) => setValue({ ...value, signer_name: e.target.value })}
                  />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Jabatan penandatangan hasil
                  <Input
                    value={value.signer_title}
                    maxLength={200}
                    onChange={(e) => setValue({ ...value, signer_title: e.target.value })}
                  />
                </label>
              </>
            )}
          </div>
          {template && (
            <div className="space-y-3">
              <h4 className="font-semibold">Sumber isian template</h4>
              {template.fields
                .filter((f) => !automaticResultKeys.includes(f.key))
                .map((f) => (
                  <div key={f.key} className="grid gap-2 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm font-medium">
                      {f.label}
                      <select
                        aria-label={`Sumber ${f.label}`}
                        value={
                          value.field_mapping[f.key] ??
                          (Object.hasOwn(value.constants, f.key) ? "__constant" : "")
                        }
                        className="h-10 rounded-md border bg-background px-3"
                        onChange={(e) => {
                          const mapping = { ...value.field_mapping },
                            constants = { ...value.constants };
                          delete mapping[f.key];
                          delete constants[f.key];
                          if (e.target.value === "__constant") constants[f.key] = "";
                          else if (e.target.value) mapping[f.key] = e.target.value;
                          setValue({ ...value, field_mapping: mapping, constants });
                        }}
                      >
                        <option value="">Pilih sumber isian</option>
                        {active?.fields.map((field) => (
                          <option key={field.key} value={field.key}>
                            {field.label}
                          </option>
                        ))}
                        <option value="__constant">Nilai tetap / kosong</option>
                      </select>
                    </label>
                    {Object.hasOwn(value.constants, f.key) && (
                      <label className="grid gap-1.5 text-sm font-medium">
                        Nilai {f.label}
                        <Input
                          value={value.constants[f.key] ?? ""}
                          maxLength={5000}
                          onChange={(e) =>
                            setValue({
                              ...value,
                              constants: { ...value.constants, [f.key]: e.target.value },
                            })
                          }
                        />
                      </label>
                    )}
                  </div>
                ))}
            </div>
          )}
          <Button disabled={busy} onClick={() => void persist()}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Save />}Simpan template hasil
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-primary">
          {message}
        </p>
      )}
    </div>
  );
}
