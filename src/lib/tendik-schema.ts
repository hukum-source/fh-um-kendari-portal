import { z } from "zod";
import type { Tables } from "@/integrations/supabase/types";
import { isPrivateProfilePhoto } from "./profile-photo";
export type TendikProfile = Tables<"tendik_profiles">;
export const tendikCategories = [
  { key: "certification", label: "Sertifikasi" },
  { key: "award", label: "Penghargaan" },
  { key: "external_education", label: "Pendidikan Eksternal" },
  { key: "training", label: "Pelatihan" },
  { key: "other", label: "Lainnya" },
] as const;
export const tendikRecordSchema = z.object({
  id: z.string().uuid(),
  category: z.enum(["certification", "award", "external_education", "training", "other"]),
  title: z.string().trim().min(1, "Nama kegiatan wajib diisi.").max(300),
  institution: z.string().trim().max(300),
  year: z
    .string()
    .trim()
    .regex(/^\d{4}$|^$/, "Tahun harus berisi empat angka."),
  notes: z.string().trim().max(2000),
});
export type TendikRecord = z.infer<typeof tendikRecordSchema>;
export function readTendikRecords(value: unknown): TendikRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = tendikRecordSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}
export const tendikSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  full_name: z.string().trim().min(1).max(200),
  position: z.string().trim().max(200),
  unit: z.string().trim().max(200),
  education: z.string().trim().max(300),
  bio: z.string().max(10000),
  photo_url: z
    .string()
    .max(2000)
    .nullable()
    .refine(
      (v) =>
        !v ||
        /^https:\/\//.test(v) ||
        /^\/(?:api\/public\/)?media\//.test(v) ||
        isPrivateProfilePhoto(v),
      "Alamat foto tidak valid.",
    ),
  is_published: z.boolean(),
  career_records: z.array(tendikRecordSchema).default([]),
});
export type TendikDraft = z.infer<typeof tendikSchema>;
export function canManageTendik(roles: readonly string[]) {
  return roles.includes("admin") || roles.includes("super_admin");
}
