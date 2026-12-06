import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "./ui/button";
import { getServiceResultDownload } from "@/lib/service-results.functions";
import { deliverFile } from "@/lib/file-download";
export function ServiceResultDownload({ id, kind }: { id: string; kind: "builtin" | "custom" }) {
  const get = useServerFn(getServiceResultDownload);
  const [ready, setReady] = useState<{ blob: Blob; filename: string } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function prepare() {
    setBusy(true);
    setError("");
    try {
      const r = await get({ data: { id, kind } });
      const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      setReady({ blob: new Blob([bytes], { type: r.mime }), filename: r.filename });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hasil belum dapat diunduh.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => (ready ? void deliverFile(ready.blob, ready.filename) : void prepare())}
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
        {ready ? "Unduh hasil" : "Siapkan hasil layanan"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
