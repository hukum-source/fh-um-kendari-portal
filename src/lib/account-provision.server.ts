import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { CreateAccountInput } from './account-create-schema';

/** Only call after verifying Super Admin on the authenticated client. */
export async function provisionAccount(admin: SupabaseClient<Database>, data: CreateAccountInput, origin: string) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email: data.email, password: data.password, email_confirm: false,
    user_metadata: { display_name: data.displayName },
  });
  const user = created.user;
  if (error || !user) throw new Error('Akun belum dapat dibuat. Pastikan email belum dipakai dan kata sandi cukup kuat.');
  try {
    const { error: roleError } = await admin.from('user_roles').upsert(data.roles.map((role) => ({ user_id: user.id, role })), { onConflict: 'user_id,role', ignoreDuplicates: true });
    if (roleError) throw roleError;
    if (!data.roles.includes('student')) {
      const { error: removeDefaultError } = await admin.from('user_roles').delete().eq('user_id', user.id).eq('role', 'student');
      if (removeDefaultError) throw removeDefaultError;
    }
  } catch {
    // A Tendik role can create a CMS profile; remove that new profile on rollback too.
    await admin.from('tendik_profiles').delete().eq('user_id', user.id);
    const { error: rollbackError } = await admin.auth.admin.deleteUser(user.id);
    if (rollbackError) throw new Error('Akun dibuat tetapi peran belum lengkap. Periksa akun tersebut sebelum mencoba lagi.');
    throw new Error('Peran belum dapat disimpan; pembuatan akun dibatalkan.');
  }
  const { error: emailError } = await admin.auth.resend({ type: 'signup', email: data.email, options: { emailRedirectTo: origin } });
  return { account: { id: user.id, email: data.email, displayName: data.displayName, nim: null, nidn: null, emailConfirmed: false, roles: data.roles }, confirmationSent: !emailError };
}