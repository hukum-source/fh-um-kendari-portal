import {
  documentFooterCss,
  letterheadCss,
  letterheadHtml,
  pageMarginCss,
  type Letterhead,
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

export function buildStudentLetterPdfHtml(options: {
  answers: Record<string, unknown>;
  letterhead: Letterhead | null;
  origin: string;
  createdAt: string;
}) {
  const { answers, letterhead, origin, createdAt } = options;
  const date = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(new Date(createdAt));
  const excluded = new Set([
    "nama_mahasiswa",
    "nama_lengkap",
    "nim",
    "program_studi",
    "penerima",
    "nomor_surat",
    "perihal",
    "jenis_surat",
    "tanggal",
    "penandatangan",
    "jabatan_penandatangan",
  ]);
  const rows = Object.entries(answers)
    .filter(([key, value]) => !excluded.has(key) && displayValue(value))
    .map(([key, value]) => {
      const label = key.replace(/[_-]+/g, " ").replace(/^\\w/, (c) => c.toUpperCase());
      return `<tr><td class="field-label">${escapeHtml(label)}</td><td class="colon">:</td><td>${escapeHtml(displayValue(value)).replace(/\\n/g, "<br>")}</td></tr>`;
    })
    .join("");
  const name = displayValue(answers["nama_mahasiswa"] ?? answers["nama_lengkap"]);
  const nim = displayValue(answers["nim"]);
  const program = displayValue(answers["program_studi"]);
  const signer = displayValue(answers["penandatangan"]);
  const signerTitle = displayValue(answers["jabatan_penandatangan"]);
  const bodyText = `Dengan ini menerangkan bahwa mahasiswa berikut:`;
  const identity = [
    ["Nama", name],
    ["NIM", nim],
    ["Program Studi", program],
  ]
    .map(
      ([label, value]) =>
        `<tr><td class="field-label">${label}</td><td class="colon">:</td><td>${escapeHtml(value || "-")}</td></tr>`,
    )
    .join("");
  const purpose = displayValue(answers["keperluan"] ?? answers["maksud"] ?? answers["tujuan"]);
  const verificationCode = displayValue(answers["kode_verifikasi"]);
  const hasCustomFooter = Boolean(letterhead?.footer_html?.trim());
  const defaultFooter = !hasCustomFooter
    ? `<footer class="document-footer"><div style="border-top:1px solid #444;padding-top:4px;text-align:center;font-size:8.5pt;color:#333">Fakultas Hukum Universitas Muhammadiyah Kendari · ${escapeHtml(letterhead?.address || "Jl. K.H. Ahmad Dahlan No. 10, Kendari")}${verificationCode ? `<br>Kode Verifikasi: ${escapeHtml(verificationCode)}` : ""}</div></footer>`
    : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Surat Keterangan Aktif Kuliah - ${escapeHtml(nim)}</title><style>
    @page{size:A4;${pageMarginCss}}
    html,body{background:#fff;color:#111}body{font-family:"Times New Roman",serif;font-size:12pt;line-height:1.55;margin:0;padding:12px 18px}
    ${letterheadCss}${documentFooterCss}
    .title{text-align:center;font-weight:bold;text-decoration:underline;margin:24px 0 2px;text-transform:uppercase}
    .number{text-align:center;margin:0 0 24px}
    p{text-align:justify;margin:10px 0}.fields{width:100%;border-collapse:collapse;margin:12px 0 18px}
    .fields td{padding:2px 4px;vertical-align:top}.field-label{width:32%}.colon{width:16px}
    .purpose{margin-top:14px}.closing{margin-top:22px}.signature{width:48%;margin:26px 0 0 auto;text-align:left}
    .signature-space{height:72px}.signer-name{font-weight:bold;text-decoration:underline}
    @media print{body{padding:0}}
  </style></head><body>
    ${letterheadHtml(letterhead, origin)}
    <div class="title">Surat Keterangan Aktif Kuliah</div>
    <div class="number">Nomor: ${escapeHtml(displayValue(answers["nomor_surat"]) || "-")}</div>
    <p>Yang bertanda tangan di bawah ini menerangkan bahwa:</p>
    <table class="fields"><tbody>${identity}</tbody></table>
    <p>${bodyText} Berdasarkan data administrasi akademik, yang bersangkutan tercatat sebagai mahasiswa aktif pada Fakultas Hukum Universitas Muhammadiyah Kendari.</p>
    ${purpose ? `<p class="purpose">Surat keterangan ini dibuat untuk keperluan: ${escapeHtml(purpose)}.</p>` : ""}
    ${rows ? `<table class="fields"><tbody>${rows}</tbody></table>` : ""}
    <p>Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.</p>
    <div class="signature">Kendari, ${escapeHtml(date)}<br>${escapeHtml(signerTitle || "Pejabat yang berwenang")}
      <div class="signature-space"></div><div class="signer-name">${escapeHtml(signer || "________________________")}</div>
    </div>
    ${defaultFooter}
  </body></html>`;
}

export function printStudentLetterPdf(html: string): boolean {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
  });
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return false;
  }
  const printableHtml =
    !html.includes("<base ") && typeof window !== "undefined" && window.location?.origin
      ? html.replace("<head>", `<head><base href="${window.location.origin}/">`)
      : html;
  doc.open();
  doc.write(printableHtml);
  doc.close();
  win.focus();
  win.print();
  window.setTimeout(() => frame.remove(), 60_000);
  return true;
}

export function printPdfBlob(blob: Blob): boolean {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed",
    right: "0",
    bottom: "0",
    width: "0",
    height: "0",
    border: "0",
  });
  frame.src = url;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      /* Fallback handled by caller via inline PDF viewer or download */
    }
  };
  document.body.appendChild(frame);
  window.setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, 60_000);
  return true;
}
