import PizZip from "pizzip";

export type PaperSize = "A4" | "F4";
export type PageOrientation = "portrait" | "landscape";

export type Letterhead = {
  logo_url: string;
  line1: string;
  line2: string;
  line3: string;
  address: string;
  contact: string;
  template_html?: string;
  footer_html?: string;
  template_name?: string;
  template_path?: string;
  portrait_enabled?: boolean;
  landscape_enabled?: boolean;
  landscape_logo_url?: string;
  landscape_line1?: string;
  landscape_line2?: string;
  landscape_line3?: string;
  landscape_address?: string;
  landscape_contact?: string;
  landscape_template_html?: string;
  landscape_footer_html?: string;
  landscape_template_name?: string;
  landscape_template_path?: string;
};

export const emptyLetterhead: Letterhead = {
  logo_url: "",
  line1: "",
  line2: "",
  line3: "",
  address: "",
  contact: "",
  portrait_enabled: true,
  landscape_enabled: true,
};

/** Page margins for every exported document: left 4cm, top 4cm, right 3cm, bottom 3cm. */
export const pageMarginCss = "margin:4cm 3cm 3cm 4cm";

const esc = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

/** Resolves root-relative image src attributes (e.g. `/media/...`, `/api/public/media/...`, `/logo-...`) to absolute origin URLs for isolated print windows/iframes. */
export function absolutizeMediaUrlsInHtml(html: string, origin = ""): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  if (!cleanOrigin || !html) return html;
  return html.replace(
    /(src\s*=\s*["'])(\/(?!\/)[^"']+)(["'])/gi,
    (_m, prefix: string, path: string, suffix: string) => `${prefix}${cleanOrigin}${path}${suffix}`,
  );
}

