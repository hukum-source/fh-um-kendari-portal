import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Highlighter,
  LoaderCircle,
  MessageSquarePlus,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import type {
  AnnotationReplyRow,
  DocumentAnnotationRow,
  GuidanceDocumentVersionRow,
} from "@/lib/ebimbingan-database";
import {
  HIGHLIGHT_COLOR_OPTIONS,
  normalizeHighlightColor,
  type NormalizedRect,
} from "@/lib/ebimbingan-rules";
import {
  createDocumentAnnotation,
  getGuidanceSignedUrl,
  replyDocumentAnnotation,
  resolveDocumentAnnotation,
} from "@/lib/ebimbingan.functions";

type RenderedPageInfo = {
  pageNumber: number;
  width: number;
  height: number;
};

type PendingSelection = {
  pageNumber: number;
  selectedText: string;
  rects: NormalizedRect[];
};

function parseRects(raw: unknown): NormalizedRect[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const rec = item as Record<string, unknown>;
      const x = Number(rec["x"]);
      const y = Number(rec["y"]);
      const width = Number(rec["width"]);
      const height = Number(rec["height"]);
      if (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(width) &&
        Number.isFinite(height) &&
        width > 0 &&
        height > 0
      ) {
        return { x, y, width, height };
      }
      return null;
    })
    .filter((v): v is NormalizedRect => v !== null);
}

function fmtTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Makassar",
  }).format(new Date(value));
}

function highlightOverlayRgba(hex: string | null | undefined, resolved: boolean): string {
  if (resolved) return "rgba(134, 239, 172, 0.35)";
  const norm = normalizeHighlightColor(hex);
  if (norm === "#fda4af") return "rgba(253, 164, 175, 0.45)";
  if (norm === "#93c5fd") return "rgba(147, 197, 253, 0.45)";
  return "rgba(253, 224, 71, 0.48)";
}

