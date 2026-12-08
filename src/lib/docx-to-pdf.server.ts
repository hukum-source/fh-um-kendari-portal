import PizZip from "pizzip";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import type { PageOrientation, PaperSize } from "./letterhead";

export type PdfLetterheadFallback = {
  line1?: string;
  line2?: string;
  line3?: string;
  address?: string;
  contact?: string;
  footerText?: string;
};

type Alignment = "left" | "center" | "right" | "justify";

type ParsedRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontSizePt: number;
  isBreak?: boolean;
  isTab?: boolean;
  imageRelId?: string;
  imageWidthPt?: number;
  imageHeightPt?: number;
};

type ParsedParagraph = {
  kind: "paragraph";
  align: Alignment;
  spaceBeforePt: number;
  spaceAfterPt: number;
  leftIndentPt: number;
  firstLineIndentPt: number;
  lineSpacingMult: number;
  hasBottomBorder: boolean;
  bottomBorderDouble: boolean;
  runs: ParsedRun[];
};

type ParsedCell = {
  widthPt: number;
  paragraphs: ParsedParagraph[];
  borderTop: boolean;
  borderBottom: boolean;
  borderLeft: boolean;
  borderRight: boolean;
};

type ParsedRow = {
  cells: ParsedCell[];
};

type ParsedTable = {
  kind: "table";
  rows: ParsedRow[];
  leftIndentPt: number;
};

type ParsedBlock = ParsedParagraph | ParsedTable;

type ImageAsset = {
  width: number;
  height: number;
  embed: (doc: PDFDocument) => Promise<PDFImage>;
};

const TWIPS_TO_PT = 1 / 20;
const EMU_TO_PT = 1 / 12700;

function twipsToPt(raw: string | undefined, fallbackPt: number): number {
  if (!raw) return fallbackPt;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n * TWIPS_TO_PT : fallbackPt;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

/** Ensures text is safely encodable by StandardFonts WinAnsi encoding. */
export function sanitizeWinAnsiText(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/[^\x20-\x7E\xA1-\xFF\n\t]/g, " ");
}

/** Splits XML siblings matching a specific top-level tag name cleanly without matching nested tags. */
function extractTopLevelChildren(
  xml: string,
  tagNames: string[],
): Array<{ tag: string; inner: string; attrs: string }> {
  const results: Array<{ tag: string; inner: string; attrs: string }> = [];
  let pos = 0;
  const openRe = new RegExp(`<(${tagNames.join("|")})\\b([^>]*)>`, "g");

  while (pos < xml.length) {
    openRe.lastIndex = pos;
    const match = openRe.exec(xml);
    if (!match) break;

    const tag = match[1]!;
    const attrs = match[2] ?? "";
    const fullOpen = match[0];

    if (fullOpen.endsWith("/>")) {
      results.push({ tag, inner: "", attrs });
      pos = match.index + fullOpen.length;
      continue;
    }

    const startInner = match.index + fullOpen.length;
    let depth = 1;
    let scanPos = startInner;
    const tagRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, "g");

    while (depth > 0) {
      tagRe.lastIndex = scanPos;
      const nextTag = tagRe.exec(xml);
      if (!nextTag) {
        scanPos = xml.length;
        break;
      }
      if (nextTag[1] === "/") {
        depth -= 1;
        if (depth === 0) {
          results.push({ tag, inner: xml.slice(startInner, nextTag.index), attrs });
          pos = nextTag.index + nextTag[0].length;
          break;
        }
      } else if (!nextTag[0].endsWith("/>")) {
        depth += 1;
      }
      scanPos = nextTag.index + nextTag[0].length;
    }

    if (depth > 0) {
      results.push({ tag, inner: xml.slice(startInner), attrs });
      break;
    }
  }

  return results;
}

function getAttr(tagStr: string, attrName: string): string | undefined {
  const re = new RegExp(`${attrName}\\s*=\\s*["']([^"']*)["']`);
  return tagStr.match(re)?.[1];
}

function parseRuns(pXml: string, defaultFontSizePt: number): ParsedRun[] {
  const runs: ParsedRun[] = [];
  const children = extractTopLevelChildren(pXml, ["w:r", "w:hyperlink"]);

  for (const child of children) {
    if (child.tag === "w:hyperlink") {
      runs.push(...parseRuns(child.inner, defaultFontSizePt));
      continue;
    }

    const rXml = child.inner;
    const rPr = extractTopLevelChildren(rXml, ["w:rPr"])[0]?.inner ?? "";
    const bold =
      /<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/i.test(rPr) &&
      !/<w:b\s+w:val="(?:0|false|off)"\s*\/>/i.test(rPr);
    const italic =
      /<w:i(?:\s+w:val="(?:1|true|on)")?\s*\/>/i.test(rPr) &&
      !/<w:i\s+w:val="(?:0|false|off)"\s*\/>/i.test(rPr);
    const underline = /<w:u\b[^>]*w:val="(?!none)[^"]+"/.test(rPr) || /<w:u\s*\/>/.test(rPr);
    const szMatch = rPr.match(/<w:sz\b[^>]*w:val="(\d+)"/);
    const fontSizePt = szMatch
      ? Math.max(7, Math.min(36, Number(szMatch[1]) / 2))
      : defaultFontSizePt;

    // Images inside drawing or pict (VML) elements
    const blipMatch = rXml.match(/<a:blip\b[^>]*r:embed="([^"]+)"/);
    const extentMatch = rXml.match(/<wp:extent\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
    const vmlImageMatch = !blipMatch ? rXml.match(/<v:imagedata\b[^>]*r:id="([^"]+)"/) : null;
    const relImageId = blipMatch?.[1] ?? vmlImageMatch?.[1];
    if (relImageId) {
      const wPt = extentMatch ? Number(extentMatch[1]) * EMU_TO_PT : 48;
      const hPt = extentMatch ? Number(extentMatch[2]) * EMU_TO_PT : 48;
      runs.push({
        text: "",
        bold,
        italic,
        underline,
        fontSizePt,
        imageRelId: relImageId,
        imageWidthPt: Math.min(480, Math.max(12, wPt)),
        imageHeightPt: Math.min(240, Math.max(12, hPt)),
      });
    }

    // Inline text, breaks, tabs in run order
    const tokenRe = /<(w:t|w:br|w:cr|w:tab)\b([^>]*)(?:\/>|>([\s\S]*?)<\/w:t>)/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(rXml)) !== null) {
      const tTag = m[1]!;
      if (tTag === "w:br" || tTag === "w:cr") {
        runs.push({ text: "\n", bold, italic, underline, fontSizePt, isBreak: true });
      } else if (tTag === "w:tab") {
        runs.push({ text: "    ", bold, italic, underline, fontSizePt, isTab: true });
      } else {
        const text = sanitizeWinAnsiText(decodeXmlEntities(m[3] ?? ""));
        if (text.length > 0) {
          runs.push({ text, bold, italic, underline, fontSizePt });
        }
      }
    }
  }

  return runs;
}

