import { z } from "zod";

export const accountRoles = ["super_admin", "admin", "lecturer", "tendik", "student"] as const;
export function accountIdentityFields(roles: ReadonlyArray<(typeof accountRoles)[number]>) {
  return {
    nim: roles.includes("student"),
    nidn: roles.includes("lecturer"),
    username: roles.includes("admin") || roles.includes("super_admin") || roles.includes("tendik"),
  };
}
const identifier = z
  .string()
  .trim()
  .max(30)
  .nullable()
  .default("")
  .transform((value) => value?.toUpperCase() || null);
export const createAccountSchema = z
  .object({
    displayName: z.string().trim().min(1, "Nama wajib diisi.").max(150),
    email: z
      .string()
      .trim()
      .email("Format email tidak valid.")
      .max(255)
      .transform((value) => value.toLowerCase()),
    nim: identifier,
    nidn: identifier,
    username: z
      .string()
      .trim()
      .max(30)
      .regex(
        /^[a-zA-Z0-9._-]*$/,
        "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
      )
      .nullable()
      .default("")
      .transform((value) => value?.toLowerCase() || null),
    password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(72),
    roles: z
      .array(z.enum(accountRoles))
      .min(1, "Pilih setidaknya satu peran.")
      .max(5)
      .transform((value) => [...new Set(value)]),
  })
  .transform((data) => {
    const fields = accountIdentityFields(data.roles);
    return {
      ...data,
      nim: fields.nim ? data.nim : null,
      nidn: fields.nidn ? data.nidn : null,
      username: fields.username ? data.username : null,
    };
  });
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const MAX_ACCOUNT_IMPORT_ROWS = 200;

export const importAccountsSchema = z.object({
  accounts: z
    .array(createAccountSchema)
    .min(1, "Minimal satu akun valid untuk diimpor.")
    .max(MAX_ACCOUNT_IMPORT_ROWS, `Maksimal ${MAX_ACCOUNT_IMPORT_ROWS} akun per impor.`),
});
export type ImportAccountsInput = z.infer<typeof importAccountsSchema>;
