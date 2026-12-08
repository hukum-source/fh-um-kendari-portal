import type { SupabaseClient } from "@supabase/supabase-js";
import PizZip from "pizzip";
import type { Database } from "@/integrations/supabase/types";
import {
  detectDocxOrientation,
  emptyLetterhead,
  resolveLetterheadForOrientation,
  type Letterhead,
  type PageOrientation,
} from "./letterhead";

const TEMPLATE_BUCKET = "letter-templates";
const CONTENT_MEDIA_BUCKET = "content-media";
const HEADER_REL_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header";
const FOOTER_REL_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer";
const IMAGE_REL_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";
const HEADER_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml";
const FOOTER_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml";

export type PortalLogoAsset = {
  bytes: Uint8Array;
  ext: "png" | "jpg" | "jpeg" | "webp";
};

function escapeXmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function htmlToPlainLines(html: string): string[] {
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " · ")
    .replace(/<[^>]+>/g, " ");
  const decoded = withBreaks
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return decoded
    .split("\n")
    .map((line) =>
      line
        .replace(/\s+/g, " ")
        .replace(/^[·\s]+|[·\s]+$/g, "")
        .trim(),
    )
    .filter(Boolean);
}

function parseLetterheadValue(raw: unknown): Letterhead | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const str = (key: string) => (typeof obj[key] === "string" ? obj[key] : "");
  return {
    logo_url: str("logo_url"),
    line1: str("line1"),
    line2: str("line2"),
    line3: str("line3"),
    address: str("address"),
    contact: str("contact"),
    template_html: str("template_html"),
    footer_html: str("footer_html"),
    template_name: str("template_name"),
    template_path: str("template_path"),
    portrait_enabled: typeof obj["portrait_enabled"] === "boolean" ? obj["portrait_enabled"] : true,
    landscape_enabled:
      typeof obj["landscape_enabled"] === "boolean" ? obj["landscape_enabled"] : true,
    landscape_logo_url: str("landscape_logo_url"),
    landscape_line1: str("landscape_line1"),
    landscape_line2: str("landscape_line2"),
    landscape_line3: str("landscape_line3"),
    landscape_address: str("landscape_address"),
    landscape_contact: str("landscape_contact"),
    landscape_template_html: str("landscape_template_html"),
    landscape_footer_html: str("landscape_footer_html"),
    landscape_template_name: str("landscape_template_name"),
    landscape_template_path: str("landscape_template_path"),
  };
}

function detectImageExtension(
  bytes: Uint8Array,
  hintUrl = "",
): "png" | "jpg" | "jpeg" | "webp" | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  const cleanHint = hintUrl.split("?")[0]?.toLowerCase() ?? "";
  if (cleanHint.endsWith(".png")) return "png";
  if (cleanHint.endsWith(".jpg") || cleanHint.endsWith(".jpeg")) return "jpg";
  if (cleanHint.endsWith(".webp")) return "webp";
  return null;
}

function extractFirstImageSrcFromHtml(html: string): string {
  const m = /<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(html);
  return m?.[1]?.trim() ?? "";
}