function parseParagraph(pXml: string, defaultFontSizePt = 11): ParsedParagraph {
  const pPr = extractTopLevelChildren(pXml, ["w:pPr"])[0]?.inner ?? "";
  const jcRaw = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/)?.[1];
  const align: Alignment =
    jcRaw === "center"
      ? "center"
      : jcRaw === "right" || jcRaw === "end"
        ? "right"
        : jcRaw === "both" || jcRaw === "distribute"
          ? "justify"
          : "left";

  const spacingTag = pPr.match(/<w:spacing\b([^>]*)\/>/)?.[1] ?? "";
  const spaceBeforePt = twipsToPt(getAttr(spacingTag, "w:before"), 0);
  const spaceAfterPt = twipsToPt(getAttr(spacingTag, "w:after"), 4);
  const lineRaw = getAttr(spacingTag, "w:line");
  const lineRule = getAttr(spacingTag, "w:lineRule");
  const lineSpacingMult =
    lineRaw && (!lineRule || lineRule === "auto")
      ? Math.max(1.05, Math.min(2.0, Number(lineRaw) / 240))
      : 1.25;

  const indTag = pPr.match(/<w:ind\b([^>]*)\/>/)?.[1] ?? "";
  const leftIndentPt = twipsToPt(getAttr(indTag, "w:left") ?? getAttr(indTag, "w:start"), 0);
  const firstLineIndentPt = twipsToPt(getAttr(indTag, "w:firstLine"), 0);

  const bottomBorderTag = pPr.match(/<w:pBdr>[\s\S]*?<w:bottom\b([^>]*)\/>[\s\S]*?<\/w:pBdr>/)?.[1];
  const borderVal = bottomBorderTag ? getAttr(bottomBorderTag, "w:val") : undefined;
  const hasBottomBorder = Boolean(borderVal && borderVal !== "none" && borderVal !== "nil");
  const bottomBorderDouble = borderVal === "double";

  return {
    kind: "paragraph",
    align,
    spaceBeforePt,
    spaceAfterPt,
    leftIndentPt,
    firstLineIndentPt,
    lineSpacingMult,
    hasBottomBorder,
    bottomBorderDouble,
    runs: parseRuns(pXml, defaultFontSizePt),
  };
}

function hasExplicitVisibleBorder(bordersXml: string, side: string): boolean | null {
  const m = bordersXml.match(new RegExp(`<w:${side}\\b([^>]*)\\/>`));
  if (!m) return null;
  const val = getAttr(m[1] ?? "", "w:val");
  if (!val || val === "none" || val === "nil") return false;
  return true;
}

function parseTable(tblXml: string, contentWidthPt: number): ParsedTable {
  const tblPr = extractTopLevelChildren(tblXml, ["w:tblPr"])[0]?.inner ?? "";
  const tblBorders = tblPr.match(/<w:tblBorders>([\s\S]*?)<\/w:tblBorders>/)?.[1] ?? "";
  const tblIndTag = tblPr.match(/<w:tblInd\b([^>]*)\/>/)?.[1] ?? "";
  const leftIndentPt = twipsToPt(getAttr(tblIndTag, "w:w"), 0);

  const defaultTop = hasExplicitVisibleBorder(tblBorders, "top") ?? false;
  const defaultBottom = hasExplicitVisibleBorder(tblBorders, "bottom") ?? false;
  const defaultLeft = hasExplicitVisibleBorder(tblBorders, "left") ?? false;
  const defaultRight = hasExplicitVisibleBorder(tblBorders, "right") ?? false;
  const defaultInsideH = hasExplicitVisibleBorder(tblBorders, "insideH") ?? false;
  const defaultInsideV = hasExplicitVisibleBorder(tblBorders, "insideV") ?? false;

  const gridCols: number[] = [];
  const tblGrid = extractTopLevelChildren(tblXml, ["w:tblGrid"])[0]?.inner ?? "";
  for (const colMatch of tblGrid.matchAll(/<w:gridCol\b[^>]*w:w="(\d+)"/g)) {
    gridCols.push(Number(colMatch[1]) * TWIPS_TO_PT);
  }

  const trNodes = extractTopLevelChildren(tblXml, ["w:tr"]);
  const rows: ParsedRow[] = [];

  for (let rIdx = 0; rIdx < trNodes.length; rIdx++) {
    const tcNodes = extractTopLevelChildren(trNodes[rIdx]!.inner, ["w:tc"]);
    const rawCells = tcNodes.map((tc, cIdx) => {
      const tcPr = extractTopLevelChildren(tc.inner, ["w:tcPr"])[0]?.inner ?? "";
      const tcW = tcPr.match(/<w:tcW\b[^>]*w:w="(\d+)"/);
      const tcWType = tcPr.match(/<w:tcW\b[^>]*w:type="([^"]+)"/)?.[1];
      let widthPt = 0;
      if (tcW && tcWType !== "pct" && tcWType !== "auto") {
        widthPt = Number(tcW[1]) * TWIPS_TO_PT;
      } else if (gridCols[cIdx]) {
        widthPt = gridCols[cIdx]!;
      }

      const tcBorders = tcPr.match(/<w:tcBorders>([\s\S]*?)<\/w:tcBorders>/)?.[1] ?? "";
      const bTop =
        hasExplicitVisibleBorder(tcBorders, "top") ?? (rIdx === 0 ? defaultTop : defaultInsideH);
      const bBottom =
        hasExplicitVisibleBorder(tcBorders, "bottom") ??
        (rIdx === trNodes.length - 1 ? defaultBottom : defaultInsideH);
      const bLeft =
        hasExplicitVisibleBorder(tcBorders, "left") ?? (cIdx === 0 ? defaultLeft : defaultInsideV);
      const bRight =
        hasExplicitVisibleBorder(tcBorders, "right") ??
        (cIdx === tcNodes.length - 1 ? defaultRight : defaultInsideV);

      const pNodes = extractTopLevelChildren(tc.inner, ["w:p"]);
      const paragraphs = pNodes.map((p) => parseParagraph(p.inner, 10.5));
      return {
        widthPt,
        paragraphs,
        borderTop: bTop,
        borderBottom: bBottom,
        borderLeft: bLeft,
        borderRight: bRight,
      };
    });

    const totalDeclared = rawCells.reduce((sum, c) => sum + c.widthPt, 0);
    if (totalDeclared <= 0) {
      const equalW = contentWidthPt / Math.max(1, rawCells.length);
      for (const c of rawCells) c.widthPt = equalW;
    } else if (totalDeclared > contentWidthPt * 1.02) {
      const scale = contentWidthPt / totalDeclared;
      for (const c of rawCells) c.widthPt *= scale;
    } else if (rawCells.some((c) => c.widthPt === 0)) {
      const missingCount = rawCells.filter((c) => c.widthPt === 0).length;
      const rem = Math.max(40, contentWidthPt - totalDeclared) / missingCount;
      for (const c of rawCells) if (c.widthPt === 0) c.widthPt = rem;
    }

    rows.push({ cells: rawCells });
  }

  return { kind: "table", rows, leftIndentPt };
}

