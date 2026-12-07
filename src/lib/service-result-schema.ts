import { z } from "zod";
import { emptyActiveLetterSettings } from "./student-letter-schema";
export const resultSettingsSchema = z
  .object({
    template_id: z.string().uuid().nullable(),
    numbering_scheme_id: z.string().trim().max(80).nullable().optional().default(null),
    number_prefix: z
      .string()
      .trim()
      .max(60)
      .regex(/^[A-Za-z0-9/_.-]*$/),
    signer_name: z.string().trim().max(200),
    signer_title: z.string().trim().max(200),
    field_mapping: z.record(z.string().max(60), z.string().max(100)).default({}),
    constants: z.record(z.string().max(60), z.string().max(5000)).default({}),
  })
  .superRefine((v, ctx) => {
    if (
      v.template_id &&
      ((!v.numbering_scheme_id && !v.number_prefix) || !v.signer_name || !v.signer_title)
    ) {
      ctx.addIssue({
        code: "custom",
        message:
          "Pilih skema penomoran Manajemen Surat (atau isi awalan lama) dan penandatangan untuk template hasil.",
      });
    }
  });
export type ResultSettings = z.infer<typeof resultSettingsSchema>;
export const emptyResultSettings: ResultSettings = {
  template_id: null,
  numbering_scheme_id: null,
  number_prefix: "",
  signer_name: "",
  signer_title: "",
  field_mapping: {},
  constants: {},
};
export const resultServiceKey = z
  .string()
  .regex(/^(judul_skripsi|cek_plagiasi|validasi_jurnal|custom_[a-f0-9-]{36})$/);
export const automaticResultKeys = [
  "nama_mahasiswa",
  "nama_lengkap",
  "nim",
  "program_studi",
  "judul_artikel",
  "judul",
  "kode_pengajuan",
  "nomor_surat",
  "tanggal",
  "perihal",
  "jenis_surat",
  "penerima",
  "penandatangan",
  "jabatan_penandatangan",
  "kop_line1",
  "kop_line2",
  "kop_line3",
  "kop_address",
  "kop_contact",
];
export function resultRoute(template: unknown): "approved" | "submitted" {
  return template ? "approved" : "submitted";
}
export function mergeResultData(
  answers: Record<string, string>,
  identity: { name: string; nim: string; program: string },
  settings: ResultSettings,
  title: string,
  label: string,
  number: string,
  date: Date,
  kop: Record<string, string> = {},
): Record<string, string> {
  const mapped: Record<string, string> = { ...answers, ...settings.constants };
  for (const [key, source] of Object.entries(settings.field_mapping))
    mapped[key] = answers[source] ?? "";
  return {
    ...mapped,
    ...kop,
    nama_mahasiswa: identity.name,
    nama_lengkap: identity.name,
    nim: identity.nim,
    program_studi: identity.program,
    judul_artikel: title,
    judul: title,
    nomor_surat: number,
    kode_pengajuan: number,
    tanggal: new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeZone: "Asia/Makassar",
    }).format(date),
    perihal: label,
    jenis_surat: label,
    penerima: identity.name,
    penandatangan: settings.signer_name,
    jabatan_penandatangan: settings.signer_title,
  };
}
export const manualActiveFields = [
  { key: "semester", label: "Semester" },
  { key: "tahun_akademik", label: "Tahun akademik" },
  { key: "keperluan", label: "Keperluan" },
];
export { emptyActiveLetterSettings };
