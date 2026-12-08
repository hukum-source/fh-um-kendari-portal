import {
  serviceConfig,
  serviceKeys,
  statusLabels,
  toCsv,
  type ServiceKey,
  type ServiceStatus,
} from "./service-config";
import { formatWitaDateTime } from "./portal-dates";
import { escapeText as esc } from "./report-workbook";
import { letterheadCss, documentFooterCss, pageMarginCss } from "./letterhead";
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
export function groupReport(data: ReportRow[], query: string) {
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
export function printHtml(groups: Groups, caption: string, kop = "") {
  const head =
    '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Rekap layanan mahasiswa</title><style>@page{size:A4 landscape;' +
    pageMarginCss +
    "}body{font:8.5pt/1.4 Arial,sans-serif;color:#222;margin:0}" +
    letterheadCss +
    'section+section{break-before:page}h2{font-size:12pt;margin:4px 0;text-align:center;text-transform:uppercase}p.cap{text-align:center;margin:0 0 8px;font-size:8.5pt}table{border-collapse:collapse;width:100%}thead{display:table-header-group}th,td{border:1px solid #999;padding:4px;vertical-align:top;text-align:left;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#f5eeee}tr{break-inside:avoid}@media print{button{display:none}}button{margin:12px;padding:8px}</style></head><body><button onclick="window.print()">Cetak / Simpan PDF</button>';
  return (
    head.replace("</style>", documentFooterCss + "</style>") +
    groups
      .map(
        (g) =>
          "<section>" +
          kop +
          "<h2>Rekap " +
          esc(g.name) +
          '</h2><p class="cap">' +
          g.rows.length +
          " pengajuan · " +
          esc(caption) +
          "</p><table><thead><tr>" +
          g.headers.map((h) => "<th>" + esc(h) + "</th>").join("") +
          "</tr></thead><tbody>" +
          g.rows
            .map((r) => "<tr>" + r.map((v) => "<td>" + esc(v) + "</td>").join("") + "</tr>")
            .join("") +
          "</tbody></table></section>",
      )
      .join("") +
    "</body></html>"
  );
}
