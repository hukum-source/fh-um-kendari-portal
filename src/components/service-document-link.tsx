import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCustomServiceDocument } from "@/lib/service-catalog.functions";
import { readDocument } from "@/lib/custom-service-answers";
import { payloadBlob } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";

export function ServiceDocumentLink({ value }: { value: string }) {
  const document = readDocument(value);
  const get = useServerFn(getCustomServiceDocument);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function download() {
    if (!document) return;
    setBusy(true);
    setError("");
    try {
      const result = await get({ data: { path: document.path } });
      await deliverFile(payloadBlob(result), document.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dokumen belum dapat dibuka.");
    } finally {
      setBusy(false);
    }
  }
  if (!document) return <span className="break-words text-sm">{value || "—"}</span>;
  return (
    <div className="space-y-1">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void download()}
        className="h-auto max-w-full py-2"
      >
        <span className="shrink-0">
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
        </span>
        <span className="min-w-0 break-all text-left">{document.name}</span>
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