export function EbimbinganPdfReviewer({
  projectId,
  version,
  annotations,
  replies,
  canAnnotate,
  canParticipate,
  stageValidated = false,
  onChanged,
}: {
  projectId: string;
  version: GuidanceDocumentVersionRow;
  annotations: readonly DocumentAnnotationRow[];
  replies: readonly AnnotationReplyRow[];
  canAnnotate: boolean;
  canParticipate: boolean;
  stageValidated?: boolean | undefined;
  onChanged: () => Promise<void>;
}) {
  const getSignedUrl = useServerFn(getGuidanceSignedUrl);
  const addAnnotation = useServerFn(createDocumentAnnotation);
  const addReply = useServerFn(replyDocumentAnnotation);
  const toggleResolve = useServerFn(resolveDocumentAnnotation);

  const isPdf =
    version.mime_type === "application/pdf" || version.file_name.toLowerCase().endsWith(".pdf");

  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [scale, setScale] = useState(1.1);
  const [pages, setPages] = useState<RenderedPageInfo[]>([]);
  const [activePage, setActivePage] = useState(1);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [annFilter, setAnnFilter] = useState<"all" | "open" | "resolved">("all");
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  const [highlightColor, setHighlightColor] = useState<string>("#fde047");
  const [commentInput, setCommentInput] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState(false);

  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});

  function jumpToPage(pageNumber: number) {
    const clamped = Math.max(1, Math.min(pages.length || 1, pageNumber));
    setActivePage(clamped);
    pageRefs.current[clamped]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const versionAnnotations = useMemo(
    () => annotations.filter((a) => a.version_id === version.id),
    [annotations, version.id],
  );
  const openCount = useMemo(
    () => versionAnnotations.filter((a) => a.status === "open").length,
    [versionAnnotations],
  );
  const resolvedCount = versionAnnotations.length - openCount;
  const filteredAnnotations = useMemo(() => {
    if (annFilter === "all") return versionAnnotations;
    return versionAnnotations.filter((a) => a.status === annFilter);
  }, [annFilter, versionAnnotations]);

  function focusAnnotationPage(ann: DocumentAnnotationRow) {
    setSelectedAnnotationId(ann.id);
    setActivePage(ann.page_number);
    const pageEl = pageRefs.current[ann.page_number];
    pageEl?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  useEffect(() => {
    let active = true;
    setSignedUrl(null);
    setPages([]);
    setActivePage(1);
    setPendingSelection(null);
    setErrorMsg("");

    async function loadUrl() {
      try {
        const res = await getSignedUrl({
          data: { project_id: projectId, file_path: version.file_path },
        });
        if (active) setSignedUrl(res.url);
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : "Tautan dokumen belum dapat dimuat.");
        }
      }
    }

    void loadUrl();
    return () => {
      active = false;
    };
  }, [getSignedUrl, projectId, version.file_path, version.id]);

  useEffect(() => {
    if (!isPdf || !signedUrl) return;
    let cancelled = false;
    let destroyPdf: (() => Promise<void>) | null = null;

    async function renderPdfDocument() {
      setLoadingPdf(true);
      setErrorMsg("");
      try {
        const pdfjs = await import("pdfjs-dist");
        const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

        const loadingTask = pdfjs.getDocument({ url: signedUrl as string, withCredentials: false });
        destroyPdf = () => loadingTask.destroy();
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        const info: RenderedPageInfo[] = [];
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale });
          info.push({ pageNumber: p, width: vp.width, height: vp.height });
        }
        if (cancelled) return;
        setPages(info);

        // Wait a frame for page containers to mount
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          if (cancelled) break;
          const container = pageRefs.current[p];
          if (!container) continue;
          const canvas = container.querySelector<HTMLCanvasElement>("[data-pdf-canvas]");
          const textDiv = container.querySelector<HTMLDivElement>("[data-pdf-text]");
          if (!canvas || !textDiv) continue;

          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale });

          canvas.width = Math.floor(vp.width * dpr);
          canvas.height = Math.floor(vp.height * dpr);
          canvas.style.width = `${vp.width}px`;
          canvas.style.height = `${vp.height}px`;

          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
          }

          textDiv.innerHTML = "";
          const textContent = await page.getTextContent();
          const textLayer = new pdfjs.TextLayer({
            textContentSource: textContent,
            container: textDiv,
            viewport: vp,
          });
          await textLayer.render();
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? `Pratinjau PDF belum dapat ditampilkan: ${err.message}`
              : "Pratinjau PDF belum dapat ditampilkan.",
          );
        }
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    }

    void renderPdfDocument();
    return () => {
      cancelled = true;
      if (destroyPdf) void destroyPdf();
    };
  }, [isPdf, scale, signedUrl]);

  function findAnnotationAtPoint(
    pageNumber: number,
    clientX: number,
    clientY: number,
  ): DocumentAnnotationRow | null {
    const wrapper = pageRefs.current[pageNumber];
    if (!wrapper) return null;
    const box = wrapper.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    const nx = (clientX - box.left) / box.width;
    const ny = (clientY - box.top) / box.height;
    const tol = 0.004;
    const pageAnns = versionAnnotations.filter((a) => a.page_number === pageNumber);
    for (const ann of pageAnns) {
      const rects = parseRects(ann.rects);
      if (
        rects.some(
          (r) =>
            nx >= r.x - tol &&
            nx <= r.x + r.width + tol &&
            ny >= r.y - tol &&
            ny <= r.y + r.height + tol,
        )
      ) {
        return ann;
      }
    }
    return null;
  }

  function handlePageClick(pageNumber: number, event: React.MouseEvent<HTMLDivElement>) {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;
    const hit = findAnnotationAtPoint(pageNumber, event.clientX, event.clientY);
    if (hit) {
      setSelectedAnnotationId(hit.id);
    }
  }

  function handlePageMouseUp(pageNumber: number) {
    if (!canAnnotate) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const text = sel.toString().trim();
    if (!text) return;

    const wrapper = pageRefs.current[pageNumber];
    if (!wrapper) return;
    const box = wrapper.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;

    const range = sel.getRangeAt(0);
    if (!wrapper.contains(range.commonAncestorContainer)) return;

    const clientRects = Array.from(range.getClientRects())
      .filter((r) => r.width >= 2 && r.height >= 2)
      .slice(0, 50)
      .map((r) => ({
        x: Math.max(0, Math.min(1, (r.left - box.left) / box.width)),
        y: Math.max(0, Math.min(1, (r.top - box.top) / box.height)),
        width: Math.max(0.002, Math.min(1, r.width / box.width)),
        height: Math.max(0.005, Math.min(1, r.height / box.height)),
      }));

    if (clientRects.length === 0) return;
    setPendingSelection({
      pageNumber,
      selectedText: text.slice(0, 2000),
      rects: clientRects,
    });
  }

  async function submitAnnotation(event: React.FormEvent) {
    event.preventDefault();
    if (!pendingSelection || !commentInput.trim()) return;
    setBusyAction(true);
    setErrorMsg("");
    try {
      const res = await addAnnotation({
        data: {
          version_id: version.id,
          page_number: pendingSelection.pageNumber,
          selected_text: pendingSelection.selectedText,
          rects: pendingSelection.rects,
          comment: commentInput.trim(),
          highlight_color: highlightColor,
        },
      });
      setPendingSelection(null);
      setCommentInput("");
      window.getSelection()?.removeAllRanges();
      setSelectedAnnotationId(res.annotation.id);
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Anotasi gagal disimpan.");
    } finally {
      setBusyAction(false);
    }
  }

  async function submitReply(annotationId: string) {
    const body = (replyDrafts[annotationId] ?? "").trim();
    if (!body) return;
    setBusyAction(true);
    setErrorMsg("");
    try {
      await addReply({ data: { annotation_id: annotationId, body } });
      setReplyDrafts((prev) => ({ ...prev, [annotationId]: "" }));
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Tanggapan gagal dikirim.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleStatus(annotation: DocumentAnnotationRow) {
    setBusyAction(true);
    setErrorMsg("");
    try {
      await toggleResolve({
        data: {
          annotation_id: annotation.id,
          status: annotation.status === "open" ? "resolved" : "open",
        },
      });
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Status catatan belum dapat diubah.");
    } finally {
      setBusyAction(false);
    }
  }

  async function openDownload() {
    try {
      const res = await getSignedUrl({
        data: { project_id: projectId, file_path: version.file_path },
      });
      const anchor = document.createElement("a");
      anchor.href = res.url;
      anchor.download = version.file_name;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unduhan dokumen gagal.");
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-3 rounded-xl border bg-muted/20 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              Versi {version.version_number} — {version.file_name}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {(version.file_size / (1024 * 1024)).toFixed(2)} MB • Diunggah{" "}
              {fmtTime(version.created_at)}
              {version.note ? ` • Catatan: ${version.note}` : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              {canAnnotate
                ? "Blok teks pada halaman PDF untuk memberi highlight kuning & komentar revisi."
                : "Klik highlight kuning pada dokumen untuk melihat komentar revisi terkait."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {isPdf && pages.length > 1 && (
              <div className="flex items-center gap-1 rounded-md border bg-background px-1.5 py-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0"
                  aria-label="Halaman sebelumnya"
                  disabled={activePage <= 1}
                  onClick={() => jumpToPage(activePage - 1)}
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <select
                  aria-label="Pilih halaman PDF"
                  value={activePage}
                  onChange={(e) => jumpToPage(Number(e.target.value))}
                  className="h-6 bg-transparent text-xs font-semibold outline-none"
                >
                  {pages.map((p) => (
                    <option key={p.pageNumber} value={p.pageNumber}>
                      Hal. {p.pageNumber} / {pages.length}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0"
                  aria-label="Halaman berikutnya"
                  disabled={activePage >= pages.length}
                  onClick={() => jumpToPage(activePage + 1)}
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
            {isPdf && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Perkecil PDF"
                  onClick={() => setScale((s) => Math.max(0.7, Number((s - 0.15).toFixed(2))))}
                >
                  <ZoomOut className="size-4" />
                </Button>
                <span className="min-w-12 text-center text-xs font-semibold">
                  {Math.round(scale * 100)}%
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Perbesar PDF"
                  onClick={() => setScale((s) => Math.min(2.0, Number((s + 0.15).toFixed(2))))}
                >
                  <ZoomIn className="size-4" />
                </Button>
              </>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => void openDownload()}>
              <Download className="size-4" />
              Unduh
            </Button>
          </div>
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
          >
            {errorMsg}
          </p>
        )}

        {!isPdf ? (
          <div className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground">
            <p>
              Berkas Word ({version.file_name}) tersimpan pada versi {version.version_number}.
            </p>
            <p className="mt-1 text-xs">
              Highlight teks kuning interaktif didukung untuk dokumen PDF. Silakan unduh berkas di
              atas untuk meninjau format DOC/DOCX.
            </p>
          </div>
        ) : (
          <div className="max-h-[72dvh] space-y-4 overflow-auto rounded-lg bg-slate-100 p-3 dark:bg-slate-900">
            {loadingPdf && (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                Memuat halaman PDF…
              </div>
            )}
            {pages.map((page) => {
              const pageAnns = versionAnnotations.filter((a) => a.page_number === page.pageNumber);
              return (
                <div
                  key={`${version.id}-${page.pageNumber}-${scale}`}
                  ref={(el) => {
                    pageRefs.current[page.pageNumber] = el;
                  }}
                  onClick={(e) => handlePageClick(page.pageNumber, e)}
                  onMouseUp={() => handlePageMouseUp(page.pageNumber)}
                  style={{ width: page.width, height: page.height }}
                  className="relative mx-auto overflow-hidden bg-white shadow"
                >
                  <canvas data-pdf-canvas="" className="block" />
                  {/* Saved yellow highlight overlays */}
                  <div className="pointer-events-none absolute inset-0 z-10">
                    {pageAnns.map((ann) => {
                      const rects = parseRects(ann.rects);
                      const isSelected = selectedAnnotationId === ann.id;
                      return rects.map((r, idx) => (
                        <button
                          key={`${ann.id}-${idx}`}
                          type="button"
                          title={ann.comment}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedAnnotationId(ann.id);
                          }}
                          style={{
                            left: `${r.x * 100}%`,
                            top: `${r.y * 100}%`,
                            width: `${r.width * 100}%`,
                            height: `${r.height * 100}%`,
                            backgroundColor: highlightOverlayRgba(
                              ann.highlight_color,
                              ann.status === "resolved",
                            ),
                          }}
                          className={`pointer-events-auto absolute rounded-[2px] border-b-2 text-left transition-all ${
                            isSelected
                              ? "border-amber-700 ring-2 ring-amber-500"
                              : ann.status === "resolved"
                                ? "border-emerald-600"
                                : "border-amber-500"
                          }`}
                        >
                          <span className="sr-only">Anotasi halaman {page.pageNumber}</span>
                        </button>
                      ));
                    })}
                  </div>
                  {/* Selectable text layer */}
                  <div
                    data-pdf-text=""
                    className={`pointer-events-none absolute inset-0 z-20 overflow-hidden leading-none opacity-95 [&_span]:absolute [&_span]:origin-top-left [&_span]:whitespace-pre [&_span]:text-transparent [&_span::selection]:bg-yellow-300/60 ${
                      canParticipate ? "select-text [&_span]:pointer-events-auto" : ""
                    }`}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Annotations & anchored discussion sidebar */}
      <aside className="space-y-3 rounded-xl border bg-card p-3">
        <div className="flex items-center justify-between border-b pb-2">
          <h4 className="flex items-center gap-1.5 text-sm font-bold">
            <Highlighter className="size-4 text-amber-500" />
            Catatan Revisi (v{version.version_number})
          </h4>
          <Badge variant="secondary">{versionAnnotations.length}</Badge>
        </div>

        {versionAnnotations.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {(
              [
                { key: "all", label: `Semua (${versionAnnotations.length})` },
                { key: "open", label: `Terbuka (${openCount})` },
                { key: "resolved", label: `Selesai (${resolvedCount})` },
              ] as const
            ).map((f) => (
              <Button
                key={f.key}
                type="button"
                size="sm"
                variant={annFilter === f.key ? "default" : "outline"}
                className="h-7 px-2 text-[11px]"
                onClick={() => setAnnFilter(f.key)}
              >
                {f.label}
              </Button>
            ))}
          </div>
        )}

        {pendingSelection && canAnnotate && (
          <form
            onSubmit={(e) => void submitAnnotation(e)}
            className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/70 p-2.5 dark:bg-amber-950/20"
          >
            <p className="text-[11px] font-bold uppercase text-amber-800 dark:text-amber-300">
              Highlight Baru • Hal. {pendingSelection.pageNumber}
            </p>
            <blockquote className="max-h-20 overflow-y-auto border-l-2 border-amber-500 pl-2 text-xs italic text-foreground">
              “{pendingSelection.selectedText}”
            </blockquote>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-muted-foreground">Warna:</span>
              {HIGHLIGHT_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.hex}
                  type="button"
                  title={opt.label}
                  onClick={() => setHighlightColor(opt.hex)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                    highlightColor === opt.hex
                      ? "border-foreground bg-background shadow-xs"
                      : "border-transparent bg-background/60 opacity-80 hover:opacity-100"
                  }`}
                >
                  <span
                    className="inline-block size-2.5 rounded-full border border-black/20"
                    style={{ backgroundColor: opt.hex }}
                  />
                  {opt.label.split(" ")[0]}
                </button>
              ))}
            </div>
            <Textarea
              rows={3}
              placeholder="Tuliskan catatan revisi dosen pada bagian ini…"
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && commentInput.trim()) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              required
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setPendingSelection(null);
                  setCommentInput("");
                }}
              >
                Batal
              </Button>
              <Button type="submit" size="sm" disabled={busyAction} className="portal-gradient">
                Simpan Highlight
              </Button>
            </div>
          </form>
        )}

        <div className="max-h-[65dvh] space-y-2.5 overflow-y-auto pr-1">
          {filteredAnnotations.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              {versionAnnotations.length === 0
                ? "Belum ada anotasi atau highlight revisi pada versi dokumen ini."
                : "Tidak ada catatan pada filter ini."}
            </p>
          ) : (
            filteredAnnotations.map((ann) => {
              const annReplies = replies.filter((r) => r.annotation_id === ann.id);
              const isSelected = selectedAnnotationId === ann.id;
              return (
                <div
                  key={ann.id}
                  onClick={() => focusAnnotationPage(ann)}
                  className={`cursor-pointer space-y-2 rounded-lg border p-2.5 text-xs transition-colors ${
                    isSelected
                      ? "border-amber-500 bg-amber-50/50 dark:bg-amber-950/15"
                      : "bg-background"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-primary">
                      Hal. {ann.page_number} • {ann.author_name}
                    </span>
                    <Badge variant={ann.status === "resolved" ? "secondary" : "default"}>
                      {ann.status === "resolved" ? "Selesai" : "Terbuka"}
                    </Badge>
                  </div>
                  <blockquote
                    className="rounded px-2 py-1 italic text-slate-900"
                    style={{
                      backgroundColor: highlightOverlayRgba(
                        ann.highlight_color,
                        ann.status === "resolved",
                      ),
                    }}
                  >
                    “{ann.selected_text}”
                  </blockquote>
                  <p className="whitespace-pre-wrap text-foreground">{ann.comment}</p>
                  <p className="text-[10px] text-muted-foreground">{fmtTime(ann.created_at)}</p>

                  {annReplies.length > 0 && (
                    <div className="space-y-1.5 border-t pt-1.5">
                      {annReplies.map((r) => (
                        <div key={r.id} className="rounded bg-muted/50 p-1.5">
                          <span className="font-semibold">{r.author_name}: </span>
                          <span>{r.body}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {canParticipate && (
                    <div
                      className="space-y-1.5 border-t pt-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          className="h-8 flex-1 rounded-md border bg-background px-2 text-xs"
                          placeholder="Tanggapi catatan ini…"
                          value={replyDrafts[ann.id] ?? ""}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [ann.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (
                              e.key === "Enter" &&
                              !e.shiftKey &&
                              !busyAction &&
                              (replyDrafts[ann.id] ?? "").trim()
                            ) {
                              e.preventDefault();
                              void submitReply(ann.id);
                            }
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyAction || !(replyDrafts[ann.id] ?? "").trim()}
                          onClick={() => void submitReply(ann.id)}
                        >
                          <MessageSquarePlus className="size-3.5" />
                        </Button>
                      </div>
                      {!stageValidated && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busyAction}
                          className="h-7 px-2 text-[11px]"
                          onClick={() => void handleToggleStatus(ann)}
                        >
                          {ann.status === "open" ? (
                            <>
                              <CheckCircle2 className="mr-1 size-3.5 text-emerald-600" />
                              Tandai Selesai
                            </>
                          ) : (
                            <>
                              <RotateCcw className="mr-1 size-3.5" />
                              Buka Kembali
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
