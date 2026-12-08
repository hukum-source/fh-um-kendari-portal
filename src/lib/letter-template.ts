import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

export type TemplateField = { key: string; label: string };

/** Placeholders filled automatically from the letter record, so the form does not ask for them. */
export const autoFields: Record<string, string> = {
  nomor_surat: "Nomor surat",
  perihal: "Perihal",
  jenis_surat: "Jenis surat",
  tanggal: "Tanggal surat",
  tanggal_surat: "Tanggal surat",
  penerima: "Nama penerima",
  identitas_penerima: "Identitas / instansi penerima",
  penandatangan: "Nama penandatangan",
  nama_pejabat: "Nama pejabat penandatangan",
  jabatan_penandatangan: "Jabatan penandatangan",
  jabatan_pejabat: "Jabatan pejabat penandatangan",
  nip_pejabat: "NIP pejabat penandatangan",
  pangkat_pejabat: "Pangkat / golongan pejabat",
  catatan_ttd: "Catatan tanda tangan / stempel",
  isi_surat: "Isi / ringkasan surat",
  kode_verifikasi: "Kode verifikasi publik",
  url_verifikasi: "Tautan verifikasi publik",
};

export type SuketPlaceholderDescriptor = {
  key: string;
  label: string;
  source: string;
  description: string;
};

/** Full catalog of recognized Suket Aktif placeholders shown in Super Admin template settings. */
export const SUKET_PLACEHOLDER_CATALOG: SuketPlaceholderDescriptor[] = [
  {
    key: "nomor_surat",
    label: "Nomor Surat",
    source: "Penomoran Otomatis",
    description: "Nomor surat resmi yang dialokasikan berurutan dari skema penomoran.",
  },
  {
    key: "nama",
    label: "Nama Lengkap Mahasiswa",
    source: "Profil Mahasiswa",
    description:
      "Nama lengkap mahasiswa sesuai profil akun (alias: {{nama_mahasiswa}}, {{nama_lengkap}}).",
  },
  {
    key: "nim",
    label: "NIM",
    source: "Profil Mahasiswa",
    description: "Nomor Induk Mahasiswa dari profil mahasiswa.",
  },
  {
    key: "program_studi",
    label: "Program Studi",
    source: "Profil & Master Prodi",
    description: "Program studi terdaftar milik mahasiswa.",
  },
  {
    key: "jenjang",
    label: "Jenjang Pendidikan",
    source: "Master Prodi",
    description: "Jenjang program studi (misal: S1, S2).",
  },
  {
    key: "fakultas",
    label: "Nama Fakultas",
    source: "Pengaturan Suket",
    description: "Fakultas Hukum Universitas Muhammadiyah Kendari.",
  },
  {
    key: "status_akademik",
    label: "Status Akademik",
    source: "Sistem Akademik",
    description: "Status aktif kuliah mahasiswa pada semester berjalan.",
  },
  {
    key: "semester",
    label: "Semester",
    source: "Isian Tambahan Mahasiswa",
    description: "Semester aktif mahasiswa saat pengajuan surat.",
  },
  {
    key: "tahun_akademik",
    label: "Tahun Akademik",
    source: "Pengaturan / Mahasiswa",
    description: "Tahun akademik berjalan (misal: 2025/2026).",
  },
  {
    key: "keperluan",
    label: "Keperluan Pengajuan",
    source: "Isian Tambahan Mahasiswa",
    description: "Tujuan/keperluan penggunaan surat keterangan aktif kuliah.",
  },
  {
    key: "tanggal_surat",
    label: "Tanggal Surat",
    source: "Sistem Otomatis",
    description: "Tanggal penerbitan resmi (alias: {{tanggal}}).",
  },
  {
    key: "nama_pejabat",
    label: "Nama Pejabat Penandatangan",
    source: "Pengaturan Pejabat",
    description: "Nama lengkap Dekan/pejabat penandatangan (alias: {{penandatangan}}).",
  },
  {
    key: "jabatan_pejabat",
    label: "Jabatan Pejabat",
    source: "Pengaturan Pejabat",
    description: "Jabatan resmi penandatangan (alias: {{jabatan_penandatangan}}).",
  },
  {
    key: "nip_pejabat",
    label: "NIP / NBM Pejabat",
    source: "Pengaturan Pejabat",
    description: "Nomor identitas kepegawaian penandatangan.",
  },
  {
    key: "pangkat_pejabat",
    label: "Pangkat / Golongan",
    source: "Pengaturan Pejabat",
    description: "Pangkat dan golongan penandatangan (opsional).",
  },
  {
    key: "kode_verifikasi",
    label: "Kode Verifikasi",
    source: "Sistem Otomatis",
    description: "Kode unik verifikasi keaslian dokumen.",
  },
  {
    key: "url_verifikasi",
    label: "Tautan Verifikasi",
    source: "Sistem Otomatis",
    description: "Tautan verifikasi QR publik surat.",
  },
];

export const SUKET_PROFILE_KEYS = new Set([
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
]);

