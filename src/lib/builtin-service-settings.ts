import { z } from "zod";
import { serviceConfig, serviceKeys, type ServiceField, type ServiceKey } from "./service-config";

export const builtinSlugs: Record<ServiceKey, string> = {
  judul_skripsi: "judul-skripsi",
  cek_plagiasi: "cek-plagiasi",
  validasi_jurnal: "validasi-jurnal",
};

const descriptions: Record<ServiceKey, string> = {
  judul_skripsi: "Pengajuan dan pendaftaran judul tugas akhir atau skripsi.",
  cek_plagiasi: "Layanan pengecekan plagiasi Fakultas Hukum.",
  validasi_jurnal: "Validasi dan verifikasi publikasi jurnal ilmiah.",
};

export const builtinFieldTypes = [
  "text",
  "textarea",
  "select",
  "checkboxes",
  "date",
  "number",
  "url",
] as const;

export const builtinFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_]+$/),
  label: z.string().trim().min(1, "Judul pertanyaan wajib diisi.").max(160),
  type: z.enum(builtinFieldTypes),
  options: z
    .array(z.string().trim().min(1, "Item pilihan tidak boleh kosong.").max(160))
    .max(30)
    .optional(),
  required: z.boolean().optional(),
  max: z.number().int().min(1).max(5000).optional(),
  helpText: z.string().trim().max(300).optional(),
});

export type BuiltinField = z.infer<typeof builtinFieldSchema>;

export const builtinSettingsSchema = z
  .object({
    service: z.enum(serviceKeys),
    label: z.string().trim().min(3, "Nama layanan minimal 3 karakter.").max(160),
    description: z.string().trim().max(2000),
    enabled: z.boolean(),
    titleLabel: z.string().trim().min(1, "Label judul pengajuan wajib diisi.").max(160),
    fileLabel: z.string().trim().min(1, "Label berkas wajib diisi.").max(160),
    fileRequired: z.boolean().optional(),
    fieldLabels: z.record(z.string(), z.string().trim().min(1).max(160)),
    fields: z
      .array(builtinFieldSchema)
      .min(1, "Formulir minimal memiliki satu pertanyaan.")
      .max(40)
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.fields === undefined) {
      const keys = serviceConfig[value.service].fields.map((f) => f.key);
      if (
        Object.keys(value.fieldLabels).some((key) => !keys.includes(key)) ||
        keys.some((key) => !value.fieldLabels[key])
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Isian formulir tidak lengkap atau tidak valid.",
          path: ["fieldLabels"],
        });
      }
      return;
    }

    const seenKeys = new Set<string>();
    value.fields.forEach((field, index) => {
      if (seenKeys.has(field.key)) {
        ctx.addIssue({
          code: "custom",
          message: "Key pertanyaan tidak boleh duplikat.",
          path: ["fields", index, "key"],
        });
      }
      seenKeys.add(field.key);

      if (
        (field.type === "select" || field.type === "checkboxes") &&
        !(field.options && field.options.length > 0)
      ) {
        ctx.addIssue({
          code: "custom",
          message: `Pertanyaan "${field.label}" memerlukan minimal satu item pilihan.`,
          path: ["fields", index, "options"],
        });
      }
    });
  });

export type BuiltinSettings = z.infer<typeof builtinSettingsSchema>;

export function defaultBuiltinSettings(service: ServiceKey): BuiltinSettings {
  const config = serviceConfig[service];
  return {
    service,
    label: config.label,
    description: descriptions[service],
    enabled: true,
    titleLabel: config.titleLabel,
    fileLabel: config.fileLabel,
    fieldLabels: Object.fromEntries(config.fields.map((f) => [f.key, f.label])),
  };
}

export function resolveBuiltinSettings(service: ServiceKey, value: unknown): BuiltinSettings {
  const parsed = builtinSettingsSchema.safeParse(value);
  return parsed.success && parsed.data.service === service
    ? parsed.data
    : defaultBuiltinSettings(service);
}

export function effectiveBuiltinFields(settings: BuiltinSettings): ServiceField[] {
  if (settings.fields && settings.fields.length > 0) {
    return settings.fields.map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      ...(f.options?.length ? { options: f.options } : {}),
      required: Boolean(f.required),
      ...(f.max ? { max: f.max } : {}),
      ...(f.helpText ? { helpText: f.helpText } : {}),
    }));
  }
  return serviceConfig[settings.service].fields.map((f) => ({
    ...f,
    label: settings.fieldLabels[f.key] ?? f.label,
  }));
}

export function configuredService(settings: BuiltinSettings) {
  const config = serviceConfig[settings.service];
  return {
    ...config,
    label: settings.label,
    description: settings.description,
    titleLabel: settings.titleLabel,
    fileLabel: settings.fileLabel,
    fileRequired: settings.fileRequired ?? config.fileRequired,
    fields: effectiveBuiltinFields(settings),
  };
}

export function usesAutoTitle(service: ServiceKey, fields: readonly Pick<ServiceField, "key">[]) {
  const keys = new Set(fields.map((f) => f.key));
  if (service === "cek_plagiasi") return keys.has("plagiasi_ke") && keys.has("nama_lengkap");
  if (service === "judul_skripsi")
    return keys.has("jenis_tugas_akhir") && keys.has("nama_lengkap") && keys.has("judul_1");
  return false;
}

export function deriveBuiltinTitle(
  service: ServiceKey,
  config: { label: string; fields: readonly Pick<ServiceField, "key">[] },
  details: Record<string, string>,
  suppliedTitle: string,
) {
  if (usesAutoTitle(service, config.fields)) {
    if (service === "cek_plagiasi") {
      return `Cek Plagiasi ke-${details["plagiasi_ke"]} - ${details["nama_lengkap"]}`;
    }
    if (service === "judul_skripsi") {
      return `Pendaftaran ${details["jenis_tugas_akhir"]} - ${details["nama_lengkap"]}: ${details["judul_1"]}`;
    }
  }
  const cleanTitle = suppliedTitle.trim();
  if (cleanTitle) return cleanTitle;
  const firstValue = config.fields
    .map((f) => (details[f.key] ?? "").trim())
    .find((val) => val.length >= 3);
  return firstValue || config.label;
}
