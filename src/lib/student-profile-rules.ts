import { z } from "zod";
import { resolvePortalRole, type PortalRole } from "./access-rules";
import { isPrivateProfilePhoto } from "./profile-photo";

export function canUserEditOwnDisplayName(roles: readonly PortalRole[]): boolean {
  const role = resolvePortalRole(roles);
  return role !== "student";
}

export function canManageStudentIdentity(role: PortalRole | null): boolean {
  return role === "admin" || role === "super_admin";
}

export const studentSemesterSchema = z.union([z.number().int().min(1).max(14), z.null()]);

export function normalizeStudentSemester(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isInteger(num) || num < 1 || num > 14) return null;
  return num;
}

export const updateMyProfileSchema = z.object({
  display_name: z.string().trim().max(120).optional(),
  username: z
    .string()
    .trim()
    .max(40)
    .regex(/^[a-zA-Z0-9._-]*$/)
    .nullable(),
  bio: z.string().max(500),
  study_program_id: z.string().uuid().nullable(),
  semester: studentSemesterSchema.optional(),
  photo_url: z
    .string()
    .max(1000)
    .nullable()
    .refine(
      (value) =>
        !value ||
        value.startsWith("https://") ||
        /^\/(?:api\/public\/)?media\/(?:home|news|pages|banners|inline)\/[a-f0-9-]{36}\.(?:png|jpe?g|webp|gif)$/i.test(
          value,
        ) ||
        isPrivateProfilePhoto(value),
      "Foto tidak valid.",
    ),
});

export type UpdateMyProfileInput = z.infer<typeof updateMyProfileSchema>;

export function buildSelfProfileUpdate(
  roles: readonly PortalRole[],
  input: UpdateMyProfileInput,
  currentDisplayName: string,
) {
  const allowDisplayName = canUserEditOwnDisplayName(roles);
  const trimmedName = input.display_name?.trim();
  if (!allowDisplayName) {
    if (trimmedName !== undefined && trimmedName !== currentDisplayName.trim()) {
      throw new Error(
        "Nama lengkap dan NIM mahasiswa hanya dapat diubah oleh Admin atau Super Admin.",
      );
    }
    return {
      username: input.username ? input.username.toLowerCase() : null,
      bio: input.bio,
      study_program_id: input.study_program_id,
      photo_url: input.photo_url,
    };
  }
  if (!trimmedName) {
    throw new Error("Nama lengkap wajib diisi.");
  }
  return {
    display_name: trimmedName,
    username: input.username ? input.username.toLowerCase() : null,
    bio: input.bio,
    study_program_id: input.study_program_id,
    photo_url: input.photo_url,
  };
}

export const studentIdentitySchema = z.object({
  userId: z.string().uuid(),
  displayName: z.string().trim().min(1, "Nama lengkap wajib diisi.").max(150),
  nim: z
    .string()
    .trim()
    .max(30)
    .transform((value) => (value === "" ? null : value.toUpperCase()))
    .nullable(),
  nimVerified: z.boolean().optional(),
  semester: studentSemesterSchema.optional(),
});

export const MAX_BULK_VERIFY_STUDENTS = 500;

export const bulkVerifyStudentNimSchema = z.object({
  userIds: z
    .array(z.string().uuid())
    .min(1, "Pilih minimal satu mahasiswa.")
    .max(MAX_BULK_VERIFY_STUDENTS, `Maksimal ${MAX_BULK_VERIFY_STUDENTS} mahasiswa per proses.`)
    .transform((ids) => [...new Set(ids)]),
  nimVerified: z.boolean().default(true),
});
