import { useEffect, useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, Save, FileUp, Download, Trash2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUploadField } from "@/components/image-upload-field";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import {
  emptyLetterhead,
  hasLandscapeLetterhead,
  hasPortraitLetterhead,
  letterheadCss,
  documentFooterCss,
  letterheadHtml,
  type Letterhead,
  type PageOrientation,
} from "@/lib/letterhead";
import { getLetterhead, saveLetterhead } from "@/lib/letterhead.functions";
import { importWordLetterhead } from "@/lib/letterhead-word";
import { supabase } from "@/integrations/supabase/client";
import { confirmAction } from "./confirm-dialog";

type ManualFieldKey = "line1" | "line2" | "line3" | "address" | "contact";

const fields: Array<[ManualFieldKey, string, string]> = [
  ["line1", "Baris 1", "Contoh: Universitas Muhammadiyah Kendari"],
  ["line2", "Baris 2 (utama)", "Contoh: Fakultas Hukum"],
  ["line3", "Baris 3 (opsional)", "Contoh: Program Studi Ilmu Hukum"],
  ["address", "Alamat (footer)", "Alamat lengkap kantor"],
  ["contact", "No. telepon & situs web (footer)", "Telp. (0401) … · fh.umkendari.ac.id"],
];

function getManualValue(
  form: Letterhead,
  orientation: PageOrientation,
  key: ManualFieldKey,
): string {
  if (orientation === "portrait") return form[key] ?? "";
  switch (key) {
    case "line1":
      return form.landscape_line1 ?? "";
    case "line2":
      return form.landscape_line2 ?? "";
    case "line3":
      return form.landscape_line3 ?? "";
    case "address":
      return form.landscape_address ?? "";
    case "contact":
      return form.landscape_contact ?? "";
  }
}

function setManualValue(
  form: Letterhead,
  orientation: PageOrientation,
  key: ManualFieldKey,
  value: string,
): Letterhead {
  if (orientation === "portrait") return { ...form, [key]: value };
  switch (key) {
    case "line1":
      return { ...form, landscape_line1: value };
    case "line2":
      return { ...form, landscape_line2: value };
    case "line3":
      return { ...form, landscape_line3: value };
    case "address":
      return { ...form, landscape_address: value };
    case "contact":
      return { ...form, landscape_contact: value };
  }
}

