import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

const genericLoginError = "Identitas atau kata sandi tidak valid.";

async function hashIdentifier(identifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identifier));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const signInWithIdentifier = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        identifier: z.string().trim().min(1).max(254),
        password: z.string().min(1).max(128),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const normalized = data.identifier.trim().toLowerCase();

    try {
      const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
      const supabaseAdmin = await getSupabaseAdmin();
      let email: string | null = normalized.includes("@") ? normalized : null;

      if (supabaseAdmin) {
        // Throttle per identifier *and* caller IP, so a stranger cannot lock someone else out.
        const { getRequestIP } = await import("@tanstack/react-start/server");
        const identifierHash = await hashIdentifier(
          `${normalized}|${getRequestIP({ xForwardedFor: true }) ?? ""}`,
        );
        const { data: allowed, error: rateLimitError } = await supabaseAdmin.rpc(
          "allow_login_attempt",
          {
            _identifier_hash: identifierHash,
          },
        );
        if (rateLimitError || !allowed) return { session: null, error: genericLoginError };

        if (!email) {
          const { data: usernameProfile, error: usernameError } = await supabaseAdmin
            .from("profiles")
            .select("user_id")
            .eq("username", normalized)
            .maybeSingle();
          if (usernameError) return { session: null, error: genericLoginError };

          const { data: nimProfile, error: nimError } = await supabaseAdmin
            .from("profiles")
            .select("user_id")
            .eq("nim", normalized.toUpperCase())
            .maybeSingle();
          if (nimError) return { session: null, error: genericLoginError };

          const { data: nidnProfile, error: nidnError } = await supabaseAdmin
            .from("profiles")
            .select("user_id")
            .eq("nidn", normalized.toUpperCase())
            .maybeSingle();
          if (nidnError) return { session: null, error: genericLoginError };

          const profile = usernameProfile ?? nimProfile ?? nidnProfile;
          if (!profile) return { session: null, error: genericLoginError };

          const { data: account, error: accountError } = await supabaseAdmin.auth.admin.getUserById(
            profile.user_id,
          );
          if (accountError || !account.user?.email)
            return { session: null, error: genericLoginError };
          email = account.user.email;
        }
      } else if (!email) {
        return { session: null, error: genericLoginError };
      }

      const url = process.env["SUPABASE_URL"];
      const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
      if (!url || !key) return { session: null, error: genericLoginError };

      const publicFetch: typeof fetch = (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        if (init?.headers) {
          new Headers(init.headers).forEach((value, name) => headers.set(name, value));
        }
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      };

      const authClient = createClient<Database>(url, key, {
        global: { fetch: publicFetch },
        auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
        email,
        password: data.password,
      });
      if (authError || !authData.session) return { session: null, error: genericLoginError };

      return {
        session: {
          access_token: authData.session.access_token,
          refresh_token: authData.session.refresh_token,
        },
        error: null,
      };
    } catch {
      return { session: null, error: genericLoginError };
    }
  });
