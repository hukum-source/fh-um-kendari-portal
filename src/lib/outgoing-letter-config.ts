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

export const outgoingResetPeriodSchema = z.enum(["yearly", "monthly", "never"]);
export type OutgoingResetPeriod = z.infer<typeof outgoingResetPeriodSchema>;

export const outgoingNumberingSchemeSchema = z.object({
  id: z.string().trim().min(1, "ID penomoran wajib diisi.").max(80),
  name: z.string().trim().min(2, "Nama penomoran minimal 2 karakter.").max(120),
  letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
  code: z.string().trim().min(1, "Kode klasifikasi wajib diisi.").max(32),
  unit_code: z.string().trim().min(1, "Kode unit wajib diisi.").max(40).default("FH-UMK"),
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
  reset_period: outgoingResetPeriodSchema.default("yearly"),
  last_period_key: z.string().trim().max(20).optional().default(""),
  is_active: z.boolean().default(true),
});
export type OutgoingNumberingScheme = z.infer<typeof outgoingNumberingSchemeSchema>;

export const outgoingNumberingSchemesListSchema = z.array(outgoingNumberingSchemeSchema).max(50);

export const DEFAULT_OUTGOING_NUMBERING_SCHEMES: OutgoingNumberingScheme[] = [
  {
    id: "surat-keterangan",
    name: "Penomoran Surat Keterangan",
    letter_type: "Surat Keterangan",
    code: "SK",
    unit_code: "FH-UMK",
    pattern: "{NO:3}/{KODE}/{UNIT}/{ROMAWI_BULAN}/{TAHUN}",
    next_number: 1,
    reset_period: "yearly",
    last_period_key: "",
    is_active: true,
  },
  {
    id: "surat-tugas",
    name: "Penomoran Surat Tugas",
    letter_type: "Surat Tugas",
    code: "ST",
    unit_code: "FH-UMK",
    pattern: "{NO:3}/{KODE}/{UNIT}/{ROMAWI_BULAN}/{TAHUN}",
    next_number: 1,
    reset_period: "yearly",
    last_period_key: "",
    is_active: true,
  },
  {
    id: "surat-keputusan",
    name: "Penomoran Surat Keputusan",
    letter_type: "Surat Keputusan",
    code: "Kep",
    unit_code: "FH-UMK",
    pattern: "{NO:3}/{KODE}/{UNIT}/{ROMAWI_BULAN}/{TAHUN}",
    next_number: 1,
    reset_period: "yearly",
    last_period_key: "",
    is_active: true,
  },
  {
    id: "surat-undangan",
    name: "Penomoran Surat Undangan",
    letter_type: "Surat Undangan",
    code: "UND",
    unit_code: "FH-UMK",
    pattern: "{NO:3}/{KODE}/{UNIT}/{ROMAWI_BULAN}/{TAHUN}",
    next_number: 1,
    reset_period: "yearly",
    last_period_key: "",
    is_active: true,
  },
  {
    id: "surat-permohonan",
    name: "Penomoran Surat Permohonan",
    letter_type: "Surat Permohonan",
    code: "SP",
    unit_code: "FH-UMK",
    pattern: "{NO:3}/{KODE}/{UNIT}/{ROMAWI_BULAN}/{TAHUN}",
    next_number: 1,
    reset_period: "yearly",
    last_period_key: "",
    is_active: true,
  },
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

export function formatOutgoingNumber(
  scheme: Pick<OutgoingNumberingScheme, "pattern" | "code" | "unit_code">,
  sequenceNumber: number,
  date: Date = new Date(),
): string {
  const { year, month } = getWitaDateParts(date);
  const monthPadded = String(month).padStart(2, "0");
  const romanMonth = toRomanMonth(month);
  return scheme.pattern
    .replace(/\{NO(?::(\d+))?\}/g, (_match, widthStr?: string) => {
      const width = widthStr ? Math.min(8, Math.max(1, Number(widthStr))) : 1;
      return String(Math.max(1, sequenceNumber)).padStart(width, "0");
    })
    .replace(/\{KODE\}/g, scheme.code.trim())
    .replace(/\{UNIT\}/g, scheme.unit_code.trim())
    .replace(/\{BULAN\}/g, monthPadded)
    .replace(/\{ROMAWI_BULAN\}/g, romanMonth)
    .replace(/\{TAHUN\}/g, String(year));
}

export function previewNextOutgoingNumber(
  scheme: OutgoingNumberingScheme,
  date: Date = new Date(),
): string {
  return formatOutgoingNumber(scheme, effectiveNextNumber(scheme, date), date);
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
