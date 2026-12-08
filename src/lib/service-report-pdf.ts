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

function wrapLineToWidth(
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
          // Break very long words/URLs cleanly so they stay inside cell borders.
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
  if (h === "no") return 0.36;
  if (h === "kode") return 0.68;
  if (h === "nim") return 0.82;
  if (h === "status") return 0.78;
  if (
    h.includes("judul") ||
    h.includes("dosen pembimbing") ||
    h.includes("catatan") ||
    h.includes("tautan")
  ) {
    return colCount > 12 ? 1.85 : 2.1;
  }
  if (h.includes("nama") || h.includes("program studi") || h.includes("hasil")) {
    return 1.25;
  }
  if (h.includes("wita") || h.includes("diajukan") || h.includes("diperbarui")) {
    return 0.95;
  }
  return 0.95;
}

function computeColumnWidths(headers: string[], totalWidth: number): number[] {
  const weights = headers.map((h) => columnWeight(h, headers.length));
  const sum = weights.reduce((acc, w) => acc + w, 0) || 1;
  return weights.map((w) => (w / sum) * totalWidth);
}

async function defaultLoadImageAsPng(url: string): Promise<Uint8Array | null> {
  if (typeof document === "undefined" || typeof Image === "undefined" || !url) {
    return null;
  }
  const loadSingle = (targetUrl: string) =>
    new Promise<Uint8Array | null>((resolve) => {
      const img = new Image();
      if (/^https?:\/\//i.test(targetUrl) && !targetUrl.startsWith(window.location.origin)) {
        img.crossOrigin = "anonymous";
      }
      const timer = window.setTimeout(() => resolve(null), 2500);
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
          canvas.toBlob((blob) => {
            if (!blob) {
              resolve(null);
              return;
            }
            void blob.arrayBuffer().then(
              (buf) => resolve(new Uint8Array(buf)),
              () => resolve(null),
            );
          }, "image/png");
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

  const primary = await loadSingle(url);
  if (primary) return primary;
  const fallbackUrl = `${window.location.origin}${DEFAULT_PORTAL_LOGO_URL}`;
  if (url !== fallbackUrl && url !== DEFAULT_PORTAL_LOGO_URL) {
    return loadSingle(fallbackUrl);
  }
  return null;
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

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageDims = getPaperSizePt(paperSize, orientation);
  const marginX = 34;
  const marginTop = 28;
  const marginBottom = 26;
  const contentWidth = pageDims.width - marginX * 2;

  const { logoUrl, headLines, footerLines } = resolveReportBranding(letterhead, origin);
  let logoImage: PDFImage | null = null;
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

  const footerTextMaxWidth = Math.max(120, contentWidth - 88);
  const wrappedFooterLines = footerLines.flatMap((line) =>
    wrapLineToWidth(line, fontRegular, 7.5, footerTextMaxWidth),
  );
  const footerLineHeight = 10;
  const footerAreaHeight = Math.max(24, wrappedFooterLines.length * footerLineHeight + 14);
  const footerTopY = marginBottom + footerAreaHeight;

  const drawPageChrome = (page: PDFPage): number => {
    const topY = pageDims.height - marginTop;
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

    // Double rule under kop header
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

    // Footer separator rule & address/contact lines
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

    return headBottomY - 14;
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
    const tableFontSize = colCount > 13 ? 6.6 : 7.3;
    const cellPadX = 3;
    const cellPadY = 3.5;
    const lineHeight = tableFontSize + 2.4;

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
          color: isHeader ? rgb(0.96, 0.93, 0.93) : undefined,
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

  // Stamp exact page numbers at bottom right inside footer area
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    const label = sanitizeWinAnsi(`Halaman ${idx + 1} dari ${totalPages}`);
    const labelWidth = fontRegular.widthOfTextAtSize(label, 7.2);
    p.drawText(label, {
      x: pageDims.width - marginX - labelWidth,
      y: marginBottom - 6,
      size: 7.2,
      font: fontRegular,
      color: rgb(0.35, 0.35, 0.35),
    });
  });

  return pdfDoc.save();
}
