import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { CreateAccountInput } from "./account-create-schema";

/** Only call after verifying Super Admin on the authenticated client. */
export async function provisionAccount(admin: SupabaseClient<Database>, data: CreateAccountInput) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    user_metadata: { display_name: data.displayName, nim: data.nim },
  });
  const user = created.user;
  if (error || !user)
    throw new Error(
      "Akun belum dapat dibuat. Pastikan email belum dipakai dan kata sandi cukup kuat.",
    );
  try {
    const { error: profileError } = await admin
      .from("profiles")
      .update({
        nim: data.nim,
        nidn: data.nidn,
        ...(data.username ? { username: data.username } : {}),
      })
      .eq("user_id", user.id)
      .select("user_id")
      .single();
    if (profileError) throw profileError;
    const { error: roleError } = await admin.from("user_roles").upsert(
      data.roles.map((role) => ({ user_id: user.id, role })),
      { onConflict: "user_id,role", ignoreDuplicates: true },
    );
    if (roleError) throw roleError;
    if (!data.roles.includes("student")) {
      const { error: removeDefaultError } = await admin
        .from("user_roles")
        .delete()
        .eq("user_id", user.id)
        .eq("role", "student");
      if (removeDefaultError) throw removeDefaultError;
    }
  } catch {
    // A Tendik role can create a CMS profile; remove that new profile on rollback too.
    const { error: profileCleanupError } = await admin
      .from("tendik_profiles")
      .delete()
      .eq("user_id", user.id);
    if (profileCleanupError)
      throw new Error(
        "Akun dibuat tetapi peran belum lengkap. Periksa akun tersebut sebelum mencoba lagi.",
      );
    const { error: rollbackError } = await admin.auth.admin.deleteUser(user.id);
    if (rollbackError)
      throw new Error(
        "Akun dibuat tetapi peran belum lengkap. Periksa akun tersebut sebelum mencoba lagi.",
      );
    throw new Error(
      "Profil atau peran belum dapat disimpan; pembuatan akun dibatalkan. Pastikan NIM/NIDN/username belum dipakai.",
    );
  }
  // Manual accounts skip email confirmation: the initial password is enough to sign in.
  return {
    account: {
      id: user.id,
      email: data.email,
      displayName: data.displayName,
      username: data.username,
      nim: data.nim,
      nidn: data.nidn,
      emailConfirmed: true,
      roles: data.roles,
    },
  };
}
