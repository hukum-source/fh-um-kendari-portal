export type Letterhead = {
  logo_url: string;
  line1: string;
  line2: string;
  line3: string;
  address: string;
  contact: string;
};

export const emptyLetterhead: Letterhead = { logo_url: "", line1: "", line2: "", line3: "", address: "", contact: "" };

/** Page margins for every exported document: left 4cm, top 4cm, right 3cm, bottom 3cm. */
export const pageMarginCss = "margin:4cm 3cm 3cm 4cm";

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

export const letterheadCss =
  ".kop{display:flex;align-items:center;gap:14px;border-bottom:3px double #222;padding-bottom:8px;margin-bottom:14px}.kop img{width:72px;height:72px;object-fit:contain}.kop div{flex:1;text-align:center;line-height:1.3}.kop .l1{font-size:13pt;font-weight:700;text-transform:uppercase}.kop .l2{font-size:15pt;font-weight:700;text-transform:uppercase;color:#8b0000}.kop .l3{font-size:11pt;font-weight:600}.kop .ad{font-size:9pt}";

export function letterheadHtml(k: Letterhead | null, origin = "") {
  const h = k ?? emptyLetterhead;
  const hasText = h.line1 || h.line2 || h.line3 || h.address || h.contact;
  if (!hasText) return "<div class=\"kop\"><div><span class=\"l2\">Fakultas Hukum Universitas Muhammadiyah Kendari</span></div></div>";
  const logo = h.logo_url ? `<img src="${esc(h.logo_url.startsWith("/") ? origin + h.logo_url : h.logo_url)}" alt="">` : "";
  return `<div class="kop">${logo}<div>${h.line1 ? `<span class="l1">${esc(h.line1)}</span><br>` : ""}${h.line2 ? `<span class="l2">${esc(h.line2)}</span><br>` : ""}${h.line3 ? `<span class="l3">${esc(h.line3)}</span><br>` : ""}${h.address ? `<span class="ad">${esc(h.address)}</span><br>` : ""}${h.contact ? `<span class="ad">${esc(h.contact)}</span>` : ""}</div>${logo ? '<span style="width:72px"></span>' : ""}</div>`;
}
