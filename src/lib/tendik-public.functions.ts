import { createServerFn } from "@tanstack/react-start";

export const listPublicTendik = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rolesResult = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "tendik")
    .range(0, 19999);

  if (rolesResult.error) return { tendik: [], error: "Direktori tenaga kependidikan belum dapat dimuat." };
  const userIds = Array.from(new Set((rolesResult.data ?? []).map((item) => item.user_id)));
  if (userIds.length === 0) return { tendik: [], error: null };

  const profilesResult = await supabaseAdmin
    .from("profiles")
    .select("user_id,display_name,bio,photo_url")
    .in("user_id", userIds)
    .order("display_name")
    .range(0, 19999);

  if (profilesResult.error) return { tendik: [], error: "Direktori tenaga kependidikan belum dapat dimuat." };
  return {
    tendik: (profilesResult.data ?? []).map((profile) => ({
      user_id: profile.user_id,
      full_name: profile.display_name || "Nama belum diisi",
      bio: profile.bio,
      photo_url: profile.photo_url,
    })),
    error: null,
  };
});
