import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Eye, FileDown, LoaderCircle, Printer } from "lucide-react";
import { Button } from "./ui/button";
import {
  getServiceResultDownload,
  getServiceResultPreview,
  getServiceResultPrint,
} from "@/lib/service-results.functions";
import { deliverFile } from "@/lib/file-download";
import { printPdfBlob, printStudentLetterPdf } from "@/lib/student-letter-pdf";
import { DocumentPreviewDialog, type DocumentPreviewData } from "./document-preview-dialog";

export function ServiceResultDownload({ id, kind }: { id: string; kind: "builtin" | "custom" }) {
  const get = useServerFn(getServiceResultDownload);
  const previewFn = useServerFn(getServiceResultPreview);
  const print = useServerFn(getServiceResultPrint);
  const [busy, setBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<DocumentPreviewData | null>(null);
  const [error, setError] = useState("");

  async function printDocument() {
    setBusy(true);
    setError("");
    try {
      const result = await print({ data: { id, kind } });
      if ("pdfBase64" in result && result.pdfBase64) {
        const bytes = Uint8Array.from(atob(result.pdfBase64), (value) => value.charCodeAt(0));
        const blob = new Blob([bytes], { type: "application/pdf" });
        if (!printPdfBlob(blob)) {
          throw new Error("Jendela cetak PDF tidak dapat dibuka.");
        }
        return;
      }
      if ("html" in result && result.html) {
        const fullHtml = result.html.replace(
          "<head>",
          `<head><base href="${window.location.origin}/">`,
        );
        if (!printStudentLetterPdf(fullHtml)) {
          throw new Error("Jendela cetak tidak tersedia.");
        }
        return;
      }
      throw new Error("Dokumen cetak belum tersedia.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dokumen belum dapat dicetak.");
    } finally {
      setBusy(false);
    }
  }

  async function savePdf() {
    setBusy(true);
    setError("");
    try {
      const r = await get({ data: { id, kind, format: "pdf" } });
      const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      const filename = r.filename.toLowerCase().endsWith(".pdf")
        ? r.filename
        : `hasil-layanan-${id}.pdf`;
      await deliverFile(new Blob([bytes], { type: "application/pdf" }), filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadOriginal(format?: "docx") {
    setBusy(true);
    setError("");
    try {
      const r = await get({ data: { id, kind, ...(format ? { format } : {}) } });
      const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
      await deliverFile(new Blob([bytes], { type: r.mime }), r.filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hasil belum dapat diunduh.");
    } finally {
      setBusy(false);
    }
  }

  async function openPreview() {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setError("");
    try {
      const res = await previewFn({ data: { id, kind } });
      setPreviewData({
        title: "Pratinjau Dokumen Hasil Layanan",
        subtitle: res.filename,
        pdfBase64: res.pdfBase64,
        htmlPreview: res.htmlPreview,
        hasDocx: res.hasDocx,
      });
    } catch (e) {
      setPreviewData(null);
      setPreviewOpen(false);
      setError(e instanceof Error ? e.message : "Pratinjau dokumen belum dapat dimuat.");
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void openPreview()}
        >
          {busy && previewLoading ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Eye className="size-4" />
          )}
          Pratinjau
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void savePdf()}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <FileDown className="size-4" />
          )}
          Simpan PDF
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void printDocument()}
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Printer className="size-4" />}
          Cetak
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void downloadOriginal()}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Download className="size-4" />
          )}
          Unduh hasil
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DocumentPreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        preview={previewData}
        loading={previewLoading}
        busy={busy}
        onSavePdf={() => void savePdf()}
        onPrint={() => void printDocument()}
        onDownloadWord={() => void downloadOriginal("docx")}
      />
    </div>
  );
}
