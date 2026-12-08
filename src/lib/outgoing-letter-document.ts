import QRCode from "qrcode";
import {
  buildDocumentChrome,
  documentFooterCss,
  letterheadCss,
  reportLetterheadCss,
  pageMarginCss,
  pageSizeCss,
  type Letterhead,
  type PageOrientation,
} from "./letterhead";
import type { ConfiguredTemplateField } from "./outgoing-letter-config";

export type PrintableOutgoingLetter = {
  id: string;
  code: string;
  letter_number: string;
  letter_type: string;
  subject: string;
  direction: "incoming" | "outgoing";
  recipient_name: string;
  recipient_identifier: string;
  body: string;
  signer_name: string;
  signer_title: string;
  status: string;
  issued_at: string | null;
  created_at: string;
  template_data?: Record<string, string>;
};

const esc = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

export function buildVerificationUrl(origin: string, code: string): string {
  const normalizedOrigin = origin.replace(/\/+$/, "");
  return `${normalizedOrigin}/verifikasi-surat/${code}`;
}

export function formatIndonesianDate(value: string | null | undefined): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(date);
}

function formatFieldDisplayValue(value: string, field?: ConfiguredTemplateField): string {
  if (!value.trim()) return "-";
  if (field?.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return formatIndonesianDate(`${value.trim()}T00:00:00+08:00`);
  }
  return value;
}

export function buildTemplateFillContext(
  letter: PrintableOutgoingLetter,
  origin: string,
): Record<string, string> {
  const verificationUrl = letter.code ? buildVerificationUrl(origin, letter.code) : "";
  return {
    ...(letter.template_data ?? {}),
    nomor_surat: letter.letter_number,
    perihal: letter.subject,
    jenis_surat: letter.letter_type,
    tanggal: formatIndonesianDate(letter.issued_at ?? letter.created_at),
    penerima: letter.recipient_name,
    identitas_penerima: letter.recipient_identifier,
    penandatangan: letter.signer_name,
    jabatan_penandatangan: letter.signer_title,
    isi_surat: letter.body,
    kode_verifikasi: letter.code,
    url_verifikasi: verificationUrl,
  };
}

export function buildPrintableOutgoingLetterBodyHtml(options: {
  letter: PrintableOutgoingLetter;
  templateFields: ConfiguredTemplateField[];
  letterhead: Letterhead | null;
  origin: string;
  qrSvg: string;
  includeStatusBanner?: boolean;
  orientation?: PageOrientation;
}): string {
  const {
    letter,
    templateFields,
    letterhead,
    origin,
    qrSvg,
    includeStatusBanner = true,
    orientation = "portrait",
  } = options;
  const chrome = buildDocumentChrome(letterhead, origin, orientation);
  const kop = chrome.headHtml;
  const dateText = formatIndonesianDate(letter.issued_at ?? letter.created_at);
  const verificationUrl = buildVerificationUrl(origin, letter.code);
  const isIssued = letter.status === "issued";
  const isRevoked = letter.status === "revoked";

  const entries: Array<{ label: string; value: string }> = [];
  const seenKeys = new Set<string>();
  const dataMap = letter.template_data ?? {};

  for (const field of templateFields) {
    if (field.enabled === false) continue;
    seenKeys.add(field.key);
    const val = dataMap[field.key] ?? "";
    if (val.trim()) {
      entries.push({
        label: field.label,
        value: formatFieldDisplayValue(val, field),
      });
    }
  }
  const skipAutoKeys = new Set([
    "nomor_surat",
    "perihal",
    "jenis_surat",
    "tanggal",
    "penerima",
    "identitas_penerima",
    "penandatangan",
    "jabatan_penandatangan",
    "isi_surat",
    "kode_verifikasi",
    "url_verifikasi",
  ]);
  for (const [key, val] of Object.entries(dataMap)) {
    if (seenKeys.has(key) || skipAutoKeys.has(key) || !val.trim()) continue;
    entries.push({
      label: key.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase()),
      value: val,
    });
  }

  const structuredRowsHtml =
    entries.length > 0
      ? `<table class="data-table"><tbody>${entries
          .map(
            (row) =>
              `<tr><td class="label-col">${esc(row.label)}</td><td class="sep-col">:</td><td class="val-col">${esc(row.value).replace(/\n/g, "<br>")}</td></tr>`,
          )
          .join("")}</tbody></table>`
      : "";

  const bodyHtml = letter.body.trim()
    ? `<div class="letter-body">${letter.body
        .trim()
        .split(/\n{2,}/)
        .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
        .join("")}</div>`
    : "";

  const recipientBlock = letter.recipient_name.trim()
    ? `<div class="recipient">
        <div>Kepada Yth.</div>
        <div><strong>${esc(letter.recipient_name)}</strong></div>
        ${letter.recipient_identifier.trim() ? `<div>${esc(letter.recipient_identifier)}</div>` : ""}
        <div>di Tempat</div>
      </div>`
    : "";

  const statusNotice = !includeStatusBanner
    ? ""
    : isRevoked
      ? `<div class="draft-note revoked">PERHATIAN: Surat ini berstatus DIBATALKAN.</div>`
      : !isIssued
        ? `<div class="draft-note">CATATAN: Status surat masih "${esc(letter.status)}". Ubah status menjadi "Diterbitkan" agar QR Code dapat diverifikasi secara publik.</div>`
        : "";

  return `
    ${statusNotice}
    ${kop}
    <div class="date-line">Kendari, ${esc(dateText)}</div>
    <table class="meta-table">
      <tbody>
        <tr><td class="meta-label">Nomor</td><td class="meta-sep">:</td><td><strong>${esc(letter.letter_number)}</strong></td></tr>
        <tr><td class="meta-label">Jenis</td><td class="meta-sep">:</td><td>${esc(letter.letter_type)}</td></tr>
        <tr><td class="meta-label">Perihal</td><td class="meta-sep">:</td><td><strong>${esc(letter.subject)}</strong></td></tr>
      </tbody>
    </table>
    ${recipientBlock}
    ${bodyHtml}
    ${structuredRowsHtml}
    <div class="bottom-row">
      ${
        letter.code.trim() && qrSvg.trim()
          ? `<div class="qr-box">
        ${qrSvg}
        <div class="qr-meta">
          <strong>Barcode Verifikasi Publik</strong>
          <div>Kode: ${esc(letter.code)}</div>
          <div>Pindai barcode atau buka:<br>${esc(verificationUrl)}</div>
        </div>
      </div>`
          : `<div></div>`
      }
      <div class="sig-box">
        <div>${esc(letter.signer_title || "Pejabat Penandatangan")},</div>
        <div class="sig-space"></div>
        <div class="sig-name">${esc(letter.signer_name || "______________________")}</div>
      </div>
    </div>
  `;
}

