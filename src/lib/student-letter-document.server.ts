import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { normalizeSplitDocxPlaceholders } from "./letter-template";
import { detectDocxOrientation, type PageOrientation } from "./letterhead";

export type PortalLetterheadTextFallback = {
  line1?: string;
  line2?: string;
  line3?: string;
  address?: string;
  contact?: string;
  footerText?: string;
};

export type RenderStudentLetterOptions = {
  /** When true, keeps original uploaded template margins, spacing, and kop/footer intact. */
  preserveMargins?: boolean;
  /** Optional Word (.docx) uploaded in Kop Surat & Ekspor (Portrait) to inject missing header/footer parts. */
  letterheadDocxBuffer?: ArrayBuffer | Uint8Array | null;
  /** Optional text kop fallback (Portrait) when neither template nor Kop Word file provides a header. */
  portalLetterhead?: PortalLetterheadTextFallback | null;
  /** Optional Word (.docx) uploaded in Kop Surat & Ekspor (Landscape) used automatically when the DOCX template is landscape. */
  landscapeLetterheadDocxBuffer?: ArrayBuffer | Uint8Array | null;
  /** Optional text kop fallback (Landscape) when the DOCX template is landscape. */
  landscapePortalLetterhead?: PortalLetterheadTextFallback | null;
  /** Explicit orientation override; if omitted, automatically detected from the DOCX page size. */
  orientation?: PageOrientation;
};

const xmlEsc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

function ensureContentTypes(
  zip: PizZip,
  additions: Array<{ partName: string; contentType: string }>,
  imageExtensions: Set<string>,
) {
  const ctFile = zip.file("[Content_Types].xml");
  if (!ctFile) return;
  let ctXml = ctFile.asText();
  for (const ext of imageExtensions) {
    const cleanExt = ext.toLowerCase();
    const mime =
      cleanExt === "png"
        ? "image/png"
        : cleanExt === "jpg" || cleanExt === "jpeg"
          ? "image/jpeg"
          : cleanExt === "webp"
            ? "image/webp"
            : "";
    if (mime && !new RegExp(`Extension=["']${cleanExt}["']`, "i").test(ctXml)) {
      ctXml = ctXml.replace(
        "</Types>",
        `<Default Extension="${cleanExt}" ContentType="${mime}"/></Types>`,
      );
    }
  }
  for (const item of additions) {
    if (!ctXml.includes(`PartName="${item.partName}"`)) {
      ctXml = ctXml.replace(
        "</Types>",
        `<Override PartName="${item.partName}" ContentType="${item.contentType}"/></Types>`,
      );
    }
  }
  zip.file("[Content_Types].xml", ctXml);
}

function nextRelationshipId(relsXml: string): number {
  let maxId = 10;
  for (const m of relsXml.matchAll(/Id="rId(\d+)"/g)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= maxId) maxId = n + 1;
  }
  return maxId;
}

function copyWordPartWithRels(
  targetZip: PizZip,
  sourceZip: PizZip,
  sourcePartPath: string,
  targetPartPath: string,
  imageExtensions: Set<string>,
): boolean {
  const partFile = sourceZip.file(sourcePartPath);
  if (!partFile) return false;
  let partXml = partFile.asText();
  const sourceBaseName = sourcePartPath.split("/").pop()!;
  const targetBaseName = targetPartPath.split("/").pop()!;
  const sourceRelsPath = `word/_rels/${sourceBaseName}.rels`;
  const targetRelsPath = `word/_rels/${targetBaseName}.rels`;
  const sourceRelsFile = sourceZip.file(sourceRelsPath);

  if (sourceRelsFile) {
    let relsXml = sourceRelsFile.asText();
    // Copy referenced word/media/* entries safely under a kop_ prefix to avoid overwriting template images
    relsXml = relsXml.replace(/Target="([^"]+)"/g, (full, relTarget: string) => {
      if (/^(https?:|mailto:|#)/i.test(relTarget)) return full;
      const cleanRel = relTarget.replace(/^\/+/, "");
      const srcMediaPath = cleanRel.startsWith("word/") ? cleanRel : `word/${cleanRel}`;
      const mediaFile = sourceZip.file(srcMediaPath);
      if (!mediaFile) return full;
      const fileName = srcMediaPath.split("/").pop()!;
      const ext = fileName.split(".").pop() ?? "";
      if (ext) imageExtensions.add(ext);
      const destMediaRel = `media/kop_${crypto.randomUUID().slice(0, 8)}_${fileName}`;
      targetZip.file(`word/${destMediaRel}`, mediaFile.asUint8Array());
      return `Target="${destMediaRel}"`;
    });
    targetZip.file(targetRelsPath, relsXml);
  }
  partXml = partXml.trim();
  targetZip.file(targetPartPath, partXml);
  return true;
}

