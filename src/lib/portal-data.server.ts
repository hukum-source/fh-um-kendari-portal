import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizePublicMediaValue } from "./public-media-url";

export function createPublicPortalClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;

  const publicFetch: typeof fetch = async (input, init) => {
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
    const response = await fetch(input, { ...init, headers });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
      return response;
    const body: unknown = await response.json();
    const responseHeaders = new Headers(response.headers);
    responseHeaders.delete("content-length");
    responseHeaders.delete("content-encoding");
    return new Response(JSON.stringify(normalizePublicMediaValue(body)), {
      status: response.status,
      statusText: response.statusText,
      headers: responseHeaders,
    });
  };

  return createClient<Database>(url, key, {
    global: { fetch: publicFetch },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}
