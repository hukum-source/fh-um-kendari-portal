import { z } from "zod";
import { extractAllPlaceholderKeys, type TemplateField } from "./letter-template";
import {
  configuredTemplateFieldSchema,
  type ConfiguredTemplateField,
} from "./outgoing-letter-config";

export const suketIssuanceModeSchema = z.enum(["automatic", "admin_verification"]);
export type SuketIssuanceMode = z.infer<typeof suketIssuanceModeSchema>;

export const DEFAULT_SUKET_EXTRA_FIELDS: ConfiguredTemplateField[] = [
  {
    key: "keperluan",
    label: "Keperluan pengajuan surat",
    type: "textarea",
    required: true,
    options: [],
    enabled: true,
    helpText: "Contoh: Persyaratan beasiswa, tunjangan orang tua, atau administrasi magang.",
  },
];

export const activeLetterSettingsSchema = z.object({
  enabled: z.boolean(),
  template_id: z.string().uuid().nullable(),
  issuance_mode: suketIssuanceModeSchema.optional().default("automatic"),
  numbering_scheme_id: z.string().trim().max(80).nullable().optional().default(null),
  number_prefix: z
    .string()
    .trim()
    .max(60)
    .regex(
      /^[A-Za-z0-9\s/_.-]*$/,
      "Awalan nomor surat hanya boleh berisi huruf, angka, spasi, /, _, ., atau -.",
    ),
  signer_name: z.string().trim().max(200),
  signer_title: z.string().trim().max(200),
  signer_nip: z.string().trim().max(80).optional().default(""),
  signer_rank: z.string().trim().max(160).optional().default(""),
  signer_signature_note: z
    .string()
    .trim()
    .max(240)
    .optional()
    .default("Ditandatangani secara resmi oleh pejabat berwenang"),
  issue_city: z.string().trim().max(100).optional().default("Kendari"),
  default_faculty: z.string().trim().max(160).optional().default("Fakultas Hukum"),
  default_academic_year: z.string().trim().max(40).optional().default(""),
  default_academic_status: z.string().trim().max(80).optional().default("Aktif Kuliah"),
  requirements_text: z.string().trim().max(4000).optional().default(""),
  attachment_required: z.boolean().optional().default(false),
  attachment_label: z.string().trim().max(160).optional().default("Dokumen pendukung (opsional)"),
  extra_fields: z
    .array(configuredTemplateFieldSchema)
    .max(30)
    .optional()
    .default(DEFAULT_SUKET_EXTRA_FIELDS),
});

export type ActiveLetterSettings = z.infer<typeof activeLetterSettingsSchema>;

export function parseActiveLetterSettings(input: unknown): ActiveLetterSettings {
  const parsed = activeLetterSettingsSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Pengaturan Suket Aktif tidak valid.");
  }
  return parsed.data;
}

export const emptyActiveLetterSettings: ActiveLetterSettings = {
  enabled: false,
  template_id: null,
  issuance_mode: "automatic",
  numbering_scheme_id: null,
  number_prefix: "",
  signer_name: "",
  signer_title: "",
  signer_nip: "",
  signer_rank: "",
  signer_signature_note: "Ditandatangani secara resmi oleh pejabat berwenang",
  issue_city: "Kendari",
  default_faculty: "Fakultas Hukum",
  default_academic_year: "",
  default_academic_status: "Aktif Kuliah",
  requirements_text: "",
  attachment_required: false,
  attachment_label: "Dokumen pendukung (opsional)",
  extra_fields: DEFAULT_SUKET_EXTRA_FIELDS,
};

