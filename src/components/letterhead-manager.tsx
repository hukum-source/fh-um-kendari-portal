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
  letterheadCss,
  documentFooterCss,
  letterheadHtml,
  type Letterhead,
} from "@/lib/letterhead";
import { getLetterhead, saveLetterhead } from "@/lib/letterhead.functions";
import { importWordLetterhead } from "@/lib/letterhead-word";
import { supabase } from "@/integrations/supabase/client";
import { confirmAction } from "./confirm-dialog";

const fields: Array<["line1" | "line2" | "line3" | "address" | "contact", string, string]> = [
  ["line1", "Baris 1", "Contoh: Universitas Muhammadiyah Kendari"],
  ["line2", "Baris 2 (utama)", "Contoh: Fakultas Hukum"],
  ["line3", "Baris 3 (opsional)", "Contoh: Program Studi Ilmu Hukum"],
  ["address", "Alamat (footer tengah bawah)", "Alamat lengkap kantor"],
  ["contact", "No. telepon & situs web (tengah bawah)", "Telp. (0401) … · fh.umkendari.ac.id"],
];

export function LetterheadManager() {
  const load = useServerFn(getLetterhead);
  const save = useSavingServerFn(saveLetterhead);
  const [form, setForm] = useState<Letterhead | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  async function upload(file: File | undefined) {
    if (!file || !form) return;
    setBusy(true);
    setMessage("");
    try {
      const imported = await importWordLetterhead(file);
      setForm({ ...form, ...imported });
      setMessage(
        "Template dimuat. Periksa pratinjau, lalu simpan kop. Tata letak Word yang rumit mungkin berubah.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Template belum dapat diunggah.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  useEffect(() => {
    load()
      .then((r) => setForm(r.letterhead))
      .catch(() => setForm(emptyLetterhead));
  }, [load]);
  async function reloadTemplate() {
    if (!form?.template_path) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.storage
        .from("letter-templates")
        .download(form.template_path);
      if (error || !data) throw new Error("Template belum dapat dibaca.");
      const imported = await importWordLetterhead(
        new File([data], form.template_name || "kop-surat.docx"),
        form.template_path,
      );
      setForm({ ...form, ...imported });
      setMessage("Kop dan footer dimuat dari template. Simpan untuk menerapkannya.");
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
      setMessage("Kop tersimpan. Semua ekspor layanan dan surat memakai kop ini.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Kop belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="min-w-0 space-y-5 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div>
        <h2 className="text-xl font-bold">Kop Surat & Ekspor</h2>
        <p className="text-sm text-muted-foreground">
          Dipakai pada cetak/PDF layanan mahasiswa, bukti pengajuan, dan surat. Margin dokumen: kiri
          4 cm, atas 4 cm, kanan 3 cm, bawah 3 cm.
        </p>
      </div>
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <form
          className="grid min-w-0 gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-3 border-b pb-4">
            <Label htmlFor="kop-word">Template kop surat Word (.docx)</Label>
            <input
              id="kop-word"
              ref={input}
              type="file"
              accept=".docx"
              className="sr-only"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}Unggah template Word
              </Button>
              {form.template_path && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    const { data, error } = await supabase.storage
                      .from("letter-templates")
                      .download(form.template_path ?? "");
                    if (error || !data) {
                      setMessage("Template belum dapat diunduh.");
                      return;
                    }
                    const url = URL.createObjectURL(data);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = form.template_name || "kop-surat.docx";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  <Download />
                  Unduh template
                </Button>
              )}
              {form.template_html && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    if (await confirmAction("Kembali menggunakan kop manual?"))
                      setForm({
                        ...form,
                        template_html: "",
                        footer_html: "",
                        template_name: "",
                        template_path: "",
                      });
                  }}
                >
                  <Trash2 />
                  Hapus template
                </Button>
              )}
            </div>
            {form.template_name && (
              <p className="break-words text-sm font-medium">{form.template_name}</p>
            )}
          </div>
          {!form.template_html && (
            <>
              <ImageUploadField
                id="kop-logo"
                label="Logo kop"
                folder="home"
                value={form.logo_url}
                onChange={(url) => setForm({ ...form, logo_url: url })}
              />
              {fields.map(([k, label, ph]) => (
                <div key={k} className="grid gap-1.5">
                  <Label htmlFor={`kop-${k}`}>{label}</Label>
                  <Input
                    id={`kop-${k}`}
                    value={form[k]}
                    placeholder={ph}
                    maxLength={k === "address" || k === "contact" ? 300 : 160}
                    onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                  />
                </div>
              ))}
            </>
          )}
          {form.template_path && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void reloadTemplate()}
            >
              <RefreshCw />
              Perbarui kop & footer dari template
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-3">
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
          <p className="mb-2 text-sm font-semibold">Pratinjau</p>
          <div className="overflow-x-auto rounded-xl border bg-card p-3 text-foreground shadow-inner sm:p-6">
            <style>
              {letterheadCss +
                documentFooterCss +
                ".letterhead-preview{position:relative;min-height:600px;padding-bottom:100px}.letterhead-preview .document-footer{position:absolute;bottom:0}"}
            </style>
            <div
              className="letterhead-preview min-w-[520px]"
              dangerouslySetInnerHTML={{ __html: letterheadHtml(form) }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
