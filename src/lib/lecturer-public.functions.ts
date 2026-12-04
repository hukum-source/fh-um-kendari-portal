import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createPublicPortalClient } from "./portal-data.server";

const slugSchema = z.string().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const profileFields = "id,user_id,study_program_id,slug,full_name,academic_rank,expertise,nidn,biography,photo_url,scopus_url,google_scholar_url,sinta_url,orcid_url,is_active,status,published_at";
const entryFields = "id,lecturer_id,category,title,year,details,public_url,status,published_at,updated_at";

async function publicPrograms(client: NonNullable<ReturnType<typeof createPublicPortalClient>>) {
  const { data } = await client.from("study_programs").select("id,name,degree").eq("is_active", true);
  return new Map((data ?? []).map((program) => [program.id, program]));
}

async function accountPhotoUrl(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("profiles").select("photo_url").eq("user_id", userId).maybeSingle();
  return data?.photo_url ?? null;
}

async function signedPhotoUrl(path: string | null) {
  if (!path) return null;
  if (path.startsWith("https://")) return path;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from("lecturer-photos").createSignedUrl(path, 3600);
  return error ? null : data.signedUrl;
}

export const listPublicLecturers = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) return { lecturers: [], error: "Direktori dosen belum dapat dimuat." };
  const [profilesResult, programs] = await Promise.all([
    client.from("lecturer_profiles").select(profileFields).eq("status", "published").eq("is_active", true).order("full_name").limit(200),
    publicPrograms(client),
  ]);
  const lecturers = await Promise.all((profilesResult.data ?? []).map(async (profile) => ({
    ...profile,
    photo_url: (await accountPhotoUrl(profile.user_id)) ?? await signedPhotoUrl(profile.photo_url),
    program: profile.study_program_id ? programs.get(profile.study_program_id) ?? null : null,
  })));
  return { lecturers, error: profilesResult.error ? "Direktori dosen belum dapat dimuat." : null };
});

export const getPublicLecturer = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) => z.object({ slug: slugSchema }).parse(input))
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { lecturer: null, entries: [], error: "Profil dosen belum dapat dimuat." };
    const profileResult = await client
      .from("lecturer_profiles")
      .select(profileFields)
      .eq("slug", data.slug)
      .eq("status", "published")
      .eq("is_active", true)
      .maybeSingle();
    if (profileResult.error) return { lecturer: null, entries: [], error: "Profil dosen belum dapat dimuat." };
    const profile = profileResult.data;
    if (!profile) return { lecturer: null, entries: [], error: null };
    const [entriesResult, programs, accountPhoto, lecturerPhoto] = await Promise.all([
      client.from("lecturer_academic_entries").select(entryFields).eq("lecturer_id", profile.id).eq("status", "published").order("year", { ascending: false }).order("updated_at", { ascending: false }).limit(500),
      publicPrograms(client),
      accountPhotoUrl(profile.user_id),
      signedPhotoUrl(profile.photo_url),
    ]);
    return {
      lecturer: {
        ...profile,
        photo_url: accountPhoto ?? lecturerPhoto,
        program: profile.study_program_id ? programs.get(profile.study_program_id) ?? null : null,
      },
      entries: entriesResult.data ?? [],
      error: entriesResult.error ? "Sebagian data akademik belum dapat dimuat." : null,
    };
  });
