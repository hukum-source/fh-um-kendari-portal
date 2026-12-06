import { z } from "zod";

export const templateFieldTypeSchema = z.enum(["text", "textarea", "date", "number", "select"]);
export type TemplateFieldType = z.infer<typeof templateFieldTypeSchema>;

export const configuredTemplateFieldSchema = z.object({
  key: z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/, "Kunci isian tidak valid."),
  label: z.string().trim().min(1, "Label isian wajib diisi.").max(120),
  type: templateFieldTypeSchema.optional().default("text"),
  required: z.boolean().optional().default(false),
  options: z.array(z.string().trim().min(1).max(120)).max(50).optional().default([]),
  enabled: z.boolean().optional().default(true),
  helpText: z.string().trim().max(240).optional().default(""),
});
export type ConfiguredTemplateField = z.infer<typeof configuredTemplateFieldSchema>;

export const templateMetaSchema = z.object({
  letter_type: z.string().trim().max(120).optional().default(""),
  numbering_scheme_id: z.string().max(80).nullable().optional().default(null),
  default_subject: z.string().trim().max(300).optional().default(""),
  default_signer_name: z.string().trim().max(200).optional().default(""),
  default_signer_title: z.string().trim().max(200).optional().default(""),
});
export type TemplateMeta = z.infer<typeof templateMetaSchema>;

export const templateMetaMapSchema = z.record(z.string().uuid(), templateMetaSchema);
export type TemplateMetaMap = z.infer<typeof templateMetaMapSchema>;

export const UMK_ECHELON_OPTIONS = [
  { code: "0", label: "Eselon Universitas" },
  { code: "1", label: "Eselon Fakultas" },
  { code: "2", label: "Eselon Jurusan" },
  { code: "3", label: "Eselon Program Studi" },
] as const;

export const UMK_PROBLEM_CODES = [
  { code: "A", label: "Umum & Tata Usaha" },
  { code: "B", label: "Akademik & Kemahasiswaan" },
  { code: "C", label: "Keuangan & Perlengkapan" },
  { code: "D", label: "Kepegawaian" },
  { code: "E", label: "Keagamaan, Dakwah/Tabligh, & Persyarikatan Islam" },
  { code: "F", label: "Pendidikan, Penelitian, Pengembangan & Pelatihan/Pengkaderan" },
  { code: "G", label: "Usaha Ekonomi" },
  { code: "H", label: "Kesehatan, Sosial & Kemasyarakatan" },
  { code: "I", label: "Hukum, Perundang-Undangan & HAM" },
  { code: "J", label: "Hubungan Luar/Masyarakat" },
  { code: "K", label: "Wakaf & ZIS" },
  { code: "L", label: "Pemberdayaan Masyarakat" },
  { code: "M", label: "Kepustakaan & Informasi" },
  { code: "N", label: "Seni & Budaya" },
  { code: "O", label: "Lain-Lain" },
] as const;

export const outgoingResetPeriodSchema = z.enum(["yearly", "monthly", "never"]);
export type OutgoingResetPeriod = z.infer<typeof outgoingResetPeriodSchema>;

export const outgoingNumberingSchemeSchema = z.object({
  id: z.string().trim().min(1, "ID penomoran wajib diisi.").max(80),
  name: z.string().trim().min(2, "Nama penomoran minimal 2 karakter.").max(120),
  letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
  code: z.string().trim().min(1, "Kode klasifikasi wajib diisi.").max(32),
  unit_code: z
    .string()
    .trim()
    .min(1, "Kode unit wajib diisi.")
    .max(40)
    .default("II.3.AU-{ESELON}/FH"),
  problem_code: z.string().trim().max(10).optional().default("A"),
  echelon_code: z.string().trim().max(4).optional().default("1"),
  pattern: z
    .string()
    .trim()
    .min(3, "Pola nomor surat wajib diisi.")
    .max(120)
    .refine(
      (value) => /\{NO(?::\d+)?\}/.test(value),
      "Pola harus memuat token nomor urut {NO} atau {NO:3}.",
    ),
  next_number: z.number().int().min(1, "Nomor berikutnya minimal 1.").max(999999),
  start_number: z.number().int().min(1, "Nomor awal minimal 1.").max(999999).optional().default(1),
  reset_period: outgoingResetPeriodSchema.default("yearly"),
  last_period_key: z.string().trim().max(20).optional().default(""),
  is_active: z.boolean().default(true),
});
export type OutgoingNumberingScheme = z.infer<typeof outgoingNumberingSchemeSchema>;

