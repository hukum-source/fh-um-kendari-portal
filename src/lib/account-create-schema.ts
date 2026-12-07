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

export const INTERNAL_NO_EMAIL_DOMAIN = "noemail.fhumk.local";

export function isInternalPlaceholderEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${INTERNAL_NO_EMAIL_DOMAIN}`));
}

function shortStableHash(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 6);
}

export function buildInternalAccountEmail(input: {
  nim?: string | null;
  nidn?: string | null;
  username?: string | null;
}): string {
  const prefix = input.nim ? "nim" : input.nidn ? "nidn" : "user";
  const rawId = (input.nim ?? input.nidn ?? input.username ?? "akun").trim().toLowerCase();
  const cleanId = rawId
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 50);
  const suffix = cleanId === rawId && cleanId.length > 0 ? "" : `-${shortStableHash(rawId)}`;
  return `${prefix}.${cleanId || "akun"}${suffix}@${INTERNAL_NO_EMAIL_DOMAIN}`;
}

const emailValidator = z.string().email("Format email tidak valid.");

export const importAccountRowSchema = z
  .object({
    displayName: z.string().trim().min(1, "Nama wajib diisi.").max(150),
    email: z
      .string()
      .trim()
      .max(255)
      .nullable()
      .optional()
      .default("")
      .transform((value) => (value ? value.toLowerCase() : null)),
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
  .superRefine((data, ctx) => {
    if (data.email && !emailValidator.safeParse(data.email).success) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "Format email tidak valid.",
      });
    }
    const fields = accountIdentityFields(data.roles);
    const hasAltIdentifier = Boolean(
      (fields.nim && data.nim) || (fields.nidn && data.nidn) || (fields.username && data.username),
    );
    if (!data.email && !hasAltIdentifier) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: fields.nim
          ? "Isi Email atau NIM sebagai identitas masuk."
          : "Isi Email atau identitas masuk (NIM/NIDN/Username).",
      });
    }
  })
  .transform((data): CreateAccountInput => {
    const fields = accountIdentityFields(data.roles);
    const nim = fields.nim ? data.nim : null;
    const nidn = fields.nidn ? data.nidn : null;
    const username = fields.username ? data.username : null;
    return {
      displayName: data.displayName,
      email: data.email || buildInternalAccountEmail({ nim, nidn, username }),
      nim,
      nidn,
      username,
      password: data.password,
      roles: data.roles,
    };
  });

export type ImportAccountRowInput = z.input<typeof importAccountRowSchema>;

export const MAX_ACCOUNT_IMPORT_ROWS = 200;

export const importAccountsSchema = z.object({
  accounts: z
    .array(importAccountRowSchema)
    .min(1, "Minimal satu akun valid untuk diimpor.")
    .max(MAX_ACCOUNT_IMPORT_ROWS, `Maksimal ${MAX_ACCOUNT_IMPORT_ROWS} akun per impor.`),
});
export type ImportAccountsInput = z.infer<typeof importAccountsSchema>;
