import { useState } from "react";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { supabase } from "@/integrations/supabase/client";
import {
  documentAccept,
  documentBucket,
  validateDocument,
  validateChoice,
} from "@/lib/custom-service-answers";
import { useAuthSession } from "@/lib/auth-session";
import { submitCustomServiceRequest } from "@/lib/service-catalog.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ServiceResultDownload } from "./service-result-download";
import { isActiveLetterService } from "@/lib/service-tab-groups";

type Field = {
  id: string;
  label: string;
  type:
    | "short_text"
    | "paragraph"
    | "multiple_choice"
    | "checkboxes"
    | "dropdown"
    | "date"
    | "number"
    | "file";
  required: boolean;
  options: string[];
  helpText: string;
};
type Service = { slug: string; title: string; description: string; fields: Field[] };

export function CustomServiceForm({
  service,
  onSubmitted,
  showDescription = false,
  embedded = false,
}: {
  service: Service;
  onSubmitted?: () => void;
  showDescription?: boolean;
  embedded?: boolean;
}) {
  const { session, ready } = useAuthSession();
  const submit = useSavingServerFn(submitCustomServiceRequest);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [resultId, setResultId] = useState<string | null>(null);
  function setValue(id: string, value: string | string[]) {
    setAnswers((old) => ({ ...old, [id]: value }));
  }
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const uploaded: string[] = [];
    try {
      if (!session?.user) throw new Error("Masuk untuk mengirim pengajuan.");
      const payload = { ...answers };
      for (const field of service.fields) {
        if (["multiple_choice", "checkboxes", "dropdown"].includes(field.type))
          validateChoice(field.type, field.options, payload[field.id] ?? "", field.required);
        if (field.type !== "file") continue;
        const file = files[field.id];
        if (!file) {
          if (field.required) throw new Error(`${field.label} wajib diunggah.`);
          payload[field.id] = "";
          continue;
        }
        validateDocument(file);
        const ext = file.name.split(".").pop()?.toLowerCase();
        const path = `${session.user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from(documentBucket)
          .upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (uploadError)
          throw new Error(
            "Dokumen belum dapat diunggah. Pastikan formatnya didukung dan maksimal 20 MB.",
          );
        uploaded.push(path);
        payload[field.id] = JSON.stringify({ path, name: file.name, size: file.size });
      }
      const result = await submit({ data: { slug: service.slug, answers: payload } });
      setCode(result.code);
      setResultId(result.automatic ? result.id : null);
      setFiles({});
      onSubmitted?.();
    } catch (err) {
      if (uploaded.length) await supabase.storage.from(documentBucket).remove(uploaded);
      setError(err instanceof Error ? err.message : "Pengajuan gagal dikirim.");
    } finally {
      setBusy(false);
    }
  }
  if (!ready) return <p className="mt-8 text-sm text-muted-foreground">Memeriksa sesi akun…</p>;
  if (!session?.user)
    return (
      <div className="mt-8 space-y-3">
        <p>Masuk dengan akun mahasiswa untuk mengisi formulir layanan ini.</p>
        <Button asChild>
          <a href={"/auth?service=" + encodeURIComponent(service.slug)}>Masuk untuk mengajukan</a>
        </Button>
      </div>
    );
  if (code)
    return (
      <div className={`${embedded ? "" : "mt-8 "}space-y-3 rounded-lg border bg-muted/30 p-5`}>
        <h2 className="font-semibold">
          {resultId && isActiveLetterService(service)
            ? "Surat resmi telah diterbitkan"
            : resultId
              ? "Hasil layanan tersedia"
              : "Pengajuan berhasil dikirim ke Admin"}
        </h2>
        <p className="text-sm">
          Nomor pengajuan: <strong>{code}</strong>
        </p>
        {resultId && <ServiceResultDownload id={resultId} kind="custom" />}
        {resultId && isActiveLetterService(service) && (
          <p className="text-sm text-muted-foreground">
            Unduh dokumen Word, cetak, kemudian ajukan tanda tangan pejabat fakultas. Surat ini belum
            ditandatangani secara elektronik.
          </p>
        )}
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setCode("");
            setResultId(null);
            setAnswers({});
            setFiles({});
          }}
        >
          Kirim pengajuan lain
        </Button>
      </div>
    );
  return (
    <form
      onSubmit={send}
      className={`${embedded ? "" : "mt-8 "}space-y-5 rounded-xl border bg-background p-4 sm:p-6`}
    >
      <div>
        <h2 className="text-lg font-bold">{embedded ? service.title : "Formulir Pengajuan"}</h2>
        {showDescription && service.description && (
          <p className="mt-1 text-sm text-muted-foreground">{service.description}</p>
        )}
        <p className="mt-1 text-sm text-muted-foreground">
          Isi semua pertanyaan yang bertanda wajib.
        </p>
      </div>
      {service.fields.map((f, i) => (
        <div key={f.id} className="grid gap-2">
          <Label htmlFor={"custom-" + f.id}>
            {i + 1}. {f.label}
            {f.required && <span className="text-destructive"> *</span>}
          </Label>
          {f.helpText && <p className="text-sm text-muted-foreground">{f.helpText}</p>}
          {f.type === "short_text" ? (
            <Input
              id={"custom-" + f.id}
              required={f.required}
              value={String(answers[f.id] ?? "")}
              onChange={(e) => setValue(f.id, e.target.value)}
            />
          ) : f.type === "paragraph" ? (
            <Textarea
              id={"custom-" + f.id}
              required={f.required}
              value={String(answers[f.id] ?? "")}
              onChange={(e) => setValue(f.id, e.target.value)}
            />
          ) : f.type === "date" ? (
            <Input
              id={"custom-" + f.id}
              type="date"
              required={f.required}
              value={String(answers[f.id] ?? "")}
              onChange={(e) => setValue(f.id, e.target.value)}
            />
          ) : f.type === "number" ? (
            <Input
              id={"custom-" + f.id}
              type="number"
              required={f.required}
              value={String(answers[f.id] ?? "")}
              onChange={(e) => setValue(f.id, e.target.value)}
            />
          ) : f.type === "file" ? (
            <div className="space-y-2">
              <Input
                id={"custom-" + f.id}
                type="file"
                accept={documentAccept}
                required={f.required}
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  setError("");
                  if (!file) {
                    setFiles((old) => {
                      const copy = { ...old };
                      delete copy[f.id];
                      return copy;
                    });
                    return;
                  }
                  try {
                    validateDocument(file);
                    setFiles((old) => ({ ...old, [f.id]: file }));
                  } catch (err) {
                    e.target.value = "";
                    setFiles((old) => {
                      const copy = { ...old };
                      delete copy[f.id];
                      return copy;
                    });
                    setError(err instanceof Error ? err.message : "Dokumen tidak valid.");
                  }
                }}
              />
              <p className="text-xs text-muted-foreground">
                PDF, Word, Excel, PowerPoint, TXT, RTF · Maksimal 20 MB per dokumen
              </p>
            </div>
          ) : f.type === "checkboxes" ? (
            <div className="grid gap-2">
              {f.options.map((o) => (
                <label key={o} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={((answers[f.id] as string[]) ?? []).includes(o)}
                    onChange={(e) =>
                      setValue(
                        f.id,
                        e.target.checked
                          ? [...((answers[f.id] as string[]) ?? []), o]
                          : ((answers[f.id] as string[]) ?? []).filter((x) => x !== o),
                      )
                    }
                  />
                  {o}
                </label>
              ))}
            </div>
          ) : f.type === "multiple_choice" ? (
            <div className="grid gap-2">
              {f.options.map((o) => (
                <label key={o} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`custom-${f.id}`}
                    required={f.required}
                    checked={answers[f.id] === o}
                    onChange={() => setValue(f.id, o)}
                  />
                  {o}
                </label>
              ))}
            </div>
          ) : (
            <select
              id={"custom-" + f.id}
              required={f.required}
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={String(answers[f.id] ?? "")}
              onChange={(e) => setValue(f.id, e.target.value)}
            >
              <option value="">Pilih jawaban</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Mengirim…" : "Kirim pengajuan"}
      </Button>
    </form>
  );
}