export const activeLetterInputSchema = z
  .object({
    request_id: z.string().uuid(),
    answers: z
      .record(z.string().max(60), z.string().trim().max(5000))
      .refine((v) => Object.keys(v).length <= 80),
    attachment_path: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export const reviseLetterInputSchema = z
  .object({
    id: z.string().uuid(),
    answers: z
      .record(z.string().max(60), z.string().trim().max(5000))
      .refine((v) => Object.keys(v).length <= 80),
    attachment_path: z.string().trim().max(300).nullable().optional(),
  })
  .strict();

export const identityKeys = [
  "nama",
  "nama_mahasiswa",
  "nama_lengkap",
  "nim",
  "program_studi",
  "fakultas",
  "universitas",
  "status_akademik",
];

export type SuketPlaceholderCategory = "surat" | "mahasiswa" | "pejabat" | "pengajuan";

export type SuketPlaceholderDefinition = {
  key: string;
  label: string;
  description: string;
  source: string;
  category: SuketPlaceholderCategory;
};

export const SUKET_PLACEHOLDER_DICTIONARY: ReadonlyArray<SuketPlaceholderDefinition> = [
  {
    key: "nomor_surat",
    label: "Nomor Surat",
    description: "Nomor surat resmi yang dihasilkan otomatis oleh sistem penomoran surat keluar.",
    source: "Manajemen Penomoran Surat Keluar",
    category: "surat",
  },
  {
    key: "tanggal_surat",
    label: "Tanggal Surat",
    description: "Tanggal penerbitan surat dalam format resmi Indonesia (mis. 7 Desember 2026).",
    source: "Tanggal sistem saat surat diterbitkan (WITA)",
    category: "surat",
  },
  {
    key: "tanggal",
    label: "Tanggal (Alias)",
    description: "Alias untuk tanggal penerbitan surat.",
    source: "Tanggal sistem saat surat diterbitkan (WITA)",
    category: "surat",
  },
  {
    key: "tempat_surat",
    label: "Tempat Terbit Surat",
    description: "Nama kota penerbitan surat (default: Kendari).",
    source: "Pengaturan Pejabat & Penerbitan",
    category: "surat",
  },
  {
    key: "jenis_surat",
    label: "Jenis Surat",
    description: "Nama jenis surat (Surat Keterangan Aktif Kuliah).",
    source: "Skema penomoran / pengaturan layanan",
    category: "surat",
  },
  {
    key: "perihal",
    label: "Perihal Surat",
    description: "Perihal surat resmi.",
    source: "Pengaturan layanan",
    category: "surat",
  },
  {
    key: "kode_verifikasi",
    label: "Kode Verifikasi",
    description: "Kode unik verifikasi keaslian surat.",
    source: "Otomatis per penerbitan surat",
    category: "surat",
  },
  {
    key: "url_verifikasi",
    label: "Tautan Verifikasi",
    description: "URL halaman verifikasi keaslian surat (/verifikasi-surat/...).",
    source: "Otomatis per penerbitan surat",
    category: "surat",
  },
  {
    key: "nama",
    label: "Nama Lengkap Mahasiswa",
    description: "Nama lengkap mahasiswa sesuai data akademik portal.",
    source: "Profil Mahasiswa (profiles.display_name)",
    category: "mahasiswa",
  },
  {
    key: "nama_mahasiswa",
    label: "Nama Mahasiswa (Alias)",
    description: "Alias nama lengkap mahasiswa.",
    source: "Profil Mahasiswa (profiles.display_name)",
    category: "mahasiswa",
  },
  {
    key: "nama_lengkap",
    label: "Nama Lengkap (Alias)",
    description: "Alias nama lengkap mahasiswa.",
    source: "Profil Mahasiswa (profiles.display_name)",
    category: "mahasiswa",
  },
  {
    key: "nim",
    label: "NIM",
    description: "Nomor Induk Mahasiswa yang tersimpan pada profil.",
    source: "Profil Mahasiswa (profiles.nim)",
    category: "mahasiswa",
  },
  {
    key: "program_studi",
    label: "Program Studi",
    description: "Nama program studi tempat mahasiswa terdaftar.",
    source: "Profil Mahasiswa (study_programs.name)",
    category: "mahasiswa",
  },
  {
    key: "fakultas",
    label: "Fakultas",
    description: "Nama fakultas (default: Fakultas Hukum).",
    source: "Pengaturan Fakultas / Identitas Portal",
    category: "mahasiswa",
  },
  {
    key: "universitas",
    label: "Universitas",
    description: "Nama universitas (Universitas Muhammadiyah Kendari).",
    source: "Identitas Portal",
    category: "mahasiswa",
  },
  {
    key: "semester",
    label: "Semester",
    description:
      "Semester berjalan mahasiswa (otomatis dari profil jika tersedia, atau diisi mahasiswa).",
    source: "Profil Mahasiswa / Input Pengajuan",
    category: "mahasiswa",
  },
  {
    key: "status_akademik",
    label: "Status Akademik",
    description: "Status keaktifan mahasiswa (default: Aktif Kuliah).",
    source: "Pengaturan Layanan / Profil Mahasiswa",
    category: "mahasiswa",
  },
  {
    key: "tahun_akademik",
    label: "Tahun Akademik",
    description: "Tahun akademik berjalan (mis. 2026/2027).",
    source: "Pengaturan Tahun Akademik / Input Pengajuan",
    category: "mahasiswa",
  },
  {
    key: "tempat_lahir",
    label: "Tempat Lahir Mahasiswa",
    description:
      "Kota atau kabupaten tempat lahir mahasiswa (otomatis jika tersedia di profil, atau diisi mahasiswa saat pengajuan).",
    source: "Profil Mahasiswa / Input Pengajuan",
    category: "mahasiswa",
  },
  {
    key: "tanggal_lahir",
    label: "Tanggal Lahir Mahasiswa",
    description:
      "Tanggal lahir mahasiswa dalam format resmi Indonesia (otomatis jika tersedia di profil, atau diisi mahasiswa saat pengajuan).",
    source: "Profil Mahasiswa / Input Pengajuan",
    category: "mahasiswa",
  },
  {
    key: "keperluan",
    label: "Keperluan Pengajuan",
    description: "Alasan atau tujuan pengajuan surat dari mahasiswa.",
    source: "Input Mahasiswa saat pengajuan",
    category: "pengajuan",
  },
  {
    key: "nama_pejabat",
    label: "Nama Pejabat Penandatangan",
    description: "Nama lengkap pejabat yang mengesahkan surat.",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
  {
    key: "penandatangan",
    label: "Penandatangan (Alias)",
    description: "Alias nama pejabat penandatangan.",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
  {
    key: "jabatan_pejabat",
    label: "Jabatan Pejabat",
    description: "Jabatan resmi pejabat penandatangan (mis. Dekan Fakultas Hukum).",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
  {
    key: "jabatan_penandatangan",
    label: "Jabatan Penandatangan (Alias)",
    description: "Alias jabatan pejabat penandatangan.",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
  {
    key: "nip_pejabat",
    label: "NIP / NIDN / NBM Pejabat",
    description: "Nomor induk kepegawaian pejabat penandatangan.",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
  {
    key: "nidn_pejabat",
    label: "NIDN Pejabat",
    description: "Nomor Induk Dosen Nasional (NIDN) atau NIP/NBM pejabat penandatangan.",
    source: "Pengaturan Pejabat Penandatangan (kolom NIP/NIDN/NBM)",
    category: "pejabat",
  },
  {
    key: "pangkat_pejabat",
    label: "Pangkat / Golongan Pejabat",
    description: "Pangkat atau golongan pejabat penandatangan.",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
  {
    key: "tanda_tangan_pejabat",
    label: "Keterangan Tanda Tangan Pejabat",
    description: "Teks keterangan pengesahan atau stempel/tanda tangan pejabat.",
    source: "Pengaturan Pejabat Penandatangan",
    category: "pejabat",
  },
];

const KNOWN_DICTIONARY_KEYS = new Set(SUKET_PLACEHOLDER_DICTIONARY.map((d) => d.key));

export type SuketPlaceholderDiagnostics = {
  allKeys: string[];
  knownKeys: string[];
  extraFieldKeys: string[];
  unknownKeys: string[];
  missingDataWarnings: string[];
};

export function analyzeSuketPlaceholders(
  buffer: ArrayBuffer,
  settings?: Partial<ActiveLetterSettings> | null,
  configuredExtraFields?: ReadonlyArray<Pick<ConfiguredTemplateField, "key" | "label" | "enabled">>,
): SuketPlaceholderDiagnostics {
  const allKeys = extractAllPlaceholderKeys(buffer);
  const extraKeys = new Set(
    (configuredExtraFields ?? settings?.extra_fields ?? DEFAULT_SUKET_EXTRA_FIELDS)
      .filter((f) => f.enabled !== false)
      .map((f) => f.key),
  );

  const knownKeys: string[] = [];
  const extraFieldKeys: string[] = [];
  const unknownKeys: string[] = [];

  for (const key of allKeys) {
    if (KNOWN_DICTIONARY_KEYS.has(key)) {
      knownKeys.push(key);
    } else if (extraKeys.has(key)) {
      extraFieldKeys.push(key);
    } else {
      unknownKeys.push(key);
    }
  }

  const missingDataWarnings: string[] = [];
  if (unknownKeys.length > 0) {
    missingDataWarnings.push(
      `Placeholder tidak dikenali dan tidak memiliki sumber data: ${unknownKeys
        .map((k) => `{{${k}}}`)
        .join(", ")}.`,
    );
  }

  if (settings) {
    const usesNumber = allKeys.includes("nomor_surat");
    if (usesNumber && !settings.numbering_scheme_id && !settings.number_prefix?.trim()) {
      missingDataWarnings.push(
        "Template memuat {{nomor_surat}}, namun skema penomoran surat keluar belum dipilih.",
      );
    }
    const usesSignerName = allKeys.includes("nama_pejabat") || allKeys.includes("penandatangan");
    if (usesSignerName && !settings.signer_name?.trim()) {
      missingDataWarnings.push(
        "Template memuat {{nama_pejabat}} / {{penandatangan}}, namun nama pejabat belum diisi.",
      );
    }
    const usesSignerTitle =
      allKeys.includes("jabatan_pejabat") || allKeys.includes("jabatan_penandatangan");
    if (usesSignerTitle && !settings.signer_title?.trim()) {
      missingDataWarnings.push(
        "Template memuat {{jabatan_pejabat}} / {{jabatan_penandatangan}}, namun jabatan pejabat belum diisi.",
      );
    }
    if (
      (allKeys.includes("nip_pejabat") || allKeys.includes("nidn_pejabat")) &&
      !settings.signer_nip?.trim()
    ) {
      missingDataWarnings.push(
        "Template memuat {{nip_pejabat}} / {{nidn_pejabat}}, namun NIP/NIDN pejabat belum diisi pada pengaturan penandatangan.",
      );
    }
    if (allKeys.includes("pangkat_pejabat") && !settings.signer_rank?.trim()) {
      missingDataWarnings.push(
        "Template memuat {{pangkat_pejabat}}, namun pangkat/golongan pejabat belum diisi.",
      );
    }
  }

  return {
    allKeys,
    knownKeys,
    extraFieldKeys,
    unknownKeys,
    missingDataWarnings,
  };
}

export function studentLetterFields(fields: TemplateField[]) {
  return fields.filter((f) => !identityKeys.includes(f.key));
}

export type SuketFormFieldSpec = {
  key: string;
  label: string;
  type: "text" | "textarea" | "date" | "number" | "select";
  required: boolean;
  options: string[];
  helpText: string;
};

/**
 * Resolves only the additional fields that the student still needs to fill in.
 * Auto-populated profile fields (nama, nim, prodi, fakultas, and semester/tahun_akademik when present)
 * are never requested again.
 */
export function resolveStudentSubmissionFields(options: {
  templateFields: TemplateField[];
  settings: ActiveLetterSettings;
  identity: {
    semester?: number | string | null;
    academicYear?: string | null;
    birthPlace?: string | null;
    birthDate?: string | null;
  };
}): SuketFormFieldSpec[] {
  const hasSemester = Boolean(String(options.identity.semester ?? "").trim());
  const hasAcademicYear = Boolean(
    (options.identity.academicYear ?? options.settings.default_academic_year ?? "").trim(),
  );
  const hasBirthPlace = Boolean((options.identity.birthPlace ?? "").trim());
  const hasBirthDate = Boolean((options.identity.birthDate ?? "").trim());

  const byKey = new Map<string, SuketFormFieldSpec>();

  for (const extra of options.settings.extra_fields ?? []) {
    if (extra.enabled === false) continue;
    if (identityKeys.includes(extra.key)) continue;
    if (extra.key === "semester" && hasSemester) continue;
    if (extra.key === "tahun_akademik" && hasAcademicYear) continue;
    if (extra.key === "tempat_lahir" && hasBirthPlace) continue;
    if (extra.key === "tanggal_lahir" && hasBirthDate) continue;
    byKey.set(extra.key, {
      key: extra.key,
      label: extra.label,
      type: extra.type ?? "text",
      required: extra.required ?? true,
      options: extra.options ?? [],
      helpText: extra.helpText ?? "",
    });
  }

  for (const field of studentLetterFields(options.templateFields)) {
    if (field.key === "semester" && hasSemester) continue;
    if (field.key === "tahun_akademik" && hasAcademicYear) continue;
    if (field.key === "tempat_lahir" && hasBirthPlace) continue;
    if (field.key === "tanggal_lahir" && hasBirthDate) continue;
    if (!byKey.has(field.key)) {
      byKey.set(field.key, {
        key: field.key,
        label:
          field.key === "tempat_lahir"
            ? "Tempat Lahir"
            : field.key === "tanggal_lahir"
              ? "Tanggal Lahir"
              : field.label,
        type:
          field.key === "keperluan" ? "textarea" : field.key === "tanggal_lahir" ? "date" : "text",
        required: true,
        options: [],
        helpText: "",
      });
    }
  }

  if (byKey.size === 0) {
    byKey.set("keperluan", {
      key: "keperluan",
      label: "Keperluan pengajuan surat",
      type: "textarea",
      required: true,
      options: [],
      helpText: "Jelaskan tujuan penggunaan Surat Keterangan Aktif Kuliah.",
    });
  }

  return [...byKey.values()];
}

export function validateStudentLetterAnswers(
  fields: Array<TemplateField | SuketFormFieldSpec>,
  answers: Record<string, string>,
) {
  const allowed = studentLetterFields(fields);
  const result: Record<string, string> = {};
  for (const field of allowed) {
    const spec = field as Partial<SuketFormFieldSpec>;
    const required = spec.required !== undefined ? spec.required : true;
    const value = answers[field.key]?.trim() ?? "";
    if (required && !value) throw new Error(`${field.label} wajib diisi.`);
    if (value.length > 5000) throw new Error(`${field.label} terlalu panjang.`);
    if (value && spec.type === "number" && Number.isNaN(Number(value))) {
      throw new Error(`${field.label} harus berupa angka.`);
    }
    if (value && spec.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new Error(`${field.label} harus berupa tanggal yang valid.`);
    }
    if (
      value &&
      spec.type === "select" &&
      spec.options &&
      spec.options.length > 0 &&
      !spec.options.includes(value)
    ) {
      throw new Error(`Pilihan untuk ${field.label} tidak valid.`);
    }
    if (value || !required) {
      result[field.key] = value;
    }
  }
  return result;
}

export type SuketStudentIdentity = {
  name: string;
  nim: string;
  program: string;
  faculty?: string;
  university?: string;
  semester?: string | number | null;
  academicYear?: string;
  academicStatus?: string;
  birthPlace?: string | null;
  birthDate?: string | null;
};

function formatIndonesianDateValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!isoMatch) return trimmed;
  const year = Number(isoMatch[1]);
  const month = Number(isoMatch[2]) - 1;
  const day = Number(isoMatch[3]);
  const dt = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(dt.getTime())) return trimmed;
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(dt);
}

export function buildStudentLetterData(
  answers: Record<string, string>,
  identity: SuketStudentIdentity,
  settings: ActiveLetterSettings,
  number: string,
  date: Date,
  letterType?: string,
  extras?: {
    verificationCode?: string;
    verificationUrl?: string;
  },
): Record<string, string> {
  if (!identity.name.trim() || !identity.nim.trim() || !identity.program.trim())
    throw new Error("Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.");

  const formattedDate = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Makassar",
  }).format(date);

  const faculty = identity.faculty?.trim() || settings.default_faculty?.trim() || "Fakultas Hukum";
  const university = identity.university?.trim() || "Universitas Muhammadiyah Kendari";
  const semesterVal =
    String(identity.semester ?? "").trim() || String(answers["semester"] ?? "").trim();
  const academicYearVal =
    identity.academicYear?.trim() ||
    String(answers["tahun_akademik"] ?? "").trim() ||
    settings.default_academic_year?.trim() ||
    "";
  const birthPlaceVal = identity.birthPlace?.trim() || String(answers["tempat_lahir"] ?? "").trim();
  const birthDateVal = formatIndonesianDateValue(
    identity.birthDate?.trim() || String(answers["tanggal_lahir"] ?? "").trim(),
  );
  const academicStatus =
    identity.academicStatus?.trim() || settings.default_academic_status?.trim() || "Aktif Kuliah";
  const purposeVal = String(
    answers["keperluan"] ?? answers["maksud"] ?? answers["tujuan"] ?? "",
  ).trim();
  const issueCity = settings.issue_city?.trim() || "Kendari";
  const signerName = settings.signer_name?.trim() || "";
  const signerTitle = settings.signer_title?.trim() || "";
  const signerNip = settings.signer_nip?.trim() || "";
  const signerRank = settings.signer_rank?.trim() || "";
  const signerSigNote =
    settings.signer_signature_note?.trim() || "Ditandatangani secara resmi oleh pejabat berwenang";

  return {
    ...answers,
    nama: identity.name,
    nama_mahasiswa: identity.name,
    nama_lengkap: identity.name,
    nim: identity.nim,
    program_studi: identity.program,
    fakultas: faculty,
    universitas: university,
    ...(semesterVal ? { semester: semesterVal } : {}),
    ...(academicYearVal ? { tahun_akademik: academicYearVal } : {}),
    ...(birthPlaceVal ? { tempat_lahir: birthPlaceVal } : {}),
    ...(birthDateVal ? { tanggal_lahir: birthDateVal } : {}),
    status_akademik: academicStatus,
    ...(purposeVal ? { keperluan: purposeVal } : {}),
    penerima: identity.name,
    nomor_surat: number,
    perihal: "Surat Keterangan Aktif Kuliah",
    jenis_surat: letterType?.trim() || "Surat Keterangan Aktif Kuliah",
    tanggal: formattedDate,
    tanggal_surat: formattedDate,
    tempat_surat: issueCity,
    kota_surat: issueCity,
    penandatangan: signerName,
    nama_pejabat: signerName,
    jabatan_penandatangan: signerTitle,
    jabatan_pejabat: signerTitle,
    nip_pejabat: signerNip,
    nidn_pejabat: signerNip,
    pangkat_pejabat: signerRank,
    tanda_tangan_pejabat: signerSigNote,
    ...(extras?.verificationCode ? { kode_verifikasi: extras.verificationCode } : {}),
    ...(extras?.verificationUrl ? { url_verifikasi: extras.verificationUrl } : {}),
  };
}