export const SUKET_KNOWN_KEYS = new Set<string>([
  ...Object.keys(autoFields),
  ...SUKET_PLACEHOLDER_CATALOG.map((item) => item.key),
  "nama_mahasiswa",
  "nama_lengkap",
  "prodi",
  "maksud",
  "tujuan",
  "kop_line1",
  "kop_line2",
  "kop_line3",
  "kop_address",
  "kop_contact",
]);

export function humanize(key: string) {
  const s = key.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Finds {{placeholder}} names in Word XML text (tags split across runs are joined first). */
export function extractPlaceholderKeysFromXml(xml: string): string[] {
  const text = xml.replace(/<[^>]+>/g, "");
  const keys = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*([A-Za-z0-9_.-]{1,60})\s*\}\}/g)) keys.add(m[1]!);
  return [...keys];
}

/**
 * Merges {{placeholder}} text split across adjacent OOXML `<w:r><w:t>` runs inside a `<w:p>`
 * so Docxtemplater replaces them reliably while keeping formatting intact.
 */
export function normalizeSplitPlaceholdersInXml(xml: string): string {
  return xml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (paragraphXml) => {
    const tNodes: Array<{
      fullMatch: string;
      openTag: string;
      text: string;
      closeTag: string;
      start: number;
      end: number;
    }> = [];
    const tRe = /(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g;
    let m: RegExpExecArray | null;
    while ((m = tRe.exec(paragraphXml)) !== null) {
      tNodes.push({
        fullMatch: m[0],
        openTag: m[1]!,
        text: m[2]!,
        closeTag: m[3]!,
        start: m.index,
        end: m.index + m[0].length,
      });
    }
    if (tNodes.length < 2) return paragraphXml;

    const combined = tNodes.map((n) => n.text).join("");
    if (!combined.includes("{{")) return paragraphXml;

    // Build character offset ranges mapping concatenated string back to tNodes
    const ranges: Array<{ nodeIndex: number; start: number; end: number }> = [];
    let cursor = 0;
    for (let i = 0; i < tNodes.length; i++) {
      const len = tNodes[i]!.text.length;
      ranges.push({ nodeIndex: i, start: cursor, end: cursor + len });
      cursor += len;
    }

    const updatedTexts = tNodes.map((n) => n.text);
    const placeholderRe = /\{\{\s*([A-Za-z0-9_.-]{1,60})\s*\}\}/g;
    let pm: RegExpExecArray | null;
    let changed = false;

    while ((pm = placeholderRe.exec(combined)) !== null) {
      const pStart = pm.index;
      const pEnd = pm.index + pm[0].length;
      const cleanToken = `{{${pm[1]}}}`;

      const startRange = ranges.find((r) => pStart >= r.start && pStart < r.end);
      const endRange = ranges.find((r) => pEnd > r.start && pEnd <= r.end);
      if (!startRange || !endRange) continue;

      if (startRange.nodeIndex === endRange.nodeIndex && pm[0] === cleanToken) {
        continue;
      }

      changed = true;
      const idxA = startRange.nodeIndex;
      const idxB = endRange.nodeIndex;

      if (idxA === idxB) {
        const localStart = pStart - startRange.start;
        const localEnd = pEnd - startRange.start;
        const txt = updatedTexts[idxA]!;
        updatedTexts[idxA] = txt.slice(0, localStart) + cleanToken + txt.slice(localEnd);
      } else {
        const localStart = pStart - startRange.start;
        const localEnd = pEnd - endRange.start;
        updatedTexts[idxA] = updatedTexts[idxA]!.slice(0, localStart) + cleanToken;
        for (let k = idxA + 1; k < idxB; k++) {
          updatedTexts[k] = "";
        }
        updatedTexts[idxB] = updatedTexts[idxB]!.slice(localEnd);
      }
    }

    if (!changed) return paragraphXml;

    let out = "";
    let lastPos = 0;
    for (let i = 0; i < tNodes.length; i++) {
      const node = tNodes[i]!;
      out += paragraphXml.slice(lastPos, node.start);
      out += `${node.openTag}${updatedTexts[i]}${node.closeTag}`;
      lastPos = node.end;
    }
    out += paragraphXml.slice(lastPos);
    return out;
  });
}

export function normalizeSplitDocxPlaceholders(buffer: ArrayBuffer | Uint8Array): PizZip {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
  );
  for (const part of parts) {
    const file = zip.file(part);
    if (!file) continue;
    zip.file(part, normalizeSplitPlaceholdersInXml(file.asText()));
  }
  return zip;
}

export function extractFieldsFromXml(xml: string): TemplateField[] {
  return extractPlaceholderKeysFromXml(xml)
    .filter((k) => !(k in autoFields))
    .map((key) => ({ key, label: humanize(key) }));
}

export function extractFields(buffer: ArrayBuffer): TemplateField[] {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
  );
  const all = new Map<string, TemplateField>();
  for (const p of parts)
    for (const f of extractFieldsFromXml(zip.file(p)!.asText())) all.set(f.key, f);
  return [...all.values()];
}

