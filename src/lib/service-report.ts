import {
  serviceConfig,
  serviceKeys,
  statusLabels,
  toCsv,
  type ServiceKey,
  type ServiceStatus,
} from "./service-config";
import { formatWitaDateTime } from "./portal-dates";
import { escapeText as esc, reportColumnWidths } from "./report-workbook";
import { letterheadCss, documentFooterCss, pageMarginCss, letterheadHtml, type Letterhead } from "./letterhead";
export function reportLetterhead(k: Letterhead | null, origin: string) {
  if (!k || k.template_html) return letterheadHtml(k, origin);
  const footer = k.footer_html || [k.address, k.contact].filter(Boolean).map((line) => `<p>${esc(line)}</p>`).join("");
  return letterheadHtml({ ...k, address: "", contact: "", footer_html: footer }, origin);
}
import { serviceTableColumns, serviceTableValue } from "./service-table-columns";
export const reportPaperSizes = { A4: [297, 210], F4: [330, 210] } as const;
export type ReportPaper = keyof typeof reportPaperSizes;
export type ReportOrientation = "portrait" | "landscape";
export function reportPageDimensions(paper: ReportPaper, orientation: ReportOrientation) {
  const [long, short] = reportPaperSizes[paper];
  return orientation === "portrait" ? [short, long] as const : [long, short] as const;
}
export const titleReportKeys = ["judul_1", "judul_2", "judul_3"] as const;
export type TitleReportKey = (typeof titleReportKeys)[number];
export type ReportRow = {
  service: ServiceKey;
  code: string;
  student_name: string;
  student_nim: string | null;
  title: string;
  details: Record<string, string>;
  status: ServiceStatus;
  result_value: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
};
export function groupReport(data: ReportRow[], query: string, titles: readonly TitleReportKey[] = titleReportKeys) {
  const q = query.trim().toLowerCase();
  return serviceKeys.flatMap((key) => {
    const config = serviceConfig[key];
    const matches = data.filter(
      (r) =>
        r.service === key &&
        (!q ||
          [r.code, r.student_name, r.student_nim, r.title].some((s) =>
            s?.toLowerCase().includes(q),
          )),
    );
    if (!matches.length) return [];
    if (key === "judul_skripsi") {
      const columns = serviceTableColumns.judul_skripsi.filter(
        (c) => !titleReportKeys.some((k) => k === c.key) || titles.some((k) => k === c.key),
      );
      return [{ name: config.label, headers: ["No", ...columns.map((c) => c.label)],
        rows: matches.map((r, i) => [String(i + 1), ...columns.map((c) =>
          c.key === "identity" ? `${r.student_name || r.details["nama_lengkap"] || ""}\n${r.student_nim || r.details["nim"] || ""}`
          : c.key === "judul_1" ? r.details["judul_1"] || r.title
          : serviceTableValue(c.key, r))]) }];
    }
    const headers = [
      "No",
      "Kode",
      "Nama mahasiswa",
      "NIM",
      config.titleLabel,
      ...config.fields.map((f) => f.label),
      "Status",
      config.resultLabel,
      "Catatan petugas",
      "Diajukan (WITA)",
      "Diperbarui (WITA)",
    ];
    const rows = matches.map((r, i) => [
      String(i + 1),
      r.code,
      r.student_name,
      r.student_nim ?? "",
      r.title,
      ...config.fields.map((f) => r.details[f.key] ?? ""),
      statusLabels[r.status],
      r.result_value ?? "",
      r.admin_note ?? "",
      formatWitaDateTime(r.created_at),
      formatWitaDateTime(r.updated_at),
    ]);
    return [{ name: config.label.replace(/^Pengajuan /, ""), headers, rows }];
  });
}
type Groups = ReturnType<typeof groupReport>;
export function reportCsv(groups: Groups) {
  const keys = [...new Set(groups.flatMap((g) => g.headers))];
  return toCsv(
    groups.flatMap((g) =>
      g.rows.map((row) =>
        Object.fromEntries([
          ["Layanan", g.name],
          ...keys.map((k) => {
            const v = row[g.headers.indexOf(k)] ?? "";
            return [k, /^\s*[=+@-]/.test(v) ? "'" + v : v];
          }),
        ]),
      ),
    ),
  );
}
export function printHtml(groups: Groups, caption: string, kop = "", paper: ReportPaper = "A4", orientation: ReportOrientation = "landscape") {
  const [width, height] = reportPageDimensions(paper, orientation);
  const footer = kop.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0] ?? "";
  const header = kop.replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, "");
  const head =
    '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Rekap layanan mahasiswa</title><style>@page{size:' + width + 'mm ' + height + 'mm;' +
    pageMarginCss +
    "}body{font:8.5pt/1.4 Arial,sans-serif;color:#222;margin:0}" +
    letterheadCss +
    'section+section{break-before:page}h2{font-size:12pt;margin:4px 0;text-align:center;text-transform:uppercase}p.cap{text-align:center;margin:0 0 8px;font-size:8.5pt}table{border-collapse:collapse;width:100%}thead{display:table-header-group}th,td{border:1px solid #999;padding:4px;vertical-align:top;text-align:left;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#f5eeee}tr{break-inside:avoid}@media print{button{display:none}}button{margin:12px;padding:8px}</style></head><body><button onclick="window.print()">Cetak / Simpan PDF</button>';
  return (
    head.replace("</style>", documentFooterCss + ".report-branding{border:0;padding:0;background:transparent;white-space:normal}.report-branding .kop{width:100%;box-sizing:border-box}.document-footer{text-align:center}.document-footer p,.document-footer td{text-align:center!important}.document-footer img{display:block;margin:0 auto;width:100%;height:auto;max-height:1.8cm;object-fit:contain}.kop-word img{height:auto;max-width:100%}.report-data{table-layout:fixed}.report-data th,.report-data td{word-break:normal}.report-data th:first-child:not(.report-branding),.report-data td:first-child{white-space:nowrap;padding:2px}@media print{body{padding-bottom:0}.document-footer{bottom:0;max-height:2cm}.report-branding .kop{break-inside:avoid}}" + "</style>") +
    groups
      .map(
        (g) => {
          const widths = reportColumnWidths(g.headers, g.rows);
          const total = widths.reduce((sum, value) => sum + value, 0);
          const minimum = widths.map((_, i) => i === 0 ? 7 : i === 1 ? 24 : 15);
          const available = width - 70;
          const remaining = Math.max(0, available - minimum.reduce((sum, value) => sum + value, 0));
          return (
          "<section>" +
          '<table class="report-data"><colgroup>' + widths.map((w, i) => '<col style="width:' + (100 * ((minimum[i] ?? 15) + remaining * w / total) / available).toFixed(3) + '%">').join('') + '</colgroup><thead><tr><th class="report-branding" colspan="' + g.headers.length + '">' + header +
          "<h2>Rekap " +
          esc(g.name) +
          '</h2><p class="cap">' +
          g.rows.length +
          " pengajuan · " +
          esc(caption) +
          "</p></th></tr><tr>" +
          g.headers.map((h) => "<th>" + esc(h) + "</th>").join("") +
          '</tr></thead><tfoot style="display:table-footer-group"><tr><td colspan="' + g.headers.length + '" style="height:2cm;border:0;background:transparent"></td></tr></tfoot><tbody>' +
          g.rows
            .map((r) => "<tr>" + r.map((v) => "<td>" + esc(v) + "</td>").join("") + "</tr>")
            .join("") +
          "</tbody></table></section>");
        },
      )
      .join("") +
    footer + "</body></html>"
  );
}
