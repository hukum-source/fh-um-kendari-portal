import { normalizeLink } from "@/lib/link-normalize";
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { cleanBody } from "./rich-text.server";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { resolvePublicationTime } from "./portal-dates";

async function invalidateNewsMediaCache() {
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

function normalizeSlugInput(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 120)
    .replace(/^-+|-+$/g, "");
}

const slugSchema = z
  .string()
  .transform(normalizeSlugInput)
  .pipe(
    z
      .string()
      .min(1, "Alamat URL wajib berisi huruf atau angka.")
      .max(120, "Alamat URL maksimal 120 karakter.")
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Alamat URL hanya boleh huruf kecil, angka, dan tanda hubung.",
      ),
  );
const optionalHttpsSchema = z
  .string()
  .trim()
  .max(2048)
  .nullable()
  .transform((v) => normalizeLink(v))
  .refine((value) => {
    if (!value) return true;
    try {
      return new URL(value).protocol === "https:";
    } catch {
      return false;
    }
  }, "Gunakan alamat HTTPS yang valid.");
const isoDateSchema = z
  .string()
  .max(50)
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Tanggal belum valid.");

const newsInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  slug: slugSchema,
  summary: z.string().trim().max(800),
  body: z.string().max(200000),
  cover_image_url: optionalHttpsSchema,
  author_name: z.string().trim().max(150).default(""),
  category: z.string().trim().max(80).default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  cover_caption: z.string().trim().max(300).default(""),
  published_at: isoDateSchema.nullable().default(null),
  status: z.enum(["draft", "published"]),
});

export const saveNewsPost = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => newsInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    let previousPublishedAt: string | null = null;
    if (data.id) {
      const { data: current, error } = await context.supabase
        .from("news_posts")
        .select("published_at")
        .eq("id", data.id)
        .single();
      if (error) throw new Error("Berita tidak ditemukan atau akses ditolak.");
      previousPublishedAt = current.published_at;
    }
    const now = new Date().toISOString();
    const effectivePreviousPublishedAt =
      previousPublishedAt && new Date(previousPublishedAt).getTime() <= new Date(now).getTime()
        ? previousPublishedAt
        : null;
    const values = {
      title: data.title,
      slug: data.slug,
      summary: data.summary,
      body: cleanBody(data.body),
      cover_image_url: data.cover_image_url || null,
      author_name: data.author_name,
      category: data.category,
      tags: [...new Set(data.tags)],
      cover_caption: data.cover_caption,
      status: data.status,
      published_at: resolvePublicationTime(
        data.status,
        effectivePreviousPublishedAt,
        now,
        data.published_at ? new Date(data.published_at).toISOString() : null,
      ),
      updated_by: context.userId,
      updated_at: now,
    };
    const result = data.id
      ? await context.supabase
          .from("news_posts")
          .update(values)
          .eq("id", data.id)
          .select("*")
          .single()
      : await context.supabase
          .from("news_posts")
          .insert({ ...values, created_by: context.userId })
          .select("*")
          .single();
    if (result.error)
      throw new Error("Berita belum dapat disimpan. Pastikan alamat berita belum digunakan.");
    await invalidateNewsMediaCache();
    return result.data;
  });

export const listAdminNews = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("news_posts")
      .select("*")
      .order("updated_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Daftar berita belum dapat dimuat.");
    return data ?? [];
  });

export const setNewsStatus = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), status: z.enum(["draft", "published"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: current, error: currentError } = await context.supabase
      .from("news_posts")
      .select("published_at")
      .eq("id", data.id)
      .single();
    if (currentError) throw new Error("Berita tidak ditemukan atau akses ditolak.");
    const now = new Date().toISOString();
    const effectivePrevious =
      current.published_at && new Date(current.published_at).getTime() <= new Date(now).getTime()
        ? current.published_at
        : null;
    const { data: updated, error } = await context.supabase
      .from("news_posts")
      .update({
        status: data.status,
        published_at: resolvePublicationTime(data.status, effectivePrevious, now, null),
        updated_by: context.userId,
        updated_at: now,
      })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error || !updated) throw new Error("Status berita belum dapat diperbarui.");
    await invalidateNewsMediaCache();
    return updated;
  });

export const deleteNewsPost = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("news_posts")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Berita belum dapat dihapus.");
    await invalidateNewsMediaCache();
    return { deleted: true };
  });

const agendaInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  slug: slugSchema,
  description: z.string().max(50000),
  location: z.string().trim().max(300),
  starts_at: isoDateSchema,
  ends_at: isoDateSchema.nullable(),
  status: z.enum(["draft", "published"]),
});

export const saveAgenda = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => agendaInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const startsAt = new Date(data.starts_at);
    const endsAt = data.ends_at ? new Date(data.ends_at) : null;
    if (endsAt && endsAt <= startsAt) throw new Error("Waktu selesai harus setelah waktu mulai.");
    let previousPublishedAt: string | null = null;
    if (data.id) {
      const { data: current, error } = await context.supabase
        .from("agendas")
        .select("published_at")
        .eq("id", data.id)
        .single();
      if (error) throw new Error("Agenda tidak ditemukan atau akses ditolak.");
      previousPublishedAt = current.published_at;
    }
    const now = new Date().toISOString();
    const values = {
      title: data.title,
      slug: data.slug,
      description: data.description,
      location: data.location,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt?.toISOString() ?? null,
      status: data.status,
      published_at: resolvePublicationTime(data.status, previousPublishedAt, now),
      updated_by: context.userId,
      updated_at: now,
    };
    const result = data.id
      ? await context.supabase.from("agendas").update(values).eq("id", data.id).select("*").single()
      : await context.supabase
          .from("agendas")
          .insert({ ...values, created_by: context.userId })
          .select("*")
          .single();
    if (result.error)
      throw new Error("Agenda belum dapat disimpan. Pastikan alamat agenda belum digunakan.");
    return result.data;
  });

export const deleteAgenda = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("agendas")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Agenda belum dapat dihapus.");
    return { deleted: true };
  });
