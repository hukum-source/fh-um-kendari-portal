import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Eye, FileDown, FileText, LoaderCircle, Printer } from "lucide-react";
import { Button } from "./ui/button";
import {
  getServiceResultDownload,
  getServiceResultPreview,
  getServiceResultPrint,
} from "@/lib/service-results.functions";
import { deliverFile } from "@/lib/file-download";
import { printPdfBlob, printStudentLetterPdf } from "@/lib/student-letter-pdf";
import { DocumentPreviewDialog, type DocumentPreviewData } from "./document-preview-dialog";

function resolvePreviewServerFn() {
  try {
    return getServiceResultPreview;
  } catch {
    return undefined;
  }
}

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
  const previewTarget = resolvePreviewServerFn();
  const previewFn = useServerFn(previewTarget ?? getServiceResultPrint);
  const print = useServerFn(getServiceResultPrint);
  const [busyAction, setBusyAction] = useState<"" | "docx" | "pdf" | "print" | "preview">("");
  const [error, setError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<DocumentPreviewData | null>(null);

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

  async function openPreview() {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setBusyAction("preview");
    setError("");
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const res = await previewFn({ data: { id, kind, origin } });
      setPreviewData({
        title: "Hasil Layanan",
        subtitle:
          "filename" in res && typeof res.filename === "string"
            ? res.filename
            : `hasil-layanan-${id}.pdf`,
        pdfBase64: "pdfBase64" in res ? res.pdfBase64 : undefined,
        htmlPreview:
          "htmlPreview" in res
            ? res.htmlPreview
            : "html" in res && typeof res.html === "string"
              ? res.html
              : undefined,
        hasDocx: "hasDocx" in res ? Boolean(res.hasDocx) : !isStoredPdfOnly,
      });
    } catch (e) {
      setPreviewOpen(false);
      setError(e instanceof Error ? e.message : "Pratinjau hasil belum dapat dimuat.");
    } finally {
      setPreviewLoading(false);
      setBusyAction("");
    }
  }

  async function printDocument() {
    setBusyAction("print");
    setError("");
    try {
      const result = await print({ data: { id, kind } });
      if ("pdfBase64" in result && result.pdfBase64) {
        const bytes = Uint8Array.from(atob(result.pdfBase64), (value) => value.charCodeAt(0));
        const blob = new Blob([bytes], { type: "application/pdf" });
        const printed = printPdfBlob(blob);
        if (!printed) {
          await deliverFile(
            blob,
            ("filename" in result && result.filename) || `hasil-layanan-${id}.pdf`,
          );
          setError("PDF sudah diunduh untuk dicetak.");
        }
        return;
      }
      if ("html" in result && result.html) {
        const ok = await printStudentLetterPdf(result.html);
        if (!ok) throw new Error("Jendela cetak tidak tersedia.");
        return;
      }
      throw new Error("Dokumen belum tersedia untuk dicetak.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dokumen belum dapat dicetak.");
    } finally {
      setBusyAction("");
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busyAction !== ""}
          onClick={() => void openPreview()}
        >
          {busyAction === "preview" ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Eye className="size-4" />
          )}
          Pratinjau
        </Button>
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
      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        preview={previewData}
        loading={previewLoading}
        busy={busyAction !== ""}
        onSavePdf={() => void downloadFormat("pdf")}
        onPrint={() => void printDocument()}
        onDownloadWord={previewData?.hasDocx ? () => void downloadFormat("docx") : undefined}
      />
    </div>
  );
}
