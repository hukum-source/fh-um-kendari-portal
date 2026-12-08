import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "./auth-mfa-middleware";
import { canManageTendik, tendikSchema } from "./tendik-schema";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
async function assertStaff(client: SupabaseClient<Database>, userId: string) {
  const { data, error } = await client.from("user_roles").select("role").eq("user_id", userId);
  if (error || !canManageTendik((data ?? []).map((r) => r.role))) throw Error("Akses ditolak.");
}
export const listManagedTendik = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("tendik_profiles")
      .select("*")
      .order("full_name")
      .limit(1000);
    if (error) throw Error("Daftar tendik belum dapat dimuat.");
    return data ?? [];
  });
async function invalidateTendikMediaCache(id: string) {
  const [{ invalidatePublishedMediaSnapshot }, { invalidatePublicMediaCache }] = await Promise.all([
    import("./media-access.server"),
    import("./public-media-response.server"),
  ]);
  invalidatePublishedMediaSnapshot();
  invalidatePublicMediaCache(`tendik-photo:${id}`);
  invalidatePublicMediaCache("media:");
}

export const saveTendik = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => tendikSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase, context.userId);
    const { id, ...fields } = data;
    const payload = { ...fields, updated_at: new Date().toISOString() };
    const result = id
      ? await context.supabase
          .from("tendik_profiles")
          .update(payload)
          .eq("id", id)
          .select("id")
          .single()
      : await context.supabase.from("tendik_profiles").insert(payload).select("id").single();
    if (result.error)
      throw Error(
        result.error.code === "23505"
          ? "Alamat laman sudah digunakan."
          : "Profil tendik belum dapat disimpan.",
      );
    await invalidateTendikMediaCache(result.data.id);
    return result.data;
  });
export const deleteTendik = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertStaff(context.supabase, context.userId);
    const { error } = await context.supabase.from("tendik_profiles").delete().eq("id", data.id);
    if (error) throw Error("Profil tendik belum dapat dihapus.");
    await invalidateTendikMediaCache(data.id);
    return { ok: true };
  });
