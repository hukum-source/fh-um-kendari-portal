import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** requireSupabaseAuth plus: accounts with two-factor enabled must present an aal2 session. */
export const requireAuth = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    if (context.claims["aal"] !== "aal2") {
      const { getRequest } = await import("@tanstack/react-start/server");
      const token = (getRequest().headers.get("authorization") ?? "").replace("Bearer ", "");
      const { data, error } = await context.supabase.auth.mfa.getAuthenticatorAssuranceLevel(token);
      if (error || data.nextLevel === "aal2")
        throw new Error("Unauthorized: Verifikasi dua faktor diperlukan.");
    }
    return next();
  });
