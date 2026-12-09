import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "./auth-mfa-middleware";
import { createPublicPortalClient } from "./portal-data.server";
import { serviceKeys, type ServiceKey } from "./service-config";
import {
  builtinSettingsSchema,
  defaultBuiltinSettings,
  resolveBuiltinSettings,
} from "./builtin-service-settings";

export async function readBuiltinSettings(client: SupabaseClient<Database>, service: ServiceKey) {
  const { data, error } = await client
    .from("portal_settings")
    .select("value")
    .eq("key", `service_form_${service}`)
    .eq("is_public", true)
    .maybeSingle();
  if (error) throw new Error("Pengaturan formulir belum dapat dimuat.");
  return resolveBuiltinSettings(service, data?.value);
}
export const getBuiltinServices = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) return { services: serviceKeys.map(defaultBuiltinSettings) };
  const { data, error } = await client
    .from("portal_settings")
    .select("key,value")
    .in(
      "key",
      serviceKeys.map((key) => `service_form_${key}`),
    )
    .eq("is_public", true)
    .limit(3);
  if (error) return { services: serviceKeys.map(defaultBuiltinSettings) };
  return {
    services: serviceKeys.map((key) =>
      resolveBuiltinSettings(key, data?.find((row) => row.key === `service_form_${key}`)?.value),
    ),
  };
});
export const saveBuiltinService = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => builtinSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const [admin, superAdmin] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (admin.error || superAdmin.error || (!admin.data && !superAdmin.data))
      throw new Error("Akses ditolak.");
    const { error } = await context.supabase.from("portal_settings").upsert({
      key: `service_form_${data.service}`,
      value: data as unknown as NonNullable<Json>,
      is_public: true,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Formulir belum dapat disimpan.");
    return { saved: true };
  });