/** Detects page orientation ("portrait" or "landscape") from OOXML `word/document.xml` content. */
export function detectDocxOrientationFromXml(docXml: string): PageOrientation {
  if (!docXml) return "portrait";
  const matches = Array.from(docXml.matchAll(/<w:pgSz\b([^>]*)\/?>/gi));
  const lastAttrs = matches[matches.length - 1]?.[1] ?? "";
  if (!lastAttrs) return "portrait";
  if (/\bw:orient\s*=\s*["']landscape["']/i.test(lastAttrs)) return "landscape";
  const wMatch = /\bw:w\s*=\s*["'](\d+)["']/i.exec(lastAttrs);
  const hMatch = /\bw:h\s*=\s*["'](\d+)["']/i.exec(lastAttrs);
  const w = wMatch?.[1] ? Number(wMatch[1]) : 0;
  const h = hMatch?.[1] ? Number(hMatch[1]) : 0;
  if (w > 0 && h > 0 && w > h) return "landscape";
  return "portrait";
}

/** Detects page orientation ("portrait" or "landscape") from a DOCX buffer or PizZip archive. */
export function detectDocxOrientation(source: ArrayBuffer | Uint8Array | PizZip): PageOrientation {
  try {
    const zip =
      typeof (source as PizZip).file === "function"
        ? (source as PizZip)
        : new PizZip(source as ArrayBuffer | Uint8Array);
    const docXml = zip.file("word/document.xml")?.asText() ?? "";
    return detectDocxOrientationFromXml(docXml);
  } catch {
    return "portrait";
  }
}

export function hasPortraitLetterhead(k: Letterhead | null | undefined): boolean {
  if (!k) return false;
  return Boolean(
    k.template_html?.trim() ||
    k.footer_html?.trim() ||
    k.template_path?.trim() ||
    k.logo_url?.trim() ||
    k.line1?.trim() ||
    k.line2?.trim() ||
    k.line3?.trim() ||
    k.address?.trim() ||
    k.contact?.trim(),
  );
}

export function hasLandscapeLetterhead(k: Letterhead | null | undefined): boolean {
  if (!k) return false;
  return Boolean(
    k.landscape_template_html?.trim() ||
    k.landscape_footer_html?.trim() ||
    k.landscape_template_path?.trim() ||
    k.landscape_logo_url?.trim() ||
    k.landscape_line1?.trim() ||
    k.landscape_line2?.trim() ||
    k.landscape_line3?.trim() ||
    k.landscape_address?.trim() ||
    k.landscape_contact?.trim(),
  );
}

/**
 * Resolves the effective kop & footer configuration for a given document orientation.
 * When both Portrait and Landscape modes are enabled simultaneously, landscape documents
 * automatically pick the Landscape kop/footer and portrait documents pick the Portrait kop/footer,
 * with graceful fallback when one orientation has not been configured separately.
 */
export function resolveLetterheadForOrientation(
  k: Letterhead | null | undefined,
  orientation: PageOrientation = "portrait",
): Letterhead {
  if (!k) return emptyLetterhead;

  const portraitEnabled = k.portrait_enabled !== false;
  const landscapeEnabled = k.landscape_enabled !== false;

  if (!portraitEnabled && !landscapeEnabled) {
    return {
      ...emptyLetterhead,
      portrait_enabled: false,
      landscape_enabled: false,
    };
  }

  const portraitVariant: Letterhead = {
    logo_url: k.logo_url ?? "",
    line1: k.line1 ?? "",
    line2: k.line2 ?? "",
    line3: k.line3 ?? "",
    address: k.address ?? "",
    contact: k.contact ?? "",
    ...(k.template_html !== undefined ? { template_html: k.template_html } : {}),
    ...(k.footer_html !== undefined ? { footer_html: k.footer_html } : {}),
    ...(k.template_name !== undefined ? { template_name: k.template_name } : {}),
    ...(k.template_path !== undefined ? { template_path: k.template_path } : {}),
    portrait_enabled: portraitEnabled,
    landscape_enabled: landscapeEnabled,
  };

  const hasLandscapeWord = Boolean(
    k.landscape_template_html?.trim() || k.landscape_template_path?.trim(),
  );
  const hasLandscapeManualHeader = Boolean(
    k.landscape_logo_url?.trim() ||
    k.landscape_line1?.trim() ||
    k.landscape_line2?.trim() ||
    k.landscape_line3?.trim(),
  );
  const hasLandscapeFooterFields = Boolean(
    k.landscape_footer_html?.trim() || k.landscape_address?.trim() || k.landscape_contact?.trim(),
  );
  const landscapeConfigured =
    hasLandscapeWord || hasLandscapeManualHeader || hasLandscapeFooterFields;

  const landscapeVariant: Letterhead = {
    logo_url: k.landscape_logo_url?.trim() || k.logo_url || "",
    line1: k.landscape_line1?.trim() || k.line1 || "",
    line2: k.landscape_line2?.trim() || k.line2 || "",
    line3: k.landscape_line3?.trim() || k.line3 || "",
    address: k.landscape_address?.trim() || k.address || "",
    contact: k.landscape_contact?.trim() || k.contact || "",
    template_html: hasLandscapeWord
      ? (k.landscape_template_html ?? "")
      : hasLandscapeManualHeader
        ? ""
        : (k.template_html ?? ""),
    footer_html: k.landscape_footer_html?.trim()
      ? k.landscape_footer_html
      : hasLandscapeManualHeader || k.landscape_address?.trim() || k.landscape_contact?.trim()
        ? ""
        : (k.footer_html ?? ""),
    ...(hasLandscapeWord && k.landscape_template_name !== undefined
      ? { template_name: k.landscape_template_name }
      : !hasLandscapeManualHeader && k.template_name !== undefined
        ? { template_name: k.template_name }
        : {}),
    ...(hasLandscapeWord && k.landscape_template_path !== undefined
      ? { template_path: k.landscape_template_path }
      : !hasLandscapeManualHeader && k.template_path !== undefined
        ? { template_path: k.template_path }
        : {}),
    portrait_enabled: portraitEnabled,
    landscape_enabled: landscapeEnabled,
  };

  if (orientation === "landscape") {
    if (landscapeEnabled && landscapeConfigured) return landscapeVariant;
    if (portraitEnabled) return portraitVariant;
    return landscapeConfigured
      ? landscapeVariant
      : {
          ...emptyLetterhead,
          portrait_enabled: portraitEnabled,
          landscape_enabled: landscapeEnabled,
        };
  }

  // orientation === "portrait"
  if (portraitEnabled && hasPortraitLetterhead(k)) return portraitVariant;
  if (landscapeEnabled && landscapeConfigured) return landscapeVariant;
  return portraitEnabled
    ? portraitVariant
    : {
        ...emptyLetterhead,
        portrait_enabled: portraitEnabled,
        landscape_enabled: landscapeEnabled,
      };
}

export const letterheadCss =
  ".kop{color:#000;border-bottom:3px double #000;padding-bottom:6px;margin-bottom:14px}.kop *{color:#000}.kop .row{display:flex;align-items:center;gap:12px}.kop .logo{flex:0 0 76px}.kop .logo img{width:76px;height:76px;object-fit:contain;display:block}.kop .names{flex:1;text-align:center;line-height:1.3}.kop .addr{flex:0 0 32%;text-align:right;font-size:9pt;line-height:1.35}.kop .l1{font-size:13pt;font-weight:700;text-transform:uppercase}.kop .l2{font-size:15pt;font-weight:700;text-transform:uppercase}.kop .l3{font-size:11pt;font-weight:600}.kop .contact{text-align:center;font-size:9pt;margin-top:4px}.kop-word table{width:100%;border-collapse:collapse;table-layout:fixed}.kop-word td{vertical-align:middle;padding:4px;overflow-wrap:anywhere;border:none}.kop-word p{margin:3px 0;line-height:1.3}.kop-word img{max-width:100%;max-height:100px;object-fit:contain}.kop-word h1,.kop-word h2,.kop-word h3{font-size:15pt;margin:4px 0}.kop-word a{pointer-events:none}";

export const documentFooterCss =
  ".document-footer{position:fixed;bottom:0;left:0;right:0;color:#000;font-size:9pt;line-height:1.3;background:#fff;padding-top:4px}.document-footer *{color:#000}.document-footer p{margin:3px 0}.document-footer table{width:100%;border-collapse:collapse;table-layout:fixed}.document-footer td{padding:3px;overflow-wrap:anywhere;border:none}.document-footer img{max-width:100%;max-height:60px;object-fit:contain}@media print{body{padding-bottom:2cm}.document-footer{bottom:0;max-height:2cm;overflow:hidden}}";

export function letterFooterHtml(
  k: Letterhead | null,
  origin = "",
  orientation: PageOrientation = "portrait",
) {
  const h = resolveLetterheadForOrientation(k, orientation);
  if (!h.footer_html) return "";
  return `<footer class="document-footer">${absolutizeMediaUrlsInHtml(h.footer_html, origin)}</footer>`;
}

/** Removes trailing empty Word paragraphs/blocks that otherwise cause blank trailing print/PDF pages. */
export function trimTrailingEmptyBlocks(html: string): string {
  if (!html) return "";
  let out = html.trimEnd();
  const trailingEmptyRe =
    /(?:<(p|div|h[1-6])\b[^>]*>(?:\s|&nbsp;|&#160;|<br\s*\/?>|<\/?(?:span|strong|em|b|i|u|font)\b[^>]*>)*<\/\1>|<hr\s*\/?>|<br\s*\/?>)\s*$/i;
  while (trailingEmptyRe.test(out)) {
    out = out.replace(trailingEmptyRe, "").trimEnd();
  }
  return out;
}

/** Ensures kop and footer selectors remain visible with exact print colors and unclipped margins. */
export function pageBrandingCss(
  k: Letterhead | null,
  _origin = "",
  selector = ".kop,.document-footer",
  orientation: PageOrientation = "portrait",
): string {
  const resolved = resolveLetterheadForOrientation(k, orientation);
  const selectors = selector
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const target = selectors.length ? selectors.join(",") : ".kop,.document-footer";
  const hasFooter = Boolean(resolved.footer_html?.trim());
  return [
    `${target}{-webkit-print-color-adjust:exact;print-color-adjust:exact;display:block;visibility:visible;opacity:1}`,
    hasFooter
      ? `.document-footer,.docx-footer{display:block!important;visibility:visible!important;opacity:1!important}`
      : "",
    `@media print{${target}{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`,
  ]
    .filter(Boolean)
    .join("");
}

/** Kop and footer are rendered together for all existing print/export consumers. */
export function letterheadHtml(
  k: Letterhead | null,
  origin = "",
  orientation: PageOrientation = "portrait",
) {
  const h = resolveLetterheadForOrientation(k, orientation);
  const footer = letterFooterHtml(h, origin, orientation);
  if (h.template_html) {
    return `<div class="kop kop-word">${absolutizeMediaUrlsInHtml(h.template_html, origin)}</div>${footer}`;
  }
  const hasText = h.line1 || h.line2 || h.line3 || h.address || h.contact;
  if (!hasText && !h.logo_url) {
    return (
      '<div class="kop"><div class="row"><div class="names"><span class="l2">Fakultas Hukum Universitas Muhammadiyah Kendari</span></div></div></div>' +
      footer
    );
  }
  const logoSrc = h.logo_url.startsWith("/")
    ? `${origin.replace(/\/+$/, "")}${h.logo_url}`
    : h.logo_url;
  const logo = h.logo_url ? `<div class="logo"><img src="${esc(logoSrc)}" alt=""></div>` : "";
  const names = `<div class="names">${h.line1 ? `<span class="l1">${esc(h.line1)}</span><br>` : ""}${h.line2 ? `<span class="l2">${esc(h.line2)}</span><br>` : ""}${h.line3 ? `<span class="l3">${esc(h.line3)}</span>` : ""}</div>`;
  const addr = h.address ? `<div class="addr">${esc(h.address)}</div>` : "";
  const contact = h.contact ? `<div class="contact">${esc(h.contact)}</div>` : "";
  return `<div class="kop"><div class="row">${logo}${names}${addr}</div>${contact}</div>${footer}`;
}

export const DEFAULT_PORTAL_LOGO_URL = "/logo-fh-umkendari.webp";

export const PAPER_DIMENSIONS_MM: Record<PaperSize, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  F4: { width: 215, height: 330 },
};

export function pageSizeCss(
  paperSize: PaperSize = "A4",
  orientation: PageOrientation = "portrait",
): string {
  if (paperSize === "A4") {
    return orientation === "landscape" ? "A4 landscape" : "A4 portrait";
  }
  const { width, height } = PAPER_DIMENSIONS_MM.F4;
  return orientation === "landscape" ? `${height}mm ${width}mm` : `${width}mm ${height}mm`;
}

export function extractFirstImageSrcFromHtml(html: string): string {
  const m = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(html);
  return m?.[1]?.trim() ?? "";
}

export function htmlToPlainLines(html: string): string[] {
  if (!html.trim()) return [];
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

function absolutizeAssetUrl(url: string, origin = ""): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  if (!url) return "";
  if (url.startsWith("/") && cleanOrigin) {
    return `${cleanOrigin}${url}`;
  }
  return url;
}

export function resolveLetterheadLogoUrl(
  k: Letterhead | null,
  origin = "",
  orientation: PageOrientation = "portrait",
): string {
  const h = resolveLetterheadForOrientation(k, orientation);
  const candidate =
    h.logo_url?.trim() ||
    extractFirstImageSrcFromHtml(h.template_html ?? "") ||
    DEFAULT_PORTAL_LOGO_URL;
  return absolutizeAssetUrl(candidate, origin);
}

export function resolveReportBranding(
  k: Letterhead | null,
  origin = "",
  orientation: PageOrientation = "portrait",
) {
  const h = resolveLetterheadForOrientation(k, orientation);
  const logoUrl = resolveLetterheadLogoUrl(h, origin, orientation);

  const hasTemplateHtml = Boolean(h.template_html?.trim());
  const wordHeadLines = hasTemplateHtml ? htmlToPlainLines(h.template_html!) : [];
  const manualHeadLines = [h.line1, h.line2, h.line3].map((v) => v.trim()).filter(Boolean);
  const headLines = wordHeadLines.length
    ? wordHeadLines
    : hasTemplateHtml
      ? []
      : manualHeadLines.length
        ? manualHeadLines
        : ["Universitas Muhammadiyah Kendari", "Fakultas Hukum"];

  const wordFooterLines = h.footer_html?.trim() ? htmlToPlainLines(h.footer_html) : [];
  const manualFooterLines = [h.address, h.contact].map((v) => v.trim()).filter(Boolean);
  const footerLines = wordFooterLines.length
    ? wordFooterLines
    : manualFooterLines.length
      ? manualFooterLines
      : ["Fakultas Hukum Universitas Muhammadiyah Kendari"];

  return { logoUrl, headLines, footerLines };
}

export function reportLetterheadCss(orientation: PageOrientation = "landscape"): string {
  const logoSize = orientation === "landscape" ? 72 : 76;
  return (
    `.kop[data-report-kop]{width:100%;box-sizing:border-box;color:#000;border-bottom:3px double #000;padding-bottom:8px;margin-bottom:12px;font-family:"Times New Roman",Times,Arial,sans-serif}` +
    `.kop[data-report-kop] *{color:#000}` +
    `.kop[data-report-kop] .row{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%}` +
    `.kop[data-report-kop] .logo{flex:0 0 ${logoSize}px}` +
    `.kop[data-report-kop] .logo img{width:${logoSize}px;height:${logoSize}px;object-fit:contain;display:block}` +
    `.kop[data-report-kop] .logo-balance{flex:0 0 ${logoSize}px}` +
    `.kop[data-report-kop] .names{flex:1;text-align:center;line-height:1.3}` +
    `.kop.kop-word[data-report-kop]{font-size:11pt;line-height:1.35}` +
    `.kop.kop-word[data-report-kop] p{margin:2px 0;line-height:1.3}` +
    `.kop.kop-word[data-report-kop] h1,.kop.kop-word[data-report-kop] h2,.kop.kop-word[data-report-kop] h3{font-size:14pt;margin:3px 0;line-height:1.25}` +
    `.kop.kop-word[data-report-kop] table{width:100%!important;table-layout:auto;border-collapse:collapse}` +
    `.kop.kop-word[data-report-kop] td,.kop.kop-word[data-report-kop] th{vertical-align:middle;padding:3px 6px;overflow-wrap:anywhere;white-space:normal;border:none;background:transparent}` +
    `.kop.kop-word[data-report-kop] img{max-width:100%;max-height:110px;width:auto;object-fit:contain}` +
    `.document-footer[data-report-footer]{position:fixed;bottom:0;left:0;right:0;width:100%;box-sizing:border-box;color:#000;background:#fff;border-top:1px solid #444;padding:6px 12px 4px;font-family:"Times New Roman",Times,Arial,sans-serif;font-size:8.5pt;line-height:1.35;text-align:center}` +
    `.document-footer[data-report-footer] *{color:#000}` +
    `.document-footer[data-report-footer] p{margin:2px 0;text-align:center}` +
    `.document-footer[data-report-footer] table{width:100%!important;border-collapse:collapse;table-layout:auto}` +
    `.document-footer[data-report-footer] td,.document-footer[data-report-footer] th{padding:2px 4px;border:none;background:transparent;white-space:normal;text-align:center}` +
    `.document-footer[data-report-footer] img{max-width:100%;max-height:60px;object-fit:contain}` +
    `@media print{body{padding-bottom:2cm}.document-footer[data-report-footer]{bottom:0;max-height:2cm;overflow:hidden}}`
  );
}

function forceEagerPrintImages(html: string): string {
  return html
    .replace(/\s+loading\s*=\s*["']lazy["']/gi, ' loading="eager"')
    .replace(/\s+decoding\s*=\s*["']async["']/gi, ' decoding="sync"');
}

export function reportLetterheadParts(
  k: Letterhead | null,
  origin = "",
  orientation: PageOrientation = "landscape",
): { headHtml: string; footerHtml: string } {
  const h = resolveLetterheadForOrientation(k, orientation);
  const { logoUrl, footerLines } = resolveReportBranding(h, origin, orientation);

  let headHtml: string;
  if (h.template_html?.trim()) {
    const wordHtml = forceEagerPrintImages(absolutizeMediaUrlsInHtml(h.template_html, origin));
    const hasImg = /<img\b/i.test(wordHtml);
    headHtml = hasImg
      ? `<header class="kop kop-word" data-report-kop="${orientation}">${wordHtml}</header>`
      : `<header class="kop kop-word" data-report-kop="${orientation}"><div class="row"><div class="logo"><img src="${esc(logoUrl)}" alt="Logo"></div><div class="names">${wordHtml}</div><div class="logo-balance" aria-hidden="true"></div></div></header>`;
  } else {
    const l1 =
      h.line1.trim() ||
      (!h.line2.trim() && !h.line3.trim() ? "Universitas Muhammadiyah Kendari" : "");
    const l2 = h.line2.trim() || (!h.line1.trim() && !h.line3.trim() ? "Fakultas Hukum" : "");
    const l3 = h.line3.trim();
    const namesHtml = `<div class="names">${l1 ? `<span class="l1">${esc(l1)}</span><br>` : ""}${l2 ? `<span class="l2">${esc(l2)}</span>${l3 ? "<br>" : ""}` : ""}${l3 ? `<span class="l3">${esc(l3)}</span>` : ""}</div>`;
    headHtml = `<header class="kop" data-report-kop="${orientation}"><div class="row"><div class="logo"><img src="${esc(logoUrl)}" alt="Logo"></div>${namesHtml}<div class="logo-balance" aria-hidden="true"></div></div></header>`;
  }

  let footerHtml: string;
  if (h.footer_html?.trim()) {
    footerHtml = `<footer class="document-footer" data-report-footer="${orientation}">${forceEagerPrintImages(absolutizeMediaUrlsInHtml(h.footer_html, origin))}</footer>`;
  } else {
    footerHtml = `<footer class="document-footer" data-report-footer="${orientation}">${footerLines.map((line) => `<p>${esc(line)}</p>`).join("")}</footer>`;
  }

  return { headHtml, footerHtml };
}

export const buildDocumentChrome = reportLetterheadParts;
