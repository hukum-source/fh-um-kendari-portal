import { z } from "zod";
import type { TemplateField } from "./letter-template";
import {
  normalizeConfiguredFields,
  validateTemplateAnswers,
  type ConfiguredTemplateField,
} from "./outgoing-letter-config";

export const activeLetterSettingsSchema = z
  .object({
    enabled: z.boolean(),
    template_id: z.string().uuid().nullable(),
    numbering_scheme_id: z.string().trim().max(80).nullable().optional().default(null),
    number_prefix: z
      .string()
      .trim()
      .max(60)
      .regex(/^[A-Za-z0-9/_.-]*$/),
    signer_name: z.string().trim().max(200),
    signer_title: z.string().trim().max(200),
  })
  .superRefine((v, ctx) => {
    if (
      v.template_id &&
      ((!v.number_prefix && !v.numbering_scheme_id) || !v.signer_name || !v.signer_title)
    )
      ctx.addIssue({
        code: "custom",
        message: "Isi skema/awalan nomor surat dan penandatangan untuk template hasil.",
      });
  });

export type ActiveLetterSettings = z.infer<typeof activeLetterSettingsSchema>;

export const emptyActiveLetterSettings: ActiveLetterSettings = {
  enabled: false,
  template_id: null,
  numbering_scheme_id: null,
  number_prefix: "",
  signer_name: "",
  signer_title: "",
};

export const activeLetterInputSchema = z
  .object({
    request_id: z.string().uuid(),
    answers: z
      .record(z.string().max(60), z.string().trim().max(5000))
      .refine((v) => Object.keys(v).length <= 80),
  })
  .strict();

export const identityKeys = ["nama_mahasiswa", "nama_lengkap", "nim", "program_studi"];

export function studentLetterFields(
  fields: Array<TemplateField & Partial<ConfiguredTemplateField>>,
): ConfiguredTemplateField[] {
  return normalizeConfiguredFields(
    fields.map((field) => ({ ...field, required: field.required ?? true })),
  ).filter((field) => !identityKeys.includes(field.key) && field.enabled);
}

export function validateStudentLetterAnswers(
  fields: Array<TemplateField & Partial<ConfiguredTemplateField>>,
  answers: Record<string, string>,
) {
  const allowed = studentLetterFields(fields);
  const validated = validateTemplateAnswers(allowed, answers);
  // Only accept configured template fields; identity and system placeholders are server-owned.
  return Object.fromEntries(allowed.map((field) => [field.key, validated[field.key] ?? ""]));
}

export function buildStudentLetterData(
  answers: Record<string, string>,
  identity: { name: string; nim: string; program: string },
  settings: ActiveLetterSettings,
  number: string,
  date: Date,
  letterType?: string,
): Record<string, string> {
  if (!identity.name.trim() || !identity.nim.trim() || !identity.program.trim())
    throw new Error("Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.");
  return {
    ...answers,
    nama_mahasiswa: identity.name,
    nama_lengkap: identity.name,
    nim: identity.nim,
    program_studi: identity.program,
    penerima: identity.name,
    nomor_surat: number,
    perihal: "Surat Keterangan Aktif Kuliah",
    jenis_surat: letterType?.trim() || "Surat Keterangan Aktif Kuliah",
    tanggal: new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeZone: "Asia/Makassar",
    }).format(date),
    penandatangan: settings.signer_name,
    jabatan_penandatangan: settings.signer_title,
  };
}
