import { z } from "zod";
import { SUKET_PROFILE_KEYS, autoFields, type TemplateField } from "./letter-template";

export const suketIssuanceModeSchema = z.enum(["automatic", "admin_verification"]);
export type SuketIssuanceMode = z.infer<typeof suketIssuanceModeSchema>;

export const activeLetterSettingsSchema = z
  .object({
    enabled: z.boolean(),
    issuance_mode: suketIssuanceModeSchema.optional().default("automatic"),
    template_id: z.string().uuid().nullable(),
    template_version_id: z.string().uuid().nullable().optional().default(null),
    numbering_scheme_id: z.string().trim().max(80).nullable().optional().default(null),
    number_prefix: z
      .string()
      .trim()
      .max(60)
      .regex(/^[A-Za-z0-9/_.-]*$/),
    signer_name: z.string().trim().max(200),
    signer_title: z.string().trim().max(200),
    signer_nip: z.string().trim().max(80).optional().default(""),
    signer_rank: z.string().trim().max(120).optional().default(""),
    signer_signature_note: z.string().trim().max(300).optional().default(""),
    requirements_text: z.string().trim().max(3000).optional().default(""),
    faculty_name: z
      .string()
      .trim()
      .max(200)
      .optional()
      .default("Fakultas Hukum Universitas Muhammadiyah Kendari"),
    default_academic_year: z.string().trim().max(40).optional().default(""),
  })
  .superRefine((v, ctx) => {
    if (
      v.template_id &&
      ((!v.number_prefix && !v.numbering_scheme_id) || !v.signer_name || !v.signer_title)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Isi skema/awalan nomor surat dan penandatangan untuk template hasil.",
      });
    }
  });

export type ActiveLetterSettings = z.infer<typeof activeLetterSettingsSchema>;

export const emptyActiveLetterSettings: ActiveLetterSettings = {
  enabled: false,
  issuance_mode: "automatic",
  template_id: null,
  template_version_id: null,
  numbering_scheme_id: null,
  number_prefix: "",
  signer_name: "",
  signer_title: "",
  signer_nip: "",
  signer_rank: "",
  signer_signature_note: "",
  requirements_text: "",
  faculty_name: "Fakultas Hukum Universitas Muhammadiyah Kendari",
  default_academic_year: "",
};

export const activeLetterInputSchema = z
  .object({
    request_id: z.string().uuid(),
    answers: z
      .record(z.string().max(60), z.string().trim().max(5000))
      .refine((v) => Object.keys(v).length <= 80),
  })
  .strict();

export const identityKeys = [
  ...SUKET_PROFILE_KEYS,
  ...Object.keys(autoFields),
  "kop_line1",
  "kop_line2",
  "kop_line3",
  "kop_address",
  "kop_contact",
];

export function studentLetterFields(fields: TemplateField[]) {
  return fields.filter((f) => !identityKeys.includes(f.key));
}

export function resolveStudentSuketFields(
  templateFields: TemplateField[],
  fallbackFields: TemplateField[],
  profileDefaults?: { academicYear?: string; semester?: string },
): TemplateField[] {
  const base = templateFields.length > 0 ? studentLetterFields(templateFields) : fallbackFields;
  return base.filter((f) => {
    if (f.key === "tahun_akademik" && profileDefaults?.academicYear?.trim()) return false;
    if (f.key === "semester" && profileDefaults?.semester?.trim()) return false;
    return true;
  });
}

export function validateStudentLetterAnswers(
  fields: TemplateField[],
  answers: Record<string, string>,
) {
  const allowed = studentLetterFields(fields);
  const result: Record<string, string> = {};
  for (const field of allowed) {
    const value = answers[field.key]?.trim() ?? "";
    if (!value) throw new Error(`${field.label} wajib diisi.`);
    if (value.length > 5000) throw new Error(`${field.label} terlalu panjang.`);
    result[field.key] = value;
  }
  return result;
}

export function buildStudentLetterData(
  answers: Record<string, string>,
  identity: {
    name: string;
    nim: string;
    program: string;
    degree?: string;
    faculty?: string;
    academicStatus?: string;
    semester?: string;
    academicYear?: string;
  },
  settings: ActiveLetterSettings,
  number: string,
  date: Date,
  letterType?: string,
  extra?: {
    verificationCode?: string;
    verificationUrl?: string;
    kop?: Record<string, string>;
  },
): Record<string, string> {
  if (!identity.name.trim() || !identity.nim.trim() || !identity.program.trim()) {
    throw new Error("Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.");
  }

  const formattedDate = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(date);
  const resolvedFaculty =
    identity.faculty?.trim() ||
    settings.faculty_name?.trim() ||
    "Fakultas Hukum Universitas Muhammadiyah Kendari";
  const resolvedSemester = answers["semester"]?.trim() || identity.semester?.trim() || "";
  const resolvedAcademicYear =
    answers["tahun_akademik"]?.trim() ||
    identity.academicYear?.trim() ||
    settings.default_academic_year?.trim() ||
    "";
  const resolvedPurpose =
    answers["keperluan"]?.trim() || answers["maksud"]?.trim() || answers["tujuan"]?.trim() || "";
  const resolvedAcademicStatus = identity.academicStatus?.trim() || "Aktif Kuliah";

  return {
    ...answers,
    ...(extra?.kop ?? {}),
    nama: identity.name,
    nama_mahasiswa: identity.name,
    nama_lengkap: identity.name,
    nim: identity.nim,
    program_studi: identity.program,
    prodi: identity.program,
    jenjang: identity.degree?.trim() || "",
    fakultas: resolvedFaculty,
    status_akademik: resolvedAcademicStatus,
    ...(resolvedSemester ? { semester: resolvedSemester } : {}),
    ...(resolvedAcademicYear ? { tahun_akademik: resolvedAcademicYear } : {}),
    ...(resolvedPurpose
      ? { keperluan: resolvedPurpose, maksud: resolvedPurpose, tujuan: resolvedPurpose }
      : {}),
    penerima: identity.name,
    nomor_surat: number,
    perihal: "Surat Keterangan Aktif Kuliah",
    jenis_surat: letterType?.trim() || "Surat Keterangan Aktif Kuliah",
    tanggal: formattedDate,
    tanggal_surat: formattedDate,
    penandatangan: settings.signer_name,
    nama_pejabat: settings.signer_name,
    jabatan_penandatangan: settings.signer_title,
    jabatan_pejabat: settings.signer_title,
    nip_pejabat: settings.signer_nip || "",
    pangkat_pejabat: settings.signer_rank || "",
    catatan_ttd: settings.signer_signature_note || "",
    ...(extra?.verificationCode ? { kode_verifikasi: extra.verificationCode } : {}),
    ...(extra?.verificationUrl ? { url_verifikasi: extra.verificationUrl } : {}),
  };
}
