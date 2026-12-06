import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import {
  buildCompactCodeCandidate,
  EMAIL_UNCONFIRMED_ERROR,
  escapeLikePattern,
  GENERIC_LOGIN_ERROR,
  IDENTIFIER_LOOKUP_CONFIG_ERROR,
  isEmailNotConfirmedError,
  isRateLimitAuthError,
  LOGIN_ATTEMPT_WINDOW_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  normalizeLoginIdentifier,
  RATE_LIMIT_LOGIN_ERROR,
  SERVER_CONFIG_LOGIN_ERROR,
} from "./login-identifier";

async function hashIdentifier(identifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identifier));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function resolveUserIdByIdentifier(
  supabaseAdmin: SupabaseClient<Database>,
  normalized: string,
): Promise<string | null> {
  const compact = buildCompactCodeCandidate(normalized);
  const candidates = compact && compact !== normalized ? [normalized, compact] : [normalized];

  // 1. Check profiles.username (case-insensitive, literal `_` and `%`)
  const usernameResult = await supabaseAdmin
    .from("profiles")
    .select("user_id")
    .ilike("username", escapeLikePattern(normalized))
    .limit(1)
    .maybeSingle();
  if (usernameResult.data?.user_id) return usernameResult.data.user_id;

  // 2. Check profiles.nim (case-insensitive, plus compact variant without spaces/dots/dashes)
  for (const candidate of candidates) {
    const nimResult = await supabaseAdmin
      .from("profiles")
      .select("user_id")
      .ilike("nim", escapeLikePattern(candidate))
      .limit(1)
      .maybeSingle();
    if (nimResult.data?.user_id) return nimResult.data.user_id;
  }

  // 3. Check profiles.nidn (case-insensitive, plus compact variant)
  for (const candidate of candidates) {
    const nidnResult = await supabaseAdmin
      .from("profiles")
      .select("user_id")
      .ilike("nidn", escapeLikePattern(candidate))
      .limit(1)
      .maybeSingle();
    if (nidnResult.data?.user_id) return nidnResult.data.user_id;
  }

  // 4. Fallback: check lecturer_profiles.nidn in case NIDN was saved only in the lecturer directory
  for (const candidate of candidates) {
    const lecturerResult = await supabaseAdmin
      .from("lecturer_profiles")
      .select("user_id")
      .ilike("nidn", escapeLikePattern(candidate))
      .limit(1)
      .maybeSingle();
    if (lecturerResult.data?.user_id) return lecturerResult.data.user_id;
  }

  return null;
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
    const rawNormalized = normalizeLoginIdentifier(data.identifier);
    const normalizedLower = rawNormalized.toLowerCase();

    try {
      const { getSupabaseAdmin } = await import("@/lib/supabase-admin.server");
      const supabaseAdmin = await getSupabaseAdmin();
      let email: string | null = normalizedLower.includes("@") ? normalizedLower : null;

      let identifierHash: string | null = null;
      if (supabaseAdmin) {
        // Throttle failed attempts per identifier *and* caller IP so strangers cannot lock others out.
        const { getRequestIP } = await import("@tanstack/react-start/server");
        identifierHash = await hashIdentifier(
          `${normalizedLower}|${getRequestIP({ xForwardedFor: true }) ?? ""}`,
        );
        const windowStart = new Date(Date.now() - LOGIN_ATTEMPT_WINDOW_MS).toISOString();
        const { count: failedCount, error: throttleCheckError } = await supabaseAdmin
          .from("login_attempts")
          .select("id", { count: "exact", head: true })
          .eq("identifier_hash", identifierHash)
          .gt("attempted_at", windowStart);
        if (!throttleCheckError && (failedCount ?? 0) >= MAX_FAILED_LOGIN_ATTEMPTS) {
          return { session: null, error: RATE_LIMIT_LOGIN_ERROR };
        }

        if (!email) {
          const userId = await resolveUserIdByIdentifier(supabaseAdmin, rawNormalized);
          if (!userId) {
            await supabaseAdmin.rpc("allow_login_attempt", {
              _identifier_hash: identifierHash,
            });
            return { session: null, error: GENERIC_LOGIN_ERROR };
          }

          const { data: account, error: accountError } =
            await supabaseAdmin.auth.admin.getUserById(userId);
          if (accountError || !account.user?.email) {
            await supabaseAdmin.rpc("allow_login_attempt", {
              _identifier_hash: identifierHash,
            });
            return { session: null, error: GENERIC_LOGIN_ERROR };
          }
          email = account.user.email;
        }
      } else if (!email) {
        return { session: null, error: IDENTIFIER_LOOKUP_CONFIG_ERROR };
      }

      const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
      const key =
        process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
      if (!url || !key) return { session: null, error: SERVER_CONFIG_LOGIN_ERROR };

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
      if (authError || !authData.session) {
        if (isEmailNotConfirmedError(authError)) {
          return { session: null, error: EMAIL_UNCONFIRMED_ERROR };
        }
        if (isRateLimitAuthError(authError)) {
          return { session: null, error: RATE_LIMIT_LOGIN_ERROR };
        }
        if (supabaseAdmin && identifierHash) {
          await supabaseAdmin.rpc("allow_login_attempt", {
            _identifier_hash: identifierHash,
          });
        }
        return { session: null, error: GENERIC_LOGIN_ERROR };
      }

      // Reset failed-attempt counter on successful sign-in so repeated legitimate logins never lock out.
      if (supabaseAdmin && identifierHash) {
        await supabaseAdmin.from("login_attempts").delete().eq("identifier_hash", identifierHash);
      }

      return {
        session: {
          access_token: authData.session.access_token,
          refresh_token: authData.session.refresh_token,
        },
        error: null,
      };
    } catch {
      return { session: null, error: GENERIC_LOGIN_ERROR };
    }
  });