export const outgoingNumberingSchemesListSchema = z.array(outgoingNumberingSchemeSchema).max(50);

const SPECIAL_LETTER_DEFINITIONS: ReadonlyArray<{
  id: string;
  name: string;
  letter_type: string;
  code: string;
  problem_code: string;
}> = [
  {
    id: "surat-keputusan",
    name: "Penomoran Surat Keputusan",
    letter_type: "Surat Keputusan",
    code: "KEP",
    problem_code: "A",
  },
  {
    id: "surat-instruksi",
    name: "Penomoran Surat Instruksi",
    letter_type: "Surat Instruksi",
    code: "INS",
    problem_code: "A",
  },
  {
    id: "surat-edaran",
    name: "Penomoran Surat Edaran",
    letter_type: "Surat Edaran",
    code: "EDR",
    problem_code: "A",
  },
  {
    id: "surat-maklumat",
    name: "Penomoran Surat Maklumat",
    letter_type: "Surat Maklumat",
    code: "MLM",
    problem_code: "A",
  },
  {
    id: "surat-pernyataan",
    name: "Penomoran Surat Pernyataan",
    letter_type: "Surat Pernyataan",
    code: "PER",
    problem_code: "A",
  },
  {
    id: "surat-tugas",
    name: "Penomoran Surat Tugas",
    letter_type: "Surat Tugas",
    code: "TGS",
    problem_code: "A",
  },
  {
    id: "surat-keterangan",
    name: "Penomoran Surat Keterangan",
    letter_type: "Surat Keterangan",
    code: "KET",
    problem_code: "B",
  },
  {
    id: "surat-rekomendasi",
    name: "Penomoran Surat Rekomendasi",
    letter_type: "Surat Rekomendasi",
    code: "REK",
    problem_code: "B",
  },
];

export const DEFAULT_OUTGOING_NUMBERING_SCHEMES: OutgoingNumberingScheme[] = [
  ...SPECIAL_LETTER_DEFINITIONS.map((item) => ({
    id: item.id,
    name: item.name,
    letter_type: item.letter_type,
    code: item.code,
    unit_code: "II.3.AU-{ESELON}/FH",
    problem_code: item.problem_code,
    echelon_code: "1",
    pattern: "{NO:3}/{KODE}/{UNIT}/{MASALAH}/{TAHUN}",
    next_number: 1,
    start_number: 1,
    reset_period: "yearly" as const,
    last_period_key: "",
    is_active: true,
  })),
  ...UMK_PROBLEM_CODES.map((problem) => ({
    id: `umum-${problem.code.toLowerCase()}`,
    name: `Surat ${problem.label}`,
    letter_type: `Surat ${problem.label}`,
    code: problem.code,
    unit_code: "II.3.AU-{ESELON}/FH",
    problem_code: problem.code,
    echelon_code: "1",
    pattern: "{NO:3}/{UNIT}/{KODE}/{TAHUN}",
    next_number: 1,
    start_number: 1,
    reset_period: "yearly" as const,
    last_period_key: "",
    is_active: true,
  })),
];

const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export function getWitaDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Makassar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const find = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: find("year") || date.getUTCFullYear(),
    month: find("month") || date.getUTCMonth() + 1,
    day: find("day") || date.getUTCDate(),
  };
}

export function toRomanMonth(month1to12: number): string {
  return ROMAN_MONTHS[month1to12 - 1] ?? "I";
}

export function resolvePeriodKey(
  resetPeriod: OutgoingResetPeriod,
  date: Date = new Date(),
): string {
  if (resetPeriod === "never") return "";
  const { year, month } = getWitaDateParts(date);
  if (resetPeriod === "monthly") {
    return `${year}-${String(month).padStart(2, "0")}`;
  }
  return String(year);
}

export function effectiveNextNumber(
  scheme: Pick<OutgoingNumberingScheme, "next_number" | "reset_period" | "last_period_key">,
  date: Date = new Date(),
): number {
  if (scheme.reset_period === "never") return Math.max(1, scheme.next_number);
  const currentKey = resolvePeriodKey(scheme.reset_period, date);
  if (scheme.last_period_key && scheme.last_period_key !== currentKey) {
    return 1;
  }
  return Math.max(1, scheme.next_number);
}

