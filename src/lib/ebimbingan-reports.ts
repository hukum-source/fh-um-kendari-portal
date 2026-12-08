import QRCode from "qrcode";
import type { GuidanceReportRow, GuidanceReportSignatureRow } from "./ebimbingan-database";
import {
  DEFAULT_GUIDANCE_TEMPLATES,
  normalizeTemplatesConfig,
  type GuidanceTemplatesConfig,
} from "./ebimbingan-rules";
import {
  buildDocumentChrome,
  documentFooterCss,
  letterheadCss,
  pageSizeCss,
  reportLetterheadCss,
  pageMarginCss,
  type Letterhead,
  type PageOrientation,
  type PaperSize,
} from "./letterhead";
import { deliverFile } from "./file-download";
import { workbook } from "./report-workbook";

function esc(value: string) {
  return value.replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[ch] ?? ch,
  );
}

function fmtWita(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(date) + " WITA"
  );
}

function fmtDateOnly(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(date);
}

type ReportSnapshot = Record<string, unknown>;

function snapStr(snap: ReportSnapshot, key: string, fallback = "-") {
  const v = snap[key];
  return typeof v === "string" && v.trim() ? v : fallback;
}

export async function buildStageReportHtml(params: {
  report: GuidanceReportRow;
  letterhead: Letterhead | null;
  origin: string;
  templates?: Partial<GuidanceTemplatesConfig> | null | undefined;
  orientation?: PageOrientation;
  paperSize?: PaperSize;
}): Promise<string> {
  const { report, letterhead, origin, orientation = "portrait", paperSize = "A4" } = params;
  const tpl = normalizeTemplatesConfig(params.templates ?? DEFAULT_GUIDANCE_TEMPLATES);
  const snap = (report.snapshot ?? {}) as ReportSnapshot;
  const verifyUrl = `${origin}/verifikasi-bimbingan/${report.verification_code}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 120, margin: 1 });
  const stageNum = report.stage_number ?? (report.report_type === "stage_1" ? 1 : 2);
  const cycleSuffix = report.cycle && report.cycle > 1 ? ` — Siklus ${report.cycle}` : "";
  const chrome = buildDocumentChrome(letterhead, origin, orientation);
  const kop = chrome.headHtml;
  const sessions = Array.isArray(snap["sessions"])
    ? (snap["sessions"] as Array<{ session_date?: string; topic?: string; notes?: string }>)
    : [];
  const documents = Array.isArray(snap["documents"])
    ? (snap["documents"] as Array<{ title?: string; category?: string; created_at?: string }>)
    : [];
  const versions = Array.isArray(snap["versions"])
    ? (snap["versions"] as Array<{
        document_title?: string;
        version_number?: number;
        file_name?: string;
        note?: string;
        created_at?: string;
      }>)
    : [];
  const annotations = Array.isArray(snap["annotations"])
    ? (snap["annotations"] as Array<{
        document_title?: string;
        version_number?: number;
        page_number?: number;
        selected_text?: string;
        comment?: string;
        status?: string;
        author_name?: string;
        replies?: Array<{ author_name?: string; body?: string; created_at?: string }>;
      }>)
    : [];

  const sessionRows =
    sessions.length > 0
      ? sessions
          .map(
            (s, idx) =>
              `<tr><td style="text-align:center">${idx + 1}</td><td>${esc(fmtDateOnly(s.session_date))}</td><td>${esc(s.topic ?? "-")}</td><td>${esc(s.notes ?? "-")}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="4" style="text-align:center;color:#555">Tidak ada catatan sesi tambahan.</td></tr>`;

  const docRows =
    documents.length > 0
      ? documents
          .map(
            (d, idx) =>
              `<tr><td style="text-align:center">${idx + 1}</td><td>${esc(d.title ?? "-")}</td><td>${esc(d.category ?? "-")}</td><td>${esc(fmtDateOnly(d.created_at))}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="4" style="text-align:center;color:#555">Belum ada dokumen tercatat.</td></tr>`;

  const versionRows =
    versions.length > 0
      ? versions
          .map(
            (v, idx) =>
              `<tr><td style="text-align:center">${idx + 1}</td><td>${esc(v.document_title ?? "-")} (v${v.version_number ?? 1})</td><td>${esc(v.file_name ?? "-")}</td><td>${esc(v.note || "-")}</td><td>${esc(fmtDateOnly(v.created_at))}</td></tr>`,
          )
          .join("")
      : "";

  const annotationRows =
    annotations.length > 0
      ? annotations
          .map((a, idx) => {
            const repliesHtml =
              Array.isArray(a.replies) && a.replies.length > 0
                ? `<div style="margin-top:4px;padding-left:8px;border-left:2px solid #9ca3af;font-size:9.5pt">${a.replies
                    .map(
                      (r) =>
                        `<div><strong>${esc(r.author_name ?? "Tanggapan")}:</strong> ${esc(r.body ?? "")}</div>`,
                    )
                    .join("")}</div>`
                : "";
            const statusText = a.status === "resolved" ? "Selesai" : "Terbuka";
            return `<tr><td style="text-align:center">${idx + 1}</td><td>${esc(a.document_title ?? "-")} (v${a.version_number ?? 1})<br>Hal. ${a.page_number ?? 1}</td><td><span style="background:#fef08a;padding:1px 3px">"${esc(a.selected_text ?? "")}"</span></td><td><strong>${esc(a.author_name ?? "Dosen")}:</strong> ${esc(a.comment ?? "")}${repliesHtml}</td><td style="text-align:center">${statusText}</td></tr>`;
          })
          .join("")
      : "";

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Laporan Bimbingan Tahap ${stageNum}${cycleSuffix} - ${esc(report.document_number)}</title>
<style>
  @page { size: ${pageSizeCss(paperSize, orientation)}; ${pageMarginCss}; }
  body { font-family: "Times New Roman", Times, serif; font-size: 11.5pt; color: #111; line-height: 1.45; margin: 0; }
  ${letterheadCss}
  ${documentFooterCss}
  ${reportLetterheadCss(orientation)}
  .revoked-banner { border: 2px solid #b91c1c; color: #b91c1c; text-align: center; padding: 6px; font-weight: 700; margin-bottom: 10px; font-size: 10.5pt; }
  .doc-title { text-align: center; margin: 10px 0 14px; }
  .doc-title h2 { font-size: 13pt; margin: 0; text-transform: uppercase; text-decoration: underline; }
  .doc-title p { font-size: 11pt; margin: 4px 0 0; }
  table.meta { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  table.meta td { padding: 4px 6px; vertical-align: top; }
  table.meta td:first-child { width: 32%; font-weight: 700; }
  table.meta td:nth-child(2) { width: 3%; }
  h3.sec { font-size: 11.5pt; margin: 14px 0 6px; text-transform: uppercase; border-bottom: 1px solid #333; padding-bottom: 2px; }
  table.grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10.5pt; }
  table.grid th, table.grid td { border: 1px solid #444; padding: 5px 6px; vertical-align: top; }
  table.grid th { background: #f3f4f6; text-align: left; }
  .summary-box { border: 1px solid #444; padding: 8px 10px; background: #fafafa; margin-bottom: 14px; }
  .footer-note { margin-top: 12px; font-size: 9.5pt; color: #374151; font-style: italic; }
  .sign-area { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 22px; page-break-inside: avoid; }
  .qr-box { text-align: center; font-size: 9pt; }
  .qr-box img { width: 96px; height: 96px; display: block; margin: 0 auto 4px; }
  .sign-box { width: 52%; text-align: left; }
  .sign-space { height: 56px; }
</style>
</head>
<body>
${kop}
${report.status === "revoked" ? `<div class="revoked-banner">DOKUMEN INI TELAH DIBATALKAN${report.admin_note ? ` — ${esc(report.admin_note)}` : ""}</div>` : ""}
<div class="doc-title">
  <h2>${esc(tpl.stage_report_title)} (Tahap ${stageNum}${cycleSuffix})</h2>
  <p>Nomor: ${esc(report.document_number)}</p>
</div>
<table class="meta">
  <tr><td>Nama Mahasiswa</td><td>:</td><td>${esc(snapStr(snap, "student_name"))}</td></tr>
  <tr><td>NIM</td><td>:</td><td>${esc(snapStr(snap, "student_nim"))}</td></tr>
  <tr><td>Program Studi</td><td>:</td><td>${esc(snapStr(snap, "study_program", "Ilmu Hukum"))}</td></tr>
  <tr><td>Jenis Tugas Akhir</td><td>:</td><td>${esc(snapStr(snap, "document_type", "Skripsi"))}</td></tr>
  <tr><td>Judul Tugas Akhir</td><td>:</td><td>${esc(snapStr(snap, "title"))}</td></tr>
  <tr><td>Dosen Pembimbing ${stageNum}</td><td>:</td><td>${esc(snapStr(snap, "supervisor_name"))} (NIDN: ${esc(snapStr(snap, "supervisor_nidn"))})</td></tr>
  <tr><td>Status Penyelesaian Tahap ${stageNum}</td><td>:</td><td><strong>${report.status === "revoked" ? "DIBATALKAN" : "TERVALIDASI / SELESAI"}</strong></td></tr>
  <tr><td>Tanggal Validasi</td><td>:</td><td>${esc(fmtWita(snapStr(snap, "validated_at", report.issued_at ?? "")))}</td></tr>
</table>

<h3 class="sec">Catatan Validasi Pembimbing ${stageNum}</h3>
<div class="summary-box">${esc(snapStr(snap, "validation_summary", "-"))}</div>

<h3 class="sec">Riwayat Sesi Konsultasi (${sessions.length} Sesi)</h3>
<table class="grid">
  <thead><tr><th style="width:7%;text-align:center">No</th><th style="width:22%">Tanggal</th><th style="width:31%">Topik Pembahasan</th><th>Catatan Bimbingan</th></tr></thead>
  <tbody>${sessionRows}</tbody>
</table>

<h3 class="sec">Dokumen Bimbingan yang Diperiksa</h3>
<table class="grid">
  <thead><tr><th style="width:7%;text-align:center">No</th><th>Judul Dokumen</th><th style="width:22%">Kategori</th><th style="width:22%">Tanggal Unggah</th></tr></thead>
  <tbody>${docRows}</tbody>
</table>

${
  versionRows
    ? `<h3 class="sec">Riwayat Versi Dokumen (${versions.length} Versi)</h3>
<table class="grid">
  <thead><tr><th style="width:7%;text-align:center">No</th><th style="width:25%">Dokumen &amp; Versi</th><th style="width:24%">Nama Berkas</th><th>Catatan Versi</th><th style="width:18%">Tanggal</th></tr></thead>
  <tbody>${versionRows}</tbody>
</table>`
    : ""
}

${
  annotationRows
    ? `<h3 class="sec">Catatan Revisi Dosen &amp; Tanggapan (${annotations.length} Catatan)</h3>
<table class="grid">
  <thead><tr><th style="width:6%;text-align:center">No</th><th style="width:20%">Lokasi</th><th style="width:26%">Teks Disorot</th><th>Catatan &amp; Tanggapan</th><th style="width:12%;text-align:center">Status</th></tr></thead>
  <tbody>${annotationRows}</tbody>
</table>`
    : ""
}

${tpl.stage_report_footer_note ? `<p class="footer-note">${esc(tpl.stage_report_footer_note)}</p>` : ""}

<div class="sign-area">
  <div class="qr-box">
    <img src="${qrDataUrl}" alt="QR Verifikasi Laporan">
    <div>Kode Verifikasi:</div>
    <div><strong>${esc(report.verification_code)}</strong></div>
  </div>
  <div class="sign-box">
    <div>${esc(tpl.stage_report_city)}, ${esc(fmtDateOnly(report.issued_at ?? report.created_at))}</div>
    <div>Dosen Pembimbing ${stageNum},</div>
    <div class="sign-space"></div>
    <div><strong><u>${esc(snapStr(snap, "supervisor_name"))}</u></strong></div>
    <div>NIDN. ${esc(snapStr(snap, "supervisor_nidn"))}</div>
  </div>
</div>
${chrome.footerHtml}
</body>
</html>`;
}

