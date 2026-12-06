export function hasSupabaseAdminCredentials(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

export async function getSupabaseAdmin() {
  if (!hasSupabaseAdminCredentials()) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
