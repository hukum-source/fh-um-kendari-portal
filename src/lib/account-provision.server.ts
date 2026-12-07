import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { CreateAccountInput } from "./account-create-schema";

function isWeakPasswordError(
  error: {
    name?: string | undefined;
    code?: string | undefined;
    status?: number | undefined;
    message?: string | undefined;
    reasons?: unknown;
  } | null,
): boolean {
  if (!error) return false;
  if (error.name === "AuthWeakPasswordError" || error.code === "weak_password") return true;
  if ("reasons" in error && Array.isArray(error.reasons) && error.reasons.length > 0) return true;
  if (error.status === 422 && error.code !== "email_exists") return true;
  const msg = error.message ?? "";
  return /weak|password|kata sandi|karakter|character|contain|require|digit|letter|upper|lower|special|length/i.test(
    msg,
  );
}

async function hashPasswordForAuth(password: string): Promise<string> {
  const bcrypt = await import("bcryptjs");
  const raw = await bcrypt.hash(password, 10);
  // GoTrue and pgcrypto universally accept $2a$ bcrypt hashes.
  return raw.replace(/^\$2b\$/, "$2a$");
}

/** Only call after verifying Super Admin on the authenticated client. */
export async function provisionAccount(admin: SupabaseClient<Database>, data: CreateAccountInput) {
  const userMetadata = { display_name: data.displayName, nim: data.nim };
  let { data: created, error } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    user_metadata: userMetadata,
  });
  if (error && isWeakPasswordError(error)) {
    const passwordHash = await hashPasswordForAuth(data.password);
    const retry = await admin.auth.admin.createUser({
      email: data.email,
      password_hash: passwordHash,
      email_confirm: true,
      user_metadata: userMetadata,
    });
    created = retry.data;
    error = retry.error;
  }
  const user = created.user;
  if (error || !user) {
    if (
      error?.code === "email_exists" ||
      /already.*registered|exists/i.test(error?.message ?? "")
    ) {
      throw new Error("Akun belum dapat dibuat. Email sudah terdaftar pada akun lain.");
    }
    const detail = error?.message ? ` (${error.message})` : "";
    throw new Error(
      `Akun belum dapat dibuat. Pastikan email belum dipakai dan data sudah benar.${detail}`,
    );
  }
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

export async function provisionAccountsBatch(
  admin: SupabaseClient<Database>,
  items: ReadonlyArray<CreateAccountInput>,
) {
  const created: Array<Awaited<ReturnType<typeof provisionAccount>>["account"]> = [];
  const failed: Array<{
    index: number;
    email: string;
    displayName: string;
    reason: string;
  }> = [];

  for (const [index, item] of items.entries()) {
    try {
      const result = await provisionAccount(admin, item);
      created.push(result.account);
    } catch (error) {
      failed.push({
        index,
        email: item.email,
        displayName: item.displayName,
        reason: error instanceof Error ? error.message : "Akun belum dapat dibuat.",
      });
    }
  }

  return { created, failed };
}

export async function resetAccountPasswordWithAutoConfirm(
  admin: SupabaseClient<Database>,
  data:
    | { mode: "set"; userId: string; password: string }
    | { mode: "email"; userId: string; redirectTo: string },
  resolveRedirect?: () => Promise<string> | string,
) {
  if (data.mode === "set") {
    let { error } = await admin.auth.admin.updateUserById(data.userId, {
      password: data.password,
      email_confirm: true,
    });
    if (error && isWeakPasswordError(error)) {
      const passwordHash = await hashPasswordForAuth(data.password);
      const retry = await admin.auth.admin.updateUserById(data.userId, {
        password_hash: passwordHash,
        email_confirm: true,
      });
      error = retry.error;
    }
    if (error) {
      const detail = error.message ? ` (${error.message})` : "";
      throw new Error(`Kata sandi belum dapat diubah. Silakan coba lagi.${detail}`);
    }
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
