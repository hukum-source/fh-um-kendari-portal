import { useRef, useState } from "react";
import { FileUp, LoaderCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmAction } from "@/components/confirm-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { autoFields, extractFields } from "@/lib/letter-template";
import { deleteLetterTemplate, saveLetterTemplate } from "@/lib/letters.functions";

export type LetterTemplate = {
  id: string;
  name: string;
  file_path: string;
  fields: Array<{ key: string; label: string }>;
};

export function LetterTemplates({
  templates,
  onChange,
}: {
  templates: LetterTemplate[];
  onChange: (t: LetterTemplate[]) => void;
}) {
  const save = useSavingServerFn(saveLetterTemplate);
  const remove = useSavingServerFn(deleteLetterTemplate);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function upload(file: File | undefined) {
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
      let fields;
      try {
        fields = extractFields(buffer);
      } catch {
        throw new Error("File Word tidak dapat dibaca. Simpan ulang sebagai .docx.");
      }
      const path = `${crypto.randomUUID()}.docx`;
      const { error } = await supabase.storage.from("letter-templates").upload(path, file, {
        contentType:
          file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      if (error) throw new Error("Template belum dapat diunggah.");
      const res = await save({ data: { name: title, file_path: path, fields } });
      onChange(
        [...templates, { id: res.id, name: title, file_path: path, fields }].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      );
      setName("");
      setMessage(`Template "${title}" tersimpan dengan ${fields.length} isian.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Template belum dapat diunggah.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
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
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Template belum dapat dihapus.");
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-6">
      <h3 className="font-semibold">Template surat</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Unggah file Word (.docx). Tulis isian yang dibutuhkan dengan kurung kurawal ganda, misalnya{" "}
        <code className="rounded bg-muted px-1">{"{{nama_mahasiswa}}"}</code> atau{" "}
        <code className="rounded bg-muted px-1">{"{{nim}}"}</code>. Formulir surat akan otomatis
        menampilkan isian tersebut. Isian otomatis:{" "}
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
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        <Button type="button" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />} Unggah template
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {templates.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Belum ada template.</p>
      ) : (
        <ul className="mt-3 divide-y rounded-xl border">
          {templates.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{t.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {t.fields.length
                    ? t.fields.map((f) => f.label).join(", ")
                    : "Tanpa isian tambahan"}
                </p>
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Hapus template ${t.name}`}
                onClick={() => void del(t)}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