function attachPartToDocument(
  zip: PizZip,
  kind: "header" | "footer",
  targetPartName: string,
  contentType: string,
  imageExtensions: Set<string>,
) {
  const docRelsPath = "word/_rels/document.xml.rels";
  const existingDocRels =
    zip.file(docRelsPath)?.asText() ??
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  const rIdNum = nextRelationshipId(existingDocRels);
  const rId = `rId${rIdNum}`;
  const relType =
    kind === "header"
      ? "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header"
      : "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer";
  const updatedDocRels = existingDocRels.replace(
    "</Relationships>",
    `<Relationship Id="${rId}" Type="${relType}" Target="${targetPartName}"/></Relationships>`,
  );
  zip.file(docRelsPath, updatedDocRels);

  const docFile = zip.file("word/document.xml");
  if (docFile) {
    let docXml = docFile.asText();
    if (!docXml.includes("xmlns:r=")) {
      docXml = docXml.replace(
        "<w:document",
        '<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
      );
    }
    const refTag =
      kind === "header"
        ? `<w:headerReference w:type="default" r:id="${rId}"/>`
        : `<w:footerReference w:type="default" r:id="${rId}"/>`;
    if (/<w:sectPr\b[^>]*\/>/.test(docXml)) {
      docXml = docXml.replace(/<w:sectPr([^>]*)\/>/, `<w:sectPr$1>${refTag}</w:sectPr>`);
    } else if (/<w:sectPr\b[^>]*>/.test(docXml)) {
      docXml = docXml.replace(/<w:sectPr([^>]*)>/, `<w:sectPr$1>${refTag}`);
    } else {
      docXml = docXml.replace("</w:body>", `<w:sectPr>${refTag}</w:sectPr></w:body>`);
    }
    zip.file("word/document.xml", docXml);
  }

  ensureContentTypes(zip, [{ partName: `/word/${targetPartName}`, contentType }], imageExtensions);
}

