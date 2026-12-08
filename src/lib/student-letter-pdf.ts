import {
  buildDocumentChrome,
  documentFooterCss,
  letterheadCss,
  pageSizeCss,
  reportLetterheadCss,
  resolveLetterheadForOrientation,
  pageMarginCss,
  type Letterhead,
  type PageOrientation,
  type PaperSize,
} from "./letterhead";

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char,
  );

const displayValue = (value: unknown) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
};

const humanizeFieldKey = (key: string) => {
  const cleaned = key.replace(/[_-]+/g, " ").trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : "";
};

const HIDDEN_ANSWER_KEYS = new Set([
  "nama",
  "nama_mahasiswa",
  "nama_lengkap",
  "nim",
  "program_studi",
  "prodi",
  "jenjang",
  "fakultas",
  "status_akademik",
  "penerima",
  "nomor_surat",
  "perihal",
  "jenis_surat",
  "tanggal",
  "tanggal_surat",
  "penandatangan",
  "nama_pejabat",
  "jabatan_penandatangan",
  "jabatan_pejabat",
  "nip_pejabat",
  "pangkat_pejabat",
  "catatan_ttd",
  "keperluan",
  "maksud",
  "tujuan",
  "kode_verifikasi",
  "url_verifikasi",
  "kop_line1",
  "kop_line2",
  "kop_line3",
  "kop_address",
  "kop_contact",
  "semester",
  "tahun_akademik",
]);