function parseBodyBlocks(bodyXml: string, contentWidthPt: number): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const children = extractTopLevelChildren(bodyXml, ["w:p", "w:tbl"]);
  for (const child of children) {
    if (child.tag === "w:p") {
      blocks.push(parseParagraph(child.inner, 11));
    } else if (child.tag === "w:tbl") {
      blocks.push(parseTable(child.inner, contentWidthPt));
    }
  }
  while (blocks.length > 0 && !hasVisibleBlocks([blocks[blocks.length - 1]!])) {
    blocks.pop();
  }
  return blocks;
}

function normalizeZipRelTarget(target: string): string {
  const cleanTarget = target.replace(/^\/+/, "");
  const rawParts = (cleanTarget.startsWith("word/") ? cleanTarget : `word/${cleanTarget}`).split(
    "/",
  );
  const stack: string[] = [];
  for (const part of rawParts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join("/");
}

function loadImagesFromZip(zip: PizZip, relsPath: string): Map<string, ImageAsset> {
  const assets = new Map<string, ImageAsset>();
  const relsXml = zip.file(relsPath)?.asText();
  if (!relsXml) return assets;

  for (const relMatch of relsXml.matchAll(/<Relationship\b([^>]*)\/>/g)) {
    const attrs = relMatch[1] ?? "";
    const rId = getAttr(attrs, "Id");
    const target = getAttr(attrs, "Target");
    if (!rId || !target || /^(https?:|mailto:)/i.test(target)) continue;

    const normalized = normalizeZipRelTarget(target);
    const mediaFile =
      zip.file(normalized) ??
      (target.includes("media/") ? zip.file(`word/media/${target.split("/").pop()}`) : null);
    if (!mediaFile) continue;

    const lower = mediaFile.name.toLowerCase();
    const bytes = mediaFile.asUint8Array();
    if (lower.endsWith(".png")) {
      assets.set(rId, {
        width: 100,
        height: 100,
        embed: (doc) => doc.embedPng(bytes),
      });
    } else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
      assets.set(rId, {
        width: 100,
        height: 100,
        embed: (doc) => doc.embedJpg(bytes),
      });
    }
  }

  return assets;
}

type FontSet = {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  boldItalic: PDFFont;
};

function pickFont(fonts: FontSet, bold: boolean, italic: boolean): PDFFont {
  if (bold && italic) return fonts.boldItalic;
  if (bold) return fonts.bold;
  if (italic) return fonts.italic;
  return fonts.regular;
}

type WordPiece = {
  text: string;
  font: PDFFont;
  fontSizePt: number;
  bold: boolean;
  underline: boolean;
  widthPt: number;
  isNewline?: boolean;
  image?: { relId: string; widthPt: number; heightPt: number };
};

function tokenizeRunsToPieces(runs: ParsedRun[], fonts: FontSet): WordPiece[] {
  const pieces: WordPiece[] = [];
  for (const run of runs) {
    if (run.imageRelId) {
      pieces.push({
        text: "",
        font: fonts.regular,
        fontSizePt: run.fontSizePt,
        bold: false,
        underline: false,
        widthPt: run.imageWidthPt ?? 48,
        image: {
          relId: run.imageRelId,
          widthPt: run.imageWidthPt ?? 48,
          heightPt: run.imageHeightPt ?? 48,
        },
      });
      continue;
    }
    const font = pickFont(fonts, run.bold, run.italic);
    const segments = run.text.split("\n");
    for (let s = 0; s < segments.length; s++) {
      if (s > 0) {
        pieces.push({
          text: "",
          font,
          fontSizePt: run.fontSizePt,
          bold: run.bold,
          underline: false,
          widthPt: 0,
          isNewline: true,
        });
      }
      const lineStr = segments[s]!;
      const tokens = lineStr.split(/(\s+)/);
      for (const tok of tokens) {
        if (!tok) continue;
        const safeTok = sanitizeWinAnsiText(tok);
        let widthPt = 0;
        try {
          widthPt = font.widthOfTextAtSize(safeTok, run.fontSizePt);
        } catch {
          widthPt = safeTok.length * run.fontSizePt * 0.5;
        }
        pieces.push({
          text: safeTok,
          font,
          fontSizePt: run.fontSizePt,
          bold: run.bold,
          underline: run.underline,
          widthPt,
        });
      }
    }
  }
  return pieces;
}

