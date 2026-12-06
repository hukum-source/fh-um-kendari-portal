import { useState } from "react";
import { FileUp, LoaderCircle } from "lucide-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { uploadServiceResult } from "@/lib/service-results.functions";
import { validateResultUpload } from "@/lib/service-result-upload";

export type ResultUploadTarget = { id: string; kind: "builtin" | "custom"; label: string };
export function ServiceResultUploadDialog({
  target,
  onClose,
  onSaved,
}: {
  target: ResultUploadTarget | null;
  onClose: () => void;
  onSaved: (resultFilePath?: string) => void;
}) {
  const upload = useSavingServerFn(uploadServiceResult);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function close() {
    setFile(null);
    setError("");
    onClose();
  }
  async function save() {
    if (!target || !file) return;
    setBusy(true);
    setError("");
    try {
      validateResultUpload(file);
      const data = new FormData();
      data.set("id", target.id);
      data.set("kind", target.kind);
      data.set("file", file);
      const result = await upload({ data });
      onSaved(result?.result_file_path);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hasil belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>Unggah hasil layanan</DialogTitle>
            <DialogDescription>{target?.label}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="service-result-file">Dokumen hasil (PDF / DOCX, maks. 10 MB)</Label>
            <Input
              id="service-result-file"
              type="file"
              accept=".pdf,.docx"
              required
              disabled={busy}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              Batal
            </Button>
            <Button type="submit" disabled={busy || !file}>
              {busy ? <LoaderCircle className="animate-spin" /> : <FileUp />}Kirim hasil ke
              mahasiswa
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
