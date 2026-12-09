import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import {
  DEFAULT_PORTAL_LOGO_URL,
  PAPER_DIMENSIONS_MM,
  buildDocumentChrome,
  documentFooterCss,
  letterheadCss,
  reportLetterheadCss,
  resolveReportBranding,
  type Letterhead,
  type PageOrientation,
  type PaperSize,
} from "./letterhead";
import type { ReportGroup } from "./service-report";

const MM_TO_PT = 72 / 25.4;

export function getPaperSizePt(
  paperSize: PaperSize = "A4",
  orientation: PageOrientation = "landscape",
): { width: number; height: number } {
  const dims = PAPER_DIMENSIONS_MM[paperSize];
  const w = Number((dims.width * MM_TO_PT).toFixed(2));
  const h = Number((dims.height * MM_TO_PT).toFixed(2));
  return orientation === "landscape" ? { width: h, height: w } : { width: w, height: h };
}

export function sanitizeWinAnsi(input: string): string {
  return input
    .replace(/\u00a0/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u2022\u00b7]/g, "-")
    .replace(/[\r\t]+/g, " ")
    .replace(/[^\x20-\x7e\xa0-\xff\n]/g, "");
}

export function wrapLineToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const clean = sanitizeWinAnsi(text || "");
  if (!clean.trim()) return [""];
  const paragraphs = clean.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = "";
        }
        if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
          current = word;
        } else {
          let chunk = "";
          for (const ch of word) {
            const next = chunk + ch;
            if (font.widthOfTextAtSize(next, fontSize) <= maxWidth || !chunk) {
              chunk = next;
            } else {
              lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length ? lines : [""];
}

function columnWeight(header: string, colCount: number): number {
  const h = header.trim().toLowerCase();
  if (h === "no") return 0.34;
  if (h === "kode") return 0.68;
  if (h === "nim") return 0.85;
  if (h === "prodi" || h === "program studi") return 0.9;
  if (h === "konsentrasi") return 0.85;
  if (h === "jenis tugas akhir") return 0.88;
  if (h === "status") return 0.78;
  if (
    h.includes("judul") ||
    h.includes("dosen pembimbing") ||
    h.includes("catatan") ||
    h.includes("tautan")
  ) {
    return colCount > 12 ? 1.85 : 2.15;
  }
  if (h.includes("nama") || h.includes("hasil")) {
    return 1.2;
  }
  if (h.includes("wita") || h.includes("diajukan") || h.includes("diperbarui")) {
    return 0.95;
  }
  return 0.95;
}

export function computeColumnWidths(headers: string[], totalWidth: number): number[] {
  const weights = headers.map((h) => columnWeight(h, headers.length));
  const sum = weights.reduce((acc, w) => acc + w, 0) || 1;
  return weights.map((w) => (w / sum) * totalWidth);
}

async function imageViaFetchToDataUrl(targetUrl: string): Promise<string | null> {
  if (
    typeof fetch !== "function" ||
    typeof URL === "undefined" ||
    typeof document === "undefined"
  ) {
    return null;
  }
  try {
    const res = await fetch(targetUrl, {
      credentials:
        /^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(window.location.origin)
          ? "omit"
          : "same-origin",
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      return await new Promise<string | null>((resolve) => {
        const img = new Image();
        const timer = window.setTimeout(() => resolve(null), 5000);
        img.onload = () => {
          window.clearTimeout(timer);
          try {
            const w = img.naturalWidth || img.width || 160;
            const h = img.naturalHeight || img.height || 160;
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/png"));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => {
          window.clearTimeout(timer);
          resolve(null);
        };
        img.src = objUrl;
      });
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

async function imageUrlToDataUrl(targetUrl: string): Promise<string | null> {
  if (typeof document === "undefined" || typeof Image === "undefined" || !targetUrl) {
    return null;
  }
  if (targetUrl.startsWith("data:")) return targetUrl;

  const direct = await new Promise<string | null>((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(window.location.origin)) {
      img.crossOrigin = "anonymous";
    }
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const w = img.naturalWidth || img.width || 160;
        const h = img.naturalHeight || img.height || 160;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = targetUrl;
  });

  return direct ?? imageViaFetchToDataUrl(targetUrl);
}

async function defaultLoadImageAsPng(url: string): Promise<Uint8Array | null> {
  if (typeof document === "undefined" || typeof Image === "undefined" || !url) {
    return null;
  }
  const loadPngBytes = async (targetUrl: string) => {
    const dataUrl = await imageUrlToDataUrl(targetUrl);
    if (!dataUrl) return null;
    const base64 = dataUrl.split(",")[1];
    if (!base64) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  };

  const primary = await loadPngBytes(url);
  if (primary) return primary;
  const fallbackUrl = `${window.location.origin}${DEFAULT_PORTAL_LOGO_URL}`;
  if (url !== fallbackUrl && url !== DEFAULT_PORTAL_LOGO_URL) {
    return loadPngBytes(fallbackUrl);
  }
  return null;
}

type RasterizedHtmlBlock = {
  pngBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
};

async function rasterizeHtmlChromeBlock(
  htmlSnippet: string,
  cssText: string,
  widthPx: number,
  origin: string,
): Promise<RasterizedHtmlBlock | null> {
  if (
    typeof document === "undefined" ||
    typeof DOMParser === "undefined" ||
    typeof XMLSerializer === "undefined" ||
    !htmlSnippet.trim()
  ) {
    return null;
  }
  try {
    const probeCanvas = document.createElement("canvas");
    if (!probeCanvas.getContext || !probeCanvas.getContext("2d")) {
      return null;
    }
  } catch {
    return null;
  }

  let host: HTMLDivElement | null = null;
  try {
    const parsed = new DOMParser().parseFromString(
      `<div class="chrome-root">${htmlSnippet}</div>`,
      "text/html",
    );
    const root = parsed.body.firstElementChild as HTMLElement | null;
    if (!root) return null;

    // Inline all external/relative <img> tags as data URLs so SVG foreignObject stays untainted
    // and strip lazy loading so offscreen layout measurement includes full image dimensions.
    const imgs = Array.from(root.querySelectorAll("img"));
    await Promise.all(
      imgs.map(async (img) => {
        img.removeAttribute("loading");
        img.setAttribute("decoding", "sync");
        const rawSrc = img.getAttribute("src")?.trim() || "";
        if (!rawSrc) return;
        const baseOrigin = origin || (typeof window !== "undefined" ? window.location.origin : "");
        const resolvedSrc =
          rawSrc.startsWith("/") && baseOrigin
            ? `${baseOrigin.replace(/\/+$/, "")}${rawSrc}`
            : rawSrc;
        const dataUrl = await imageUrlToDataUrl(resolvedSrc);
        if (dataUrl) {
          img.setAttribute("src", dataUrl);
        } else {
          img.remove();
        }
      }),
    );

    const staticCss =
      `*{box-sizing:border-box}` +
      `.chrome-root{width:${widthPx}px;background:#fff;color:#000;font-family:"Times New Roman",Arial,sans-serif}` +
      cssText +
      `.report-footer,.document-footer{position:static!important;max-height:none!important;width:100%!important;margin-top:0!important}` +
      `.kop,.kop-report{margin-bottom:0!important}`;

    // Measure natural rendered height inside an offscreen DOM node after images decode.
    host = document.createElement("div");
    Object.assign(host.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      width: `${widthPx}px`,
      background: "#fff",
      pointerEvents: "none",
      visibility: "hidden",
    });
    const styleEl = document.createElement("style");
    styleEl.textContent = staticCss;
    host.appendChild(styleEl);
    host.appendChild(document.importNode(root, true));
    document.body.appendChild(host);

    const mountedImgs = Array.from(host.querySelectorAll("img"));
    if (mountedImgs.length > 0) {
      await Promise.race([
        Promise.all(
          mountedImgs.map(async (el) => {
            if (!el.complete) {
              await new Promise<void>((resolve) => {
                el.addEventListener("load", () => resolve(), { once: true });
                el.addEventListener("error", () => resolve(), { once: true });
              });
            }
            if (typeof el.decode === "function") {
              await el.decode().catch(() => undefined);
            }
          }),
        ),
        new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
      ]);
    }

    const measuredHeight = Math.max(24, Math.ceil(host.getBoundingClientRect().height || 80));
    const serializedHtml = new XMLSerializer().serializeToString(host.lastElementChild!);

    const svgMarkup =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${measuredHeight}">` +
      `<foreignObject width="100%" height="100%">` +
      `<div xmlns="http://www.w3.org/1999/xhtml"><style><![CDATA[${staticCss.replaceAll("]]>", "]]]]><![CDATA[>")}]]></style>${serializedHtml}</div>` +
      `</foreignObject></svg>`;

    const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

    const pngBytes = await new Promise<Uint8Array | null>((resolve) => {
      const img = new Image();
      const timer = window.setTimeout(() => resolve(null), 5000);
      img.onload = async () => {
        window.clearTimeout(timer);
        if (typeof img.decode === "function") {
          await img.decode().catch(() => undefined);
        }
        try {
          const scale = 2;
          const canvas = document.createElement("canvas");
          canvas.width = widthPx * scale;
          canvas.height = measuredHeight * scale;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0, widthPx, measuredHeight);
          const dataUrl = canvas.toDataURL("image/png");
          const base64 = dataUrl.split(",")[1];
          if (!base64) {
            resolve(null);
            return;
          }
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          resolve(bytes);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = svgUrl;
    });
    if (!pngBytes?.length) return null;
    return { pngBytes, widthPx, heightPx: measuredHeight };
  } catch {
    return null;
  } finally {
    host?.remove();
  }
}

export type ServiceReportPdfOptions = {
  groups: ReportGroup[];
  caption: string;
  letterhead: Letterhead | null;
  origin?: string;
  paperSize?: PaperSize;
  orientation?: PageOrientation;
  loadImageAsPng?: (url: string) => Promise<Uint8Array | null>;
};

export async function buildServiceReportPdf(options: ServiceReportPdfOptions): Promise<Uint8Array> {
  const {
    groups,
    caption,
    letterhead,
    origin = "",
    paperSize = "A4",
    orientation = "landscape",
    loadImageAsPng = defaultLoadImageAsPng,
  } = options;

  const isBrowserRuntime =
    typeof window !== "undefined" &&
    !options.loadImageAsPng &&
    !(typeof process !== "undefined" && process.env["VITEST"]);
  if (isBrowserRuntime) {
    try {
      const { exportServiceReportPdf } = await import("./service-report-pdf.functions");
      const res = await exportServiceReportPdf({
        data: { groups, caption, paperSize, orientation },
      });
      if (res?.pdfBase64) {
        const binary = atob(res.pdfBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
      }
    } catch {
      /* Fall back to client-side raster/vector rendering when server template export is unavailable. */
    }
  }

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageDims = getPaperSizePt(paperSize, orientation);
  const marginX = 34;
  const marginTop = 26;
  const marginBottom = 24;
  const contentWidth = pageDims.width - marginX * 2;
  const chromeWidthPx = Math.round((contentWidth * 96) / 72);

  // Attempt exact HTML visual kop & footer rasterization matching Manajemen Kop Persuratan
  const { headHtml, footerHtml } = buildDocumentChrome(letterhead, origin, orientation);
  const chromeCss = `${letterheadCss}${documentFooterCss}${reportLetterheadCss(orientation)}`;
  const useHtmlRaster = !options.loadImageAsPng;

  const [headRaster, footerRaster] = useHtmlRaster
    ? await Promise.all([
        rasterizeHtmlChromeBlock(headHtml, chromeCss, chromeWidthPx, origin),
        rasterizeHtmlChromeBlock(footerHtml, chromeCss, chromeWidthPx, origin),
      ])
    : [null, null];

  let headPdfImage: PDFImage | null = null;
  let headImgWidthPt = contentWidth;
  let headImgHeightPt = 0;
  let headImgX = marginX;
  if (headRaster) {
    try {
      headPdfImage = await pdfDoc.embedPng(headRaster.pngBytes);
      const naturalHeadH = (headRaster.heightPx / headRaster.widthPx) * contentWidth;
      const maxHeadH = 165;
      const headScale = naturalHeadH > maxHeadH ? maxHeadH / naturalHeadH : 1;
      headImgHeightPt = naturalHeadH * headScale;
      headImgWidthPt = contentWidth * headScale;
      headImgX = marginX + (contentWidth - headImgWidthPt) / 2;
    } catch {
      headPdfImage = null;
    }
  }

  let footerPdfImage: PDFImage | null = null;
  let footerImgWidthPt = contentWidth;
  let footerImgHeightPt = 0;
  let footerImgX = marginX;
  if (footerRaster) {
    try {
      footerPdfImage = await pdfDoc.embedPng(footerRaster.pngBytes);
      const naturalFooterH = (footerRaster.heightPx / footerRaster.widthPx) * contentWidth;
      const maxFooterH = 76;
      const footerScale = naturalFooterH > maxFooterH ? maxFooterH / naturalFooterH : 1;
      footerImgHeightPt = naturalFooterH * footerScale;
      footerImgWidthPt = contentWidth * footerScale;
      footerImgX = marginX + (contentWidth - footerImgWidthPt) / 2;
    } catch {
      footerPdfImage = null;
    }
  }

  // Fallback vector kop + footer branding for headless environments or when rasterization is skipped
  const effectiveOrigin = origin || (typeof window !== "undefined" ? window.location.origin : "");
  const { logoUrl, headLines, footerLines } = resolveReportBranding(
    letterhead,
    effectiveOrigin,
    orientation,
  );
  let logoImage: PDFImage | null = null;
  if (!headPdfImage) {
    const logoBytes = await loadImageAsPng(logoUrl).catch(() => null);
    if (logoBytes?.length) {
      try {
        logoImage = await pdfDoc.embedPng(logoBytes);
      } catch {
        try {
          logoImage = await pdfDoc.embedJpg(logoBytes);
        } catch {
          logoImage = null;
        }
      }
    }
  }

  const footerTextMaxWidth = Math.max(120, contentWidth - 88);
  const wrappedFooterLines = footerLines.flatMap((line) =>
    wrapLineToWidth(line, fontRegular, 7.5, footerTextMaxWidth),
  );
  const footerLineHeight = 10;
  const footerAreaHeight = footerPdfImage
    ? footerImgHeightPt + 14
    : Math.max(24, wrappedFooterLines.length * footerLineHeight + 14);
  const footerTopY = marginBottom + footerAreaHeight;

  const drawPageChrome = (page: PDFPage): number => {
    const topY = pageDims.height - marginTop;
    let contentStartY: number;

    if (headPdfImage) {
      page.drawImage(headPdfImage, {
        x: headImgX,
        y: topY - headImgHeightPt,
        width: headImgWidthPt,
        height: headImgHeightPt,
      });
      contentStartY = topY - headImgHeightPt - 10;
    } else if (headLines.length === 0 && logoImage) {
      const dims = logoImage.scale(1);
      const maxBannerW = Math.min(contentWidth, 520);
      const maxBannerH = 78;
      const scale = Math.min(maxBannerW / dims.width, maxBannerH / dims.height);
      const drawW = dims.width * scale;
      const drawH = dims.height * scale;
      page.drawImage(logoImage, {
        x: marginX + (contentWidth - drawW) / 2,
        y: topY - drawH,
        width: drawW,
        height: drawH,
      });
      const headBottomY = topY - drawH - 6;
      page.drawLine({
        start: { x: marginX, y: headBottomY },
        end: { x: pageDims.width - marginX, y: headBottomY },
        thickness: 1.5,
        color: rgb(0, 0, 0),
      });
      page.drawLine({
        start: { x: marginX, y: headBottomY - 2.5 },
        end: { x: pageDims.width - marginX, y: headBottomY - 2.5 },
        thickness: 0.5,
        color: rgb(0, 0, 0),
      });
      contentStartY = headBottomY - 14;
    } else {
      const logoMaxSize = orientation === "landscape" ? 44 : 48;
      let drawnLogoWidth = 0;

      if (logoImage) {
        const dims = logoImage.scale(1);
        const scale = Math.min(logoMaxSize / dims.width, logoMaxSize / dims.height);
        const drawW = dims.width * scale;
        const drawH = dims.height * scale;
        drawnLogoWidth = drawW;
        page.drawImage(logoImage, {
          x: marginX,
          y: topY - drawH,
          width: drawW,
          height: drawH,
        });
      }

      const sidePadding = Math.max(drawnLogoWidth + 12, logoMaxSize + 12);
      const headMaxTextWidth = Math.max(160, contentWidth - sidePadding * 2);

      const renderedHeadLines: Array<{ text: string; font: PDFFont; size: number }> = [];
      headLines.forEach((rawLine, idx) => {
        const size = idx === 0 ? 10.5 : idx === 1 ? 12.5 : 9.5;
        const font = idx <= 1 ? fontBold : fontRegular;
        const formatted = idx <= 1 ? rawLine.toUpperCase() : rawLine;
        for (const wrapped of wrapLineToWidth(formatted, font, size, headMaxTextWidth)) {
          renderedHeadLines.push({ text: wrapped, font, size });
        }
      });

      let headTextY = topY - 10;
      const headTextLineStep = 13.5;
      for (const item of renderedHeadLines) {
        const w = item.font.widthOfTextAtSize(item.text, item.size);
        const x = marginX + (contentWidth - w) / 2;
        page.drawText(item.text, {
          x,
          y: headTextY,
          size: item.size,
          font: item.font,
          color: rgb(0, 0, 0),
        });
        headTextY -= headTextLineStep;
      }

      const headBottomY = Math.min(topY - (logoImage ? logoMaxSize + 6 : 30), headTextY - 2);

      page.drawLine({
        start: { x: marginX, y: headBottomY },
        end: { x: pageDims.width - marginX, y: headBottomY },
        thickness: 1.5,
        color: rgb(0, 0, 0),
      });
      page.drawLine({
        start: { x: marginX, y: headBottomY - 2.5 },
        end: { x: pageDims.width - marginX, y: headBottomY - 2.5 },
        thickness: 0.5,
        color: rgb(0, 0, 0),
      });
      contentStartY = headBottomY - 14;
    }

    if (footerPdfImage) {
      page.drawImage(footerPdfImage, {
        x: footerImgX,
        y: marginBottom + 8,
        width: footerImgWidthPt,
        height: footerImgHeightPt,
      });
    } else {
      const ruleY = footerTopY - 4;
      page.drawLine({
        start: { x: marginX, y: ruleY },
        end: { x: pageDims.width - marginX, y: ruleY },
        thickness: 0.6,
        color: rgb(0.35, 0.35, 0.35),
      });

      let fy = ruleY - 11;
      for (const fLine of wrappedFooterLines) {
        const w = fontRegular.widthOfTextAtSize(fLine, 7.5);
        const fx = marginX + (contentWidth - w) / 2;
        page.drawText(fLine, {
          x: fx,
          y: fy,
          size: 7.5,
          font: fontRegular,
          color: rgb(0.15, 0.15, 0.15),
        });
        fy -= footerLineHeight;
      }
    }

    return contentStartY;
  };

  const pages: PDFPage[] = [];
  const startNewPage = () => {
    const p = pdfDoc.addPage([pageDims.width, pageDims.height]);
    pages.push(p);
    const cursorY = drawPageChrome(p);
    return { page: p, cursorY };
  };

  for (const group of groups) {
    let { page, cursorY } = startNewPage();

    const titleText = sanitizeWinAnsi(`REKAP ${group.name.toUpperCase()}`);
    const titleW = fontBold.widthOfTextAtSize(titleText, 10.5);
    page.drawText(titleText, {
      x: marginX + (contentWidth - titleW) / 2,
      y: cursorY,
      size: 10.5,
      font: fontBold,
      color: rgb(0.08, 0.08, 0.08),
    });
    cursorY -= 13;

    const capText = sanitizeWinAnsi(`${group.rows.length} pengajuan - ${caption}`);
    const capW = fontRegular.widthOfTextAtSize(capText, 8);
    page.drawText(capText, {
      x: marginX + (contentWidth - capW) / 2,
      y: cursorY,
      size: 8,
      font: fontRegular,
      color: rgb(0.25, 0.25, 0.25),
    });
    cursorY -= 12;

    const colCount = group.headers.length;
    const colWidths = computeColumnWidths(group.headers, contentWidth);
    const tableFontSize = colCount > 12 ? 6.8 : 7.6;
    const cellPadX = 3.5;
    const cellPadY = 3.5;
    const lineHeight = tableFontSize + 2.5;

    const measureRow = (cells: string[], font: PDFFont) => {
      const wrapped = cells.map((cell, idx) =>
        wrapLineToWidth(
          cell ?? "",
          font,
          tableFontSize,
          Math.max(12, colWidths[idx]! - cellPadX * 2),
        ),
      );
      const maxLines = wrapped.reduce((m, lines) => Math.max(m, lines.length), 1);
      const height = maxLines * lineHeight + cellPadY * 2;
      return { wrapped, height };
    };

    const drawRow = (
      targetPage: PDFPage,
      topY: number,
      measured: { wrapped: string[][]; height: number },
      font: PDFFont,
      isHeader: boolean,
    ) => {
      let x = marginX;
      for (let i = 0; i < colWidths.length; i++) {
        const w = colWidths[i]!;
        targetPage.drawRectangle({
          x,
          y: topY - measured.height,
          width: w,
          height: measured.height,
          ...(isHeader ? { color: rgb(0.96, 0.93, 0.93) } : {}),
          borderColor: rgb(0.62, 0.62, 0.62),
          borderWidth: 0.5,
        });
        const lines = measured.wrapped[i] ?? [""];
        let textY = topY - cellPadY - tableFontSize + 1;
        for (const line of lines) {
          targetPage.drawText(line, {
            x: x + cellPadX,
            y: textY,
            size: tableFontSize,
            font,
            color: rgb(0.1, 0.1, 0.1),
          });
          textY -= lineHeight;
        }
        x += w;
      }
      return topY - measured.height;
    };

    const headerMeasured = measureRow(group.headers, fontBold);
    if (cursorY - headerMeasured.height < footerTopY + 4) {
      ({ page, cursorY } = startNewPage());
    }
    cursorY = drawRow(page, cursorY, headerMeasured, fontBold, true);

    for (const row of group.rows) {
      const rowMeasured = measureRow(row, fontRegular);
      if (cursorY - rowMeasured.height < footerTopY + 4) {
        ({ page, cursorY } = startNewPage());
        cursorY = drawRow(page, cursorY, headerMeasured, fontBold, true);
      }
      cursorY = drawRow(page, cursorY, rowMeasured, fontRegular, false);
    }
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    const label = sanitizeWinAnsi(`Halaman ${idx + 1} dari ${totalPages}`);
    const labelWidth = fontRegular.widthOfTextAtSize(label, 7.2);
    p.drawText(label, {
      x: pageDims.width - marginX - labelWidth,
      y: Math.max(8, marginBottom - 8),
      size: 7.2,
      font: fontRegular,
      color: rgb(0.35, 0.35, 0.35),
    });
  });

  return pdfDoc.save();
}