function buildTextHeaderXml(kop: PortalLetterheadTextFallback): string {
  const lines = [
    kop.line1?.trim() ? { text: kop.line1.trim(), bold: false, size: 24 } : null,
    kop.line2?.trim() ? { text: kop.line2.trim(), bold: true, size: 28 } : null,
    kop.line3?.trim() ? { text: kop.line3.trim(), bold: true, size: 22 } : null,
    kop.address?.trim() ? { text: kop.address.trim(), bold: false, size: 18 } : null,
    kop.contact?.trim() ? { text: kop.contact.trim(), bold: false, size: 18 } : null,
  ].filter((item): item is { text: string; bold: boolean; size: number } => Boolean(item));

  if (lines.length === 0) return "";
  const paragraphs = lines
    .map((line, index) => {
      const border =
        index === lines.length - 1
          ? '<w:pBdr><w:bottom w:val="double" w:sz="12" w:space="4" w:color="000000"/></w:pBdr>'
          : "";
      const boldTag = line.bold ? "<w:b/>" : "";
      return `<w:p><w:pPr><w:jc w:val="center"/>${border}<w:spacing w:before="0" w:after="40"/></w:pPr><w:r><w:rPr>${boldTag}<w:sz w:val="${line.size}"/></w:rPr><w:t>${xmlEsc(line.text)}</w:t></w:r></w:p>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${paragraphs}</w:hdr>`;
}

function partHasVisibleContent(xml: string | undefined): boolean {
  if (!xml) return false;
  if (/<a:blip\b|<v:imagedata\b/.test(xml)) return true;
  const text = xml
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .trim();
  return text.length > 0;
}

function buildTextFooterXml(kop: PortalLetterheadTextFallback): string {
  const hasAnyKop = Boolean(
    kop.line1?.trim() ||
    kop.line2?.trim() ||
    kop.line3?.trim() ||
    kop.address?.trim() ||
    kop.contact?.trim() ||
    kop.footerText?.trim(),
  );
  const line =
    kop.footerText?.trim() ||
    [kop.address?.trim(), kop.contact?.trim()].filter(Boolean).join(" · ") ||
    (!hasAnyKop ? "Fakultas Hukum Universitas Muhammadiyah Kendari" : "");
  if (!line) return "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="4" w:color="444444"/></w:pBdr><w:spacing w:before="40" w:after="0"/></w:pPr><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>${xmlEsc(line)}</w:t></w:r></w:p></w:ftr>`;
}

/** Injects portal kop/footer into a rendered DOCX zip ONLY for missing header/footer slots. */
function injectMissingLetterheadIntoZip(zip: PizZip, options?: RenderStudentLetterOptions) {
  const docOrientation: PageOrientation = options?.orientation ?? detectDocxOrientation(zip);
  const effectiveDocxBuffer =
    docOrientation === "landscape" && options?.landscapeLetterheadDocxBuffer !== undefined
      ? options.landscapeLetterheadDocxBuffer
      : options?.letterheadDocxBuffer;
  const effectivePortalLetterhead =
    docOrientation === "landscape" && options?.landscapePortalLetterhead !== undefined
      ? options.landscapePortalLetterhead
      : options?.portalLetterhead;

  if (!effectiveDocxBuffer && !effectivePortalLetterhead) return;

  let hasHeader = Object.keys(zip.files).some(
    (name) =>
      /^word\/header\d*(?:_kop_[^.]+)?\.xml$/.test(name) &&
      partHasVisibleContent(zip.file(name)?.asText()),
  );
  let hasFooter = Object.keys(zip.files).some(
    (name) =>
      /^word\/footer\d*(?:_kop_[^.]+)?\.xml$/.test(name) &&
      partHasVisibleContent(zip.file(name)?.asText()),
  );
  if (hasHeader && hasFooter) return;

  const imageExtensions = new Set<string>();

  if (effectiveDocxBuffer) {
    try {
      const kopZip = new PizZip(effectiveDocxBuffer);
      const kopHeaders = Object.keys(kopZip.files)
        .filter(
          (name) =>
            /^word\/header\d*\.xml$/.test(name) &&
            partHasVisibleContent(kopZip.file(name)?.asText()),
        )
        .sort();
      const kopFooters = Object.keys(kopZip.files)
        .filter(
          (name) =>
            /^word\/footer\d*\.xml$/.test(name) &&
            partHasVisibleContent(kopZip.file(name)?.asText()),
        )
        .sort();

      if (!hasHeader && kopHeaders[0]) {
        const targetName = `header_kop_${crypto.randomUUID().slice(0, 6)}.xml`;
        const copied = copyWordPartWithRels(
          zip,
          kopZip,
          kopHeaders[0],
          `word/${targetName}`,
          imageExtensions,
        );
        if (copied) {
          attachPartToDocument(
            zip,
            "header",
            targetName,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml",
            imageExtensions,
          );
          hasHeader = true;
        }
      }

      if (!hasFooter && kopFooters[0]) {
        const targetName = `footer_kop_${crypto.randomUUID().slice(0, 6)}.xml`;
        const copied = copyWordPartWithRels(
          zip,
          kopZip,
          kopFooters[0],
          `word/${targetName}`,
          imageExtensions,
        );
        if (copied) {
          attachPartToDocument(
            zip,
            "footer",
            targetName,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml",
            imageExtensions,
          );
          hasFooter = true;
        }
      }
    } catch {
      /* Fall back to text kop if Kop Word archive cannot be merged. */
    }
  }

  if (!hasHeader && effectivePortalLetterhead) {
    const headerXml = buildTextHeaderXml(effectivePortalLetterhead);
    if (headerXml) {
      const targetName = `header_kop_${crypto.randomUUID().slice(0, 6)}.xml`;
      zip.file(`word/${targetName}`, headerXml);
      attachPartToDocument(
        zip,
        "header",
        targetName,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml",
        imageExtensions,
      );
    }
  }

  if (!hasFooter && effectivePortalLetterhead) {
    const footerXml = buildTextFooterXml(effectivePortalLetterhead);
    if (footerXml) {
      const targetName = `footer_kop_${crypto.randomUUID().slice(0, 6)}.xml`;
      zip.file(`word/${targetName}`, footerXml);
      attachPartToDocument(
        zip,
        "footer",
        targetName,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml",
        imageExtensions,
      );
    }
  }
}

/** Render a DOCX template by normalizing split XML runs, substituting placeholders, and optionally keeping original layout/kop/footer. */
export function renderStudentLetter(
  buffer: ArrayBuffer,
  data: Record<string, string>,
  options?: RenderStudentLetterOptions,
) {
  const normalizedZip = normalizeSplitDocxPlaceholders(buffer);
  const doc = new Docxtemplater(normalizedZip, {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  const zip = doc.getZip();
  const document = zip.file("word/document.xml");
  if (!document) throw new Error("Template Word tidak valid.");

  injectMissingLetterheadIntoZip(zip, options);

  if (!options?.preserveMargins) {
    // Legacy behavior for non-Suket templates: enforce Twips top/left 4 cm, right/bottom 3 cm.
    const margins =
      '<w:pgMar w:top="2268" w:right="1701" w:bottom="1701" w:left="2268" w:header="720" w:footer="720" w:gutter="0"/>';
    let xml = zip
      .file("word/document.xml")!
      .asText()
      .replace(/<w:pgMar\b[^>]*\/>/g, margins);
    xml = xml.replace(
      /<w:sectPr([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
      (full, attrs: string, body: string) =>
        body.includes("<w:pgMar") ? full : `<w:sectPr${attrs}>${body}${margins}</w:sectPr>`,
    );
    zip.file("word/document.xml", xml);
  }

  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}
