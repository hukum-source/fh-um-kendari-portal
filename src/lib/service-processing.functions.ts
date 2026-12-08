import { createServerFn } from "@tanstack/react-start";
import { requireAuth } from "./auth-mfa-middleware";
import { resultServiceKey } from "./service-result-schema";

/** Only processing mode is exposed, never private template/settings metadata. */
export const getServiceProcessingMode = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((input) => resultServiceKey.parse(input))
  .handler(async ({ data, context }) => {
    const roles = await Promise.all(
      (["student", "admin", "super_admin"] as const).map((_role) =>
        context.supabase.rpc("has_role", { _user_id: context.userId, _role }),
      ),
    );
    if (roles.some((role) => role.error) || !roles.some((role) => role.data))
      throw new Error("Akses ditolak.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { readResultSettings } = await import("./service-result.server");
    const settings = await readResultSettings(supabaseAdmin, data);
    if (!settings.template_id || !settings.numbering_scheme_id) return { automatic: false };
    const template = await supabaseAdmin.from("letter_templates")
      .select("id").eq("id", settings.template_id).maybeSingle();
    if (template.error) throw new Error("Informasi proses layanan belum dapat dimuat.");
    return { automatic: Boolean(template.data) };
  });