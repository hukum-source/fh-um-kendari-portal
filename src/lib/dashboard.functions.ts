import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePortalRole, type PortalRole } from "./access-rules";

export type { PortalRole } from "./access-rules";

export const getDashboardState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [profileResult, rolesResult] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("display_name,username,nim,nidn,study_program_id,bio,nim_verified")
        .eq("user_id", context.userId)
        .maybeSingle(),
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
    ]);

    if (profileResult.error || rolesResult.error) throw new Error("Data akun belum dapat dimuat.");

    const roles = (rolesResult.data ?? []).map((row) => row.role);
    const role = resolvePortalRole(roles);
    const email = context.claims["email"];

    return {
      userId: context.userId,
      email: typeof email === "string" ? email : "",
      role,
      profile: profileResult.data,
    };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        display_name: z.string().trim().min(1).max(120),
        username: z.string().trim().max(40).regex(/^[a-zA-Z0-9._-]*$/).nullable(),
        bio: z.string().max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({
        display_name: data.display_name,
        username: data.username ? data.username.toLowerCase() : null,
        bio: data.bio,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", context.userId);

    if (error) throw new Error("Profil belum dapat disimpan. Periksa kembali username Anda.");
    return { saved: true };
  });