export function extractTemplateOverview(buffer: ArrayBuffer): {
  fields: TemplateField[];
  detectedAutoKeys: string[];
} {
  const zip = new PizZip(buffer);
  const parts = Object.keys(zip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
  );
  const allKeys = new Set<string>();
  for (const p of parts) {
    for (const key of extractPlaceholderKeysFromXml(zip.file(p)!.asText())) {
      allKeys.add(key);
    }
  }
  const fields: TemplateField[] = [];
  const detectedAutoKeys: string[] = [];
  for (const key of allKeys) {
    if (key in autoFields) detectedAutoKeys.push(key);
    else fields.push({ key, label: humanize(key) });
  }
  return { fields, detectedAutoKeys };
}

export type SuketTemplateInspection = {
  allPlaceholders: string[];
  recognizedAutoPlaceholders: string[];
  profilePlaceholders: string[];
  studentInputPlaceholders: TemplateField[];
  unknownPlaceholders: string[];
  splitRunCount: number;
  hasWordHeader: boolean;
  hasWordFooter: boolean;
  warnings: string[];
  valid: boolean;
};

/** Inspects a Suket Aktif DOCX archive for placeholders, split runs, headers/footers, and potential warnings. */
export function inspectSuketTemplate(
  buffer: ArrayBuffer,
  options?: {
    hasSignerName?: boolean;
    hasSignerTitle?: boolean;
    hasNumbering?: boolean;
  },
): SuketTemplateInspection {
  const rawZip = new PizZip(buffer);
  const xmlParts = Object.keys(rawZip.files).filter((n) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/.test(n),
  );
  if (!rawZip.file("word/document.xml")) {
    throw new Error("File Word (.docx) tidak memiliki word/document.xml yang valid.");
  }

  let splitRunCount = 0;
  const allKeySet = new Set<string>();
  for (const part of xmlParts) {
    const rawXml = rawZip.file(part)?.asText() ?? "";
    const directKeys = new Set<string>();
    const tMatches = rawXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g);
    const directJoined = Array.from(tMatches, (m) => m[1]!).join("\u0000");
    for (const m of directJoined.matchAll(/\{\{\s*([A-Za-z0-9_.-]{1,60})\s*\}\}/g)) {
      directKeys.add(m[1]!);
    }
    const mergedKeys = extractPlaceholderKeysFromXml(rawXml);
    for (const k of mergedKeys) {
      allKeySet.add(k);
      if (!directKeys.has(k)) splitRunCount += 1;
    }
  }

  // Test render on normalized copy so unclosed syntax fails cleanly before activation
  const normalizedZip = normalizeSplitDocxPlaceholders(buffer);
  const doc = new Docxtemplater(normalizedZip, {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render({});

  const allPlaceholders = [...allKeySet];
  const recognizedAutoPlaceholders: string[] = [];
  const profilePlaceholders: string[] = [];
  const studentInputPlaceholders: TemplateField[] = [];
  const unknownPlaceholders: string[] = [];

  for (const key of allPlaceholders) {
    if (key in autoFields || key.startsWith("kop_")) {
      recognizedAutoPlaceholders.push(key);
    } else if (SUKET_PROFILE_KEYS.has(key)) {
      profilePlaceholders.push(key);
    } else {
      studentInputPlaceholders.push({ key, label: humanize(key) });
      if (!SUKET_KNOWN_KEYS.has(key)) {
        unknownPlaceholders.push(key);
      }
    }
  }

  const hasWordHeader = Object.keys(rawZip.files).some((n) => /^word\/header\d+\.xml$/.test(n));
  const hasWordFooter = Object.keys(rawZip.files).some((n) => /^word\/footer\d+\.xml$/.test(n));
  const warnings: string[] = [];

  if (unknownPlaceholders.length > 0) {
    warnings.push(
      `Placeholder belum dikenali sistem (${unknownPlaceholders.map((k) => `{{${k}}}`).join(", ")}). Akan menjadi isian manual mahasiswa jika dibiarkan.`,
    );
  }
  if (allPlaceholders.length === 0) {
    warnings.push("Tidak ditemukan placeholder {{...}} di dalam template DOCX.");
  }
  if (options?.hasSignerName === false || options?.hasSignerTitle === false) {
    warnings.push("Data pejabat penandatangan belum lengkap di Pengaturan Suket Aktif.");
  }
  if (options?.hasNumbering === false) {
    warnings.push("Skema penomoran otomatis belum dipilih.");
  }

  return {
    allPlaceholders,
    recognizedAutoPlaceholders,
    profilePlaceholders,
    studentInputPlaceholders,
    unknownPlaceholders,
    splitRunCount,
    hasWordHeader,
    hasWordFooter,
    warnings,
    valid: allPlaceholders.length > 0,
  };
}

export function fillTemplate(buffer: ArrayBuffer, data: Record<string, string>) {
  const normalizedZip = normalizeSplitDocxPlaceholders(buffer);
  const doc = new Docxtemplater(normalizedZip, {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
  });
  doc.render(data);
  return doc.getZip().generate({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }) as Blob;
}
