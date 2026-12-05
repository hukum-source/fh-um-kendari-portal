import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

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

export const getPublicTendik = createServerFn({ method: "GET" })
  .inputValidator((input: { userId: string }) => z.object({ userId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [roleResult, profileResult] = await Promise.all([
      supabaseAdmin.from("user_roles").select("user_id").eq("user_id", data.userId).eq("role", "tendik").maybeSingle(),
      supabaseAdmin.from("profiles").select("user_id,display_name,username,bio,photo_url,study_program_id").eq("user_id", data.userId).maybeSingle(),
    ]);

    if (roleResult.error || profileResult.error) {
      return { tendik: null, error: "Profil tenaga kependidikan belum dapat dimuat." };
    }
    if (!roleResult.data || !profileResult.data) return { tendik: null, error: null };

    let program: { id: string; name: string; degree: string } | null = null;
    if (profileResult.data.study_program_id) {
      const result = await supabaseAdmin.from("study_programs").select("id,name,degree")
        .eq("id", profileResult.data.study_program_id).maybeSingle();
      if (!result.error) program = result.data;
    }

    return {
      tendik: {
        user_id: profileResult.data.user_id,
        full_name: profileResult.data.display_name || "Nama belum diisi",
        username: profileResult.data.username,
        bio: profileResult.data.bio,
        photo_url: profileResult.data.photo_url,
        program,
      },
      error: null,
    };
  });