export function buildStudentLetterPdfHtml(options: {
  answers: Record<string, unknown>;
  letterhead: Letterhead | null;
  origin: string;
  createdAt: string;
  orientation?: PageOrientation;
  paperSize?: PaperSize;
}) {
  const {
    answers,
    letterhead,
    origin,
    createdAt,
    orientation = "portrait",
    paperSize = "A4",
  } = options;
  const date = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(new Date(createdAt));

  const name = displayValue(
    answers["nama"] ?? answers["nama_mahasiswa"] ?? answers["nama_lengkap"],
  );
  const nim = displayValue(answers["nim"]);
  const program = displayValue(answers["program_studi"] ?? answers["prodi"]);
  const degree = displayValue(answers["jenjang"]);
  const faculty =
    displayValue(answers["fakultas"]) || "Fakultas Hukum Universitas Muhammadiyah Kendari";
  const semester = displayValue(answers["semester"]);
  const academicYear = displayValue(answers["tahun_akademik"]);
  const academicStatus = displayValue(answers["status_akademik"]) || "Aktif Kuliah";
  const purpose = displayValue(answers["keperluan"] ?? answers["maksud"] ?? answers["tujuan"]);
  const letterNumber = displayValue(answers["nomor_surat"]) || "-";
  const signer = displayValue(answers["nama_pejabat"] ?? answers["penandatangan"]);
  const signerTitle = displayValue(answers["jabatan_pejabat"] ?? answers["jabatan_penandatangan"]);
  const signerNip = displayValue(answers["nip_pejabat"]);
  const signerRank = displayValue(answers["pangkat_pejabat"]);
  const signerNote = displayValue(answers["catatan_ttd"]);
  const verificationCode = displayValue(answers["kode_verifikasi"]);

  const coreIdentityRows: Array<[string, string]> = [
    ["Nama Lengkap", name || "-"],
    ["NIM", nim || "-"],
    ["Program Studi", degree ? `${program || "-"} (${degree})` : program || "-"],
    ["Fakultas", faculty],
    ...(semester ? [["Semester", semester] as [string, string]] : []),
    ...(academicYear ? [["Tahun Akademik", academicYear] as [string, string]] : []),
    ["Status Akademik", academicStatus],
  ];

  const extraRows = Object.entries(answers)
    .filter(([key, value]) => {
      if (HIDDEN_ANSWER_KEYS.has(key) || key.startsWith("kop_")) return false;
      const text = displayValue(value);
      return Boolean(text) && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(text);
    })
    .map(([key, value]) => {
      const label = humanizeFieldKey(key);
      return `<tr><td class="field-label">${escapeHtml(label)}</td><td class="colon">:</td><td class="field-value">${escapeHtml(displayValue(value)).replace(/\n/g, "<br>")}</td></tr>`;
    })
    .join("");

  const identityHtml = coreIdentityRows
    .map(
      ([label, value]) =>
        `<tr><td class="field-label">${escapeHtml(label)}</td><td class="colon">:</td><td class="field-value">${escapeHtml(value)}</td></tr>`,
    )
    .join("");

  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const resolvedKop = resolveLetterheadForOrientation(letterhead ?? null, orientation);
  const chrome = buildDocumentChrome(letterhead, cleanOrigin, orientation);
  const configuredAddressContact = [
    resolvedKop.address?.trim() || "",
    resolvedKop.contact?.trim() || "",
  ]
    .filter(Boolean)
    .join(" · ");
  const hasAnyKop = Boolean(
    resolvedKop.template_html?.trim() ||
    resolvedKop.logo_url.trim() ||
    resolvedKop.line1.trim() ||
    resolvedKop.line2.trim() ||
    resolvedKop.line3.trim() ||
    configuredAddressContact,
  );
  const hasCustomFooter = Boolean(resolvedKop.footer_html?.trim());
  const footerParts = [
    resolvedKop.address?.trim() || "",
    resolvedKop.contact?.trim() || "",
    !configuredAddressContact && !hasAnyKop ? faculty : "",
    verificationCode ? `Kode Verifikasi: ${verificationCode}` : "",
  ].filter(Boolean);
  const footerHtml = hasCustomFooter
    ? chrome.footerHtml
    : footerParts.length > 0
      ? `<footer class="document-footer" data-report-footer="${orientation}"><p>${footerParts
          .map((line) => escapeHtml(line))
          .join(" · ")}</p></footer>`
      : "";

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${cleanOrigin ? `<base href="${escapeHtml(cleanOrigin)}/">` : ""}<title>Surat Keterangan Aktif Kuliah - ${escapeHtml(nim || letterNumber)}</title><style>
    @page{size:${pageSizeCss(paperSize, orientation)};${pageMarginCss}}
    html,body{background:#fff;color:#111}
    body{font-family:"Times New Roman",Times,serif;font-size:12pt;line-height:1.55;margin:0;padding:12px 18px 2cm}
    ${letterheadCss}
    ${documentFooterCss}
    ${reportLetterheadCss(orientation)}
    .doc-body{max-width:100%}
    .title{text-align:center;font-weight:bold;text-decoration:underline;margin:18px 0 3px;font-size:13pt;text-transform:uppercase;letter-spacing:0.03em}
    .number{text-align:center;margin:0 0 20px;font-size:11.5pt}
    p{text-align:justify;margin:10px 0}
    table.fields{width:100%;border-collapse:collapse;margin:10px 0 14px}
    table.fields td{padding:3px 4px;vertical-align:top;border:none;font-size:12pt;line-height:1.45}
    .field-label{width:31%;white-space:nowrap}
    .colon{width:14px;text-align:center}
    .field-value{width:auto}
    .signature-wrap{display:flex;justify-content:flex-end;margin-top:24px;break-inside:avoid;page-break-inside:avoid}
    .signature{min-width:240px;max-width:52%;text-align:left;line-height:1.45}
    .signature-space{height:64px}
    .signer-name{font-weight:bold;text-decoration:underline}
    .signer-meta{font-size:11pt}
    .verify-note{margin-top:12px;font-size:8.5pt;color:#444;border-top:1px dashed #ccc;padding-top:6px}
    @media print{html,body{height:auto;min-height:0}body{padding:0 0 1.2cm}}
  </style></head><body>
    ${chrome.headHtml}
    <main class="doc-body">
      <div class="title">Surat Keterangan Aktif Kuliah</div>
      <div class="number">Nomor: ${escapeHtml(letterNumber)}</div>
      <p>Yang bertanda tangan di bawah ini menerangkan dengan sesungguhnya bahwa:</p>
      <table class="fields"><tbody>${identityHtml}</tbody></table>
      <p>Berdasarkan data administrasi akademik, nama tersebut di atas benar tercatat sebagai mahasiswa <strong>${escapeHtml(academicStatus)}</strong> pada ${escapeHtml(faculty)}.</p>
      ${purpose ? `<p>Surat keterangan ini diberikan kepada yang bersangkutan untuk keperluan: <strong>${escapeHtml(purpose)}</strong>.</p>` : ""}
      ${extraRows ? `<table class="fields"><tbody>${extraRows}</tbody></table>` : ""}
      <p>Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
      <div class="signature-wrap">
        <div class="signature">
          Kendari, ${escapeHtml(date)}<br>
          ${escapeHtml(signerTitle || "Dekan Fakultas Hukum")}
          ${signerNote ? `<div class="signer-meta">${escapeHtml(signerNote)}</div>` : ""}
          <div class="signature-space"></div>
          <div class="signer-name">${escapeHtml(signer || "________________________")}</div>
          ${signerNip ? `<div class="signer-meta">NIP/NBM. ${escapeHtml(signerNip)}</div>` : ""}
          ${signerRank ? `<div class="signer-meta">${escapeHtml(signerRank)}</div>` : ""}
        </div>
      </div>
      ${verificationCode ? `<div class="verify-note">Kode Verifikasi Dokumen: <strong>${escapeHtml(verificationCode)}</strong></div>` : ""}
    </main>
    ${footerHtml}
  </body></html>`;
}

export function printPdfBlob(blob: Blob): boolean {
  if (typeof document === "undefined" || typeof URL === "undefined") return false;
  const blobUrl = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "1px",
    height: "1px",
    opacity: "0",
    border: "0",
  });
  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      /* Ignore cross-origin print restrictions; fallback timer cleans up. */
    }
  };
  frame.onload = () => {
    window.setTimeout(triggerPrint, 120);
  };
  frame.src = blobUrl;
  document.body.appendChild(frame);
  window.setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(blobUrl);
  }, 120_000);
  return true;
}

export async function printStudentLetterPdf(html: string): Promise<boolean> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "1px",
    height: "1px",
    opacity: "0",
    border: "0",
  });
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return false;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const images = Array.from(doc.images);
  if (images.length > 0) {
    await Promise.race([
      Promise.all(
        images.map((image) =>
          image.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                image.onload = () => resolve();
                image.onerror = () => resolve();
              }),
        ),
      ),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);
  }
  win.focus();
  win.print();
  window.setTimeout(() => frame.remove(), 60_000);
  return true;
}