type VisualLine = {
  pieces: WordPiece[];
  widthPt: number;
  maxFontPt: number;
  maxImageHeightPt: number;
};

function layoutParagraphLines(
  paragraph: ParsedParagraph,
  maxWidthPt: number,
  fonts: FontSet,
): VisualLine[] {
  const pieces = tokenizeRunsToPieces(paragraph.runs, fonts);
  if (pieces.length === 0) {
    return [{ pieces: [], widthPt: 0, maxFontPt: 11, maxImageHeightPt: 0 }];
  }

  const lines: VisualLine[] = [];
  let current: WordPiece[] = [];
  let currentW = 0;
  let lineIndex = 0;

  const lineAvail = () =>
    Math.max(
      40,
      maxWidthPt - paragraph.leftIndentPt - (lineIndex === 0 ? paragraph.firstLineIndentPt : 0),
    );

  const pushLine = () => {
    while (
      current.length > 0 &&
      current[current.length - 1]!.text.trim() === "" &&
      !current[current.length - 1]!.image
    ) {
      current.pop();
    }
    const widthPt = current.reduce((acc, p) => acc + p.widthPt, 0);
    const maxFontPt = current.reduce((acc, p) => Math.max(acc, p.fontSizePt), 10);
    const maxImageHeightPt = current.reduce((acc, p) => Math.max(acc, p.image?.heightPt ?? 0), 0);
    lines.push({ pieces: current, widthPt, maxFontPt, maxImageHeightPt });
    current = [];
    currentW = 0;
    lineIndex += 1;
  };

  for (const piece of pieces) {
    if (piece.isNewline) {
      pushLine();
      continue;
    }
    if (current.length === 0 && !piece.image && piece.text.trim() === "") {
      continue;
    }
    const avail = lineAvail();
    if (current.length > 0 && currentW + piece.widthPt > avail && piece.text.trim() !== "") {
      pushLine();
      if (piece.text.trim() === "") continue;
    }
    current.push(piece);
    currentW += piece.widthPt;
  }

  if (current.length > 0 || lines.length === 0) {
    pushLine();
  }

  return lines;
}

async function drawVisualLines(
  page: PDFPage,
  pdfDoc: PDFDocument,
  lines: VisualLine[],
  paragraph: ParsedParagraph,
  startX: number,
  startY: number,
  maxWidthPt: number,
  imagesMap: Map<string, ImageAsset>,
  embeddedCache: Map<string, PDFImage>,
): Promise<number> {
  let y = startY - paragraph.spaceBeforePt;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const lineHeight = Math.max(
      line.maxFontPt * paragraph.lineSpacingMult,
      line.maxImageHeightPt + 4,
    );
    const baselineY = y - line.maxFontPt;

    const baseIndent = paragraph.leftIndentPt + (i === 0 ? paragraph.firstLineIndentPt : 0);
    const availWidth = Math.max(40, maxWidthPt - baseIndent);
    let cursorX = startX + baseIndent;

    if (paragraph.align === "center") {
      cursorX = startX + baseIndent + Math.max(0, (availWidth - line.widthPt) / 2);
    } else if (paragraph.align === "right") {
      cursorX = startX + baseIndent + Math.max(0, availWidth - line.widthPt);
    }

    for (const piece of line.pieces) {
      if (piece.image) {
        const asset = imagesMap.get(piece.image.relId);
        if (asset) {
          try {
            let embedded = embeddedCache.get(piece.image.relId);
            if (!embedded) {
              embedded = await asset.embed(pdfDoc);
              embeddedCache.set(piece.image.relId, embedded);
            }
            page.drawImage(embedded, {
              x: cursorX,
              y: y - piece.image.heightPt,
              width: piece.image.widthPt,
              height: piece.image.heightPt,
            });
          } catch {
            /* Skip unreadable embedded image cleanly */
          }
        }
        cursorX += piece.widthPt;
        continue;
      }
      if (piece.text) {
        try {
          page.drawText(piece.text, {
            x: cursorX,
            y: baselineY,
            size: piece.fontSizePt,
            font: piece.font,
            color: rgb(0.06, 0.06, 0.08),
          });
          if (piece.underline) {
            page.drawLine({
              start: { x: cursorX, y: baselineY - 1.5 },
              end: { x: cursorX + piece.widthPt, y: baselineY - 1.5 },
              thickness: 0.7,
              color: rgb(0.06, 0.06, 0.08),
            });
          }
        } catch {
          /* Skip unrenderable glyph */
        }
      }
      cursorX += piece.widthPt;
    }

    y -= lineHeight;
  }

  if (paragraph.hasBottomBorder) {
    const lineY = y + 2;
    page.drawLine({
      start: { x: startX, y: lineY },
      end: { x: startX + maxWidthPt, y: lineY },
      thickness: 1.2,
      color: rgb(0, 0, 0),
    });
    if (paragraph.bottomBorderDouble) {
      page.drawLine({
        start: { x: startX, y: lineY - 2.5 },
        end: { x: startX + maxWidthPt, y: lineY - 2.5 },
        thickness: 0.6,
        color: rgb(0, 0, 0),
      });
    }
    y -= 6;
  }

  return y - paragraph.spaceAfterPt;
}