export async function buildCompletionCertificateHtml(params: {
  report: GuidanceReportRow;
  signatures: readonly GuidanceReportSignatureRow[];
  letterhead: Letterhead | null;
  origin: string;
  templates?: Partial<GuidanceTemplatesConfig> | null | undefined;
  orientation?: PageOrientation;
  paperSize?: PaperSize;
}): Promise<string> {
  const {
    report,
    signatures,
    letterhead,
    origin,
    orientation = "portrait",
    paperSize = "A4",
  } = params;
  const tpl = normalizeTemplatesConfig(params.templates ?? DEFAULT_GUIDANCE_TEMPLATES);
  const snap = (report.snapshot ?? {}) as ReportSnapshot;
  const verifyUrl = `${origin}/verifikasi-bimbingan/${report.verification_code}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 120, margin: 1 });
  const chrome = buildDocumentChrome(letterhead, origin, orientation);
  const kop = chrome.headHtml;
  const isValid = report.status === "valid";

  const p1Sig = signatures.find((s) => s.party_role === "pembimbing_1");
  const p2Sig = signatures.find((s) => s.party_role === "pembimbing_2");
  const deanSig = signatures.find((s) => s.party_role === "dekan");

  const p1Name = p1Sig?.signer_name || snapStr(snap, "pembimbing_1_name");
  const p2Name = p2Sig?.signer_name || snapStr(snap, "pembimbing_2_name");
  const deanName =
    tpl.certificate_dean_name_override || deanSig?.signer_name || "Dekan Fakultas Hukum";

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Surat Keterangan Bimbingan - ${esc(report.document_number)}</title>
<style>
  @page { size: ${pageSizeCss(paperSize, orientation)}; ${pageMarginCss}; }
  body { font-family: "Times New Roman", Times, serif; font-size: 11.5pt; color: #111; line-height: 1.5; margin: 0; position: relative; }
  ${letterheadCss}
  ${documentFooterCss}
  ${reportLetterheadCss(orientation)}
  .draft-banner { border: 2px dashed #b91c1c; color: #b91c1c; text-align: center; padding: 6px; font-weight: 700; margin-bottom: 12px; font-size: 10.5pt; }
  .doc-title { text-align: center; margin: 10px 0 14px; }
  .doc-title h2 { font-size: 13.5pt; margin: 0; text-transform: uppercase; text-decoration: underline; }
  .doc-title p { font-size: 11pt; margin: 4px 0 0; }
  table.meta { width: 100%; border-collapse: collapse; margin: 12px 0; }
  table.meta td { padding: 4px 6px; vertical-align: top; }
  table.meta td:first-child { width: 32%; }
  table.meta td:nth-child(2) { width: 3%; }
  .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 24px; page-break-inside: avoid; }
  .sig-dean { margin-top: 22px; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid; }
  .sig-space { height: 64px; }
  .qr-box { text-align: center; font-size: 8.5pt; }
  .qr-box img { width: 92px; height: 92px; display: block; margin: 0 auto 4px; }
  .sig-status { font-size: 8.5pt; color: #374151; }
</style>
</head>
<body>
${kop}
${
  report.status === "revoked"
    ? `<div class="draft-banner">SURAT KETERANGAN INI TELAH DIBATALKAN${report.admin_note ? ` — ${esc(report.admin_note)}` : ""}</div>`
    : !isValid
      ? `<div class="draft-banner">DRAF UNTUK PENANDATANGANAN MANUAL — BELUM SAH SEBELUM P1, P2, DAN DEKAN MENANDATANGANI SERTA DIUNGGAH HASIL PINDAI RESMI</div>`
      : ""
}
<div class="doc-title">
  <h2>${esc(tpl.certificate_title)}</h2>
  <p>Nomor: ${esc(report.document_number)}</p>
</div>
<p>${esc(tpl.certificate_opening)}</p>
<table class="meta">
  <tr><td>Nama Lengkap</td><td>:</td><td><strong>${esc(snapStr(snap, "student_name"))}</strong></td></tr>
  <tr><td>Nomor Induk Mahasiswa (NIM)</td><td>:</td><td>${esc(snapStr(snap, "student_nim"))}</td></tr>
  <tr><td>Program Studi</td><td>:</td><td>${esc(snapStr(snap, "study_program", "Ilmu Hukum"))}</td></tr>
  <tr><td>Jenis Tugas Akhir</td><td>:</td><td>${esc(snapStr(snap, "document_type", "Skripsi"))}</td></tr>
  <tr><td>Judul Tugas Akhir</td><td>:</td><td>${esc(snapStr(snap, "title"))}</td></tr>
  <tr><td>Periode Bimbingan</td><td>:</td><td>${esc(fmtDateOnly(snapStr(snap, "period_start")))} s.d. ${esc(fmtDateOnly(snapStr(snap, "period_end")))}</td></tr>
  <tr><td>Pembimbing 1</td><td>:</td><td>${esc(p1Name)}</td></tr>
  <tr><td>Pembimbing 2</td><td>:</td><td>${esc(p2Name)}</td></tr>
</table>
<p style="text-align:justify">
  ${esc(tpl.certificate_closing)}
</p>

<div class="sig-grid">
  <div>
    <div>Pembimbing 1,</div>
    <div class="sig-space"></div>
    <div><strong><u>${esc(p1Name)}</u></strong></div>
    <div class="sig-status">${p1Sig?.confirmed ? `Dikonfirmasi: ${esc(fmtWita(p1Sig.confirmed_at))}` : "Menunggu tanda tangan & konfirmasi"}</div>
  </div>
  <div>
    <div>Pembimbing 2,</div>
    <div class="sig-space"></div>
    <div><strong><u>${esc(p2Name)}</u></strong></div>
    <div class="sig-status">${p2Sig?.confirmed ? `Dikonfirmasi: ${esc(fmtWita(p2Sig.confirmed_at))}` : "Menunggu tanda tangan & konfirmasi"}</div>
  </div>
</div>

<div class="sig-dean">
  <div class="qr-box">
    <img src="${qrDataUrl}" alt="QR Verifikasi Surat">
    <div>Verifikasi Keaslian:</div>
    <div><strong>${esc(report.verification_code)}</strong></div>
  </div>
  <div style="width:52%">
    <div>${esc(tpl.certificate_city)}, ${esc(fmtDateOnly(report.verified_at ?? report.issued_at ?? report.created_at))}</div>
    <div>Mengetahui &amp; Mengesahkan,<br>${esc(tpl.certificate_dean_title)},</div>
    <div class="sig-space"></div>
    <div><strong><u>${esc(deanName)}</u></strong></div>
    <div class="sig-status">${deanSig?.confirmed ? `Dikonfirmasi: ${esc(fmtWita(deanSig.confirmed_at))}` : "Menunggu tanda tangan & konfirmasi"}</div>
  </div>
</div>
${chrome.footerHtml}
</body>
</html>`;
}

