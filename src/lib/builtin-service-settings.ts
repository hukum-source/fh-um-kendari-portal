import { z } from "zod";
import { serviceConfig, serviceKeys, type ServiceKey } from "./service-config";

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
export const builtinSettingsSchema = z
  .object({
    service: z.enum(serviceKeys),
    label: z.string().trim().min(3).max(160),
    description: z.string().trim().max(2000),
    enabled: z.boolean(),
    titleLabel: z.string().trim().min(1).max(160),
    fileLabel: z.string().trim().min(1).max(160),
    fieldLabels: z.record(z.string(), z.string().trim().min(1).max(160)),
  })
  .superRefine((value, ctx) => {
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
export function configuredService(settings: BuiltinSettings) {
  const config = serviceConfig[settings.service];
  return {
    ...config,
    label: settings.label,
    titleLabel: settings.titleLabel,
    fileLabel: settings.fileLabel,
    fields: config.fields.map((f) => ({ ...f, label: settings.fieldLabels[f.key] ?? f.label })),
  };
}
