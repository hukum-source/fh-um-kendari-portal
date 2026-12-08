import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileDown, FileText, LoaderCircle, Printer } from "lucide-react";
import { Button } from "./ui/button";
import { getServiceResultDownload, getServiceResultPrint } from "@/lib/service-results.functions";
import { deliverFile } from "@/lib/file-download";

export function ServiceResultDownload({
  id,
  kind,
  filePath,
}: {
  id: string;
  kind: "builtin" | "custom";
  filePath?: string | null;
}) {
  const get = useServerFn(getServiceResultDownload);
  const print = useServerFn(getServiceResultPrint);
  const [busyAction, setBusyAction] = useState<"" | "docx" | "pdf" | "print">("");
  const [error, setError] = useState("");

  const isStoredPdfOnly = Boolean(filePath && filePath.toLowerCase().endsWith(".pdf"));

  async function downloadFormat(format: "docx" | "pdf") {
    setBusyAction(format);
    setError("");
    try {
      const r = await get({ data: { id, kind, format } });
      const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      await deliverFile(
        new Blob([bytes], { type: r.mime }),
        r.filename || `hasil-layanan-${id}.${format}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hasil belum dapat diunduh.");
    } finally {
      setBusyAction("");
    }
  }

  async function printDocument() {
    setBusyAction("print");
    setError("");
    let frame: HTMLIFrameElement | null = null;
    const printWindow = window.open("", "_blank");
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const result = await print({ data: { id, kind, origin } });
      if ("pdfBase64" in result) {
        const bytes = Uint8Array.from(atob(result.pdfBase64), (value) => value.charCodeAt(0));
        const blob = new Blob([bytes], { type: "application/pdf" });
        if (printWindow) {
          const url = URL.createObjectURL(blob);
          printWindow.location.href = url;
          window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
        } else {
          await deliverFile(blob, result.filename || `hasil-layanan-${id}.pdf`);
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
      doc.write(result.html);
      doc.close();
      const images = Array.from(doc.images);
      if (images.length > 0) {
        await Promise.race([
          Promise.all(
            images.map((image) =>
              image.complete
                ? Promise.resolve()
                : new Promise<void>((resolve) => {
                    image.onload = () => resolve();
                    image.onerror = () => resolve();
                  }),
            ),
          ),
          new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
        ]);
      }
      win.focus();
      win.print();
      window.setTimeout(() => frame?.remove(), 60_000);
    } catch (e) {
      printWindow?.close();
      frame?.remove();
      setError(e instanceof Error ? e.message : "Dokumen belum dapat dicetak.");
    } finally {
      setBusyAction("");
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        {!isStoredPdfOnly && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busyAction !== ""}
            onClick={() => void downloadFormat("docx")}
          >
            {busyAction === "docx" ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <FileDown className="size-4" />
            )}
            Simpan Word
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busyAction !== ""}
          onClick={() => void downloadFormat("pdf")}
        >
          {busyAction === "pdf" ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <FileText className="size-4" />
          )}
          Simpan PDF
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busyAction !== ""}
          onClick={() => void printDocument()}
        >
          {busyAction === "print" ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Printer className="size-4" />
          )}
          Cetak
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
