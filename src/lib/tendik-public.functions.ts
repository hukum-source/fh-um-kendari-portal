import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createPublicPortalClient } from "./portal-data.server";
import { publicTendikPhoto } from "./profile-photo";
const fields =
  "id,user_id,slug,full_name,position,unit,education,bio,photo_url,career_records,updated_at";
function publicProfile(profile: {
  id: string;
  user_id: string | null;
  photo_url: string | null;
  slug: string;
  full_name: string;
  position: string;
  unit: string;
  education: string;
  bio: string;
  career_records: import("@/integrations/supabase/types").Json;
  updated_at?: string | null | undefined;
}) {
  const { user_id, ...fields } = profile;
  return { ...fields, photo_url: publicTendikPhoto(profile) };
}
export const listPublicTendik = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) return { tendik: [], error: "Direktori tenaga kependidikan belum dapat dimuat." };
  const { data, error } = await client
    .from("tendik_profiles")
    .select(fields)
    .eq("is_published", true)
    .order("full_name")
    .limit(1000);
  return {
    tendik: (data ?? []).map(publicProfile),
    error: error ? "Direktori tenaga kependidikan belum dapat dimuat." : null,
  };
});
export const getPublicTendik = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ slug: z.string().min(1).max(120) }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) throw Error("Profil tendik belum dapat dimuat.");
    const result = await client
      .from("tendik_profiles")
      .select(fields)
      .eq("slug", data.slug)
      .eq("is_published", true)
      .maybeSingle();
    if (result.error) throw Error("Profil tendik belum dapat dimuat.");
    return result.data ? publicProfile(result.data) : null;
  });
