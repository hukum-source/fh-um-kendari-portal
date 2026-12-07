import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { recoveryRedirect } from "./recovery-redirect";
import { createAccountSchema, importAccountsSchema } from "./account-create-schema";

async function assertSuperAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (error) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!data) throw new Error("Akses ditolak.");
}

export const listPortalAccounts = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const users: User[] = [];
    for (let page = 1; page <= 5; page++) {
      const { data: userPage, error: usersError } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (usersError) throw new Error("Daftar akun belum dapat dimuat.");
      users.push(...userPage.users);
      if (userPage.users.length < 1000) break;
    }
    const ids = users.map((user) => user.id);
    if (ids.length === 0) return { accounts: [], limited: false, currentUserId: context.userId };

    const [profilesResult, rolesResult] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("user_id,display_name,username,nim,nidn")
        .range(0, 9999),
      supabaseAdmin.from("user_roles").select("user_id,role").range(0, 19999),
    ]);
    if (profilesResult.error || rolesResult.error)
      throw new Error("Daftar akun belum dapat dimuat.");

    const profiles = new Map(
      (profilesResult.data ?? []).map((profile) => [profile.user_id, profile]),
    );
    const rolesByUser = new Map<string, Database["public"]["Enums"]["app_role"][]>();
    for (const row of rolesResult.data ?? []) {
      const currentRoles = rolesByUser.get(row.user_id) ?? [];
      currentRoles.push(row.role);
      rolesByUser.set(row.user_id, currentRoles);
    }

    return {
      accounts: users.map((user) => {
        const profile = profiles.get(user.id);
        return {
          id: user.id,
          email: user.email ?? "",
          emailConfirmed: Boolean(user.email_confirmed_at || user.confirmed_at),
          displayName: profile?.display_name ?? "",
          username: profile?.username ?? null,
          nim: profile?.nim ?? null,
          nidn: profile?.nidn ?? null,
          roles: rolesByUser.get(user.id) ?? [],
        };
      }),
      limited: users.length >= 5000,
      currentUserId: context.userId,
    };
  });

export const createPortalAccount = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => createAccountSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { provisionAccount } = await import("./account-provision.server");
    return provisionAccount(supabaseAdmin, data);
  });

export const importPortalAccounts = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input: z.input<typeof importAccountsSchema>) =>
    importAccountsSchema.parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { provisionAccountsBatch } = await import("./account-provision.server");
    return provisionAccountsBatch(supabaseAdmin, data.accounts);
  });

export const setPortalAccountRole = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        userId: z.string().uuid(),
        role: z.enum(["super_admin", "admin", "lecturer", "tendik", "student"]),
        enabled: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!data.enabled && data.role === "super_admin" && data.userId === context.userId) {
      const { count, error: countError } = await supabaseAdmin
        .from("user_roles")
        .select("id", { count: "exact", head: true })
        .eq("role", "super_admin");
      if (countError) throw new Error("Peran Super Admin belum dapat diperiksa.");
      if ((count ?? 0) <= 1) throw new Error("Super Admin terakhir tidak dapat dicabut.");
    }

    if (data.enabled) {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .upsert(
          { user_id: data.userId, role: data.role },
          { onConflict: "user_id,role", ignoreDuplicates: true },
        );
      if (error) throw new Error("Peran belum dapat disimpan.");
    } else {
      const { error } = await supabaseAdmin
        .from("user_roles")
        .delete()
        .eq("user_id", data.userId)
        .eq("role", data.role);
      if (error) throw new Error("Peran belum dapat dihapus.");
    }

    return { saved: true };
  });
async function assertNotLastSuperAdmin(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: target } = await supabaseAdmin
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "super_admin");
  if (!target?.length) return;
  const { count, error } = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "super_admin");
  if (error) throw new Error("Peran Super Admin belum dapat diperiksa.");
  if ((count ?? 0) <= 1) throw new Error("Super Admin terakhir tidak dapat dihapus.");
}

const optionalId = z
  .string()
  .trim()
  .max(30)
  .transform((v) => (v === "" ? null : v.toUpperCase()))
  .nullable();

const optionalUsername = z
  .string()
  .trim()
  .max(40)
  .regex(
    /^[a-zA-Z0-9._-]*$/,
    "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.",
  )
  .transform((v) => (v === "" ? null : v.toLowerCase()))
  .nullable()
  .optional();

export const updatePortalAccount = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        userId: z.string().uuid(),
        displayName: z.string().trim().max(150),
        email: z.string().trim().email("Format email tidak valid.").max(255),
        username: optionalUsername,
        nim: optionalId,
        nidn: optionalId,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: current, error: getError } = await supabaseAdmin.auth.admin.getUserById(
      data.userId,
    );
    if (getError || !current.user) throw new Error("Akun tidak ditemukan.");
    if ((current.user.email ?? "").toLowerCase() !== data.email.toLowerCase()) {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
        email: data.email,
        email_confirm: true,
      });
      if (error)
        throw new Error("Email belum dapat diubah. Pastikan email belum dipakai akun lain.");
    }
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        display_name: data.displayName,
        ...(data.username !== undefined ? { username: data.username } : {}),
        nim: data.nim,
        nidn: data.nidn,
      })
      .eq("user_id", data.userId);
    if (error)
      throw new Error(
        "Profil belum dapat disimpan. Pastikan username, NIM, atau NIDN belum dipakai akun lain.",
      );
    return { saved: true };
  });

export const resetPortalAccountPassword = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .discriminatedUnion("mode", [
        z.object({
          mode: z.literal("set"),
          userId: z.string().uuid(),
          password: z.string().min(6, "Kata sandi minimal 6 karakter.").max(72),
        }),
        z.object({
          mode: z.literal("email"),
          userId: z.string().uuid(),
          redirectTo: z.string().url(),
        }),
      ])
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resetAccountPasswordWithAutoConfirm } = await import("./account-provision.server");
    return resetAccountPasswordWithAutoConfirm(supabaseAdmin, data, async () => {
      const { getRequest } = await import("@tanstack/react-start/server");
      return recoveryRedirect(getRequest().url, data.mode === "email" ? data.redirectTo : "");
    });
  });

export const deletePortalAccount = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    if (data.userId === context.userId) throw new Error("Anda tidak dapat menghapus akun sendiri.");
    await assertNotLastSuperAdmin(data.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error("Akun belum dapat dihapus.");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    await supabaseAdmin.from("profiles").delete().eq("user_id", data.userId);
    return { deleted: true };
  });

/** Lets any signed-in user delete their own account and profile. The last Super Admin cannot. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ confirm: z.literal("HAPUS") }).parse(input))
  .handler(async ({ context }) => {
    await assertNotLastSuperAdmin(context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(context.userId);
    if (error)
      throw new Error(
        "Akun belum dapat dihapus. Data yang masih terhubung dengan akun ini mungkin perlu dipindahkan dulu.",
      );
    await supabaseAdmin.from("user_roles").delete().eq("user_id", context.userId);
    await supabaseAdmin.from("profiles").delete().eq("user_id", context.userId);
    return { deleted: true };
  });
