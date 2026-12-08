import type { SupabaseClient } from "@supabase/supabase-js";
import PizZip from "pizzip";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Database } from "@/integrations/supabase/types";
import {
  resolveLetterheadForOrientation,
  type PageOrientation,
  type PaperSize,
} from "./letterhead";
import type { ReportGroup } from "./service-report";
import { computeColumnWidths, sanitizeWinAnsi, wrapLineToWidth } from "./service-report-pdf";
import {
  ensureSuketKopAndFooterInDocx,
  readPortalLetterheadForDocx,
} from "./suket-kop-footer.server";
import {
  renderDocxChromeTemplatePdf,
  renderHeaderOrFooterPartsHtml,
} from "./suket-pdf-generator.server";

function buildBlankReportDocxBytes(
  paperSize: PaperSize = "A4",
  orientation: PageOrientation = "landscape",
): Uint8Array {
  const portraitW = paperSize === "F4" ? 12189 : 11906;
  const portraitH = paperSize === "F4" ? 18709 : 16838;
  const pgSzXml =
    orientation === "landscape"
      ? `<w:pgSz w:w="${portraitH}" w:h="${portraitW}" w:orient="landscape"/>`
      : `<w:pgSz w:w="${portraitW}" w:h="${portraitH}"/>`;

  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      "</Types>",
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>",
  );
  zip.file(
    "word/_rels/document.xml.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
  );
  zip.file(
    "word/document.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      "<w:body>" +
      "<w:p/>" +
      `<w:sectPr>${pgSzXml}<w:pgMar w:top="520" w:right="680" w:bottom="480" w:left="680" w:header="400" w:footer="360" w:gutter="0"/></w:sectPr>` +
      "</w:body></w:document>",
  );
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}

function resolveEffectiveDocxBytes(
  portalKop: Awaited<ReturnType<typeof readPortalLetterheadForDocx>>,
  orientation: PageOrientation,
): ArrayBuffer | null {
  const resolved = resolveLetterheadForOrientation(portalKop.letterhead, orientation);
  const landscapeActive =
    orientation === "landscape" && portalKop.letterhead.landscape_enabled !== false;
  if (landscapeActive) {
    return (
      portalKop.landscapeTemplateDocxBytes ??
      (resolved.template_path && resolved.template_path === portalKop.letterhead.template_path
        ? portalKop.templateDocxBytes
        : null)
    );
  }
  return portalKop.templateDocxBytes;
}

export async function buildServerServiceReportPdf(
  db: SupabaseClient<Database>,
  options: {
    groups: ReportGroup[];
    caption: string;
    paperSize?: PaperSize;
    orientation?: PageOrientation;
  },
): Promise<Uint8Array | null> {
  const { groups, caption, paperSize = "A4", orientation = "landscape" } = options;
  if (!groups.length) return null;

  const portalKop = await readPortalLetterheadForDocx(db);
  const effectiveDocxBytes = resolveEffectiveDocxBytes(portalKop, orientation);
  if (!effectiveDocxBytes) {
    return null;
  }

  let chrome: Awaited<ReturnType<typeof renderDocxChromeTemplatePdf>>;
  try {
    const blankDocx = buildBlankReportDocxBytes(paperSize, orientation);
    const enhancedDocx = ensureSuketKopAndFooterInDocx(blankDocx, {
      ...portalKop,
      orientation,
    });
    chrome = await renderDocxChromeTemplatePdf(enhancedDocx);
  } catch {
    return null;
  }

  const pdfDoc = await PDFDocument.create();
  const [embeddedChrome] = await pdfDoc.embedPdf(chrome.chromePdfBytes, [0]);
  if (!embeddedChrome) return null;

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = chrome.pageWidth;
  const pageHeight = chrome.pageHeight;
  const marginX = chrome.marginLeft;
  const contentWidth = Math.max(120, pageWidth - chrome.marginLeft - chrome.marginRight);
  const contentStartY = chrome.bodyTopY - 6;
  const footerStopY = chrome.bodyBottomLimit + 6;

  const pages: PDFPage[] = [];
  const startNewPage = () => {
    const p = pdfDoc.addPage([pageWidth, pageHeight]);
    p.drawPage(embeddedChrome, {
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
    });
    pages.push(p);
    return { page: p, cursorY: contentStartY };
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
    if (cursorY - headerMeasured.height < footerStopY) {
      ({ page, cursorY } = startNewPage());
    }
    cursorY = drawRow(page, cursorY, headerMeasured, fontBold, true);

    for (const row of group.rows) {
      const rowMeasured = measureRow(row, fontRegular);
      if (cursorY - rowMeasured.height < footerStopY) {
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
      x: pageWidth - chrome.marginRight - labelWidth,
      y: 11,
      size: 7.2,
      font: fontRegular,
      color: rgb(0.35, 0.35, 0.35),
    });
  });

  return pdfDoc.save();
}

export async function readServerReportPrintChrome(
  db: SupabaseClient<Database>,
  orientation: PageOrientation = "landscape",
): Promise<{ headHtml: string; footerHtml: string } | null> {
  const portalKop = await readPortalLetterheadForDocx(db);
  const effectiveDocxBytes = resolveEffectiveDocxBytes(portalKop, orientation);
  if (!effectiveDocxBytes) {
    return null;
  }

  try {
    const blankDocx = buildBlankReportDocxBytes("A4", orientation);
    const enhancedDocx = ensureSuketKopAndFooterInDocx(blankDocx, {
      ...portalKop,
      orientation,
    });
    const zip = new PizZip(enhancedDocx);
    const headInner = renderHeaderOrFooterPartsHtml(zip, "header");
    if (!headInner.trim()) return null;
    const footerInner = renderHeaderOrFooterPartsHtml(zip, "footer");
    return {
      headHtml: `<header class="kop kop-word docx-kop" data-report-kop="${orientation}">${headInner}</header>`,
      footerHtml: footerInner
        ? `<footer class="document-footer docx-footer" data-report-footer="${orientation}">${footerInner}</footer>`
        : "",
    };
  } catch {
    return null;
  }
}