export function applySchemeStartNumber<
  T extends Pick<OutgoingNumberingScheme, "next_number" | "reset_period" | "last_period_key"> & {
    start_number?: number | undefined;
  },
>(scheme: T, startNumber: number, date: Date = new Date()): T {
  const safeStart = Math.min(999999, Math.max(1, Math.trunc(Number(startNumber) || 1)));
  return {
    ...scheme,
    start_number: safeStart,
    next_number: safeStart,
    last_period_key: resolvePeriodKey(scheme.reset_period, date),
  };
}

export type OutgoingNumberFormatOverrides = {
  problem_code?: string | undefined;
  echelon_code?: string | undefined;
};

export function formatOutgoingNumber(
  scheme: Pick<OutgoingNumberingScheme, "pattern" | "code" | "unit_code"> & {
    problem_code?: string | undefined;
    echelon_code?: string | undefined;
  },
  sequenceNumber: number,
  date: Date = new Date(),
  overrides?: OutgoingNumberFormatOverrides,
): string {
  const { year, month } = getWitaDateParts(date);
  const monthPadded = String(month).padStart(2, "0");
  const romanMonth = toRomanMonth(month);
  const echelon = (overrides?.echelon_code ?? scheme.echelon_code ?? "1").trim() || "1";
  const problem = (overrides?.problem_code ?? scheme.problem_code ?? "A").trim() || "A";
  const resolvedUnit = scheme.unit_code.trim().replace(/\{ESELON\}/g, echelon);
  return scheme.pattern
    .replace(/\{NO(?::(\d+))?\}/g, (_match, widthStr?: string) => {
      const width = widthStr ? Math.min(8, Math.max(1, Number(widthStr))) : 1;
      return String(Math.max(1, sequenceNumber)).padStart(width, "0");
    })
    .replace(/\{KODE\}/g, scheme.code.trim())
    .replace(/\{UNIT\}/g, resolvedUnit)
    .replace(/\{ESELON\}/g, echelon)
    .replace(/\{MASALAH\}/g, problem)
    .replace(/\{BULAN\}/g, monthPadded)
    .replace(/\{ROMAWI_BULAN\}/g, romanMonth)
    .replace(/\{TAHUN\}/g, String(year));
}

export function previewNextOutgoingNumber(
  scheme: OutgoingNumberingScheme,
  date: Date = new Date(),
  overrides?: OutgoingNumberFormatOverrides,
): string {
  return formatOutgoingNumber(scheme, effectiveNextNumber(scheme, date), date, overrides);
}

export function normalizeConfiguredFields(raw: unknown): ConfiguredTemplateField[] {
  if (!Array.isArray(raw)) return [];
  const parsed: ConfiguredTemplateField[] = [];
  for (const item of raw) {
    const res = configuredTemplateFieldSchema.safeParse(item);
    if (res.success) parsed.push(res.data);
  }
  return parsed;
}

export function validateTemplateAnswers(
  fields: ConfiguredTemplateField[],
  answers: Record<string, string>,
): Record<string, string> {
  const cleaned: Record<string, string> = {};
  const enabledFields = fields.filter((field) => field.enabled !== false);
  const fieldByKey = new Map(enabledFields.map((field) => [field.key, field]));

  for (const field of enabledFields) {
    const rawVal = (answers[field.key] ?? "").trim();
    if (field.required && !rawVal) {
      throw new Error(`Kolom "${field.label}" wajib diisi sesuai template.`);
    }
    if (rawVal) {
      if (field.type === "number" && Number.isNaN(Number(rawVal))) {
        throw new Error(`Kolom "${field.label}" harus berupa angka.`);
      }
      if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(rawVal)) {
        throw new Error(`Kolom "${field.label}" harus berupa tanggal yang valid.`);
      }
      if (
        field.type === "select" &&
        field.options &&
        field.options.length > 0 &&
        !field.options.includes(rawVal)
      ) {
        throw new Error(`Pilihan untuk kolom "${field.label}" tidak valid.`);
      }
    }
    cleaned[field.key] = answers[field.key] ?? "";
  }

  // Keep any extra values already attached to historical records without dropping data
  for (const [key, val] of Object.entries(answers)) {
    if (!fieldByKey.has(key) && typeof val === "string") {
      cleaned[key] = val;
    }
  }

  return cleaned;
}
