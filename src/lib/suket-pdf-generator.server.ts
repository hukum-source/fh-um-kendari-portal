import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import * as mammoth from "mammoth";
import PizZip from "pizzip";
import {
  detectDocxOrientation,
  emptyLetterhead,
  pageBrandingCss,
  pageSizeCss,
  trimTrailingEmptyBlocks,
} from "./letterhead";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";

const execFileAsync = promisify(execFile);

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const TWIPS_PER_PT = 20;
const EMU_PER_PT = 12700;

let cachedSofficeAvailable: boolean | null = null;

async function isSofficeAvailable(): Promise<boolean> {
  if (cachedSofficeAvailable !== null) return cachedSofficeAvailable;
  try {
    await execFileAsync("which", ["soffice"], { timeout: 2000 });
    cachedSofficeAvailable = true;
  } catch {
    cachedSofficeAvailable = false;
  }
  return cachedSofficeAvailable;
}

async function tryConvertViaSoffice(docxBytes: Uint8Array): Promise<Uint8Array | null> {
  if (!(await isSofficeAvailable())) return null;
  const dir = await mkdtemp(join(tmpdir(), "suket-pdf-"));
  const inputPath = join(dir, "input.docx");
  const outputPath = join(dir, "input.pdf");
  try {
    await writeFile(inputPath, docxBytes);
    await execFileAsync(
      "soffice",
      ["--headless", "--norestore", "--convert-to", "pdf", "--outdir", dir, inputPath],
      { timeout: 20_000 },
    );
    const pdfBuffer = await readFile(outputPath);
    return new Uint8Array(pdfBuffer);
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

type XmlNode = {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
};

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"|([A-Za-z0-9_:-]+)\s*=\s*'([^']*)'/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(raw)) !== null) {
    const key = m[1] ?? m[3] ?? "";
    const val = decodeXml(m[2] ?? m[4] ?? "");
    if (key) attrs[key] = val;
  }
  return attrs;
}

function parseXml(xml: string): XmlNode {
  const root: XmlNode = { tag: "__root__", attrs: {}, children: [], text: "" };
  const stack: XmlNode[] = [root];
  const tokenRe = /<(\/?)([A-Za-z0-9_:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xml)) !== null) {
    const current = stack[stack.length - 1]!;
    if (m[5] !== undefined) {
      current.text += decodeXml(m[5]);
      continue;
    }
    const isClose = m[1] === "/";
    const tag = m[2]!;
    if (tag.startsWith("?") || tag.startsWith("!")) continue;
    const rawAttrs = m[3] ?? "";
    const selfClosing = m[4] === "/";
    if (isClose) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i]!.tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const node: XmlNode = {
      tag,
      attrs: parseAttrs(rawAttrs),
      children: [],
      text: "",
    };
    current.children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }
  return root;
}

