import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "./ui/button";
import {
  getServiceResultDownload,
  getServiceResultPrint,
} from "@/lib/service-results.functions";
import { deliverFile } from "@/lib/file-download";

export function ServiceResultDownload({ id, kind }: { id: string; kind: "builtin" | "custom" }) {
  const get = useServerFn(getServiceResultDownload);
  const print = useServerFn(getServiceResultPrint);
  const [ready, setReady] = useState<{ blob: Blob; filename: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function printPdf() {
    setBusy(true);
    setError("");
    let frame: HTMLIFrameElement | null = null;
    const printWindow = window.open("", "_blank");
    try {
      const result = await print({ data: { id, kind } });
      if ("pdfBase64" in result) {
        const bytes = Uint8Array.from(atob(result.pdfBase64), (value) => value.charCodeAt(0));
        const blob = new Blob([bytes], { type: "application/pdf" });
        if (printWindow) {
          const url = URL.createObjectURL(blob);
          printWindow.location.href = url;
          window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
        } else {
          await deliverFile(blob, result.filename);
          setError("PDF sudah diunduh. Izinkan pop-up agar PDF dapat dibuka untuk dicetak.");
        }
        return;
      }
      printWindow?.close();
      frame = document.createElement("iframe");
      Object.assign(frame.style, {
        position: "fixed",
        width: "1px",
        height: "1px",
        opacity: "0",
        border: "0",
      });
      frame.setAttribute("aria-hidden", "true");
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      const win = frame.contentWindow;
      if (!doc || !win) throw new Error("Jendela cetak tidak tersedia.");
      doc.open();
      doc.write(result.html.replace("<head>", `<head><base href="${window.location.origin}/">`));
      doc.close();
      const images = Array.from(doc.images);
      await Promise.all(
        images.map(
          (image) =>
            image.complete
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  image.onload = () => resolve();
                  image.onerror = () => resolve();
                }),
        ),
      );
      win.focus();
      win.print();
      window.setTimeout(() => frame?.remove(), 60_000);
    } catch (e) {
      printWindow?.close();
      frame?.remove();
      setError(e instanceof Error ? e.message : "PDF belum dapat disiapkan.");
    } finally {
      setBusy(false);
    }
  }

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
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => (ready ? void deliverFile(ready.blob, ready.filename) : void prepare())}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          {ready ? "Unduh hasil" : "Siapkan hasil layanan"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void printPdf()}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          Cetak / Simpan PDF
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
