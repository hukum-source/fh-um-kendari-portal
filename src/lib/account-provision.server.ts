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
  if (!user.email_confirmed_at) {
    const { error: confirmError } = await admin.auth.admin.updateUserById(user.id, {
      email_confirm: true,
    });
    if (confirmError) {
      await admin.auth.admin.deleteUser(user.id);
      throw new Error("Akun belum dapat dikonfirmasi otomatis. Silakan coba lagi.");
    }
  }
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
  // Manual accounts confirm email automatically so they can sign in immediately.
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

export async function resetAccountPasswordWithAutoConfirm(
  admin: SupabaseClient<Database>,
  data:
    | { mode: "set"; userId: string; password: string }
    | { mode: "email"; userId: string; redirectTo: string },
  resolveRedirect?: () => Promise<string> | string,
) {
  if (data.mode === "set") {
    const { error } = await admin.auth.admin.updateUserById(data.userId, {
      password: data.password,
      email_confirm: true,
    });
    if (error)
      throw new Error("Kata sandi belum dapat diubah. Gunakan kata sandi yang lebih kuat.");
    return { done: "set" as const, emailConfirmed: true };
  }

  const { data: current, error: getError } = await admin.auth.admin.getUserById(data.userId);
  if (getError || !current.user?.email) throw new Error("Akun ini tidak memiliki email.");
  if (!current.user.email_confirmed_at) {
    const { error: confirmError } = await admin.auth.admin.updateUserById(data.userId, {
      email_confirm: true,
    });
    if (confirmError) throw new Error("Status akun belum dapat dikonfirmasi otomatis.");
  }

  const redirectTo = resolveRedirect ? await resolveRedirect() : data.redirectTo;
  const { error } = await admin.auth.resetPasswordForEmail(current.user.email, {
    redirectTo,
  });
  if (error) throw new Error("Tautan reset belum dapat dikirim. Coba lagi beberapa saat.");
  return { done: "email" as const, emailConfirmed: true };
}