export function buildPrintableOutgoingLetterHtml(options: {
  letter: PrintableOutgoingLetter;
  templateFields: ConfiguredTemplateField[];
  letterhead: Letterhead | null;
  origin: string;
  qrSvg: string;
  orientation?: PageOrientation;
}): string {
  const orientation: PageOrientation = options.orientation ?? "portrait";
  const content = buildPrintableOutgoingLetterBodyHtml({ ...options, orientation });
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>${esc(options.letter.letter_number || "Surat Keluar")} - ${esc(options.letter.subject)}</title>
<style>
  @page { size: ${pageSizeCss("A4", orientation)}; ${pageMarginCss}; }
  body { font-family: "Times New Roman", Georgia, serif; font-size: 11.5pt; line-height: 1.5; color: #111; margin: 0; padding: 12px 18px; background: #fff; }
  ${letterheadCss}
  ${documentFooterCss}
  ${reportLetterheadCss(orientation)}
  .draft-note { border: 1px dashed #b45309; background: #fffbeb; color: #92400e; padding: 8px 12px; font-family: Arial, sans-serif; font-size: 9.5pt; margin-bottom: 12px; border-radius: 6px; }
  .draft-note.revoked { border-color: #b91c1c; background: #fef2f2; color: #991b1b; }
  .date-line { text-align: right; margin: 10px 0 12px; }
  .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  .meta-table td { padding: 2px 4px; vertical-align: top; }
  .meta-label { width: 92px; }
  .meta-sep { width: 14px; }
  .recipient { margin: 10px 0 16px; }
  .letter-body { text-align: justify; margin: 12px 0; }
  .letter-body p { margin: 0 0 10px; }
  .data-table { width: 100%; border-collapse: collapse; margin: 14px 0 18px; }
  .data-table td { padding: 4px 6px; vertical-align: top; }
  .data-table .label-col { width: 32%; font-weight: 600; }
  .data-table .sep-col { width: 16px; }
  .data-table .val-col { width: 65%; }
  .bottom-row { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; margin-top: 28px; page-break-inside: avoid; }
  .qr-box { display: flex; align-items: center; gap: 10px; border: 1px solid #d1d5db; border-radius: 8px; padding: 8px 10px; max-width: 56%; font-family: Arial, sans-serif; }
  .qr-box svg { width: 88px; height: 88px; flex-shrink: 0; }
  .qr-meta { font-size: 8.2pt; line-height: 1.35; color: #374151; word-break: break-all; }
  .qr-meta strong { display: block; color: #111827; font-size: 8.6pt; margin-bottom: 2px; }
  .sig-box { min-width: 220px; text-align: left; }
  .sig-space { height: 68px; }
  .sig-name { font-weight: 700; text-decoration: underline; }
  @media print {
    body { padding: 0; }
    .draft-note { display: none !important; }
  }
</style>
</head>
<body>${content}${buildDocumentChrome(options.letterhead, options.origin, orientation).footerHtml}</body>
</html>`;
}

export async function generateQrSvg(url: string, width = 180): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 1,
    width,
    color: { dark: "#111827" },
  });
}

export async function generateQrDataUrl(url: string, width = 220): Promise<string> {
  return QRCode.toDataURL(url, {
    margin: 1,
    width,
    color: { dark: "#111827", light: "#ffffff" },
  });
}

export function printHtmlDocument(html: string): boolean {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return false;
  }
  doc.open();
  doc.write(html);
  doc.close();
  win.focus();
  win.print();
  window.setTimeout(() => iframe.remove(), 60_000);
  return true;
}
