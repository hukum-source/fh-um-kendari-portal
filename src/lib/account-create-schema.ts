import { z } from 'zod';

export const accountRoles = ['super_admin', 'admin', 'lecturer', 'tendik', 'student'] as const;
const identifier = z.string().trim().max(30).default('').transform((value) => value.toUpperCase() || null);
export const createAccountSchema = z.object({
  displayName: z.string().trim().min(1, 'Nama wajib diisi.').max(150),
  email: z.string().trim().email('Format email tidak valid.').max(255).transform((value) => value.toLowerCase()),
  nim: identifier,
  nidn: identifier,
  password: z.string().min(8, 'Kata sandi minimal 8 karakter.').max(72),
  roles: z.array(z.enum(accountRoles)).min(1, 'Pilih setidaknya satu peran.').max(5).transform((value) => [...new Set(value)]),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;