function measureParagraphHeight(
  paragraph: ParsedParagraph,
  maxWidthPt: number,
  fonts: FontSet,
): { height: number; lines: VisualLine[] } {
  const lines = layoutParagraphLines(paragraph, maxWidthPt, fonts);
  let total = paragraph.spaceBeforePt + paragraph.spaceAfterPt;
  for (const l of lines) {
    total += Math.max(l.maxFontPt * paragraph.lineSpacingMult, l.maxImageHeightPt + 4);
  }
  if (paragraph.hasBottomBorder) total += 6;
  return { height: total, lines };
}

async function renderBlocksRegion(
  blocks: ParsedBlock[],
  pdfDoc: PDFDocument,
  pageRef: { page: PDFPage },
  xStart: number,
  yStart: number,
  contentWidthPt: number,
  fonts: FontSet,
  imagesMap: Map<string, ImageAsset>,
  embeddedCache: Map<string, PDFImage>,
  allowPageBreak: boolean,
  pageSize: [number, number],
  topMarginPt: number,
  bottomLimitY: number,
  onNewPage?: (newPage: PDFPage) => Promise<number | void>,
): Promise<number> {
  let y = yStart;
  let pageHasBody = false;

  const ensureSpace = async (needed: number) => {
    if (!allowPageBreak || !pageHasBody) return;
    if (y - needed < bottomLimitY) {
      const next = pdfDoc.addPage(pageSize);
      pageRef.page = next;
      const customTop = onNewPage ? await onNewPage(next) : undefined;
      y = typeof customTop === "number" ? customTop : pageSize[1] - topMarginPt;
      pageHasBody = false;
    }
  };

  for (const block of blocks) {
    if (block.kind === "paragraph") {
      const measured = measureParagraphHeight(block, contentWidthPt, fonts);
      const visible = hasVisibleBlocks([block]);
      if (!visible) {
        if ((!allowPageBreak || pageHasBody) && y - measured.height >= bottomLimitY) {
          y -= measured.height;
        }
        continue;
      }
      const needed = Math.max(12, measured.height - block.spaceAfterPt);
      await ensureSpace(Math.min(needed, 80));
      y = await drawVisualLines(
        pageRef.page,
        pdfDoc,
        measured.lines,
        block,
        xStart,
        y,
        contentWidthPt,
        imagesMap,
        embeddedCache,
      );
      pageHasBody = true;
    } else {
      for (const row of block.rows) {
        const rowVisible = row.cells.some((c) => hasVisibleBlocks(c.paragraphs));
        const cellMeasures = row.cells.map((cell) => {
          const innerW = Math.max(24, cell.widthPt - 8);
          const pMeasures = cell.paragraphs.map((p) => measureParagraphHeight(p, innerW, fonts));
          const totalH = pMeasures.reduce((sum, m) => sum + m.height, 0) + 6;
          return { cell, innerW, pMeasures, totalH };
        });

        const rowHeight = Math.max(16, ...cellMeasures.map((m) => m.totalH));
        if (!rowVisible && allowPageBreak && !pageHasBody) continue;
        if (rowVisible) await ensureSpace(rowHeight);

        const rowTopY = y;
        const rowBottomY = y - rowHeight;
        let cellX = xStart + block.leftIndentPt;

        for (const cm of cellMeasures) {
          let cellY = rowTopY - 3;
          for (let pi = 0; pi < cm.cell.paragraphs.length; pi++) {
            const para = cm.cell.paragraphs[pi]!;
            const meas = cm.pMeasures[pi]!;
            cellY = await drawVisualLines(
              pageRef.page,
              pdfDoc,
              meas.lines,
              para,
              cellX + 4,
              cellY,
              cm.innerW,
              imagesMap,
              embeddedCache,
            );
          }

          const rightX = cellX + cm.cell.widthPt;
          const borderColor = rgb(0.25, 0.25, 0.25);
          if (cm.cell.borderTop) {
            pageRef.page.drawLine({
              start: { x: cellX, y: rowTopY },
              end: { x: rightX, y: rowTopY },
              thickness: 0.6,
              color: borderColor,
            });
          }
          if (cm.cell.borderBottom) {
            pageRef.page.drawLine({
              start: { x: cellX, y: rowBottomY },
              end: { x: rightX, y: rowBottomY },
              thickness: 0.6,
              color: borderColor,
            });
          }
          if (cm.cell.borderLeft) {
            pageRef.page.drawLine({
              start: { x: cellX, y: rowTopY },
              end: { x: cellX, y: rowBottomY },
              thickness: 0.6,
              color: borderColor,
            });
          }
          if (cm.cell.borderRight) {
            pageRef.page.drawLine({
              start: { x: rightX, y: rowTopY },
              end: { x: rightX, y: rowBottomY },
              thickness: 0.6,
              color: borderColor,
            });
          }

          cellX = rightX;
        }

        y = rowBottomY;
        if (rowVisible) pageHasBody = true;
      }
      y -= 6;
    }
  }

  if (allowPageBreak && pdfDoc.getPageCount() > 1 && !pageHasBody) {
    pdfDoc.removePage(pdfDoc.getPageCount() - 1);
  }

  return y;
}

function drawTextKopHeader(
  page: PDFPage,
  kop: PdfLetterheadFallback,
  marginLeft: number,
  contentWidth: number,
  pageHeight: number,
  fonts: FontSet,
): number {
  let y = pageHeight - 36;
  const centerDraw = (text: string | undefined, size: number, font: PDFFont, gap = 3) => {
    const clean = sanitizeWinAnsiText(text ?? "").trim();
    if (!clean) return;
    const w = font.widthOfTextAtSize(clean, size);
    const x = marginLeft + Math.max(0, (contentWidth - w) / 2);
    page.drawText(clean, { x, y: y - size, size, font, color: rgb(0, 0, 0) });
    y -= size + gap;
  };

  const hasCustomKopText = Boolean(kop.line1?.trim() || kop.line2?.trim() || kop.line3?.trim());
  centerDraw(kop.line1, 11.5, fonts.regular, 3);
  centerDraw(
    kop.line2 || (hasCustomKopText ? "" : "FAKULTAS HUKUM UNIVERSITAS MUHAMMADIYAH KENDARI"),
    13.5,
    fonts.bold,
    3,
  );
  centerDraw(kop.line3, 10.5, fonts.bold, 3);
  centerDraw(kop.address, 9, fonts.regular, 2);
  centerDraw(kop.contact, 9, fonts.regular, 4);

  page.drawLine({
    start: { x: marginLeft, y },
    end: { x: marginLeft + contentWidth, y },
    thickness: 1.5,
    color: rgb(0, 0, 0),
  });
  page.drawLine({
    start: { x: marginLeft, y: y - 2.5 },
    end: { x: marginLeft + contentWidth, y: y - 2.5 },
    thickness: 0.6,
    color: rgb(0, 0, 0),
  });
  return y - 14;
}

