import { normalizeLink } from "@/lib/link-normalize";
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { homeSections, isBannerActive } from "./home-content";
import { resolvePublicationTime } from "./portal-dates";

async function invalidateHomeMediaCache() {
  const [{ invalidatePublishedMediaSnapshot }, { invalidatePublicMediaCache }] = await Promise.all([
    import("./media-access.server"),
    import("./public-media-response.server"),
  ]);
  invalidatePublishedMediaSnapshot();
  invalidatePublicMediaCache("media:");
}

async function assertContentAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const [adminResult, superAdminResult] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (adminResult.error || superAdminResult.error)
    throw new Error("Izin akun belum dapat diverifikasi.");
  if (!adminResult.data && !superAdminResult.data) throw new Error("Akses ditolak.");
}

function validateUrl(value: string | null, label: string, allowInternal = false) {
  if (!value) return;
  if (allowInternal && value.startsWith("/") && !value.startsWith("//")) return;
  try {
    if (new URL(value).protocol !== "https:") throw new Error();
  } catch {
    throw new Error(
      `${label} harus berupa alamat HTTPS yang valid${allowInternal ? " atau tautan internal" : ""}.`,
    );
  }
}

const homeInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    section: z.enum(homeSections),
    title: z.string().trim().min(1).max(200),
    subtitle: z.string().max(500),
    body: z.string().max(20000),
    value: z.string().max(100),
    media_url: z.string().trim().max(2048).nullable(),
    link_url: z.string().trim().max(2048).nullable(),
    link_label: z.string().max(80),
    sort_order: z.number().int().min(-10000).max(10000),
    status: z.enum(["draft", "published"]),
  })
  .superRefine((data, context) => {
    if (data.section === "statistics" && !data.value.trim()) {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Nilai statistik wajib diisi.",
      });
    }
  });

export const saveHomeContentItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => homeInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    data.media_url = normalizeLink(data.media_url);
    data.link_url = normalizeLink(data.link_url);
    validateUrl(data.media_url, "URL media");
    validateUrl(data.link_url, "URL tautan", true);
    let publishedAt: string | null = null;
    if (data.id) {
      const { data: current, error } = await context.supabase
        .from("home_content_items")
        .select("published_at")
        .eq("id", data.id)
        .single();
      if (error) throw new Error("Konten beranda belum dapat dibaca.");
      publishedAt = current.published_at;
    }
    const now = new Date().toISOString();
    const values = {
      section: data.section,
      title: data.title,
      subtitle: data.subtitle,
      body:
        data.section === "dean_welcome"
          ? (await import("./rich-text.server")).cleanBody(data.body)
          : data.body,
      value: data.value,
      media_url: data.media_url || null,
      link_url: data.link_url || null,
      link_label: data.link_label,
      sort_order: data.sort_order,
      status: data.status,
      published_at: resolvePublicationTime(data.status, publishedAt, now),
      updated_by: context.userId,
      updated_at: now,
    };
    const query = data.id
      ? context.supabase.from("home_content_items").update(values).eq("id", data.id)
      : context.supabase
          .from("home_content_items")
          .insert({ ...values, created_by: context.userId });
    const { data: saved, error } = await query.select("*").single();
    if (error) throw new Error("Konten beranda belum dapat disimpan.");
    await invalidateHomeMediaCache();
    return saved;
  });

export const deleteHomeContentItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("home_content_items")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Konten beranda belum dapat dihapus.");
    await invalidateHomeMediaCache();
    return { deleted: true };
  });

const bannerInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  image_url: z.string().trim().min(1).max(2048),
  link_url: z.string().trim().max(2048).nullable(),
  placement: z.enum(["horizontal", "popup"]),
  priority: z.number().int().min(-10000).max(10000),
  frequency: z.enum(["always", "once_per_session"]),
  starts_at: z.string().datetime().nullable(),
  ends_at: z.string().datetime().nullable(),
  status: z.enum(["draft", "published"]),
});

export const saveBanner = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => bannerInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    data.image_url = normalizeLink(data.image_url) ?? "";
    data.link_url = normalizeLink(data.link_url);
    validateUrl(data.image_url, "URL gambar");
    validateUrl(data.link_url, "URL tautan", true);
    if (data.starts_at && data.ends_at && Date.parse(data.ends_at) <= Date.parse(data.starts_at)) {
      throw new Error("Waktu berakhir harus setelah waktu mulai.");
    }
    let publishedAt: string | null = null;
    if (data.id) {
      const { data: current, error } = await context.supabase
        .from("banners")
        .select("published_at")
        .eq("id", data.id)
        .single();
      if (error) throw new Error("Banner belum dapat dibaca.");
      publishedAt = current.published_at;
    }
    const now = new Date().toISOString();
    const values = {
      title: data.title,
      image_url: data.image_url,
      link_url: data.link_url || null,
      placement: data.placement,
      priority: data.priority,
      frequency: data.frequency,
      starts_at: data.starts_at,
      ends_at: data.ends_at,
      status: data.status,
      published_at: resolvePublicationTime(data.status, publishedAt, now),
      updated_by: context.userId,
      updated_at: now,
    };
    const query = data.id
      ? context.supabase.from("banners").update(values).eq("id", data.id)
      : context.supabase.from("banners").insert({ ...values, created_by: context.userId });
    const { data: saved, error } = await query.select("*").single();
    if (error) throw new Error("Banner belum dapat disimpan. Periksa kembali jadwal dan isiannya.");
    await invalidateHomeMediaCache();
    return saved;
  });

export const deleteBanner = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("banners")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Banner belum dapat dihapus.");
    await invalidateHomeMediaCache();
    return { deleted: true };
  });

export { isBannerActive };
