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
export function printHtml(groups: Groups, caption: string) {
  return (
    '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Rekap layanan mahasiswa</title><style>@page{size:A4 landscape;margin:12mm}body{font:10pt/1.45 Arial,sans-serif;color:#222;margin:0}section+section{break-before:page}h1{color:#8b0000;font-size:16pt;margin:0}h2{font-size:13pt;margin:5px 0}table{border-collapse:collapse;width:100%;table-layout:fixed}thead{display:table-header-group}th,td{border:1px solid #aaa;padding:6px;vertical-align:top;text-align:left;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#f5eeee}tr{break-inside:avoid}td div+div{margin-top:4px}@media print{button{display:none}}button{margin:12px;padding:8px}</style></head><body><button onclick="window.print()">Cetak / Simpan PDF</button>' +
    groups
      .map((g) => {
        const cells = (row: string[], start: number, end: number) =>
          row
            .slice(start, end)
            .map((v, i) =>
              v
                ? "<div><b>" +
                  esc(g.headers[start + i] ?? "") +
                  "</b><br>" +
                  esc(v) +
                  "</div>"
                : "",
            )
            .join("");
        return (
          "<section><h1>Fakultas Hukum Universitas Muhammadiyah Kendari</h1><h2>Rekap " +
          esc(g.name) +
          "</h2><p>" +
          g.rows.length +
          " pengajuan · " +
          esc(caption) +
          '</p><table><thead><tr><th style="width:4%">No</th><th style="width:19%">Pengajuan</th><th style="width:18%">Mahasiswa</th><th>Rincian layanan</th><th style="width:21%">Status dan hasil</th></tr></thead><tbody>' +
          g.rows
            .map(
              (r) =>
                "<tr><td>" +
                esc(r[0] ?? "") +
                "</td><td>" +
                esc(r[1] ?? "") +
                cells(r, r.length - 2, r.length) +
                "</td><td>" +
                esc(r[2] ?? "") +
                "<br>NIM " +
                esc(r[3] || "—") +
                "</td><td>" +
                cells(r, 4, r.length - 5) +
                "</td><td>" +
                cells(r, r.length - 5, r.length - 2) +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table></section>"
        );
      })
      .join("") +
    "</body></html>"
  );
}