function hasVisibleBlocks(blocks: ParsedBlock[]): boolean {
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      if (block.hasBottomBorder) return true;
      if (block.runs.some((r) => Boolean(r.imageRelId) || r.text.trim().length > 0)) return true;
    } else {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          if (hasVisibleBlocks(cell.paragraphs)) return true;
        }
      }
    }
  }
  return false;
}

function measureBlocksRegionHeight(
  blocks: ParsedBlock[],
  contentWidthPt: number,
  fonts: FontSet,
): number {
  let total = 0;
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      total += measureParagraphHeight(block, contentWidthPt, fonts).height;
    } else {
      for (const row of block.rows) {
        const rowH = Math.max(
          16,
          ...row.cells.map((cell) => {
            const innerW = Math.max(24, cell.widthPt - 8);
            return (
              cell.paragraphs.reduce(
                (sum, p) => sum + measureParagraphHeight(p, innerW, fonts).height,
                0,
              ) + 6
            );
          }),
        );
        total += rowH;
      }
      total += 6;
    }
  }
  return total;
}

function resolveDocRelMap(zip: PizZip): Map<string, string> {
  const map = new Map<string, string>();
  const relsXml = zip.file("word/_rels/document.xml.rels")?.asText();
  if (!relsXml) return map;
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*)\/>/g)) {
    const attrs = m[1] ?? "";
    const id = getAttr(attrs, "Id");
    const target = getAttr(attrs, "Target");
    if (id && target && !/^(https?:|mailto:|#)/i.test(target)) {
      map.set(id, normalizeZipRelTarget(target));
    }
  }
  return map;
}

function resolveHeaderFooterCandidates(
  zip: PizZip,
  docXml: string,
  kind: "header" | "footer",
): string[] {
  const relMap = resolveDocRelMap(zip);
  const refTag = kind === "header" ? "w:headerReference" : "w:footerReference";
  const preferred: string[] = [];
  for (const m of docXml.matchAll(new RegExp(`<${refTag}\\b([^>]*)\\/?>`, "g"))) {
    const rId = getAttr(m[1] ?? "", "r:id");
    const resolved = rId ? relMap.get(rId) : undefined;
    if (resolved && zip.file(resolved) && !preferred.includes(resolved)) {
      preferred.push(resolved);
    }
  }
  const pattern =
    kind === "header"
      ? /^word\/header\d*(?:_kop_[^.]+)?\.xml$/
      : /^word\/footer\d*(?:_kop_[^.]+)?\.xml$/;
  const fallback = Object.keys(zip.files)
    .filter((n) => pattern.test(n) && !preferred.includes(n))
    .sort();
  return [...preferred, ...fallback];
}

function drawTextFooter(
  page: PDFPage,
  footerText: string | undefined,
  marginLeft: number,
  contentWidth: number,
  fonts: FontSet,
) {
  const clean = sanitizeWinAnsiText(footerText ?? "").trim();
  if (!clean) return;
  const wrappedLines: string[] = [];
  for (const rawLine of clean.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (fonts.regular.widthOfTextAtSize(candidate, 8.5) > contentWidth && current) {
        wrappedLines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) wrappedLines.push(current);
  }
  const lines = wrappedLines.slice(0, 4);
  if (lines.length === 0) return;

  const lineYTop = Math.max(44, 18 + lines.length * 11);
  page.drawLine({
    start: { x: marginLeft, y: lineYTop + 6 },
    end: { x: marginLeft + contentWidth, y: lineYTop + 6 },
    thickness: 0.5,
    color: rgb(0.45, 0.45, 0.45),
  });
  let y = lineYTop;
  for (const line of lines) {
    const w = fonts.regular.widthOfTextAtSize(line, 8.5);
    const x = marginLeft + Math.max(0, (contentWidth - w) / 2);
    page.drawText(line, {
      x,
      y: y - 8.5,
      size: 8.5,
      font: fonts.regular,
      color: rgb(0.2, 0.2, 0.2),
    });
    y -= 11;
  }
}

/**
 * Pure-JS OOXML (.docx) to PDF converter powered by pdf-lib & PizZip.
 * Preserves Word headers/footers, embedded logos, page margins, tables, alignment, and Kop/Footer fallback.
 */
