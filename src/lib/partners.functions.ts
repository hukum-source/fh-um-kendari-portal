import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { normalizeLink } from "./link-normalize";
import { createPublicPortalClient } from "./portal-data.server";
import { normalizePublicMediaText } from "./public-media-url";
import { getSupabaseAdmin } from "./supabase-admin.server";

async function invalidatePartnerMediaCache() {
  const [{ invalidatePublishedMediaSnapshot }, { invalidatePublicMediaCache }] = await Promise.all([
    import("./media-access.server"),
    import("./public-media-response.server"),
  ]);
  invalidatePublishedMediaSnapshot();
  invalidatePublicMediaCache("media:");
}

const cols =
  "id,name,cooperation_type,description,notes,logo_url,website_url,sk_document_url,status,start_date,end_date";

/** Active partners for the public partner page. */
export const listPublicPartners = createServerFn({ method: "GET" }).handler(async () => {
  const supabaseAdmin = await getSupabaseAdmin();
  const client = supabaseAdmin ?? createPublicPortalClient();
  if (!client) return { partners: [], error: null };
  const { data, error } = await client
    .from("partners")
    .select(cols)
    .eq("status", "active")
    .order("name")
    .limit(1000);
  if (error) {
    return {
      partners: [],
      error: supabaseAdmin ? "Daftar mitra belum dapat dimuat." : null,
    };
  }
  return {
    partners: (data ?? []).map((partner) => ({
      ...partner,
      logo_url: normalizePublicMediaText(partner.logo_url),
      sk_document_url: normalizePublicMediaText(partner.sk_document_url),
    })),
    error: null,
  };
});

export const listPartners = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("partners")
      .select(cols)
      .order("name")
      .limit(1000);
    if (error) throw new Error("Daftar mitra belum dapat dimuat.");
    return { partners: data ?? [] };
  });

const link = z
  .string()
  .trim()
  .max(1000)
  .transform((v) => (v ? (normalizeLink(v) ?? "") : ""));

export const savePartner = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid().nullable(),
        name: z.string().trim().min(2, "Nama instansi minimal 2 karakter.").max(200),
        cooperation_type: z.string().trim().max(200),
        description: z.string().trim().max(100).default("Nasional"),
        notes: z.string().trim().max(2000).default(""),
        logo_url: z.string().trim().max(1000),
        website_url: link,
        sk_document_url: link,
        status: z.enum(["active", "inactive", "expired"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { id, ...row } = data;
    if (row.logo_url && !row.logo_url.startsWith("https://"))
      throw new Error("Logo harus berupa gambar yang diunggah.");
    if (row.website_url && !row.website_url.startsWith("https://"))
      throw new Error("Situs web harus diawali https://");
    const result = id
      ? await context.supabase
          .from("partners")
          .update({ ...row, updated_by: context.userId })
          .eq("id", id)
      : await context.supabase
          .from("partners")
          .insert({ ...row, created_by: context.userId, updated_by: context.userId });
    if (result.error)
      throw new Error("Mitra belum dapat disimpan. Pastikan Anda memiliki akses pengelola.");
    await invalidatePartnerMediaCache();
    return { saved: true };
  });

export const deletePartner = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("partners").delete().eq("id", data.id);
    if (error) throw new Error("Mitra belum dapat dihapus.");
    await invalidatePartnerMediaCache();
    return { deleted: true };
  });
