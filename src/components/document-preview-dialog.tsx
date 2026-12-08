import { useEffect, useMemo, useState } from "react";
import { Download, FileText, LoaderCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type DocumentPreviewData = {
  title: string;
  subtitle?: string | undefined;
  pdfBase64?: string | undefined;
  htmlPreview?: string | undefined;
  hasDocx?: boolean | undefined;
};

export function DocumentPreviewDialog({
  open,
  onOpenChange,
  preview,
  loading = false,
  busy = false,
  onSavePdf,
  onPrint,
  onDownloadWord,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: DocumentPreviewData | null;
  loading?: boolean;
  busy?: boolean;
  onSavePdf?: (() => void) | undefined;
  onPrint?: (() => void) | undefined;
  onDownloadWord?: (() => void) | undefined;
}) {
  const hasPdf = Boolean(preview?.pdfBase64);
  const hasWordHtml = Boolean(preview?.htmlPreview);
  const [mode, setMode] = useState<"pdf" | "word">("pdf");

  useEffect(() => {
    if (!preview) return;
    setMode(preview.pdfBase64 ? "pdf" : "word");
  }, [preview]);

  const pdfUrl = useMemo(() => {
    if (!preview?.pdfBase64) return null;
    try {
      const binary = atob(preview.pdfBase64);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "application/pdf" });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [preview?.pdfBase64]);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="portal-dialog max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{preview?.title || "Pratinjau Dokumen"}</DialogTitle>
          {preview?.subtitle && <DialogDescription>{preview.subtitle}</DialogDescription>}
        </DialogHeader>

        {loading ? (
          <div className="flex h-[58vh] items-center justify-center gap-2 rounded-xl border bg-muted/20 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin text-primary" />
            Memuat pratinjau dokumen…
          </div>
        ) : !preview ? (
          <div className="flex h-[40vh] items-center justify-center rounded-xl border text-sm text-muted-foreground">
            Dokumen belum tersedia untuk dipratinjau.
          </div>
        ) : (
          <div className="space-y-3">
            {hasPdf && hasWordHtml && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "pdf" ? "default" : "outline"}
                  onClick={() => setMode("pdf")}
                >
                  <FileText className="size-4" />
                  Pratinjau PDF
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "word" ? "default" : "outline"}
                  onClick={() => setMode("word")}
                >
                  <FileText className="size-4" />
                  Pratinjau Word (DOCX)
                </Button>
              </div>
            )}

            {mode === "pdf" && pdfUrl ? (
              <iframe
                title={`Pratinjau PDF ${preview.title}`}
                src={pdfUrl}
                className="h-[62vh] w-full rounded-xl border bg-white"
              />
            ) : hasWordHtml ? (
              <iframe
                title={`Pratinjau Word ${preview.title}`}
                srcDoc={preview.htmlPreview}
                sandbox="allow-same-origin"
                className="h-[62vh] w-full rounded-xl border bg-white"
              />
            ) : (
              <div className="flex h-[40vh] items-center justify-center rounded-xl border text-sm text-muted-foreground">
                Pratinjau dokumen tidak tersedia.
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2">
          {onSavePdf && (
            <Button type="button" disabled={busy || loading} onClick={onSavePdf}>
              <Download className="size-4" />
              Simpan PDF
            </Button>
          )}
          {onPrint && (
            <Button type="button" variant="outline" disabled={busy || loading} onClick={onPrint}>
              <Printer className="size-4" />
              Cetak
            </Button>
          )}
          {onDownloadWord && preview?.hasDocx && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || loading}
              onClick={onDownloadWord}
            >
              <Download className="size-4" />
              Unduh Word (.docx)
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