export async function convertDocxToPdf(
  docxBytes: Uint8Array | ArrayBuffer,
  letterheadFallback?: PdfLetterheadFallback,
): Promise<Uint8Array> {
  const zip = new PizZip(docxBytes);
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) {
    throw new Error("Dokumen Word tidak valid untuk dikonversi ke PDF.");
  }

  const pdfDoc = await PDFDocument.create();
  const fonts: FontSet = {
    regular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    italic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    boldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
  };

  // A4 portrait defaults (595.28 x 841.89 pt) or template sectPr page dimensions
  const pgSzMatch = docXml.match(/<w:pgSz\b([^>]*)\/>/)?.[1] ?? "";
  let pageWidthPt = twipsToPt(getAttr(pgSzMatch, "w:w"), 595.28);
  let pageHeightPt = twipsToPt(getAttr(pgSzMatch, "w:h"), 841.89);
  if (getAttr(pgSzMatch, "w:orient") === "landscape" && pageHeightPt > pageWidthPt) {
    [pageWidthPt, pageHeightPt] = [pageHeightPt, pageWidthPt];
  }

  const pgMarMatch = docXml.match(/<w:pgMar\b([^>]*)\/>/)?.[1] ?? "";
  const marginTopPt = Math.max(48, twipsToPt(getAttr(pgMarMatch, "w:top"), 72));
  const marginBottomPt = Math.max(54, twipsToPt(getAttr(pgMarMatch, "w:bottom"), 72));
  const marginLeftPt = Math.max(42, twipsToPt(getAttr(pgMarMatch, "w:left"), 72));
  const marginRightPt = Math.max(42, twipsToPt(getAttr(pgMarMatch, "w:right"), 72));
  const contentWidthPt = Math.max(240, pageWidthPt - marginLeftPt - marginRightPt);

  let headerPartName: string | undefined;
  let headerBlocks: ParsedBlock[] = [];
  for (const cand of resolveHeaderFooterCandidates(zip, docXml, "header")) {
    const blocks = parseBodyBlocks(zip.file(cand)!.asText(), contentWidthPt);
    if (hasVisibleBlocks(blocks)) {
      headerPartName = cand;
      headerBlocks = blocks;
      break;
    }
  }

  let footerPartName: string | undefined;
  let footerBlocks: ParsedBlock[] = [];
  for (const cand of resolveHeaderFooterCandidates(zip, docXml, "footer")) {
    const blocks = parseBodyBlocks(zip.file(cand)!.asText(), contentWidthPt);
    if (hasVisibleBlocks(blocks)) {
      footerPartName = cand;
      footerBlocks = blocks;
      break;
    }
  }

  const bodyXml = docXml.match(/<w:body>([\s\S]*)<\/w:body>/)?.[1] ?? docXml;
  const bodyBlocks = parseBodyBlocks(bodyXml, contentWidthPt);

  const docImages = loadImagesFromZip(zip, "word/_rels/document.xml.rels");
  const headerImages = headerPartName
    ? loadImagesFromZip(zip, `word/_rels/${headerPartName.split("/").pop()}.rels`)
    : new Map<string, ImageAsset>();
  const footerImages = footerPartName
    ? loadImagesFromZip(zip, `word/_rels/${footerPartName.split("/").pop()}.rels`)
    : new Map<string, ImageAsset>();
  const embeddedCache = new Map<string, PDFImage>();

  const measuredFooterHeight = footerBlocks.length
    ? measureBlocksRegionHeight(footerBlocks, contentWidthPt, fonts)
    : 0;
  const footerStartY = footerBlocks.length
    ? Math.min(Math.max(58, 22 + measuredFooterHeight + 4), 170)
    : 64;
  const fallbackFooterText =
    letterheadFallback?.footerText?.trim() ||
    [letterheadFallback?.address?.trim(), letterheadFallback?.contact?.trim()]
      .filter(Boolean)
      .join(" · ");

  const bodyBottomLimitPt = footerBlocks.length
    ? Math.max(marginBottomPt, footerStartY + 10)
    : fallbackFooterText
      ? Math.max(marginBottomPt, 72)
      : marginBottomPt;

  const drawChromeForPage = async (targetPage: PDFPage): Promise<number> => {
    let bodyTopY = pageHeightPt - marginTopPt;

    if (headerBlocks.length > 0) {
      const hRef = { page: targetPage };
      const afterHeaderY = await renderBlocksRegion(
        headerBlocks,
        pdfDoc,
        hRef,
        marginLeftPt,
        pageHeightPt - 28,
        contentWidthPt,
        fonts,
        headerImages,
        embeddedCache,
        false,
        [pageWidthPt, pageHeightPt],
        marginTopPt,
        marginBottomPt,
      );
      bodyTopY = Math.min(bodyTopY, afterHeaderY - 8);
    } else if (letterheadFallback && (letterheadFallback.line1 || letterheadFallback.line2)) {
      const afterKopY = drawTextKopHeader(
        targetPage,
        letterheadFallback,
        marginLeftPt,
        contentWidthPt,
        pageHeightPt,
        fonts,
      );
      bodyTopY = Math.min(bodyTopY, afterKopY);
    }

    if (footerBlocks.length > 0) {
      const fRef = { page: targetPage };
      await renderBlocksRegion(
        footerBlocks,
        pdfDoc,
        fRef,
        marginLeftPt,
        footerStartY,
        contentWidthPt,
        fonts,
        footerImages,
        embeddedCache,
        false,
        [pageWidthPt, pageHeightPt],
        marginTopPt,
        16,
      );
    } else if (fallbackFooterText) {
      drawTextFooter(targetPage, fallbackFooterText, marginLeftPt, contentWidthPt, fonts);
    }

    return bodyTopY;
  };

  const firstPage = pdfDoc.addPage([pageWidthPt, pageHeightPt]);
  const initialBodyTopY = await drawChromeForPage(firstPage);
  const pageRef = { page: firstPage };

  await renderBlocksRegion(
    bodyBlocks,
    pdfDoc,
    pageRef,
    marginLeftPt,
    initialBodyTopY,
    contentWidthPt,
    fonts,
    docImages,
    embeddedCache,
    true,
    [pageWidthPt, pageHeightPt],
    marginTopPt,
    bodyBottomLimitPt,
    async (newPage) => drawChromeForPage(newPage),
  );

  return new Uint8Array(await pdfDoc.save());
}

