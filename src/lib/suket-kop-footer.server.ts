import type { SupabaseClient } from "@supabase/supabase-js";
import PizZip from "pizzip";
import type { Database } from "@/integrations/supabase/types";
import { emptyLetterhead, type Letterhead } from "./letterhead";

const TEMPLATE_BUCKET = "letter-templates";
const HEADER_REL_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header";
const FOOTER_REL_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer";
const HEADER_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml";
const FOOTER_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml";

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
  };
}

export async function readPortalLetterheadForDocx(db: SupabaseClient<Database>): Promise<{
  letterhead: Letterhead;
  templateDocxBytes: ArrayBuffer | null;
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
    return { letterhead: emptyLetterhead, templateDocxBytes: null };
  }

  let templateDocxBytes: ArrayBuffer | null = null;
  if (letterhead.template_path) {
    try {
      const dl = await db.storage.from(TEMPLATE_BUCKET).download(letterhead.template_path);
      if (!dl.error && dl.data) {
        templateDocxBytes = await dl.data.arrayBuffer();
      }
    } catch {
      templateDocxBytes = null;
    }
  }

  return { letterhead, templateDocxBytes };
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
    .sort()[0];
  if (!sourcePartPath) return { copied: false, contentTypesXml };

  const sourcePartXml = sourceZip.file(sourcePartPath)?.asText();
  if (!partHasVisibleContent(sourcePartXml)) return { copied: false, contentTypesXml };

  outZip.file(`word/${destPartName}`, sourcePartXml!);

  const sourceBase = sourcePartPath.split("/").pop()!;
  const sourceRelsXml = sourceZip.file(`word/_rels/${sourceBase}.rels`)?.asText();
  if (sourceRelsXml) {
    const updatedRelsXml = sourceRelsXml.replace(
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

function buildFallbackKopHeaderXml(letterhead: Letterhead | null): string {
  const h = letterhead ?? emptyLetterhead;
  const htmlLines = h.template_html ? htmlToPlainLines(h.template_html) : [];
  const line1 = h.line1.trim() || htmlLines[0] || "UNIVERSITAS MUHAMMADIYAH KENDARI";
  const line2 = h.line2.trim() || htmlLines[1] || "FAKULTAS HUKUM";
  const line3 = h.line3.trim() || (htmlLines.length > 2 ? htmlLines[2] : "");
  const address =
    h.address.trim() ||
    (htmlLines.length > 3 ? htmlLines.slice(3).join(" · ") : "") ||
    "Jl. K.H. Ahmad Dahlan No. 10, Kendari, Sulawesi Tenggara";
  const contact = h.contact.trim();

  const paragraphs: string[] = [];
  paragraphs.push(
    `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>${escapeXmlText(line1)}</w:t></w:r></w:p>`,
  );
  paragraphs.push(
    `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="28"/></w:rPr><w:t>${escapeXmlText(line2)}</w:t></w:r></w:p>`,
  );
  if (line3) {
    paragraphs.push(
      `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="22"/></w:rPr><w:t>${escapeXmlText(line3)}</w:t></w:r></w:p>`,
    );
  }
  const subParts = [address, contact].filter(Boolean);
  const lastText = subParts.join(" · ");
  paragraphs.push(
    `<w:p><w:pPr><w:jc w:val="center"/><w:pBdr><w:bottom w:val="double" w:sz="12" w:space="4" w:color="000000"/></w:pBdr><w:spacing w:before="0" w:after="60"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="18"/></w:rPr><w:t>${escapeXmlText(lastText)}</w:t></w:r></w:p>`,
  );

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${paragraphs.join("")}</w:hdr>`;
}

function buildFallbackFooterXml(letterhead: Letterhead | null, verificationCode?: string): string {
  const h = letterhead ?? emptyLetterhead;
  const htmlLines = h.footer_html ? htmlToPlainLines(h.footer_html) : [];

  const lines =
    htmlLines.length > 0
      ? htmlLines
      : [
          [
            "Fakultas Hukum Universitas Muhammadiyah Kendari",
            h.address.trim() || "Jl. K.H. Ahmad Dahlan No. 10, Kendari",
          ]
            .filter(Boolean)
            .join(" · "),
          verificationCode
            ? `Dokumen sah Portal Resmi FH UM Kendari · Kode Verifikasi: ${verificationCode}`
            : h.contact.trim() || "Portal Resmi Fakultas Hukum Universitas Muhammadiyah Kendari",
        ];

  const paragraphs = lines.map((line, index) => {
    const border =
      index === 0
        ? '<w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="444444"/></w:pBdr>'
        : "";
    return `<w:p><w:pPr><w:jc w:val="center"/>${border}<w:spacing w:before="0" w:after="20"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:color w:val="444444"/><w:sz w:val="17"/></w:rPr><w:t>${escapeXmlText(line)}</w:t></w:r></w:p>`;
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${paragraphs.join("")}</w:ftr>`;
}

/**
 * Ensures any rendered Suket Aktif DOCX has both an official kop surat (word/header*.xml)
 * and footer surat (word/footer*.xml) referenced in w:sectPr, so DOCX downloads,
 * PDF conversions, and HTML previews always render both header and footer.
 */
export function ensureSuketKopAndFooterInDocx(
  docxBytes: Uint8Array | ArrayBuffer,
  options: {
    letterhead?: Letterhead | null;
    templateDocxBytes?: ArrayBuffer | null;
    verificationCode?: string;
  } = {},
): Uint8Array {
  const rawBytes = docxBytes instanceof Uint8Array ? docxBytes : new Uint8Array(docxBytes);
  const zip = new PizZip(rawBytes);
  let docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) return rawBytes;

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
  if (options.templateDocxBytes) {
    try {
      letterheadZip = new PizZip(options.templateDocxBytes);
    } catch {
      letterheadZip = null;
    }
  }

  let injectedHeaderRid: string | null = null;
  let injectedFooterRid: string | null = null;

  if (!hasHeaderContent) {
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
      zip.file(`word/${destHeaderName}`, buildFallbackKopHeaderXml(options.letterhead ?? null));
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

  if (!hasFooterContent) {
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
    if (!copied) {
      zip.file(
        `word/${destFooterName}`,
        buildFallbackFooterXml(options.letterhead ?? null, options.verificationCode),
      );
    }
    contentTypesXml = ensureContentTypeOverride(
      contentTypesXml,
      `/word/${destFooterName}`,
      FOOTER_CONTENT_TYPE,
    );
    injectedFooterRid = findNextRelId(relsXml);
    relsXml = appendRelationship(relsXml, injectedFooterRid, FOOTER_REL_TYPE, destFooterName);
  } else if (!footerRefId && existingFooterFile) {
    const relTarget = existingFooterFile.replace(/^word\//, "");
    injectedFooterRid = findNextRelId(relsXml);
    relsXml = appendRelationship(relsXml, injectedFooterRid, FOOTER_REL_TYPE, relTarget);
  }

  if (injectedHeaderRid || injectedFooterRid) {
    if (injectedHeaderRid) {
      docXml = docXml.replace(/<w:headerReference\b[^>]*w:type="default"[^>]*\/>/g, "");
    }
    if (injectedFooterRid) {
      docXml = docXml.replace(/<w:footerReference\b[^>]*w:type="default"[^>]*\/>/g, "");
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