async function resolvePortalLogoForDocx(
  db: SupabaseClient<Database>,
  letterhead: Letterhead,
): Promise<PortalLogoAsset | null> {
  const candidateUrl =
    letterhead.logo_url.trim() ||
    (letterhead.template_html ? extractFirstImageSrcFromHtml(letterhead.template_html) : "");
  if (!candidateUrl) return null;

  const mediaMatch = /\/(?:api\/public\/)?media\/([^?#]+)/i.exec(candidateUrl);
  if (mediaMatch?.[1]) {
    try {
      const storagePath = decodeURIComponent(mediaMatch[1]);
      const dl = await db.storage.from(CONTENT_MEDIA_BUCKET).download(storagePath);
      if (!dl.error && dl.data) {
        const bytes = new Uint8Array(await dl.data.arrayBuffer());
        const ext = detectImageExtension(bytes, storagePath);
        if (ext) return { bytes, ext };
      }
    } catch {
      /* fallback to fetch if HTTPS */
    }
  }

  if (candidateUrl.startsWith("/") && !candidateUrl.includes("..")) {
    try {
      const { readFile } = await import("node:fs/promises");
      const { join } = await import("node:path");
      const rel = candidateUrl.replace(/^\/+/, "");
      const filePath = join(process.cwd(), "public", rel);
      const bytes = new Uint8Array(await readFile(filePath));
      const ext = detectImageExtension(bytes, candidateUrl);
      if (ext) return { bytes, ext };
    } catch {
      /* ignore missing public file */
    }
  }

  if (/^https:\/\//i.test(candidateUrl)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(candidateUrl, { signal: controller.signal }).finally(() =>
        clearTimeout(timer),
      );
      if (res.ok) {
        const bytes = new Uint8Array(await res.arrayBuffer());
        const ext = detectImageExtension(bytes, candidateUrl);
        if (ext) return { bytes, ext };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function readPortalLetterheadForDocx(db: SupabaseClient<Database>): Promise<{
  letterhead: Letterhead;
  templateDocxBytes: ArrayBuffer | null;
  logoImage: PortalLogoAsset | null;
  landscapeTemplateDocxBytes: ArrayBuffer | null;
  landscapeLogoImage: PortalLogoAsset | null;
}> {
  let letterhead: Letterhead = emptyLetterhead;
  try {
    const primary = await db
      .from("portal_settings")
      .select("value")
      .eq("key", "letterhead")
      .maybeSingle();
    const parsedPrimary = parseLetterheadValue(primary.data?.value);
    if (parsedPrimary) {
      letterhead = parsedPrimary;
    } else {
      const printable = await db
        .from("portal_settings")
        .select("value")
        .eq("key", "letterhead_print")
        .maybeSingle();
      const parsedPrintable = parseLetterheadValue(printable.data?.value);
      if (parsedPrintable) letterhead = parsedPrintable;
    }
  } catch {
    return {
      letterhead: emptyLetterhead,
      templateDocxBytes: null,
      logoImage: null,
      landscapeTemplateDocxBytes: null,
      landscapeLogoImage: null,
    };
  }

  const downloadTemplateBytes = async (path?: string): Promise<ArrayBuffer | null> => {
    const clean = path?.trim();
    if (!clean) return null;
    try {
      const dl = await db.storage.from(TEMPLATE_BUCKET).download(clean);
      if (!dl.error && dl.data) {
        return await dl.data.arrayBuffer();
      }
    } catch {
      return null;
    }
    return null;
  };

  const portraitResolved = resolveLetterheadForOrientation(letterhead, "portrait");
  const landscapeResolved = resolveLetterheadForOrientation(letterhead, "landscape");

  const portraitPath = portraitResolved.template_path?.trim() ?? "";
  const landscapePath = landscapeResolved.template_path?.trim() ?? "";

  const [templateDocxBytes, rawLandscapeBytes, logoImage, landscapeLogoImage] = await Promise.all([
    downloadTemplateBytes(portraitPath),
    landscapePath && landscapePath === portraitPath
      ? Promise.resolve<ArrayBuffer | null>(null)
      : downloadTemplateBytes(landscapePath),
    resolvePortalLogoForDocx(db, portraitResolved).catch(() => null),
    resolvePortalLogoForDocx(db, landscapeResolved).catch(() => null),
  ]);

  const landscapeTemplateDocxBytes =
    landscapePath && landscapePath === portraitPath ? templateDocxBytes : rawLandscapeBytes;

  return {
    letterhead,
    templateDocxBytes,
    logoImage,
    landscapeTemplateDocxBytes,
    landscapeLogoImage,
  };
}

function partHasVisibleContent(xml: string | undefined): boolean {
  if (!xml) return false;
  if (/<w:(?:drawing|pict)\b/i.test(xml) || /<a:blip\b/i.test(xml)) return true;
  const textOnly = xml
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return textOnly.length > 0;
}

function resolveDocRelTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  if (target.startsWith("word/")) return target;
  return `word/${target.replace(/^\.\//, "")}`;
}

function findNextPartName(zip: PizZip, prefix: "header" | "footer"): string {
  let index = 1;
  while (zip.file(`word/${prefix}${index}.xml`)) {
    index++;
  }
  return `${prefix}${index}.xml`;
}

function findNextRelId(relsXml: string): string {
  let maxNum = 10;
  const re = /\bId="rId(\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(relsXml)) !== null) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= maxNum) maxNum = n + 1;
  }
  let candidate = `rId${maxNum}`;
  while (relsXml.includes(`Id="${candidate}"`)) {
    maxNum++;
    candidate = `rId${maxNum}`;
  }
  return candidate;
}

function appendRelationship(relsXml: string, id: string, type: string, target: string): string {
  const entry = `<Relationship Id="${escapeXmlText(id)}" Type="${escapeXmlText(type)}" Target="${escapeXmlText(target)}"/>`;
  if (relsXml.includes("</Relationships>")) {
    return relsXml.replace("</Relationships>", `${entry}</Relationships>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entry}</Relationships>`;
}

function ensureContentTypeOverride(
  contentTypesXml: string,
  partPath: string,
  contentType: string,
): string {
  const normalizedPart = partPath.startsWith("/") ? partPath : `/${partPath}`;
  if (contentTypesXml.includes(`PartName="${normalizedPart}"`)) return contentTypesXml;
  const override = `<Override PartName="${escapeXmlText(normalizedPart)}" ContentType="${escapeXmlText(contentType)}"/>`;
  if (contentTypesXml.includes("</Types>")) {
    return contentTypesXml.replace("</Types>", `${override}</Types>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${override}</Types>`;
}

function ensureDefaultExtensionType(contentTypesXml: string, ext: string): string {
  const lower = ext.toLowerCase();
  if (new RegExp(`Extension="${lower}"`, "i").test(contentTypesXml)) return contentTypesXml;
  const mime =
    lower === "png"
      ? "image/png"
      : lower === "jpg" || lower === "jpeg"
        ? "image/jpeg"
        : lower === "webp"
          ? "image/webp"
          : null;
  if (!mime) return contentTypesXml;
  const def = `<Default Extension="${lower}" ContentType="${mime}"/>`;
  if (contentTypesXml.includes("</Types>")) {
    return contentTypesXml.replace("</Types>", `${def}</Types>`);
  }
  return contentTypesXml;
}

function convertSourceDocumentBodyToHeaderXml(docXml: string): string | null {
  const docOpenMatch = /<w:document\b([^>]*)>/i.exec(docXml);
  const bodyMatch = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i.exec(docXml);
  if (!bodyMatch?.[1]) return null;
  let inner = bodyMatch[1].replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/gi, "");
  inner = inner.replace(/<w:sectPr\b[^>]*\/>/gi, "");
  // Strip trailing empty spacer paragraphs without text, drawings, or borders
  while (
    /(?:<w:p(?:\s[^>]*)?\/>|<w:p(?:\s[^>]*)?>(?:<w:pPr>(?:(?!<w:pBdr\b)[\s\S])*<\/w:pPr>)?\s*<\/w:p>)\s*$/i.test(
      inner,
    )
  ) {
    const next = inner.replace(
      /(?:<w:p(?:\s[^>]*)?\/>|<w:p(?:\s[^>]*)?>(?:<w:pPr>(?:(?!<w:pBdr\b)[\s\S])*<\/w:pPr>)?\s*<\/w:p>)\s*$/i,
      "",
    );
    if (next === inner) break;
    inner = next;
  }
  if (!partHasVisibleContent(inner)) return null;
  const attrs =
    docOpenMatch?.[1] ?? ' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr${attrs}>${inner}</w:hdr>`;
}

function copyHeaderOrFooterFromLetterheadDocx(options: {
  outZip: PizZip;
  sourceZip: PizZip;
  kind: "header" | "footer";
  destPartName: string;
  contentTypesXml: string;
}): { copied: boolean; contentTypesXml: string } {
  const { outZip, sourceZip, kind, destPartName } = options;
  let contentTypesXml = options.contentTypesXml;
  const pattern = kind === "header" ? /^word\/header\d+\.xml$/ : /^word\/footer\d+\.xml$/;
  const sourcePartPath = Object.keys(sourceZip.files)
    .filter((n) => pattern.test(n))
    .sort()
    .find((n) => partHasVisibleContent(sourceZip.file(n)?.asText()));

  let partXml: string | null = null;
  let sourceRelsPath: string | null = null;

  if (sourcePartPath) {
    partXml = sourceZip.file(sourcePartPath)?.asText() ?? null;
    const sourceBase = sourcePartPath.split("/").pop()!;
    sourceRelsPath = `word/_rels/${sourceBase}.rels`;
  } else if (kind === "header") {
    // Word kop files created without a Word header store the kop inside word/document.xml
    const sourceDocXml = sourceZip.file("word/document.xml")?.asText();
    if (sourceDocXml) {
      partXml = convertSourceDocumentBodyToHeaderXml(sourceDocXml);
      if (partXml) {
        sourceRelsPath = "word/_rels/document.xml.rels";
      }
    }
  }

  if (!partXml) return { copied: false, contentTypesXml };

  outZip.file(`word/${destPartName}`, partXml);

  const sourceRelsXml = sourceRelsPath ? sourceZip.file(sourceRelsPath)?.asText() : undefined;
  if (sourceRelsXml) {
    const isDocRels = sourceRelsPath === "word/_rels/document.xml.rels";
    let filteredRelsXml = sourceRelsXml;
    if (isDocRels) {
      const keptRels = Array.from(
        sourceRelsXml.matchAll(/<Relationship\b[^>]*\/?>/gi),
        (m) => m[0],
      ).filter((tag) => /Type="[^"]*\/(?:image|hyperlink)"/i.test(tag));
      filteredRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${keptRels.join("")}</Relationships>`;
    }
    const updatedRelsXml = filteredRelsXml.replace(
      /Target="([^"]+)"/g,
      (_full, rawTarget: string) => {
        if (/^https?:/i.test(rawTarget)) return `Target="${rawTarget}"`;
        const resolved = resolveDocRelTarget(rawTarget);
        const mediaEntry = sourceZip.file(resolved);
        if (!mediaEntry) return `Target="${rawTarget}"`;
        const ext = resolved.split(".").pop()?.toLowerCase() ?? "";
        if (ext) contentTypesXml = ensureDefaultExtensionType(contentTypesXml, ext);
        const uniqueMediaName = `portal_${kind}_${resolved.split("/").pop() ?? "asset"}`;
        outZip.file(`word/media/${uniqueMediaName}`, mediaEntry.asUint8Array());
        return `Target="media/${uniqueMediaName}"`;
      },
    );
    outZip.file(`word/_rels/${destPartName}.rels`, updatedRelsXml);
  }

  return { copied: true, contentTypesXml };
}

function buildFallbackKopHeaderXml(
  letterhead: Letterhead | null,
  logoRelId?: string,
  orientation: PageOrientation = "portrait",
): string {
  const h = letterhead ?? emptyLetterhead;
  const htmlLines = h.template_html ? htmlToPlainLines(h.template_html) : [];
  const manualLines = [h.line1.trim(), h.line2.trim(), h.line3.trim()].filter(Boolean);
  const hasConfiguredKop = Boolean(
    manualLines.length > 0 || htmlLines.length > 0 || h.logo_url.trim() || logoRelId,
  );
  const effectiveLines = !hasConfiguredKop
    ? ["UNIVERSITAS MUHAMMADIYAH KENDARI", "FAKULTAS HUKUM"]
    : manualLines.length > 0
      ? manualLines
      : htmlLines;

  const textParagraphs: string[] = effectiveLines.map((line, index) => {
    const sz = index === 0 ? "24" : index === 1 ? "28" : index === 2 ? "22" : "19";
    const boldTag = index <= 2 ? "<w:b/>" : "";
    return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>${boldTag}<w:sz w:val="${sz}"/></w:rPr><w:t>${escapeXmlText(line)}</w:t></w:r></w:p>`;
  });
  if (logoRelId) {
    const logoSizeEmu = 685800; // 54pt
    const tableW = orientation === "landscape" ? 13200 : 9000;
    const logoColW = 1350;
    const textColW = tableW - logoColW;
    const logoParagraph = `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${logoSizeEmu}" cy="${logoSizeEmu}"/><wp:docPr id="1" name="Logo Kop"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Logo Kop"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${escapeXmlText(logoRelId)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${logoSizeEmu}" cy="${logoSizeEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    const ruleParagraph = `<w:p><w:pPr><w:pBdr><w:bottom w:val="double" w:sz="12" w:space="4" w:color="000000"/></w:pBdr><w:spacing w:before="0" w:after="60"/></w:pPr></w:p>`;
    const bodyXml =
      textParagraphs.length > 0
        ? `<w:tbl><w:tblPr><w:tblW w:w="${tableW}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${logoColW}"/><w:gridCol w:w="${textColW}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${logoColW}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${logoParagraph}</w:tc><w:tc><w:tcPr><w:tcW w:w="${textColW}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${textParagraphs.join("")}</w:tc></w:tr></w:tbl>`
        : logoParagraph;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">${bodyXml}${ruleParagraph}</w:hdr>`;
  }

  textParagraphs.push(
    `<w:p><w:pPr><w:jc w:val="center"/><w:pBdr><w:bottom w:val="double" w:sz="12" w:space="4" w:color="000000"/></w:pBdr><w:spacing w:before="0" w:after="60"/></w:pPr></w:p>`,
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${textParagraphs.join("")}</w:hdr>`;
}

function buildFallbackFooterXml(letterhead: Letterhead | null, verificationCode?: string): string {
  const h = letterhead ?? emptyLetterhead;
  const htmlLines = h.footer_html ? htmlToPlainLines(h.footer_html) : [];
  const configuredAddressContact = [h.address.trim(), h.contact.trim()].filter(Boolean).join(" · ");
  const hasAnyKop = Boolean(
    h.template_html?.trim() ||
    h.logo_url.trim() ||
    h.line1.trim() ||
    h.line2.trim() ||
    h.line3.trim() ||
    configuredAddressContact,
  );

  const lines =
    htmlLines.length > 0
      ? htmlLines
      : configuredAddressContact
        ? [
            configuredAddressContact,
            verificationCode ? `Kode Verifikasi: ${verificationCode}` : "",
          ].filter(Boolean)
        : !hasAnyKop
          ? [
              "Fakultas Hukum Universitas Muhammadiyah Kendari · Jl. K.H. Ahmad Dahlan No. 10, Kendari",
              verificationCode
                ? `Dokumen sah Portal Resmi FH UM Kendari · Kode Verifikasi: ${verificationCode}`
                : "Portal Resmi Fakultas Hukum Universitas Muhammadiyah Kendari",
            ].filter(Boolean)
          : verificationCode
            ? [`Kode Verifikasi: ${verificationCode}`]
            : [];

  if (lines.length === 0) return "";

  const paragraphs = lines.map((line, index) => {
    const border =
      index === 0
        ? '<w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="444444"/></w:pBdr>'
        : "";
    return `<w:p><w:pPr><w:jc w:val="center"/>${border}<w:spacing w:before="0" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:color w:val="444444"/><w:sz w:val="17"/></w:rPr><w:t>${escapeXmlText(line)}</w:t></w:r></w:p>`;
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${paragraphs.join("")}</w:ftr>`;
}

function hasPortalKopConfigured(
  letterhead: Letterhead | null | undefined,
  letterheadZip: PizZip | null,
  logoImage?: PortalLogoAsset | null,
): boolean {
  if (letterheadZip) {
    const hasHeader = Object.keys(letterheadZip.files)
      .filter((n) => /^word\/header\d+\.xml$/.test(n))
      .some((n) => partHasVisibleContent(letterheadZip.file(n)?.asText()));
    if (hasHeader) return true;
    if (partHasVisibleContent(letterheadZip.file("word/document.xml")?.asText())) return true;
  }
  if (logoImage) return true;
  if (!letterhead) return false;
  return Boolean(
    letterhead.template_html?.trim() ||
    letterhead.logo_url.trim() ||
    letterhead.line1.trim() ||
    letterhead.line2.trim() ||
    letterhead.line3.trim(),
  );
}

function hasPortalFooterConfigured(
  letterhead: Letterhead | null | undefined,
  letterheadZip: PizZip | null,
): boolean {
  if (letterheadZip) {
    const hasFooter = Object.keys(letterheadZip.files)
      .filter((n) => /^word\/footer\d+\.xml$/.test(n))
      .some((n) => partHasVisibleContent(letterheadZip.file(n)?.asText()));
    if (hasFooter) return true;
  }
  return Boolean(
    letterhead?.footer_html?.trim() || letterhead?.address?.trim() || letterhead?.contact?.trim(),
  );
}

/**
 * Ensures any rendered Suket Aktif / service DOCX uses the portal's configured
 * Manajemen Surat (Kop Surat) header and footer when configured, or falls back to
 * official kop & footer so DOCX downloads, PDF conversions, and previews always match.
 */
export function ensureSuketKopAndFooterInDocx(
  docxBytes: Uint8Array | ArrayBuffer,
  options: {
    letterhead?: Letterhead | null;
    templateDocxBytes?: ArrayBuffer | null;
    logoImage?: PortalLogoAsset | null;
    landscapeTemplateDocxBytes?: ArrayBuffer | null;
    landscapeLogoImage?: PortalLogoAsset | null;
    verificationCode?: string;
    orientation?: PageOrientation;
  } = {},
): Uint8Array {
  const rawBytes = docxBytes instanceof Uint8Array ? docxBytes : new Uint8Array(docxBytes);
  const zip = new PizZip(rawBytes);
  let docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) return rawBytes;

  const orientation: PageOrientation = options.orientation ?? detectDocxOrientation(zip);
  const resolvedLetterhead = options.letterhead
    ? resolveLetterheadForOrientation(options.letterhead, orientation)
    : null;

  const landscapeExplicitlyRequested =
    orientation === "landscape" &&
    (options.letterhead ? options.letterhead.landscape_enabled !== false : true);
  const effectiveTemplateDocxBytes =
    landscapeExplicitlyRequested && options.landscapeTemplateDocxBytes !== undefined
      ? (options.landscapeTemplateDocxBytes ??
        (resolvedLetterhead?.template_path &&
        resolvedLetterhead.template_path === options.letterhead?.template_path
          ? options.templateDocxBytes
          : null))
      : options.templateDocxBytes;
  const effectiveLogoImage =
    landscapeExplicitlyRequested && options.landscapeLogoImage !== undefined
      ? options.landscapeLogoImage
      : options.logoImage;

  let relsXml =
    zip.file("word/_rels/document.xml.rels")?.asText() ??
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

  let contentTypesXml =
    zip.file("[Content_Types].xml")?.asText() ??
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';

  const relTargets = new Map<string, string>();
  const relMatchRe = /<Relationship\b[^>]*\bId="([^"]+)"[^>]*\bTarget="([^"]+)"[^>]*\/?>/g;
  let rm: RegExpExecArray | null;
  while ((rm = relMatchRe.exec(relsXml)) !== null) {
    if (rm[1] && rm[2]) relTargets.set(rm[1], resolveDocRelTarget(rm[2]));
  }

  const headerRefId = /<w:headerReference\b[^>]*\br:id="([^"]+)"/.exec(docXml)?.[1];
  const footerRefId = /<w:footerReference\b[^>]*\br:id="([^"]+)"/.exec(docXml)?.[1];
  const headerPartFromRef = headerRefId ? relTargets.get(headerRefId) : undefined;
  const footerPartFromRef = footerRefId ? relTargets.get(footerRefId) : undefined;

  const existingHeaderFile =
    headerPartFromRef ??
    Object.keys(zip.files)
      .filter((n) => /^word\/header\d*\.xml$/.test(n))
      .sort()[0];
  const existingFooterFile =
    footerPartFromRef ??
    Object.keys(zip.files)
      .filter((n) => /^word\/footer\d*\.xml$/.test(n))
      .sort()[0];

  const hasHeaderContent = Boolean(
    existingHeaderFile && partHasVisibleContent(zip.file(existingHeaderFile)?.asText()),
  );
  const hasFooterContent = Boolean(
    existingFooterFile && partHasVisibleContent(zip.file(existingFooterFile)?.asText()),
  );

  let letterheadZip: PizZip | null = null;
  if (effectiveTemplateDocxBytes) {
    try {
      letterheadZip = new PizZip(effectiveTemplateDocxBytes);
    } catch {
      letterheadZip = null;
    }
  }

  const portalKopConfigured = hasPortalKopConfigured(
    resolvedLetterhead,
    letterheadZip,
    effectiveLogoImage,
  );
  const portalFooterConfigured = hasPortalFooterConfigured(resolvedLetterhead, letterheadZip);

  let injectedHeaderRid: string | null = null;
  let injectedFooterRid: string | null = null;

  if (portalKopConfigured || !hasHeaderContent) {
    const destHeaderName = findNextPartName(zip, "header");
    let copied = false;
    if (letterheadZip) {
      const res = copyHeaderOrFooterFromLetterheadDocx({
        outZip: zip,
        sourceZip: letterheadZip,
        kind: "header",
        destPartName: destHeaderName,
        contentTypesXml,
      });
      copied = res.copied;
      contentTypesXml = res.contentTypesXml;
    }
    if (!copied) {
      let logoRelId: string | undefined;
      if (effectiveLogoImage) {
        const mediaName = `portal_kop_logo.${effectiveLogoImage.ext}`;
        zip.file(`word/media/${mediaName}`, effectiveLogoImage.bytes);
        contentTypesXml = ensureDefaultExtensionType(contentTypesXml, effectiveLogoImage.ext);
        logoRelId = "rId1";
        const headerRels = appendRelationship(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
          logoRelId,
          IMAGE_REL_TYPE,
          `media/${mediaName}`,
        );
        zip.file(`word/_rels/${destHeaderName}.rels`, headerRels);
      }
      zip.file(
        `word/${destHeaderName}`,
        buildFallbackKopHeaderXml(resolvedLetterhead, logoRelId, orientation),
      );
    }
    contentTypesXml = ensureContentTypeOverride(
      contentTypesXml,
      `/word/${destHeaderName}`,
      HEADER_CONTENT_TYPE,
    );
    injectedHeaderRid = findNextRelId(relsXml);
    relsXml = appendRelationship(relsXml, injectedHeaderRid, HEADER_REL_TYPE, destHeaderName);
  } else if (!headerRefId && existingHeaderFile) {
    const relTarget = existingHeaderFile.replace(/^word\//, "");
    injectedHeaderRid = findNextRelId(relsXml);
    relsXml = appendRelationship(relsXml, injectedHeaderRid, HEADER_REL_TYPE, relTarget);
  }

  if (portalFooterConfigured || !hasFooterContent) {
    const destFooterName = findNextPartName(zip, "footer");
    let copied = false;
    if (letterheadZip) {
      const res = copyHeaderOrFooterFromLetterheadDocx({
        outZip: zip,
        sourceZip: letterheadZip,
        kind: "footer",
        destPartName: destFooterName,
        contentTypesXml,
      });
      copied = res.copied;
      contentTypesXml = res.contentTypesXml;
    }
    let wroteFooter = copied;
    if (!copied) {
      const footerXml = buildFallbackFooterXml(resolvedLetterhead, options.verificationCode);
      if (footerXml) {
        zip.file(`word/${destFooterName}`, footerXml);
        wroteFooter = true;
      }
    }
    if (wroteFooter) {
      contentTypesXml = ensureContentTypeOverride(
        contentTypesXml,
        `/word/${destFooterName}`,
        FOOTER_CONTENT_TYPE,
      );
      injectedFooterRid = findNextRelId(relsXml);
      relsXml = appendRelationship(relsXml, injectedFooterRid, FOOTER_REL_TYPE, destFooterName);
    }
  } else if (!footerRefId && existingFooterFile) {
    const relTarget = existingFooterFile.replace(/^word\//, "");
    injectedFooterRid = findNextRelId(relsXml);
    relsXml = appendRelationship(relsXml, injectedFooterRid, FOOTER_REL_TYPE, relTarget);
  }

  if (injectedHeaderRid || injectedFooterRid) {
    if (injectedHeaderRid) {
      docXml = docXml.replace(/<w:headerReference\b[^>]*(?:\/>|><\/w:headerReference>)/g, "");
      docXml = docXml.replace(/<w:titlePg\b[^>]*\/>/g, "");
    }
    if (injectedFooterRid) {
      docXml = docXml.replace(/<w:footerReference\b[^>]*(?:\/>|><\/w:footerReference>)/g, "");
      docXml = docXml.replace(/<w:titlePg\b[^>]*\/>/g, "");
    }
    const refs =
      (injectedHeaderRid
        ? `<w:headerReference w:type="default" r:id="${injectedHeaderRid}"/>`
        : "") +
      (injectedFooterRid
        ? `<w:footerReference w:type="default" r:id="${injectedFooterRid}"/>`
        : "");

    if (!docXml.includes("xmlns:r=")) {
      docXml = docXml.replace(
        /<w:document\b/,
        '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
      );
    }

    if (/<w:sectPr\b[^>]*>/.test(docXml)) {
      docXml = docXml.replace(/<w:sectPr\b([^>]*)>/, `<w:sectPr$1>${refs}`);
    } else if (/<w:sectPr\b[^>]*\/>/.test(docXml)) {
      docXml = docXml.replace(/<w:sectPr\b([^>]*)\/>/, `<w:sectPr$1>${refs}</w:sectPr>`);
    } else if (docXml.includes("</w:body>")) {
      docXml = docXml.replace(
        "</w:body>",
        `<w:sectPr>${refs}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2268" w:right="1701" w:bottom="1701" w:left="2268" w:header="540" w:footer="540" w:gutter="0"/></w:sectPr></w:body>`,
      );
    }

    zip.file("word/document.xml", docXml);
    zip.file("word/_rels/document.xml.rels", relsXml);
    zip.file("[Content_Types].xml", contentTypesXml);
    return zip.generate({ type: "uint8array", compression: "DEFLATE" });
  }

  return rawBytes;
}