function findChild(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function findChildren(node: XmlNode, tag: string): XmlNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function findAll(node: XmlNode, tag: string): XmlNode[] {
  const out: XmlNode[] = [];
  for (const child of node.children) {
    if (child.tag === tag) out.push(child);
    out.push(...findAll(child, tag));
  }
  return out;
}

function collectText(node: XmlNode): string {
  let out = node.text;
  for (const child of node.children) {
    out += collectText(child);
  }
  return out;
}

function toWinAnsiSafe(input: string): string {
  // Map characters outside WinAnsi / PDF StandardFont range gracefully so pdf-lib never throws
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, "-")
    .replace(/\u2014/g, "--")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[\t\r]/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function parseHexColor(val: string | undefined): ReturnType<typeof rgb> | null {
  if (!val || val === "auto" || val === "none") return null;
  const clean = val.replace(/^#/, "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

function twipsToPt(val: string | undefined, fallbackPt: number): number {
  if (!val) return fallbackPt;
  const n = Number(val);
  return Number.isFinite(n) ? n / TWIPS_PER_PT : fallbackPt;
}

type FontSet = {
  serifRegular: PDFFont;
  serifBold: PDFFont;
  serifItalic: PDFFont;
  serifBoldItalic: PDFFont;
  sansRegular: PDFFont;
  sansBold: PDFFont;
  sansItalic: PDFFont;
  sansBoldItalic: PDFFont;
};

type EmbeddedMedia = {
  image: PDFImage;
  widthPt: number;
  heightPt: number;
};

type PartContext = {
  rels: Map<string, string>;
  mediaCache: Map<string, EmbeddedMedia | null>;
  zip: PizZip;
  pdfDoc: PDFDocument;
  fonts: FontSet;
  defaultFontSizePt: number;
  defaultSans: boolean;
};

function normalizeWordRelTarget(baseDir: string, target: string): string {
  if (target.startsWith("/")) return target.replace(/^\/+/, "");
  const parts = (baseDir ? `${baseDir}/${target}` : target).split("/");
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (resolved.length > 0) resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join("/");
}

function parseRels(zip: PizZip, relsPath: string): Map<string, string> {
  const map = new Map<string, string>();
  const file = zip.file(relsPath);
  if (!file) return map;
  const baseDir = relsPath.startsWith("word/_rels/") ? "word" : "";
  const doc = parseXml(file.asText());
  for (const rel of findAll(doc, "Relationship")) {
    const id = rel.attrs["Id"];
    const target = rel.attrs["Target"];
    if (id && target && !/^(https?:|mailto:|#)/i.test(target)) {
      map.set(id, normalizeWordRelTarget(baseDir, target));
    }
  }
  return map;
}

async function getEmbeddedImage(ctx: PartContext, relId: string): Promise<EmbeddedMedia | null> {
  const target = ctx.rels.get(relId);
  if (!target) return null;
  if (ctx.mediaCache.has(target)) return ctx.mediaCache.get(target) ?? null;

  const entry = ctx.zip.file(target);
  if (!entry) {
    ctx.mediaCache.set(target, null);
    return null;
  }
  const bytes = entry.asUint8Array();
  const lower = target.toLowerCase();
  try {
    let image: PDFImage;
    if (lower.endsWith(".png")) {
      image = await ctx.pdfDoc.embedPng(bytes);
    } else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
      image = await ctx.pdfDoc.embedJpg(bytes);
    } else {
      ctx.mediaCache.set(target, null);
      return null;
    }
    const media: EmbeddedMedia = {
      image,
      widthPt: image.width,
      heightPt: image.height,
    };
    ctx.mediaCache.set(target, media);
    return media;
  } catch {
    ctx.mediaCache.set(target, null);
    return null;
  }
}

type RunPiece =
  | {
      kind: "text";
      text: string;
      bold: boolean;
      italic: boolean;
      underline: boolean;
      sizePt: number;
      sans: boolean;
      color: ReturnType<typeof rgb>;
    }
  | { kind: "tab" }
  | { kind: "break" }
  | { kind: "image"; media: EmbeddedMedia; widthPt: number; heightPt: number };

type BorderSpec = {
  present: boolean;
  widthPt: number;
  color: ReturnType<typeof rgb>;
};

type ParagraphData = {
  align: "left" | "center" | "right" | "both";
  spaceBeforePt: number;
  spaceAfterPt: number;
  lineFactor: number;
  indentLeftPt: number;
  indentRightPt: number;
  firstLinePt: number;
  bottomBorder: BorderSpec | null;
  pieces: RunPiece[];
};

function parseBorder(node: XmlNode | undefined): BorderSpec {
  if (!node) return { present: false, widthPt: 0.5, color: rgb(0, 0, 0) };
  const val = node.attrs["w:val"] ?? "";
  if (!val || val === "none" || val === "nil") {
    return { present: false, widthPt: 0, color: rgb(0, 0, 0) };
  }
  const szEighths = Number(node.attrs["w:sz"] ?? "4");
  const widthPt = Number.isFinite(szEighths) ? Math.max(0.4, szEighths / 8) : 0.75;
  const color = parseHexColor(node.attrs["w:color"]) ?? rgb(0.1, 0.1, 0.1);
  return { present: true, widthPt, color };
}

function isToggleOn(node: XmlNode | undefined): boolean {
  if (!node) return false;
  const v = node.attrs["w:val"];
  return v === undefined || v === "1" || v === "true" || v === "on";
}

function parseStyleDefaults(zip: PizZip): { defaultSizePt: number; defaultSans: boolean } {
  const file = zip.file("word/styles.xml");
  if (!file) return { defaultSizePt: 11, defaultSans: false };
  const doc = parseXml(file.asText());
  let defaultSizePt = 11;
  let defaultSans = false;
  const rPrDefault = findAll(doc, "w:rPrDefault")[0];
  if (rPrDefault) {
    const rPr = findChild(rPrDefault, "w:rPr");
    if (rPr) {
      const sz = findChild(rPr, "w:sz");
      if (sz?.attrs["w:val"]) {
        const pt = Number(sz.attrs["w:val"]) / 2;
        if (Number.isFinite(pt) && pt >= 6 && pt <= 72) defaultSizePt = pt;
      }
      const rFonts = findChild(rPr, "w:rFonts");
      const fontName = (rFonts?.attrs["w:ascii"] ?? rFonts?.attrs["w:hAnsi"] ?? "").toLowerCase();
      if (/(calibri|arial|helvetica|sans|segoe|tahoma|verdana|inter)/.test(fontName)) {
        defaultSans = true;
      }
    }
  }
  return { defaultSizePt, defaultSans };
}

async function parseParagraph(pNode: XmlNode, ctx: PartContext): Promise<ParagraphData> {
  const pPr = findChild(pNode, "w:pPr");
  const jcVal = findChild(pPr ?? { tag: "", attrs: {}, children: [], text: "" }, "w:jc")?.attrs[
    "w:val"
  ];
  const align: ParagraphData["align"] =
    jcVal === "center"
      ? "center"
      : jcVal === "right" || jcVal === "end"
        ? "right"
        : jcVal === "both" || jcVal === "distribute"
          ? "both"
          : "left";

  const spacing = pPr ? findChild(pPr, "w:spacing") : undefined;
  const spaceBeforePt = twipsToPt(spacing?.attrs["w:before"], 0);
  const spaceAfterPt = twipsToPt(spacing?.attrs["w:after"], 4);
  const lineRaw = Number(spacing?.attrs["w:line"] ?? "");
  const lineRule = spacing?.attrs["w:lineRule"] ?? "auto";
  const lineFactor =
    Number.isFinite(lineRaw) && lineRaw > 0 && lineRule === "auto"
      ? Math.max(1.05, Math.min(2.2, lineRaw / 240))
      : 1.28;

  const ind = pPr ? findChild(pPr, "w:ind") : undefined;
  const indentLeftPt = twipsToPt(ind?.attrs["w:left"] ?? ind?.attrs["w:start"], 0);
  const indentRightPt = twipsToPt(ind?.attrs["w:right"] ?? ind?.attrs["w:end"], 0);
  const firstLinePt = ind?.attrs["w:firstLine"]
    ? twipsToPt(ind.attrs["w:firstLine"], 0)
    : ind?.attrs["w:hanging"]
      ? -twipsToPt(ind.attrs["w:hanging"], 0)
      : 0;

  const pBdr = pPr ? findChild(pPr, "w:pBdr") : undefined;
  const bottomBorderNode = pBdr ? findChild(pBdr, "w:bottom") : undefined;
  const bottomBorder = bottomBorderNode ? parseBorder(bottomBorderNode) : null;

  const pRPr = pPr ? findChild(pPr, "w:rPr") : undefined;

  const pieces: RunPiece[] = [];
  const runs: XmlNode[] = [];
  for (const child of pNode.children) {
    if (child.tag === "w:r") runs.push(child);
    else if (child.tag === "w:hyperlink") {
      runs.push(...findChildren(child, "w:r"));
    }
  }

  for (const r of runs) {
    const rPr = findChild(r, "w:rPr") ?? pRPr;
    const bold = isToggleOn(rPr ? findChild(rPr, "w:b") : undefined);
    const italic = isToggleOn(rPr ? findChild(rPr, "w:i") : undefined);
    const uNode = rPr ? findChild(rPr, "w:u") : undefined;
    const underline = Boolean(uNode && uNode.attrs["w:val"] !== "none");
    const szNode =
      (rPr ? findChild(rPr, "w:sz") : undefined) ?? (pRPr ? findChild(pRPr, "w:sz") : undefined);
    const szPt = szNode?.attrs["w:val"] ? Number(szNode.attrs["w:val"]) / 2 : ctx.defaultFontSizePt;
    const sizePt = Number.isFinite(szPt) && szPt >= 6 && szPt <= 72 ? szPt : ctx.defaultFontSizePt;
    const rFonts = rPr ? findChild(rPr, "w:rFonts") : undefined;
    const fontName = (rFonts?.attrs["w:ascii"] ?? rFonts?.attrs["w:hAnsi"] ?? "").toLowerCase();
    const sans = fontName
      ? /(calibri|arial|helvetica|sans|segoe|tahoma|verdana|inter)/.test(fontName)
      : ctx.defaultSans;
    const color =
      parseHexColor(rPr ? findChild(rPr, "w:color")?.attrs["w:val"] : undefined) ??
      rgb(0.08, 0.08, 0.08);

    for (const child of r.children) {
      if (child.tag === "w:t" || child.tag === "w:delText") {
        const text = toWinAnsiSafe(collectText(child));
        if (text) {
          pieces.push({ kind: "text", text, bold, italic, underline, sizePt, sans, color });
        }
      } else if (child.tag === "w:tab") {
        pieces.push({ kind: "tab" });
      } else if (child.tag === "w:br" || child.tag === "w:cr") {
        pieces.push({ kind: "break" });
      } else if (child.tag === "w:drawing" || child.tag === "w:pict") {
        const blip = findAll(child, "a:blip")[0];
        const vImage = findAll(child, "v:imagedata")[0];
        const relId = blip?.attrs["r:embed"] ?? vImage?.attrs["r:id"];
        if (relId) {
          const media = await getEmbeddedImage(ctx, relId);
          if (media) {
            const extent = findAll(child, "wp:extent")[0];
            const cx = Number(extent?.attrs["cx"] ?? "0");
            const cy = Number(extent?.attrs["cy"] ?? "0");
            let widthPt = cx > 0 ? cx / EMU_PER_PT : media.widthPt * 0.75;
            let heightPt = cy > 0 ? cy / EMU_PER_PT : media.heightPt * 0.75;
            if (widthPt <= 0) widthPt = 64;
            if (heightPt <= 0) heightPt = 64;
            pieces.push({ kind: "image", media, widthPt, heightPt });
          }
        }
      }
    }
  }

  return {
    align,
    spaceBeforePt,
    spaceAfterPt,
    lineFactor,
    indentLeftPt,
    indentRightPt,
    firstLinePt,
    bottomBorder: bottomBorder?.present ? bottomBorder : null,
    pieces,
  };
}

function selectFont(fonts: FontSet, piece: Extract<RunPiece, { kind: "text" }>): PDFFont {
  if (piece.sans) {
    if (piece.bold && piece.italic) return fonts.sansBoldItalic;
    if (piece.bold) return fonts.sansBold;
    if (piece.italic) return fonts.sansItalic;
    return fonts.sansRegular;
  }
  if (piece.bold && piece.italic) return fonts.serifBoldItalic;
  if (piece.bold) return fonts.serifBold;
  if (piece.italic) return fonts.serifItalic;
  return fonts.serifRegular;
}

type StyledSeg = {
  text: string;
  font: PDFFont;
  sizePt: number;
  widthPt: number;
  underline: boolean;
  color: ReturnType<typeof rgb>;
  isSpace: boolean;
};

type LayoutLine = {
  segments: StyledSeg[];
  images: Array<{ media: EmbeddedMedia; widthPt: number; heightPt: number }>;
  maxSizePt: number;
  maxImgHeightPt: number;
  totalWidthPt: number;
  isFirstLine: boolean;
  isLastLine: boolean;
};

function layoutParagraph(
  p: ParagraphData,
  maxWidthPt: number,
  fonts: FontSet,
  defaultSizePt: number,
): { lines: LayoutLine[]; totalHeightPt: number } {
  const lines: LayoutLine[] = [];
  let curSegs: StyledSeg[] = [];
  let curImages: LayoutLine["images"] = [];
  let curWidth = 0;
  let isFirstLine = true;

  const firstIndent = p.firstLinePt;
  const lineLimit = () =>
    Math.max(
      40,
      maxWidthPt - p.indentLeftPt - p.indentRightPt - (isFirstLine ? Math.max(0, firstIndent) : 0),
    );

  const flushLine = (isLastLine: boolean) => {
    // Trim trailing whitespace on wrapped lines
    while (curSegs.length > 0 && curSegs[curSegs.length - 1]!.isSpace && !isLastLine) {
      const removed = curSegs.pop()!;
      curWidth -= removed.widthPt;
    }
    const maxSizePt = curSegs.reduce((m, s) => Math.max(m, s.sizePt), 0) || defaultSizePt;
    const maxImgHeightPt = curImages.reduce((m, im) => Math.max(m, im.heightPt), 0);
    lines.push({
      segments: curSegs,
      images: curImages,
      maxSizePt,
      maxImgHeightPt,
      totalWidthPt: curWidth,
      isFirstLine,
      isLastLine,
    });
    curSegs = [];
    curImages = [];
    curWidth = 0;
    isFirstLine = false;
  };

  for (const piece of p.pieces) {
    if (piece.kind === "break") {
      flushLine(true);
      continue;
    }
    if (piece.kind === "image") {
      const limit = lineLimit();
      const scale = piece.widthPt > limit ? limit / piece.widthPt : 1;
      const w = piece.widthPt * scale;
      const h = piece.heightPt * scale;
      if (curWidth + w > limit && (curSegs.length > 0 || curImages.length > 0)) {
        flushLine(false);
      }
      curImages.push({ media: piece.media, widthPt: w, heightPt: h });
      curWidth += w;
      continue;
    }
    if (piece.kind === "tab") {
      const font = fonts.serifRegular;
      const step = 36;
      const nextStop = Math.ceil((curWidth + 4) / step) * step;
      const tabW = Math.max(12, nextStop - curWidth);
      if (curWidth + tabW > lineLimit()) {
        flushLine(false);
      } else {
        curSegs.push({
          text: " ",
          font,
          sizePt: defaultSizePt,
          widthPt: tabW,
          underline: false,
          color: rgb(0, 0, 0),
          isSpace: true,
        });
        curWidth += tabW;
      }
      continue;
    }

    const font = selectFont(fonts, piece);
    const words = piece.text.split(/(\s+)/).filter((w) => w.length > 0);
    for (const word of words) {
      const isSpace = /^\s+$/.test(word);
      const wordW = font.widthOfTextAtSize(word, piece.sizePt);
      const limit = lineLimit();
      if (!isSpace && curWidth + wordW > limit && (curSegs.length > 0 || curImages.length > 0)) {
        flushLine(false);
      }
      if (isSpace && curSegs.length === 0 && curImages.length === 0) {
        continue;
      }
      // Break extremely long unspaced tokens
      if (!isSpace && wordW > limit) {
        let remaining = word;
        while (remaining.length > 0) {
          let take = remaining.length;
          while (
            take > 1 &&
            font.widthOfTextAtSize(remaining.slice(0, take), piece.sizePt) > limit
          ) {
            take--;
          }
          const chunk = remaining.slice(0, take);
          const cw = font.widthOfTextAtSize(chunk, piece.sizePt);
          curSegs.push({
            text: chunk,
            font,
            sizePt: piece.sizePt,
            widthPt: cw,
            underline: piece.underline,
            color: piece.color,
            isSpace: false,
          });
          curWidth += cw;
          remaining = remaining.slice(take);
          if (remaining.length > 0) flushLine(false);
        }
        continue;
      }
      curSegs.push({
        text: word,
        font,
        sizePt: piece.sizePt,
        widthPt: wordW,
        underline: piece.underline,
        color: piece.color,
        isSpace,
      });
      curWidth += wordW;
    }
  }

  if (curSegs.length > 0 || curImages.length > 0 || lines.length === 0) {
    flushLine(true);
  }

  let totalHeightPt = p.spaceBeforePt;
  for (const line of lines) {
    const textH = line.maxSizePt * p.lineFactor;
    totalHeightPt += Math.max(textH, line.maxImgHeightPt > 0 ? line.maxImgHeightPt + 4 : 0);
  }
  totalHeightPt += p.spaceAfterPt;
  if (p.bottomBorder) totalHeightPt += 4;
  return { lines, totalHeightPt };
}

function drawParagraphLayout(
  page: PDFPage,
  p: ParagraphData,
  layout: { lines: LayoutLine[]; totalHeightPt: number },
  startX: number,
  topY: number,
  maxWidthPt: number,
): number {
  let y = topY - p.spaceBeforePt;
  for (const line of layout.lines) {
    const textH = line.maxSizePt * p.lineFactor;
    const lineH = Math.max(textH, line.maxImgHeightPt > 0 ? line.maxImgHeightPt + 4 : 0);
    const availW = maxWidthPt - p.indentLeftPt - p.indentRightPt;
    const firstOffset = line.isFirstLine ? p.firstLinePt : 0;
    const baseLeft = startX + p.indentLeftPt + firstOffset;

    let cursorX = baseLeft;
    let extraSpacePerGap = 0;

    if (p.align === "center") {
      cursorX = startX + p.indentLeftPt + Math.max(0, (availW - line.totalWidthPt) / 2);
    } else if (p.align === "right") {
      cursorX = startX + p.indentLeftPt + Math.max(0, availW - line.totalWidthPt);
    } else if (p.align === "both" && !line.isLastLine && line.images.length === 0) {
      const spaceCount = line.segments.filter((s) => s.isSpace).length;
      if (spaceCount > 0 && availW > line.totalWidthPt) {
        extraSpacePerGap = (availW - line.totalWidthPt) / spaceCount;
      }
    }

    const baselineY = y - line.maxSizePt;
    for (const im of line.images) {
      page.drawImage(im.media.image, {
        x: cursorX,
        y: y - im.heightPt - 2,
        width: im.widthPt,
        height: im.heightPt,
      });
      cursorX += im.widthPt + 4;
    }

    for (const seg of line.segments) {
      if (!seg.isSpace) {
        page.drawText(seg.text, {
          x: cursorX,
          y: baselineY,
          size: seg.sizePt,
          font: seg.font,
          color: seg.color,
        });
        if (seg.underline) {
          page.drawLine({
            start: { x: cursorX, y: baselineY - 1.5 },
            end: { x: cursorX + seg.widthPt, y: baselineY - 1.5 },
            thickness: Math.max(0.5, seg.sizePt * 0.06),
            color: seg.color,
          });
        }
      }
      cursorX += seg.widthPt + (seg.isSpace ? extraSpacePerGap : 0);
    }
    y -= lineH;
  }

  if (p.bottomBorder) {
    y -= 2;
    page.drawLine({
      start: { x: startX, y },
      end: { x: startX + maxWidthPt, y },
      thickness: p.bottomBorder.widthPt,
      color: p.bottomBorder.color,
    });
    y -= 2;
  }
  return y - p.spaceAfterPt;
}

type CellData = {
  colSpan: number;
  fillColor: ReturnType<typeof rgb> | null;
  borders: {
    top: BorderSpec;
    bottom: BorderSpec;
    left: BorderSpec;
    right: BorderSpec;
  };
  padTopPt: number;
  padBottomPt: number;
  padLeftPt: number;
  padRightPt: number;
  blocks: BodyBlock[];
};

type RowData = {
  cells: CellData[];
};

type TableData = {
  colWidthsPt: number[];
  rows: RowData[];
};

function isEmptyParagraph(p: ParagraphData) {
  return (
    !p.bottomBorder?.present &&
    p.pieces.every(
      (piece) =>
        piece.kind === "break" ||
        piece.kind === "tab" ||
        (piece.kind === "text" && !piece.text.trim()),
    )
  );
}

type BodyBlock = { kind: "paragraph"; data: ParagraphData } | { kind: "table"; data: TableData };

function resolveTableBorders(tblPr: XmlNode | undefined) {
  const b = tblPr ? findChild(tblPr, "w:tblBorders") : undefined;
  return {
    top: parseBorder(b ? findChild(b, "w:top") : undefined),
    bottom: parseBorder(b ? findChild(b, "w:bottom") : undefined),
    left: parseBorder(b ? (findChild(b, "w:left") ?? findChild(b, "w:start")) : undefined),
    right: parseBorder(b ? (findChild(b, "w:right") ?? findChild(b, "w:end")) : undefined),
    insideH: parseBorder(b ? findChild(b, "w:insideH") : undefined),
    insideV: parseBorder(b ? findChild(b, "w:insideV") : undefined),
  };
}

async function parseBlocks(
  container: XmlNode,
  ctx: PartContext,
  availableWidthPt: number,
): Promise<BodyBlock[]> {
  const blocks: BodyBlock[] = [];
  for (const child of container.children) {
    if (child.tag === "w:p") {
      blocks.push({ kind: "paragraph", data: await parseParagraph(child, ctx) });
    } else if (child.tag === "w:tbl") {
      const tblPr = findChild(child, "w:tblPr");
      const tblGrid = findChild(child, "w:tblGrid");
      let colWidthsPt = tblGrid
        ? findChildren(tblGrid, "w:gridCol").map((c) => twipsToPt(c.attrs["w:w"], 100))
        : [];
      const defaultBorders = resolveTableBorders(tblPr);

      const trNodes = findChildren(child, "w:tr");
      if (colWidthsPt.length === 0 && trNodes[0]) {
        const firstCells = findChildren(trNodes[0], "w:tc");
        colWidthsPt = firstCells.map(() => availableWidthPt / Math.max(1, firstCells.length));
      }
      const sumW = colWidthsPt.reduce((a, b) => a + b, 0);
      if (sumW > 0 && (sumW > availableWidthPt + 2 || Math.abs(sumW - availableWidthPt) > 40)) {
        const ratio = availableWidthPt / sumW;
        colWidthsPt = colWidthsPt.map((w) => w * ratio);
      }

      const rows: RowData[] = [];
      for (let rIdx = 0; rIdx < trNodes.length; rIdx++) {
        const tr = trNodes[rIdx]!;
        const tcNodes = findChildren(tr, "w:tc");
        const cells: CellData[] = [];
        let colCursor = 0;
        for (let cIdx = 0; cIdx < tcNodes.length; cIdx++) {
          const tc = tcNodes[cIdx]!;
          const tcPr = findChild(tc, "w:tcPr");
          const gridSpan = Math.max(
            1,
            Number(
              findChild(tcPr ?? { tag: "", attrs: {}, children: [], text: "" }, "w:gridSpan")
                ?.attrs["w:val"] ?? "1",
            ) || 1,
          );
          const cellWidthPt =
            colWidthsPt.slice(colCursor, colCursor + gridSpan).reduce((a, b) => a + b, 0) ||
            availableWidthPt / Math.max(1, tcNodes.length);
          colCursor += gridSpan;

          const shd = tcPr ? findChild(tcPr, "w:shd") : undefined;
          const fillColor = parseHexColor(shd?.attrs["w:fill"]);

          const tcBorders = tcPr ? findChild(tcPr, "w:tcBorders") : undefined;
          const pickBorder = (side: "top" | "bottom" | "left" | "right", fallback: BorderSpec) => {
            const explicit = tcBorders ? findChild(tcBorders, `w:${side}`) : undefined;
            return explicit ? parseBorder(explicit) : fallback;
          };

          const tcMar = tcPr ? findChild(tcPr, "w:tcMar") : undefined;
          const padLeftPt = twipsToPt(
            findChild(tcMar ?? { tag: "", attrs: {}, children: [], text: "" }, "w:left")?.attrs[
              "w:w"
            ],
            4,
          );
          const padRightPt = twipsToPt(
            findChild(tcMar ?? { tag: "", attrs: {}, children: [], text: "" }, "w:right")?.attrs[
              "w:w"
            ],
            4,
          );
          const padTopPt = twipsToPt(
            findChild(tcMar ?? { tag: "", attrs: {}, children: [], text: "" }, "w:top")?.attrs[
              "w:w"
            ],
            2,
          );
          const padBottomPt = twipsToPt(
            findChild(tcMar ?? { tag: "", attrs: {}, children: [], text: "" }, "w:bottom")?.attrs[
              "w:w"
            ],
            2,
          );

          const innerW = Math.max(20, cellWidthPt - padLeftPt - padRightPt);
          const innerBlocks = await parseBlocks(tc, ctx, innerW);

          cells.push({
            colSpan: gridSpan,
            fillColor,
            borders: {
              top: pickBorder("top", rIdx === 0 ? defaultBorders.top : defaultBorders.insideH),
              bottom: pickBorder(
                "bottom",
                rIdx === trNodes.length - 1 ? defaultBorders.bottom : defaultBorders.insideH,
              ),
              left: pickBorder("left", cIdx === 0 ? defaultBorders.left : defaultBorders.insideV),
              right: pickBorder(
                "right",
                cIdx === tcNodes.length - 1 ? defaultBorders.right : defaultBorders.insideV,
              ),
            },
            padTopPt,
            padBottomPt,
            padLeftPt,
            padRightPt,
            blocks: innerBlocks,
          });
        }
        rows.push({ cells });
      }
      blocks.push({ kind: "table", data: { colWidthsPt, rows } });
    }
  }
  return blocks;
}

function measureBlocksHeight(
  blocks: BodyBlock[],
  widthPt: number,
  fonts: FontSet,
  defaultSizePt: number,
): number {
  let h = 0;
  for (const b of blocks) {
    if (b.kind === "paragraph") {
      h += layoutParagraph(b.data, widthPt, fonts, defaultSizePt).totalHeightPt;
    } else {
      for (const row of b.data.rows) {
        let rowH = 0;
        let colCursor = 0;
        for (const cell of row.cells) {
          const cw = b.data.colWidthsPt
            .slice(colCursor, colCursor + cell.colSpan)
            .reduce((s, w) => s + w, 0);
          colCursor += cell.colSpan;
          const innerW = Math.max(20, cw - cell.padLeftPt - cell.padRightPt);
          const ch =
            cell.padTopPt +
            cell.padBottomPt +
            measureBlocksHeight(cell.blocks, innerW, fonts, defaultSizePt);
          if (ch > rowH) rowH = ch;
        }
        h += rowH;
      }
    }
  }
  return h;
}

function drawBlocksStatic(
  page: PDFPage,
  blocks: BodyBlock[],
  startX: number,
  startY: number,
  widthPt: number,
  fonts: FontSet,
  defaultSizePt: number,
): number {
  let y = startY;
  for (const b of blocks) {
    if (b.kind === "paragraph") {
      const laid = layoutParagraph(b.data, widthPt, fonts, defaultSizePt);
      y = drawParagraphLayout(page, b.data, laid, startX, y, widthPt);
    } else {
      for (const row of b.data.rows) {
        let rowH = 0;
        let colCursor = 0;
        for (const cell of row.cells) {
          const cw = b.data.colWidthsPt
            .slice(colCursor, colCursor + cell.colSpan)
            .reduce((s, w) => s + w, 0);
          colCursor += cell.colSpan;
          const innerW = Math.max(20, cw - cell.padLeftPt - cell.padRightPt);
          const ch =
            cell.padTopPt +
            cell.padBottomPt +
            measureBlocksHeight(cell.blocks, innerW, fonts, defaultSizePt);
          if (ch > rowH) rowH = ch;
        }
        let cellX = startX;
        let colIdx = 0;
        for (const cell of row.cells) {
          const cw = b.data.colWidthsPt
            .slice(colIdx, colIdx + cell.colSpan)
            .reduce((s, w) => s + w, 0);
          colIdx += cell.colSpan;
          if (cell.fillColor) {
            page.drawRectangle({
              x: cellX,
              y: y - rowH,
              width: cw,
              height: rowH,
              color: cell.fillColor,
            });
          }
          drawBlocksStatic(
            page,
            cell.blocks,
            cellX + cell.padLeftPt,
            y - cell.padTopPt,
            Math.max(20, cw - cell.padLeftPt - cell.padRightPt),
            fonts,
            defaultSizePt,
          );
          if (cell.borders.top.present) {
            page.drawLine({
              start: { x: cellX, y },
              end: { x: cellX + cw, y },
              thickness: cell.borders.top.widthPt,
              color: cell.borders.top.color,
            });
          }
          if (cell.borders.bottom.present) {
            page.drawLine({
              start: { x: cellX, y: y - rowH },
              end: { x: cellX + cw, y: y - rowH },
              thickness: cell.borders.bottom.widthPt,
              color: cell.borders.bottom.color,
            });
          }
          if (cell.borders.left.present) {
            page.drawLine({
              start: { x: cellX, y },
              end: { x: cellX, y: y - rowH },
              thickness: cell.borders.left.widthPt,
              color: cell.borders.left.color,
            });
          }
          if (cell.borders.right.present) {
            page.drawLine({
              start: { x: cellX + cw, y },
              end: { x: cellX + cw, y: y - rowH },
              thickness: cell.borders.right.widthPt,
              color: cell.borders.right.color,
            });
          }
          cellX += cw;
        }
        y -= rowH;
      }
    }
  }
  return y;
}

export type DocxChromeTemplatePdfResult = {
  chromePdfBytes: Uint8Array;
  pageWidth: number;
  pageHeight: number;
  marginLeft: number;
  marginRight: number;
  bodyTopY: number;
  bodyBottomLimit: number;
  hasVisibleHeader: boolean;
  hasVisibleFooter: boolean;
};

async function parseDocxPdfContext(docxBytes: Uint8Array) {
  const zip = new PizZip(docxBytes);
  const docEntry = zip.file("word/document.xml");
  if (!docEntry) throw new Error("Dokumen Word tidak memiliki isi utama yang valid.");

  const docRoot = parseXml(docEntry.asText());
  const wDoc = findChild(docRoot, "w:document");
  const wBody = wDoc ? findChild(wDoc, "w:body") : undefined;
  if (!wBody) throw new Error("Struktur dokumen Word tidak valid.");

  // Page size & exact template margins
  const sectPr = findAll(wBody, "w:sectPr")[0];
  const pgSz = sectPr ? findChild(sectPr, "w:pgSz") : undefined;
  let pageWidth = twipsToPt(pgSz?.attrs["w:w"], A4_WIDTH_PT);
  let pageHeight = twipsToPt(pgSz?.attrs["w:h"], A4_HEIGHT_PT);
  if (pgSz?.attrs["w:orient"] === "landscape" && pageHeight > pageWidth) {
    [pageWidth, pageHeight] = [pageHeight, pageWidth];
  }

  const pgMar = sectPr ? findChild(sectPr, "w:pgMar") : undefined;
  const marginTop = twipsToPt(pgMar?.attrs["w:top"], 56.7);
  const marginBottom = twipsToPt(pgMar?.attrs["w:bottom"], 56.7);
  const marginLeft = twipsToPt(pgMar?.attrs["w:left"], 70.9);
  const marginRight = twipsToPt(pgMar?.attrs["w:right"], 56.7);
  const headerTopDist = twipsToPt(pgMar?.attrs["w:header"], 28.3);
  const footerBottomDist = twipsToPt(pgMar?.attrs["w:footer"], 28.3);
  const contentWidth = Math.max(120, pageWidth - marginLeft - marginRight);

  const pdfDoc = await PDFDocument.create();
  const fonts: FontSet = {
    serifRegular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    serifBold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    serifItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    serifBoldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    sansRegular: await pdfDoc.embedFont(StandardFonts.Helvetica),
    sansBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
    sansItalic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
    sansBoldItalic: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
  };

  const { defaultSizePt, defaultSans } = parseStyleDefaults(zip);
  const mediaCache = new Map<string, EmbeddedMedia | null>();
  const docRels = parseRels(zip, "word/_rels/document.xml.rels");

  // Resolve header & footer parts
  const headerRef = sectPr ? findAll(sectPr, "w:headerReference")[0]?.attrs["r:id"] : undefined;
  const footerRef = sectPr ? findAll(sectPr, "w:footerReference")[0]?.attrs["r:id"] : undefined;

  const headerPartPath =
    (headerRef ? docRels.get(headerRef) : undefined) ??
    (zip.file("word/header1.xml") ? "word/header1.xml" : undefined);
  const footerPartPath =
    (footerRef ? docRels.get(footerRef) : undefined) ??
    (zip.file("word/footer1.xml") ? "word/footer1.xml" : undefined);

  let headerBlocks: BodyBlock[] = [];
  if (headerPartPath && zip.file(headerPartPath)) {
    const hdrFileName = headerPartPath.split("/").pop()!;
    const hdrCtx: PartContext = {
      rels: parseRels(zip, `word/_rels/${hdrFileName}.rels`),
      mediaCache,
      zip,
      pdfDoc,
      fonts,
      defaultFontSizePt: defaultSizePt,
      defaultSans,
    };
    const hdrRoot = parseXml(zip.file(headerPartPath)!.asText());
    const wHdr = findChild(hdrRoot, "w:hdr");
    if (wHdr) headerBlocks = await parseBlocks(wHdr, hdrCtx, contentWidth);
  }

  let footerBlocks: BodyBlock[] = [];
  if (footerPartPath && zip.file(footerPartPath)) {
    const ftrFileName = footerPartPath.split("/").pop()!;
    const ftrCtx: PartContext = {
      rels: parseRels(zip, `word/_rels/${ftrFileName}.rels`),
      mediaCache,
      zip,
      pdfDoc,
      fonts,
      defaultFontSizePt: defaultSizePt,
      defaultSans,
    };
    const ftrRoot = parseXml(zip.file(footerPartPath)!.asText());
    const wFtr = findChild(ftrRoot, "w:ftr");
    if (wFtr) footerBlocks = await parseBlocks(wFtr, ftrCtx, contentWidth);
  }

  const hasVisibleBlock = (b: BodyBlock): boolean =>
    b.kind === "table"
      ? b.data.rows.some((r) => r.cells.some((c) => c.blocks.some(hasVisibleBlock)))
      : !isEmptyParagraph(b.data) || Boolean(b.data.bottomBorder?.present);

  const trimTrailingNonVisible = (blocks: BodyBlock[]) => {
    while (blocks.length > 0 && !hasVisibleBlock(blocks[blocks.length - 1]!)) {
      blocks.pop();
    }
  };
  trimTrailingNonVisible(headerBlocks);
  trimTrailingNonVisible(footerBlocks);

  const hasVisibleHeader = headerBlocks.some(hasVisibleBlock);
  const hasVisibleFooter = footerBlocks.some(hasVisibleBlock);

  const headerHeight = hasVisibleHeader
    ? measureBlocksHeight(headerBlocks, contentWidth, fonts, defaultSizePt)
    : 0;
  const footerHeight = hasVisibleFooter
    ? measureBlocksHeight(footerBlocks, contentWidth, fonts, defaultSizePt)
    : 0;
  const safeFooterBottomDist = Math.max(24, footerBottomDist);

  const bodyTopY = hasVisibleHeader
    ? Math.min(pageHeight - marginTop, pageHeight - headerTopDist - headerHeight - 8)
    : pageHeight - marginTop;
  const bodyBottomLimit = hasVisibleFooter
    ? Math.max(marginBottom, safeFooterBottomDist + footerHeight + 10)
    : marginBottom;

  const initPage = (): { page: PDFPage; cursorY: number } => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    if (hasVisibleHeader) {
      drawBlocksStatic(
        page,
        headerBlocks,
        marginLeft,
        pageHeight - headerTopDist,
        contentWidth,
        fonts,
        defaultSizePt,
      );
    }
    if (hasVisibleFooter) {
      drawBlocksStatic(
        page,
        footerBlocks,
        marginLeft,
        safeFooterBottomDist + footerHeight,
        contentWidth,
        fonts,
        defaultSizePt,
      );
    }
    return { page, cursorY: bodyTopY };
  };

  return {
    zip,
    wBody,
    pageWidth,
    pageHeight,
    marginLeft,
    marginRight,
    contentWidth,
    pdfDoc,
    fonts,
    defaultSizePt,
    defaultSans,
    docRels,
    mediaCache,
    hasVisibleHeader,
    hasVisibleFooter,
    bodyTopY,
    bodyBottomLimit,
    initPage,
  };
}

/**
 * Renders a 1-page chrome-only PDF (Kop Surat header + footer) from an OOXML DOCX
 * along with safe content bounds for embedding behind multi-page reports.
 */
export async function renderDocxChromeTemplatePdf(
  docxBytes: Uint8Array,
): Promise<DocxChromeTemplatePdfResult> {
  const ctx = await parseDocxPdfContext(docxBytes);
  const sofficePdf = await tryConvertViaSoffice(docxBytes);
  if (sofficePdf) {
    return {
      chromePdfBytes: sofficePdf,
      pageWidth: ctx.pageWidth,
      pageHeight: ctx.pageHeight,
      marginLeft: ctx.marginLeft,
      marginRight: ctx.marginRight,
      bodyTopY: ctx.bodyTopY,
      bodyBottomLimit: ctx.bodyBottomLimit,
      hasVisibleHeader: ctx.hasVisibleHeader,
      hasVisibleFooter: ctx.hasVisibleFooter,
    };
  }
  ctx.initPage();
  const chromePdfBytes = await ctx.pdfDoc.save();
  return {
    chromePdfBytes,
    pageWidth: ctx.pageWidth,
    pageHeight: ctx.pageHeight,
    marginLeft: ctx.marginLeft,
    marginRight: ctx.marginRight,
    bodyTopY: ctx.bodyTopY,
    bodyBottomLimit: ctx.bodyBottomLimit,
    hasVisibleHeader: ctx.hasVisibleHeader,
    hasVisibleFooter: ctx.hasVisibleFooter,
  };
}

/**
 * Converts rendered DOCX bytes into an official A4/template-sized PDF document.
 * Uses LibreOffice (`soffice`) when available in the host OS, otherwise renders
 * the OOXML structure (page size, margins, kop/header, logos/images, tables,
 * text alignments, bold/italic/underline, and signature block) directly via pdf-lib.
 */
export async function convertDocxBytesToPdf(docxBytes: Uint8Array): Promise<Uint8Array> {
  const sofficePdf = await tryConvertViaSoffice(docxBytes);
  if (sofficePdf) return sofficePdf;

  const {
    wBody,
    marginLeft,
    contentWidth,
    pdfDoc,
    fonts,
    defaultSizePt,
    defaultSans,
    docRels,
    mediaCache,
    zip,
    bodyBottomLimit,
    initPage,
  } = await parseDocxPdfContext(docxBytes);

  const bodyCtx: PartContext = {
    rels: docRels,
    mediaCache,
    zip,
    pdfDoc,
    fonts,
    defaultFontSizePt: defaultSizePt,
    defaultSans,
  };
  const bodyBlocks = await parseBlocks(wBody, bodyCtx, contentWidth);
  const hasVisibleBodyBlock = (b: BodyBlock): boolean =>
    b.kind === "table"
      ? b.data.rows.some((r) => r.cells.some((c) => c.blocks.some(hasVisibleBodyBlock)))
      : !isEmptyParagraph(b.data) || Boolean(b.data.bottomBorder?.present);

  const trimTrailingNonVisible = (blocks: BodyBlock[]) => {
    while (blocks.length > 0 && !hasVisibleBodyBlock(blocks[blocks.length - 1]!)) {
      blocks.pop();
    }
  };
  trimTrailingNonVisible(bodyBlocks);

  let { page, cursorY } = initPage();
  let currentPageHasBody = false;

  for (const block of bodyBlocks) {
    if (block.kind === "paragraph") {
      const laid = layoutParagraph(block.data, contentWidth, fonts, defaultSizePt);
      const visible = hasVisibleBodyBlock(block);
      if (!visible) {
        // Never spawn an empty extra page or waste top margin on trailing/leading empty paragraphs
        if (currentPageHasBody && cursorY - laid.totalHeightPt >= bodyBottomLimit) {
          cursorY -= laid.totalHeightPt;
        }
        continue;
      }
      const neededHeight = Math.max(0, laid.totalHeightPt - block.data.spaceAfterPt);
      if (cursorY - neededHeight < bodyBottomLimit && currentPageHasBody) {
        ({ page, cursorY } = initPage());
        currentPageHasBody = false;
      }
      cursorY = drawParagraphLayout(page, block.data, laid, marginLeft, cursorY, contentWidth);
      currentPageHasBody = true;
    } else {
      for (const row of block.data.rows) {
        const rowVisible = row.cells.some((c) => c.blocks.some(hasVisibleBodyBlock));
        let rowH = 0;
        let colCursor = 0;
        for (const cell of row.cells) {
          const cw = block.data.colWidthsPt
            .slice(colCursor, colCursor + cell.colSpan)
            .reduce((s, w) => s + w, 0);
          colCursor += cell.colSpan;
          const innerW = Math.max(20, cw - cell.padLeftPt - cell.padRightPt);
          const ch =
            cell.padTopPt +
            cell.padBottomPt +
            measureBlocksHeight(cell.blocks, innerW, fonts, defaultSizePt);
          if (ch > rowH) rowH = ch;
        }
        if (!rowVisible && !currentPageHasBody) continue;
        if (rowVisible && cursorY - rowH < bodyBottomLimit && currentPageHasBody) {
          ({ page, cursorY } = initPage());
          currentPageHasBody = false;
        }
        cursorY = drawBlocksStatic(
          page,
          [{ kind: "table", data: { colWidthsPt: block.data.colWidthsPt, rows: [row] } }],
          marginLeft,
          cursorY,
          contentWidth,
          fonts,
          defaultSizePt,
        );
        if (rowVisible) currentPageHasBody = true;
      }
    }
  }

  if (pdfDoc.getPageCount() > 1 && !currentPageHasBody) {
    pdfDoc.removePage(pdfDoc.getPageCount() - 1);
  }

  return pdfDoc.save();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resolveImageDataUri(
  zip: PizZip,
  rels: Map<string, string>,
  relId: string | undefined,
): string | null {
  if (!relId) return null;
  const target = rels.get(relId);
  if (!target) return null;
  const entry = zip.file(target);
  if (!entry) return null;
  const lower = target.toLowerCase();
  const mime = lower.endsWith(".png")
    ? "image/png"
    : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
      ? "image/jpeg"
      : lower.endsWith(".webp")
        ? "image/webp"
        : lower.endsWith(".gif")
          ? "image/gif"
          : null;
  if (!mime) return null;
  const base64 = Buffer.from(entry.asUint8Array()).toString("base64");
  return `data:${mime};base64,${base64}`;
}

function renderXmlParagraphHtml(
  pNode: XmlNode,
  imageCtx?: { zip: PizZip; rels: Map<string, string> },
): string {
  const parts: string[] = [];
  for (const child of pNode.children) {
    if (child.tag === "w:r") {
      const rPr = findChild(child, "w:rPr");
      const isBold = Boolean(rPr && findChild(rPr, "w:b"));
      const isItalic = Boolean(rPr && findChild(rPr, "w:i"));
      const isUnderline = Boolean(rPr && findChild(rPr, "w:u"));
      let textHtml = "";
      for (const rc of child.children) {
        if (rc.tag === "w:t") {
          textHtml += escapeHtml(collectText(rc));
        } else if (rc.tag === "w:tab") {
          textHtml += "&nbsp;&nbsp;&nbsp;&nbsp;";
        } else if (rc.tag === "w:br") {
          textHtml += "<br/>";
        } else if (imageCtx && (rc.tag === "w:drawing" || rc.tag === "w:pict")) {
          const blip = findAll(rc, "a:blip")[0];
          const imagedata = findAll(rc, "v:imagedata")[0];
          const relId = blip?.attrs["r:embed"] ?? imagedata?.attrs["r:id"];
          const dataUri = resolveImageDataUri(imageCtx.zip, imageCtx.rels, relId);
          if (dataUri) {
            textHtml += `<img src="${dataUri}" alt="" style="max-height:84px;width:auto;vertical-align:middle" />`;
          }
        }
      }
      if (textHtml) {
        if (isBold) textHtml = `<strong>${textHtml}</strong>`;
        if (isItalic) textHtml = `<em>${textHtml}</em>`;
        if (isUnderline) textHtml = `<u>${textHtml}</u>`;
        parts.push(textHtml);
      }
    } else if (child.tag === "w:hyperlink") {
      for (const sub of findChildren(child, "w:r")) {
        parts.push(escapeHtml(collectText(sub)));
      }
    }
  }
  const pPr = findChild(pNode, "w:pPr");
  const jc = pPr ? findChild(pPr, "w:jc")?.attrs["w:val"] : undefined;
  const align =
    jc === "center" ? "center" : jc === "right" ? "right" : jc === "both" ? "justify" : undefined;
  const hasBottomBorder = Boolean(
    pPr &&
    findChild(
      findChild(pPr, "w:pBdr") ?? { tag: "", attrs: {}, children: [], text: "" },
      "w:bottom",
    ),
  );
  const hasTopBorder = Boolean(
    pPr &&
    findChild(findChild(pPr, "w:pBdr") ?? { tag: "", attrs: {}, children: [], text: "" }, "w:top"),
  );
  const styles: string[] = [];
  if (align) styles.push(`text-align:${align}`);
  if (hasBottomBorder) styles.push("border-bottom:3px double #111;padding-bottom:6px");
  if (hasTopBorder) styles.push("border-top:1px solid #555;padding-top:6px");
  const styleAttr = styles.length ? ` style="${styles.join(";")}"` : "";
  return `<p${styleAttr}>${parts.join("") || "&nbsp;"}</p>`;
}

function renderXmlContainerHtml(
  container: XmlNode,
  imageCtx?: { zip: PizZip; rels: Map<string, string> },
): string {
  const blocks: string[] = [];
  for (const child of container.children) {
    if (child.tag === "w:p") {
      blocks.push(renderXmlParagraphHtml(child, imageCtx));
    } else if (child.tag === "w:tbl") {
      const rowsHtml: string[] = [];
      for (const tr of findChildren(child, "w:tr")) {
        const cellsHtml: string[] = [];
        for (const tc of findChildren(tr, "w:tc")) {
          const inner = renderXmlContainerHtml(tc, imageCtx);
          cellsHtml.push(`<td>${inner || "&nbsp;"}</td>`);
        }
        rowsHtml.push(`<tr>${cellsHtml.join("")}</tr>`);
      }
      blocks.push(`<table>${rowsHtml.join("")}</table>`);
    }
  }
  return blocks.join("");
}

function convertDocxToFallbackHtml(buffer: ArrayBuffer): string {
  const zip = new PizZip(buffer);
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) return "";
  const root = parseXml(docXml);
  const doc = findChild(root, "w:document") ?? root;
  const body = findChild(doc, "w:body") ?? doc;
  const docRels = parseRels(zip, "word/_rels/document.xml.rels");
  return renderXmlContainerHtml(body, { zip, rels: docRels });
}

/**
 * Converts DOCX bytes to HTML via mammoth with a deterministic PizZip XML fallback
 * if mammoth fails (e.g. ExternalPromise runtime issues).
 */
export async function convertDocxToHtmlSafe(buffer: ArrayBuffer): Promise<string> {
  try {
    const result = await mammoth.convertToHtml({ buffer: Buffer.from(buffer) });
    return result.value;
  } catch {
    return convertDocxToFallbackHtml(buffer);
  }
}

export function renderHeaderOrFooterPartsHtml(zip: PizZip, kind: "header" | "footer"): string {
  const pattern =
    kind === "header"
      ? /^word\/header\d*(?:_kop_[^.]+)?\.xml$/
      : /^word\/footer\d*(?:_kop_[^.]+)?\.xml$/;
  const partNames = Object.keys(zip.files)
    .filter((name) => pattern.test(name))
    .sort();
  if (partNames.length === 0) return "";
  const docXml = zip.file("word/document.xml")?.asText();
  const docRels = parseRels(zip, "word/_rels/document.xml.rels");
  let preferredPath: string | undefined;
  if (docXml) {
    const root = parseXml(docXml);
    const sectPr = findAll(root, "w:sectPr")[0];
    const refTag = kind === "header" ? "w:headerReference" : "w:footerReference";
    const refId = sectPr ? findAll(sectPr, refTag)[0]?.attrs["r:id"] : undefined;
    if (refId) preferredPath = docRels.get(refId);
  }
  const candidateParts =
    preferredPath && zip.file(preferredPath)
      ? [preferredPath, ...partNames.filter((n) => n !== preferredPath)]
      : partNames;

  for (const partPath of candidateParts) {
    const xml = zip.file(partPath)?.asText();
    if (!xml) continue;
    const fileName = partPath.split("/").pop()!;
    const rels = parseRels(zip, `word/_rels/${fileName}.rels`);
    const root = parseXml(xml);
    const container = findChild(root, kind === "header" ? "w:hdr" : "w:ftr");
    if (!container) continue;
    const rendered = renderXmlContainerHtml(container, { zip, rels });
    if (
      rendered
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, "")
        .trim() ||
      rendered.includes("<img")
    ) {
      return rendered;
    }
  }
  return "";
}

/**
 * Generates an inline-styled HTML preview of a DOCX file (including structured kop header,
 * body via mammoth with XML fallback, and footer) for template and document preview.
 */
export async function buildDocxPreviewHtml(buffer: ArrayBuffer): Promise<string> {
  const bodyHtml = trimTrailingEmptyBlocks(await convertDocxToHtmlSafe(buffer));
  const zip = new PizZip(buffer);
  const orientation = detectDocxOrientation(zip);
  const pageWidthCss = orientation === "landscape" ? "297mm" : "210mm";
  const pageMinHeightCss = orientation === "landscape" ? "210mm" : "297mm";
  const headerInner = renderHeaderOrFooterPartsHtml(zip, "header");
  const footerInner = renderHeaderOrFooterPartsHtml(zip, "footer");

  const headerBanner = headerInner ? `<header class="docx-kop">${headerInner}</header>` : "";
  const footerBanner = footerInner ? `<footer class="docx-footer">${footerInner}</footer>` : "";

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
    @page{size:${pageSizeCss("A4", orientation)};margin:4cm 3cm 3cm 4cm}
    body{font-family:"Times New Roman",serif;font-size:11.5pt;line-height:1.5;color:#111;background:#fff;margin:20px auto;width:${pageWidthCss};box-sizing:border-box;padding:42mm 30mm 34mm 40mm;border:1px solid #e5e7eb;position:relative;min-height:${pageMinHeightCss}}
    .docx-kop{position:absolute;top:10mm;left:40mm;right:30mm;min-height:24mm;box-sizing:border-box;padding-bottom:6px;border-bottom:2px solid #111}
    .docx-kop p{margin:2px 0}
    .docx-kop table{margin:0;border:none}
    .docx-kop td{border:none;vertical-align:middle}
    .docx-footer{position:absolute;bottom:8mm;left:40mm;right:30mm;min-height:14mm;text-align:center;padding-top:6px;border-top:1px solid #555;font-size:9pt;color:#222;background:#fff}
    .docx-footer p{margin:2px 0}
    table{border-collapse:collapse;width:100%;margin:8px 0}
    td,th{padding:4px 6px;vertical-align:top}
    img{max-width:100%;height:auto}
    p{margin:6px 0}
    .docx-footer p,.docx-footer td{text-align:center!important}
    @media print{html,body{height:auto;min-height:0}body{width:auto;min-height:0;margin:0;padding:0 0 1.2cm;border:0}.docx-kop{position:static;margin-bottom:12px}.docx-footer{position:fixed;bottom:0;left:0;right:0;max-height:2cm}}
    ${pageBrandingCss({ ...emptyLetterhead, template_html: headerInner, footer_html: footerInner }, "", ".docx-kop,.docx-footer", orientation)}
  </style></head><body>${headerBanner}<main class="docx-body">${bodyHtml}</main>${footerBanner}</body></html>`;
}
