import {
  serviceConfig,
  serviceKeys,
  statusLabels,
  toCsv,
  type ServiceField,
  type ServiceKey,
  type ServiceStatus,
} from "./service-config";
import { resolveBuiltinTableColumns, serviceTableValue } from "./service-table-columns";
import { formatWitaDateTime } from "./portal-dates";
import { escapeText as esc } from "./report-workbook";
import {
  letterheadCss,
  documentFooterCss,
  pageMarginCss,
  pageSizeCss,
  reportLetterheadCss,
  reportLetterheadParts,
  type Letterhead,
  type PageOrientation,
  type PaperSize,
} from "./letterhead";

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

export type ReportGroup = {
  service: ServiceKey;
  name: string;
  headers: string[];
  rows: string[][];
};

export function groupReport(
  data: ReportRow[],
  query: string,
  fieldsOverride?: Partial<Record<ServiceKey, readonly ServiceField[]>>,
): ReportGroup[] {
  const q = query.trim().toLowerCase();
  return serviceKeys.flatMap((key): ReportGroup[] => {
    const config = serviceConfig[key];
    const activeFields = fieldsOverride?.[key] ?? config.fields;
    const matches = data.filter(
      (r) =>
        r.service === key &&
        (!q ||
          [
            r.code,
            r.student_name,
            r.student_nim,
            r.title,
            r.details["judul_1"],
            r.details["judul_2"],
            r.details["judul_3"],
          ].some((s) => s?.toLowerCase().includes(q))),
    );
    if (!matches.length) return [];

    if (key === "judul_skripsi") {
      const tableCols = resolveBuiltinTableColumns(key, activeFields);
      const headers = [
        "No",
        ...tableCols.flatMap((col) =>
          col.key === "identity" ? ["Nama Mahasiswa", "NIM"] : [col.label],
        ),
      ];
      const rows = matches.map((r, i) => [
        String(i + 1),
        ...tableCols.flatMap((col) => {
          if (col.key === "identity") {
            return [
              r.student_name || r.details["nama_lengkap"] || "",
              r.student_nim ?? r.details["nim"] ?? "",
            ];
          }
          if (col.key === "judul_1") {
            return [r.details["judul_1"]?.trim() || r.title];
          }
          return [serviceTableValue(col.key, r)];
        }),
      ]);
      return [{ service: key, name: config.label.replace(/^Pengajuan /, ""), headers, rows }];
    }

    const titleLabelLower = config.titleLabel.trim().toLowerCase();
    const fields = activeFields.filter(
      (f) => f.key !== "judul_1" && f.label.trim().toLowerCase() !== titleLabelLower,
    );

    const headers = [
      "No",
      "Kode",
      "Nama mahasiswa",
      "NIM",
      config.titleLabel,
      ...fields.map((f) => f.label),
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
      ...fields.map((f) => r.details[f.key] ?? ""),
      statusLabels[r.status],
      r.result_value ?? "",
      r.admin_note ?? "",
      formatWitaDateTime(r.created_at),
      formatWitaDateTime(r.updated_at),
    ]);
    return [{ service: key, name: config.label.replace(/^Pengajuan /, ""), headers, rows }];
  });
}

type Groups = ReportGroup[];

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

export type PrintHtmlOptions = {
  paperSize?: PaperSize;
  orientation?: PageOrientation;
  letterhead?: Letterhead | null;
  origin?: string;
  customHeadHtml?: string;
  customFooterHtml?: string;
};

export function printHtml(groups: Groups, caption: string, kop = "", options?: PrintHtmlOptions) {
  const paperSize: PaperSize = options?.paperSize ?? "A4";
  const orientation: PageOrientation = options?.orientation ?? "landscape";
  const sizeCss = pageSizeCss(paperSize, orientation);
  const cleanOrigin = (options?.origin ?? "").trim().replace(/\/+$/, "");
  const baseTag = cleanOrigin ? `<base href="${esc(cleanOrigin)}/">` : "";

  let resolvedHeadHtml = kop;
  let resolvedFooterHtml = "";
  if (options && "letterhead" in options) {
    const parts = reportLetterheadParts(options.letterhead ?? null, cleanOrigin, orientation);
    resolvedHeadHtml = parts.headHtml;
    resolvedFooterHtml = parts.footerHtml;
  } else if (!kop.trim()) {
    const parts = reportLetterheadParts(null, cleanOrigin, orientation);
    resolvedHeadHtml = parts.headHtml;
    resolvedFooterHtml = parts.footerHtml;
  } else if (!/class\s*=\s*["'][^"']*\b(?:document-footer|report-footer)\b/.test(kop)) {
    resolvedFooterHtml =
      '<footer class="document-footer report-footer"><p>Fakultas Hukum Universitas Muhammadiyah Kendari</p></footer>';
  }
  if (options?.customHeadHtml?.trim()) {
    resolvedHeadHtml = options.customHeadHtml;
  }
  if (options?.customFooterHtml?.trim()) {
    resolvedFooterHtml = options.customFooterHtml;
  }

  const head =
    '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
    baseTag +
    "<title>Rekap layanan mahasiswa</title><style>@page{size:" +
    sizeCss +
    ";" +
    pageMarginCss +
    "}body{font:8pt/1.35 Arial,sans-serif;color:#222;margin:0;padding-bottom:1.8cm;background:#fff}" +
    letterheadCss +
    documentFooterCss +
    reportLetterheadCss(orientation) +
    'section+section{break-before:page}h2{font-size:11.5pt;margin:6px 0 3px;text-align:center;text-transform:uppercase}p.cap{text-align:center;margin:0 0 8px;font-size:8.5pt}table{border-collapse:collapse;width:100%}thead{display:table-header-group}th,td{border:1px solid #999;padding:4px;vertical-align:top;text-align:left;overflow-wrap:anywhere;white-space:pre-wrap}th{background:#f5eeee}tr{break-inside:avoid}@media print{html,body{height:auto;min-height:0}body{padding-bottom:1.2cm}button{display:none}}button{margin:12px;padding:8px}</style></head><body><button onclick="window.print()">Cetak</button>';

  return (
    head +
    groups
      .map(
        (g) =>
          "<section>" +
          resolvedHeadHtml +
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
    resolvedFooterHtml +
    "</body></html>"
  );
}
