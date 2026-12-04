import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertSuperAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (error) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!data) throw new Error("Akses ditolak.");
}

export const listPortalAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const users: User[] = [];
    for (let page = 1; page <= 5; page++) {
      const { data: userPage, error: usersError } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (usersError) throw new Error("Daftar akun belum dapat dimuat.");
      users.push(...userPage.users);
      if (userPage.users.length < 1000) break;
    }
    const ids = users.map((user) => user.id);
    if (ids.length === 0) return { accounts: [], limited: false };

    const [profilesResult, rolesResult] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("user_id,display_name,nim,nidn")
        .range(0, 9999),
      supabaseAdmin.from("user_roles").select("user_id,role").range(0, 19999),
    ]);
    if (profilesResult.error || rolesResult.error) throw new Error("Daftar akun belum dapat dimuat.");

    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.user_id, profile]));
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
          emailConfirmed: Boolean(user.email_confirmed_at),
          displayName: profile?.display_name ?? "",
          nim: profile?.nim ?? null,
          nidn: profile?.nidn ?? null,
          roles: rolesByUser.get(user.id) ?? [],
        };
      }),
      limited: users.length >= 5000,
    };
  });

export const setPortalAccountRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        userId: z.string().uuid(),
        role: z.enum(["super_admin", "admin", "lecturer", "student"]),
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
      const { error } = await supabaseAdmin.from("user_roles").upsert(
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