/** Builds an orientation-aware Suket Aktif PDF directly when an approved letter has no DOCX source. */
export async function buildFallbackSuketPdfBytes(options: {
  letterNumber: string;
  answers: Record<string, unknown>;
  createdAt: string;
  letterhead?: PdfLetterheadFallback;
  orientation?: PageOrientation;
  paperSize?: PaperSize;
}): Promise<Uint8Array> {
  const {
    letterNumber,
    answers,
    createdAt,
    letterhead,
    orientation = "portrait",
    paperSize = "A4",
  } = options;
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fonts: FontSet = {
    regular,
    bold,
    italic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    boldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
  };

  const baseWidth = paperSize === "F4" ? 609.45 : 595.28;
  const baseHeight = paperSize === "F4" ? 935.43 : 841.89;
  const pageWidth = orientation === "landscape" ? baseHeight : baseWidth;
  const pageHeight = orientation === "landscape" ? baseWidth : baseHeight;
  const marginLeft = 72;
  const contentWidth = pageWidth - marginLeft * 2;
  const page = pdfDoc.addPage([pageWidth, pageHeight]);

  let y = drawTextKopHeader(
    page,
    letterhead ?? { line2: "FAKULTAS HUKUM UNIVERSITAS MUHAMMADIYAH KENDARI" },
    marginLeft,
    contentWidth,
    pageHeight,
    fonts,
  );
  drawTextFooter(page, letterhead?.footerText, marginLeft, contentWidth, fonts);

  const str = (key: string, alt?: string) =>
    sanitizeWinAnsiText(String(answers[key] ?? (alt ? (answers[alt] ?? "") : ""))).trim();

  const title = "SURAT KETERANGAN AKTIF KULIAH";
  const titleW = bold.widthOfTextAtSize(title, 13);
  y -= 10;
  page.drawText(title, {
    x: marginLeft + (contentWidth - titleW) / 2,
    y: y - 13,
    size: 13,
    font: bold,
    color: rgb(0, 0, 0),
  });
  page.drawLine({
    start: { x: marginLeft + (contentWidth - titleW) / 2, y: y - 15 },
    end: { x: marginLeft + (contentWidth + titleW) / 2, y: y - 15 },
    thickness: 0.9,
    color: rgb(0, 0, 0),
  });
  y -= 20;

  const numText = `Nomor: ${sanitizeWinAnsiText(letterNumber || "-")}`;
  const numW = regular.widthOfTextAtSize(numText, 11);
  page.drawText(numText, {
    x: marginLeft + (contentWidth - numW) / 2,
    y: y - 11,
    size: 11,
    font: regular,
    color: rgb(0, 0, 0),
  });
  y -= 28;

  const drawWrapped = (text: string, size = 11.5, indent = 0) => {
    const words = sanitizeWinAnsiText(text).split(/\s+/);
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (regular.widthOfTextAtSize(test, size) > contentWidth - indent && line) {
        page.drawText(line, { x: marginLeft + indent, y: y - size, size, font: regular });
        y -= size * 1.4;
        line = w;
      } else {
        line = test;
      }
    }
    if (line) {
      page.drawText(line, { x: marginLeft + indent, y: y - size, size, font: regular });
      y -= size * 1.4;
    }
  };

  drawWrapped("Yang bertanda tangan di bawah ini menerangkan dengan sesungguhnya bahwa:");
  y -= 8;

  const faculty = str("fakultas") || "Fakultas Hukum Universitas Muhammadiyah Kendari";
  const rows: Array<[string, string]> = [
    ["Nama Lengkap", str("nama", "nama_mahasiswa") || str("nama_lengkap") || "-"],
    ["NIM", str("nim") || "-"],
    ["Program Studi", str("program_studi", "prodi") || "-"],
    ["Fakultas", faculty],
    ...(str("semester") ? [["Semester", str("semester")] as [string, string]] : []),
    ...(str("tahun_akademik")
      ? [["Tahun Akademik", str("tahun_akademik")] as [string, string]]
      : []),
    ...(str("keperluan", "maksud")
      ? [["Keperluan", str("keperluan", "maksud")] as [string, string]]
      : []),
  ];

  const colonX = marginLeft + 132;
  const valX = colonX + 12;
  const maxValWidth = pageWidth - marginLeft - valX;

  for (const [label, val] of rows) {
    page.drawText(label, { x: marginLeft + 10, y: y - 11, size: 11, font: regular });
    page.drawText(":", { x: colonX, y: y - 11, size: 11, font: regular });

    // Wrap long field values safely so multiple lines never overlap
    const valWords = sanitizeWinAnsiText(val).split(/\s+/);
    let valLine = "";
    const wrappedValLines: string[] = [];
    for (const vw of valWords) {
      const test = valLine ? `${valLine} ${vw}` : vw;
      if (bold.widthOfTextAtSize(test, 11) > maxValWidth && valLine) {
        wrappedValLines.push(valLine);
        valLine = vw;
      } else {
        valLine = test;
      }
    }
    if (valLine || wrappedValLines.length === 0) wrappedValLines.push(valLine || "-");

    for (const lineText of wrappedValLines) {
      page.drawText(lineText, { x: valX, y: y - 11, size: 11, font: bold });
      y -= 16;
    }
  }

  y -= 10;
  drawWrapped(
    `Berdasarkan data administrasi akademik, mahasiswa tersebut di atas benar berstatus aktif kuliah pada ${faculty}. Demikian surat keterangan ini diterbitkan untuk dapat dipergunakan sebagaimana mestinya.`,
  );

  const dateStr = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(new Date(createdAt));
  const signerName = str("nama_pejabat", "penandatangan") || "________________________";
  const signerTitle = str("jabatan_pejabat", "jabatan_penandatangan") || "Dekan Fakultas Hukum";
  const signerNip = str("nip_pejabat");

  y -= 26;
  const sigX = pageWidth - marginLeft - 190;
  page.drawText(sanitizeWinAnsiText(`Kendari, ${dateStr}`), {
    x: sigX,
    y: y - 11,
    size: 11,
    font: regular,
  });
  y -= 16;
  page.drawText(sanitizeWinAnsiText(signerTitle), { x: sigX, y: y - 11, size: 11, font: regular });
  y -= 56;
  page.drawText(sanitizeWinAnsiText(signerName), { x: sigX, y: y - 11, size: 11, font: bold });
  if (signerNip) {
    y -= 15;
    page.drawText(sanitizeWinAnsiText(`NIP/NBM. ${signerNip}`), {
      x: sigX,
      y: y - 10,
      size: 10,
      font: regular,
    });
  }

  return new Uint8Array(await pdfDoc.save());
}