export function printHtmlDocument(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);
  iframe.onload = () => {
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 30000);
    }, 150);
  };
  iframe.srcdoc = html;
}

export async function downloadHtmlDocument(html: string, filename: string) {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  await deliverFile(blob, filename);
}

export function buildGuidanceControlCardHtml(params: {
  project: {
    id: string;
    title: string;
    document_type: string;
    academic_year: string;
    status: string;
    student_name: string;
    student_nim: string | null;
    study_program_name?: string | undefined;
    created_at: string;
  };
  pembimbing1Name: string;
  pembimbing2Name: string;
  sessions: readonly {
    stage_number: number;
    session_date: string;
    topic: string;
    notes: string;
    recorder_name: string;
  }[];
  documents: readonly {
    id: string;
    stage_number: number;
    title: string;
    category: string;
  }[];
  versions: readonly {
    id: string;
    document_id: string;
    version_number: number;
    file_name: string;
    created_at: string;
  }[];
  annotations: readonly {
    version_id: string;
    status: string;
  }[];
  decisions: readonly {
    decision_number: string;
    decision_kind: string;
    p1_name: string | null;
    p2_name: string | null;
    effective_at: string;
    approval_status: string;
  }[];
  letterhead: Letterhead | null;
  origin: string;
  orientation?: PageOrientation;
  paperSize?: PaperSize;
}): string {
  const { project, letterhead, origin, orientation = "portrait", paperSize = "A4" } = params;
  const chrome = buildDocumentChrome(letterhead, origin, orientation);
  const kop = chrome.headHtml;
  const s1Sessions = params.sessions.filter((s) => s.stage_number === 1);
  const s2Sessions = params.sessions.filter((s) => s.stage_number === 2);

  const renderSessionRows = (list: typeof params.sessions) =>
    list.length > 0
      ? list
          .map(
            (s, i) =>
              `<tr><td style="text-align:center">${i + 1}</td><td>${esc(fmtDateOnly(s.session_date))}</td><td>${esc(s.topic)}</td><td>${esc(s.notes || "-")}</td><td>${esc(s.recorder_name)}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="5" style="text-align:center;color:#666">Belum ada sesi konsultasi tercatat.</td></tr>`;

  const decisionRows =
    params.decisions.length > 0
      ? params.decisions
          .map(
            (d, i) =>
              `<tr><td style="text-align:center">${i + 1}</td><td>${esc(d.decision_number)}</td><td>${esc(d.decision_kind)}</td><td>P1: ${esc(d.p1_name ?? "-")} / P2: ${esc(d.p2_name ?? "-")}</td><td>${esc(fmtDateOnly(d.effective_at))}</td><td>${esc(d.approval_status)}</td></tr>`,
          )
          .join("")
      : `<tr><td colspan="6" style="text-align:center;color:#666">Belum ada keputusan penetapan pembimbing.</td></tr>`;

  const openAnn = params.annotations.filter((a) => a.status === "open").length;
  const resolvedAnn = params.annotations.filter((a) => a.status === "resolved").length;

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<title>Kartu Kontrol E-Bimbingan - ${esc(project.student_name)}</title>
<style>
  @page { size: ${pageSizeCss(paperSize, orientation)}; ${pageMarginCss}; }
  body { font-family: "Times New Roman", Times, serif; font-size: 11pt; color: #111; line-height: 1.45; margin: 0; }
  ${letterheadCss}
  ${documentFooterCss}
  ${reportLetterheadCss(orientation)}
  .doc-title { text-align: center; margin: 10px 0 14px; }
  .doc-title h2 { font-size: 13pt; margin: 0; text-transform: uppercase; text-decoration: underline; }
  .doc-title p { font-size: 10.5pt; margin: 4px 0 0; }
  table.meta { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  table.meta td { padding: 3px 6px; vertical-align: top; }
  table.meta td:first-child { width: 28%; font-weight: 700; }
  table.meta td:nth-child(2) { width: 3%; }
  h3.sec { font-size: 11pt; margin: 14px 0 6px; text-transform: uppercase; border-bottom: 1px solid #333; padding-bottom: 2px; }
  table.grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10pt; }
  table.grid th, table.grid td { border: 1px solid #444; padding: 4px 6px; vertical-align: top; }
  table.grid th { background: #f3f4f6; text-align: left; }
  .summary { display: flex; gap: 16px; margin-bottom: 10px; font-size: 10pt; }
  .summary div { border: 1px solid #444; padding: 6px 10px; flex: 1; background: #fafafa; }
  .sign-row { display: flex; justify-content: space-between; margin-top: 24px; page-break-inside: avoid; }
  .sign-col { width: 44%; }
  .sign-space { height: 52px; }
</style>
</head>
<body>
${kop}
<div class="doc-title">
  <h2>Kartu Kontrol Bimbingan Tugas Akhir</h2>
  <p>Sistem E-Bimbingan Fakultas Hukum Universitas Muhammadiyah Kendari</p>
</div>
<table class="meta">
  <tr><td>Nama Mahasiswa</td><td>:</td><td>${esc(project.student_name)}</td></tr>
  <tr><td>NIM</td><td>:</td><td>${esc(project.student_nim ?? "-")}</td></tr>
  <tr><td>Program Studi</td><td>:</td><td>${esc(project.study_program_name ?? "Ilmu Hukum")}</td></tr>
  <tr><td>Jenis / TA</td><td>:</td><td>${esc(project.document_type)}${project.academic_year ? ` (${esc(project.academic_year)})` : ""}</td></tr>
  <tr><td>Judul Tugas Akhir</td><td>:</td><td>${esc(project.title)}</td></tr>
  <tr><td>Pembimbing 1 (Tahap 1)</td><td>:</td><td>${esc(params.pembimbing1Name)}</td></tr>
  <tr><td>Pembimbing 2 (Tahap 2)</td><td>:</td><td>${esc(params.pembimbing2Name)}</td></tr>
  <tr><td>Status Proyek</td><td>:</td><td><strong>${esc(project.status)}</strong></td></tr>
</table>

<div class="summary">
  <div><strong>Dokumen Diunggah:</strong> ${params.documents.length} judul (${params.versions.length} versi)</div>
  <div><strong>Catatan Revisi Terbuka:</strong> ${openAnn} poin</div>
  <div><strong>Catatan Revisi Selesai:</strong> ${resolvedAnn} poin</div>
</div>

<h3 class="sec">Riwayat Sesi Konsultasi Tahap 1 — Pembimbing 1 (${s1Sessions.length} Sesi)</h3>
<table class="grid">
  <thead><tr><th style="width:6%;text-align:center">No</th><th style="width:18%">Tanggal</th><th style="width:28%">Topik</th><th>Catatan</th><th style="width:18%">Pencatat</th></tr></thead>
  <tbody>${renderSessionRows(s1Sessions)}</tbody>
</table>

<h3 class="sec">Riwayat Sesi Konsultasi Tahap 2 — Pembimbing 2 (${s2Sessions.length} Sesi)</h3>
<table class="grid">
  <thead><tr><th style="width:6%;text-align:center">No</th><th style="width:18%">Tanggal</th><th style="width:28%">Topik</th><th>Catatan</th><th style="width:18%">Pencatat</th></tr></thead>
  <tbody>${renderSessionRows(s2Sessions)}</tbody>
</table>

<h3 class="sec">Riwayat Keputusan Penetapan &amp; Pergantian Pembimbing</h3>
<table class="grid">
  <thead><tr><th style="width:6%;text-align:center">No</th><th style="width:18%">Nomor SK</th><th style="width:16%">Jenis</th><th>Pembimbing</th><th style="width:16%">Efektif</th><th style="width:12%">Status</th></tr></thead>
  <tbody>${decisionRows}</tbody>
</table>

<div class="sign-row">
  <div class="sign-col">
    <div>Mengetahui,</div>
    <div>Pembimbing 1,</div>
    <div class="sign-space"></div>
    <div><strong><u>${esc(params.pembimbing1Name)}</u></strong></div>
  </div>
  <div class="sign-col">
    <div>Kendari, ${esc(fmtDateOnly(new Date().toISOString()))}</div>
    <div>Pembimbing 2,</div>
    <div class="sign-space"></div>
    <div><strong><u>${esc(params.pembimbing2Name)}</u></strong></div>
  </div>
</div>
${chrome.footerHtml}
</body>
</html>`;
}

export function buildGuidanceWorkbookGroups(input: {
  projects: readonly {
    student_name: string;
    student_nim: string | null;
    study_program_name: string;
    document_type: string;
    academic_year: string;
    title: string;
    status: string;
    pembimbing_1: { name: string } | null;
    pembimbing_2: { name: string } | null;
  }[];
  workloads: readonly {
    display_name: string;
    nidn: string | null;
    p1_count: number;
    p2_count: number;
    total_active: number;
  }[];
  reports: readonly {
    document_number: string;
    report_type: string;
    student_name: string;
    project_title: string;
    status: string;
    verification_code: string;
    issued_at: string | null;
  }[];
}) {
  return [
    {
      name: "Proyek Bimbingan",
      headers: [
        "No",
        "Nama Mahasiswa",
        "NIM",
        "Program Studi",
        "Judul Tugas Akhir",
        "Jenis",
        "TA",
        "Pembimbing 1",
        "Pembimbing 2",
        "Status",
      ],
      rows: input.projects.map((p, idx) => [
        String(idx + 1),
        p.student_name,
        p.student_nim ?? "-",
        p.study_program_name,
        p.title,
        p.document_type,
        p.academic_year || "-",
        p.pembimbing_1?.name ?? "-",
        p.pembimbing_2?.name ?? "-",
        p.status,
      ]),
    },
    {
      name: "Beban Dosen",
      headers: ["No", "Nama Dosen", "NIDN", "Aktif Tahap 1", "Aktif Tahap 2", "Total Aktif"],
      rows: input.workloads.map((w, idx) => [
        String(idx + 1),
        w.display_name,
        w.nidn ?? "-",
        String(w.p1_count),
        String(w.p2_count),
        String(w.total_active),
      ]),
    },
    {
      name: "Laporan dan Surat",
      headers: [
        "No",
        "Nomor Dokumen",
        "Jenis",
        "Mahasiswa",
        "Judul Proyek",
        "Status",
        "Kode QR",
        "Tanggal Terbit",
      ],
      rows: input.reports.map((r, idx) => [
        String(idx + 1),
        r.document_number,
        r.report_type,
        r.student_name,
        r.project_title,
        r.status,
        r.verification_code,
        r.issued_at ?? "-",
      ]),
    },
  ];
}

export async function exportGuidanceMonitoringWorkbook(
  input: Parameters<typeof buildGuidanceWorkbookGroups>[0],
) {
  const groups = buildGuidanceWorkbookGroups(input);
  const bytes = workbook(groups);
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const stamp = new Date().toISOString().slice(0, 10);
  await deliverFile(blob, `Rekap-EBimbingan-${stamp}.xlsx`);
}
