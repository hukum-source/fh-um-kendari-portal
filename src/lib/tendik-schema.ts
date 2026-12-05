import { z } from 'zod';
import type { Tables } from '@/integrations/supabase/types';
export type TendikProfile = Tables<'tendik_profiles'>;
export const tendikSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().toLowerCase().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  full_name: z.string().trim().min(1).max(200),
  position: z.string().trim().max(200), unit: z.string().trim().max(200),
  education: z.string().trim().max(300), bio: z.string().max(10000),
  photo_url: z.string().max(2000).nullable().refine(v => !v || /^https:\/\//.test(v) || /^\/media\//.test(v), 'Alamat foto tidak valid.'),
  is_published: z.boolean(),
});
export type TendikDraft = z.infer<typeof tendikSchema>;
export function canManageTendik(roles: readonly string[]) {
  return roles.includes('admin') || roles.includes('super_admin');
}