export function LetterheadManager() {
  const load = useServerFn(getLetterhead);
  const save = useSavingServerFn(saveLetterhead);
  const [form, setForm] = useState<Letterhead | null>(null);
  const [editorTab, setEditorTab] = useState<PageOrientation>("portrait");
  const [previewOrientation, setPreviewOrientation] = useState<PageOrientation>("portrait");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const portraitInput = useRef<HTMLInputElement>(null);
  const landscapeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    load()
      .then((r) =>
        setForm({
          ...emptyLetterhead,
          ...r.letterhead,
          portrait_enabled: r.letterhead.portrait_enabled !== false,
          landscape_enabled: r.letterhead.landscape_enabled !== false,
        }),
      )
      .catch(() => setForm(emptyLetterhead));
  }, [load]);

  async function upload(file: File | undefined, orientation: PageOrientation) {
    if (!file || !form) return;
    setBusy(true);
    setMessage("");
    try {
      const imported = await importWordLetterhead(file);
      if (orientation === "landscape") {
        setForm({
          ...form,
          landscape_enabled: true,
          landscape_template_html: imported.template_html,
          landscape_footer_html: imported.footer_html,
          landscape_template_name: imported.template_name,
          landscape_template_path: imported.template_path,
        });
        setPreviewOrientation("landscape");
      } else {
        setForm({
          ...form,
          portrait_enabled: true,
          template_html: imported.template_html,
          footer_html: imported.footer_html,
          template_name: imported.template_name,
          template_path: imported.template_path,
        });
        setPreviewOrientation("portrait");
      }
      const orientHint =
        imported.detected_orientation !== orientation
          ? ` (Catatan: ukuran halaman Word terdeteksi ${imported.detected_orientation === "landscape" ? "Landscape" : "Portrait"}.)`
          : "";
      setMessage(
        `Template ${orientation === "landscape" ? "Landscape" : "Portrait"} dimuat.${orientHint} Periksa pratinjau, lalu simpan kop.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Template belum dapat diunggah.");
    } finally {
      setBusy(false);
      if (orientation === "landscape" && landscapeInput.current) {
        landscapeInput.current.value = "";
      } else if (portraitInput.current) {
        portraitInput.current.value = "";
      }
    }
  }

  async function reloadTemplate(orientation: PageOrientation) {
    if (!form) return;
    const path = orientation === "landscape" ? form.landscape_template_path : form.template_path;
    const name = orientation === "landscape" ? form.landscape_template_name : form.template_name;
    if (!path) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.storage.from("letter-templates").download(path);
      if (error || !data) throw new Error("Template belum dapat dibaca.");
      const imported = await importWordLetterhead(
        new File([data], name || `kop-surat-${orientation}.docx`),
        path,
      );
      if (orientation === "landscape") {
        setForm({
          ...form,
          landscape_template_html: imported.template_html,
          landscape_footer_html: imported.footer_html,
          landscape_template_name: imported.template_name,
          landscape_template_path: imported.template_path,
        });
      } else {
        setForm({
          ...form,
          template_html: imported.template_html,
          footer_html: imported.footer_html,
          template_name: imported.template_name,
          template_path: imported.template_path,
        });
      }
      setMessage(
        `Kop dan footer ${orientation === "landscape" ? "Landscape" : "Portrait"} dimuat ulang dari template. Simpan untuk menerapkannya.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Template belum dapat dibaca.");
    } finally {
      setBusy(false);
    }
  }

  if (!form) return <p className="text-sm text-muted-foreground">Memuat kop…</p>;

  async function submit() {
    if (!form) return;
    setBusy(true);
    setMessage("");
    try {
      await save({ data: form });
      setMessage(
        "Kop tersimpan. Dokumen dan ekspor layanan otomatis memakai kop & footer sesuai orientasinya.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Kop belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  const portraitEnabled = form.portrait_enabled !== false;
  const landscapeEnabled = form.landscape_enabled !== false;

  const isLandscapeTab = editorTab === "landscape";
  const activeTemplateHtml = isLandscapeTab
    ? (form.landscape_template_html ?? "")
    : (form.template_html ?? "");
  const activeTemplatePath = isLandscapeTab
    ? (form.landscape_template_path ?? "")
    : (form.template_path ?? "");
  const activeTemplateName = isLandscapeTab
    ? (form.landscape_template_name ?? "")
    : (form.template_name ?? "");
  const activeLogoUrl = isLandscapeTab ? (form.landscape_logo_url ?? "") : form.logo_url;
  const activeFileInput = isLandscapeTab ? landscapeInput : portraitInput;

  const portraitConfigured = hasPortraitLetterhead(form);
  const landscapeConfigured = hasLandscapeLetterhead(form);

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div>
        <h2 className="text-xl font-bold">Kop Surat &amp; Ekspor</h2>
        <p className="text-sm text-muted-foreground">
          Dipakai otomatis pada surat keluar, Suket Aktif, hasil layanan, bukti pengajuan, dan rekap
          layanan sesuai orientasi halaman (Portrait atau Landscape). Margin dokumen: kiri 4 cm,
          atas 4 cm, kanan 3 cm, bawah 3 cm.
        </p>
      </div>

      <div className="rounded-xl border bg-muted/30 p-4">
        <p className="text-sm font-semibold">Mode Orientasi Kop Aktif</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Anda dapat mengaktifkan mode Portrait dan Landscape secara bersamaan. Sistem akan memilih
          kop &amp; footer secara otomatis mengikuti orientasi dokumen atau ekspor layanan.
        </p>
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              aria-label="Aktifkan Mode Portrait"
              checked={portraitEnabled}
              onChange={(e) => setForm({ ...form, portrait_enabled: e.target.checked })}
              className="size-4 accent-primary"
            />
            <span>Aktifkan Mode Portrait</span>
            <span className="text-xs font-normal text-muted-foreground">
              ({portraitConfigured ? "Kop Portrait siap" : "Belum diisi"})
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              aria-label="Aktifkan Mode Landscape"
              checked={landscapeEnabled}
              onChange={(e) => setForm({ ...form, landscape_enabled: e.target.checked })}
              className="size-4 accent-primary"
            />
            <span>Aktifkan Mode Landscape</span>
            <span className="text-xs font-normal text-muted-foreground">
              ({landscapeConfigured ? "Kop Landscape siap" : "Fallback ke Portrait"})
            </span>
          </label>
        </div>
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="flex gap-2 rounded-xl border bg-muted/50 p-1.5">
            <button
              type="button"
              onClick={() => {
                setEditorTab("portrait");
                setPreviewOrientation("portrait");
              }}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                editorTab === "portrait"
                  ? "portal-gradient text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Kop Portrait {portraitEnabled ? "" : "(Nonaktif)"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditorTab("landscape");
                setPreviewOrientation("landscape");
              }}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                editorTab === "landscape"
                  ? "portal-gradient text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Kop Landscape {landscapeEnabled ? "" : "(Nonaktif)"}
            </button>
          </div>

          <div className="space-y-3 border-b pb-4">
            <Label htmlFor={isLandscapeTab ? "kop-word-landscape" : "kop-word"}>
              {isLandscapeTab
                ? "Template kop surat Landscape Word (.docx)"
                : "Template kop surat Portrait Word (.docx)"}
            </Label>
            <p className="text-xs text-muted-foreground">
              {isLandscapeTab
                ? "Dipakai otomatis saat dokumen atau ekspor laporan layanan berorientasi Landscape. Jika dikosongkan, sistem memakai kop Portrait."
                : "Dipakai otomatis saat dokumen atau bukti layanan berorientasi Portrait."}
            </p>
            <input
              id="kop-word"
              ref={portraitInput}
              type="file"
              accept=".docx"
              className="sr-only"
              onChange={(e) => void upload(e.target.files?.[0], "portrait")}
            />
            <input
              id="kop-word-landscape"
              ref={landscapeInput}
              type="file"
              accept=".docx"
              className="sr-only"
              onChange={(e) => void upload(e.target.files?.[0], "landscape")}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => activeFileInput.current?.click()}
              >
                {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}
                {isLandscapeTab ? "Unggah Word Landscape" : "Unggah template Word"}
              </Button>
              {activeTemplatePath && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    const { data, error } = await supabase.storage
                      .from("letter-templates")
                      .download(activeTemplatePath);
                    if (error || !data) {
                      setMessage("Template belum dapat diunduh.");
                      return;
                    }
                    const url = URL.createObjectURL(data);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download =
                      activeTemplateName ||
                      (isLandscapeTab ? "kop-surat-landscape.docx" : "kop-surat.docx");
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  <Download />
                  Unduh template
                </Button>
              )}
              {activeTemplateHtml && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    const promptText = isLandscapeTab
                      ? "Hapus template Word kop Landscape?"
                      : "Kembali menggunakan kop manual?";
                    if (!(await confirmAction(promptText))) return;
                    if (isLandscapeTab) {
                      setForm({
                        ...form,
                        landscape_template_html: "",
                        landscape_footer_html: "",
                        landscape_template_name: "",
                        landscape_template_path: "",
                      });
                    } else {
                      setForm({
                        ...form,
                        template_html: "",
                        footer_html: "",
                        template_name: "",
                        template_path: "",
                      });
                    }
                  }}
                >
                  <Trash2 />
                  Hapus template
                </Button>
              )}
            </div>
            {activeTemplateName && (
              <p className="break-words text-sm font-medium">{activeTemplateName}</p>
            )}
          </div>

          {!activeTemplateHtml && (
            <>
              <ImageUploadField
                id={isLandscapeTab ? "kop-logo-landscape" : "kop-logo"}
                label={isLandscapeTab ? "Logo kop Landscape (opsional)" : "Logo kop"}
                folder="home"
                value={activeLogoUrl}
                onChange={(url) =>
                  setForm(
                    isLandscapeTab
                      ? { ...form, landscape_logo_url: url }
                      : { ...form, logo_url: url },
                  )
                }
              />
              {fields.map(([k, label, ph]) => (
                <div key={`${editorTab}-${k}`} className="grid gap-1.5">
                  <Label htmlFor={`kop-${editorTab}-${k}`}>
                    {label}
                    {isLandscapeTab ? " (Landscape, opsional)" : ""}
                  </Label>
                  <Input
                    id={`kop-${editorTab}-${k}`}
                    value={getManualValue(form, editorTab, k)}
                    placeholder={ph}
                    maxLength={k === "address" || k === "contact" ? 300 : 160}
                    onChange={(e) => setForm(setManualValue(form, editorTab, k, e.target.value))}
                  />
                </div>
              ))}
            </>
          )}

          {activeTemplatePath && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void reloadTemplate(editorTab)}
            >
              <RefreshCw />
              Perbarui kop &amp; footer dari template
            </Button>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" disabled={busy} className="portal-gradient w-full sm:w-auto">
              {busy ? <LoaderCircle className="animate-spin" /> : <Save />} Simpan kop
            </Button>
            {message && (
              <p role="status" className="text-sm text-muted-foreground">
                {message}
              </p>
            )}
          </div>
        </form>

        <div className="min-w-0 xl:sticky xl:top-24 xl:self-start">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">
              Pratinjau ({previewOrientation === "landscape" ? "Landscape" : "Portrait"})
            </p>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={previewOrientation === "portrait" ? "default" : "outline"}
                onClick={() => setPreviewOrientation("portrait")}
              >
                Pratinjau Portrait
              </Button>
              <Button
                type="button"
                size="sm"
                variant={previewOrientation === "landscape" ? "default" : "outline"}
                onClick={() => setPreviewOrientation("landscape")}
              >
                Pratinjau Landscape
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card p-3 text-foreground shadow-inner sm:p-6">
            <style>
              {letterheadCss +
                documentFooterCss +
                ".letterhead-preview{position:relative;min-height:600px;padding-bottom:100px}.letterhead-preview .document-footer{position:absolute;bottom:0}"}
            </style>
            <div
              className={`letterhead-preview ${previewOrientation === "landscape" ? "min-w-[740px]" : "min-w-[520px]"}`}
              dangerouslySetInnerHTML={{
                __html: letterheadHtml(form, "", previewOrientation),
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
