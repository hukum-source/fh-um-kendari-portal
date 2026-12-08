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
};

export const emptyLetterhead: Letterhead = {
  logo_url: "",
  line1: "",
  line2: "",
  line3: "",
  address: "",
  contact: "",
};

/** Page margins for every exported document: left 4cm, top 4cm, right 3cm, bottom 3cm. */
export const pageMarginCss = "margin:4cm 3cm 3cm 4cm";

const cssString = (value: string) => JSON.stringify(value).replace(/</g, "\\3c ");
export function pageBrandingCss(k: Letterhead, origin = "", selector = ".kop,.document-footer") {
  const image = (html: string) => /<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(html)?.[1] ?? "";
  const absolute = (url: string) => url.startsWith("/") ? origin + url : url;
  const plain = (html: string) => html.replace(/<\/(?:p|div|tr)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
  const headerImage = image(k.template_html ?? "");
  const footerImage = image(k.footer_html ?? "");
  const headerText = k.template_html ? plain(k.template_html) : [k.line1, k.line2, k.line3].filter(Boolean).join("\n");
  const footerText = k.footer_html ? plain(k.footer_html) : [k.address, k.contact].filter(Boolean).join("\n");
  const background = (url: string) => url ? `background-image:url(${cssString(absolute(url))});background-size:contain;background-repeat:no-repeat;background-position:center;` : "";
  // Native page-margin boxes repeat independently of document flow in Chromium print.
  return `@page{@top-center{content:${cssString(headerText)};white-space:pre-wrap;font:700 12pt/1.3 Arial;color:#000;width:100%;padding:5mm 0;${background(headerImage)}}@bottom-center{content:${cssString(footerText)};white-space:pre-wrap;font:9pt/1.3 Arial;color:#000;width:100%;padding:5mm 0;${background(footerImage)}}}${!headerImage && k.logo_url ? `@page{@top-left{content:"";width:24mm;${background(k.logo_url)}}}` : ""}@media print{${selector}{display:none!important}}`;
}

const esc = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

export const letterheadCss =
  ".kop{color:#000;border-bottom:3px double #000;padding-bottom:6px;margin-bottom:14px}.kop *{color:#000}.kop .row{display:flex;align-items:center;gap:12px}.kop .logo{flex:0 0 76px}.kop .logo img{width:76px;height:76px;object-fit:contain;display:block}.kop .names{flex:1;text-align:center;line-height:1.3}.kop .l1{font-size:13pt;font-weight:700;text-transform:uppercase}.kop .l2{font-size:15pt;font-weight:700;text-transform:uppercase}.kop .l3{font-size:11pt;font-weight:600}.kop-word table{width:100%;border-collapse:collapse;table-layout:fixed}.kop-word td{vertical-align:middle;padding:4px;overflow-wrap:anywhere}.kop-word p{margin:3px 0;line-height:1.3}.kop-word img{max-width:100%;max-height:100px;object-fit:contain}.kop-word h1,.kop-word h2,.kop-word h3{font-size:15pt;margin:4px 0}.kop-word a{pointer-events:none}@media print{.kop{position:fixed;top:-30mm;left:0;right:0;height:28mm;box-sizing:border-box;margin:0;display:flex;flex-direction:column;justify-content:center}.kop .row{width:100%}}";

export const documentFooterCss =
  ".document-footer{color:#000;font-size:9pt;line-height:1.3;text-align:center;background:#fff}.document-footer *{color:#000}.document-footer p{margin:3px 0;text-align:center}.document-footer table{width:100%;border-collapse:collapse;table-layout:fixed}.document-footer td{padding:3px;overflow-wrap:anywhere;text-align:center!important}.document-footer img{max-width:100%;max-height:60px;object-fit:contain}@media print{.document-footer{position:fixed;bottom:-25mm;left:0;right:0;height:20mm;display:flex;flex-direction:column;justify-content:center;box-sizing:border-box}}";

export function letterFooterHtml(k: Letterhead | null) {
  const content = k?.footer_html || [k?.address, k?.contact].filter(Boolean).map((line) => `<p>${esc(line ?? "")}</p>`).join("");
  return content ? `<footer class="document-footer">${content}</footer>` : "";
}

/** Kop and footer are rendered together for all existing print/export consumers. */
export function letterheadHtml(k: Letterhead | null, origin = "") {
  const h = k ?? emptyLetterhead;
  const footer = letterFooterHtml(h);
  const pageStyle = `<style>${pageBrandingCss(h, origin)}</style>`;
  if (h.template_html) return `${pageStyle}<div class="kop kop-word">${h.template_html}</div>${footer}`;
  const hasText = h.line1 || h.line2 || h.line3 || h.address || h.contact;
  if (!hasText && !h.logo_url)
    return (
      `<style>${pageBrandingCss({ ...h, line2: "Fakultas Hukum Universitas Muhammadiyah Kendari" }, origin)}</style>` + '<div class="kop"><div class="row"><div class="names"><span class="l2">Fakultas Hukum Universitas Muhammadiyah Kendari</span></div></div></div>' +
      footer
    );
  const logo = h.logo_url
    ? `<div class="logo"><img src="${esc(h.logo_url.startsWith("/") ? origin + h.logo_url : h.logo_url)}" alt=""></div>`
    : "";
  const names = `<div class="names">${h.line1 ? `<span class="l1">${esc(h.line1)}</span><br>` : ""}${h.line2 ? `<span class="l2">${esc(h.line2)}</span><br>` : ""}${h.line3 ? `<span class="l3">${esc(h.line3)}</span>` : ""}</div>`;
  return `${pageStyle}<div class="kop"><div class="row">${logo}${names}</div></div>${footer}`;
}

/** Removes trailing empty paragraphs/breaks (common in Word output) that push an extra blank print page. */
export function trimTrailingEmptyBlocks(html: string) {
  const empty = /(?:\s|&nbsp;|<br\s*\/?>|<(p|div|span|strong|em|b|i|u)(?:\s[^>]*)?>(?:\s|&nbsp;|<br\s*\/?>)*<\/\1>)+$/i;
  let out = html.trim();
  for (let i = 0; i < 50; i++) {
    const next = out.replace(empty, "");
    if (next === out) break;
    out = next.trim();
  }
  return out;
}

/** Print CSS that stops the last block from spilling onto an empty extra page. */
export const noTrailingPageCss =
  "html,body{height:auto!important;min-height:0!important}body>*:last-child,main>*:last-child,main>*:last-child>*:last-child{margin-bottom:0!important;padding-bottom:0!important;page-break-after:auto!important;break-after:auto!important}";
