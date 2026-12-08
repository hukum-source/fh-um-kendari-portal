import { useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";

function decodeBase64ToBytes(base64: string): Uint8Array | null {
  if (!base64) return null;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function PdfCanvasPreview({
  pdfBase64,
  title,
  className = "h-[62vh]",
}: {
  pdfBase64: string;
  title: string;
  className?: string;
}) {
  const bytes = useMemo(() => decodeBase64ToBytes(pdfBase64), [pdfBase64]);
  const [scale, setScale] = useState(1.15);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let destroyDoc: (() => Promise<void>) | null = null;

    async function renderPdf() {
      if (!bytes || bytes.length === 0) {
        setLoading(false);
        setPageCount(0);
        setErrorMsg("Dokumen PDF tidak dapat dibaca.");
        return;
      }

      setLoading(true);
      setErrorMsg("");

      try {
        const pdfjs = await import("pdfjs-dist");
        const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        if (workerMod?.default && pdfjs.GlobalWorkerOptions) {
          pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
        }

        const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
        destroyDoc = async () => {
          await loadingTask.destroy();
        };

        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        setPageCount(pdfDoc.numPages);

        // Wait a frame so page placeholder nodes exist cleanly
        await new Promise<void>((resolve) => {
          if (typeof requestAnimationFrame === "function") {
            requestAnimationFrame(() => resolve());
          } else {
            setTimeout(resolve, 0);
          }
        });
        if (cancelled) return;

        const host = containerRef.current;
        if (!host) return;
        const canvases = host.querySelectorAll<HTMLCanvasElement>("[data-pdf-preview-canvas]");
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;

        for (let p = 1; p <= pdfDoc.numPages; p++) {
          if (cancelled) break;
          const canvas = canvases[p - 1];
          if (!canvas) continue;
          const page = await pdfDoc.getPage(p);
          if (cancelled) break;

          const baseViewport = page.getViewport({ scale: 1 });
          const availW = Math.max(320, host.clientWidth - 36);
          const fitScale = Math.min(1.35, availW / Math.max(1, baseViewport.width));
          const effectiveScale = Math.max(0.5, fitScale * scale);
          const viewport = page.getViewport({ scale: effectiveScale });

          canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
          canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
          canvas.style.width = `${Math.round(viewport.width)}px`;
          canvas.style.height = `${Math.round(viewport.height)}px`;

          const ctx = canvas.getContext("2d");
          if (!ctx) continue;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? `Pratinjau PDF belum dapat ditampilkan (${err.message}).`
              : "Pratinjau PDF belum dapat ditampilkan.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void renderPdf();
    return () => {
      cancelled = true;
      if (destroyDoc) {
        void destroyDoc().catch(() => undefined);
      }
    };
  }, [bytes, scale]);

  return (
    <div
      title={`Pratinjau PDF ${title}`}
      aria-label={`Pratinjau PDF ${title}`}
      className={`flex flex-col overflow-hidden rounded-xl border bg-muted/30 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2 text-xs">
        <span className="font-medium text-muted-foreground">
          {loading
            ? "Memuat pratinjau PDF…"
            : pageCount > 0
              ? `${pageCount} halaman`
              : "Dokumen PDF"}
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            disabled={scale <= 0.65}
            aria-label="Perkecil pratinjau PDF"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span className="min-w-11 text-center tabular-nums text-muted-foreground">
            {Math.round(scale * 100)}%
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2"
            disabled={scale >= 2}
            aria-label="Perbesar pratinjau PDF"
            onClick={() => setScale((s) => Math.min(2, Number((s + 0.15).toFixed(2))))}
          >
            <ZoomIn className="size-3.5" />
          </Button>
        </div>
      </div>

      <div ref={containerRef} className="relative flex-1 overflow-auto p-4">
        {loading && pageCount === 0 && (
          <div className="flex h-full min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin text-primary" />
            Merender halaman PDF…
          </div>
        )}

        {!loading && errorMsg && (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
            <p>{errorMsg}</p>
            <p className="text-xs">
              Gunakan tombol Simpan PDF, Cetak, atau Pratinjau Word (DOCX) jika diperlukan.
            </p>
          </div>
        )}

        {pageCount > 0 && !errorMsg && (
          <div className="flex flex-col items-center gap-4">
            {Array.from({ length: pageCount }, (_, idx) => (
              <div key={idx + 1} className="overflow-hidden rounded border bg-white shadow-sm">
                <canvas data-pdf-preview-canvas className="block bg-white" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
