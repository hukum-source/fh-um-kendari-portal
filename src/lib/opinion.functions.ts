import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolvePublicationTime } from "./portal-dates";

async function assertContentAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const [adminResult, superAdminResult] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (adminResult.error || superAdminResult.error) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!adminResult.data && !superAdminResult.data) throw new Error("Akses ditolak.");
}

const optionalHttpsSchema = z.string().trim().max(2048).nullable().refine((value) => {
  if (!value) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}, "Gunakan alamat HTTPS yang valid.");

const opinionInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  slug: z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  summary: z.string().trim().max(800),
  body: z.string().max(50000),
  author_name: z.string().trim().min(1).max(160),
  author_role: z.string().trim().max(200),
  cover_image_url: optionalHttpsSchema,
  status: z.enum(["draft", "published"]),
});

export const saveOpinionPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => opinionInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    let previousPublishedAt: string | null = null;
    if (data.id) {
      const { data: current, error } = await context.supabase
        .from("opinion_posts")
        .select("published_at")
        .eq("id", data.id)
        .single();
      if (error) throw new Error("Artikel tidak ditemukan atau akses ditolak.");
      previousPublishedAt = current.published_at;
    }
    const now = new Date().toISOString();
    const values = {
      title: data.title,
      slug: data.slug,
      summary: data.summary,
      body: data.body,
      author_name: data.author_name,
      author_role: data.author_role,
      cover_image_url: data.cover_image_url || null,
      status: data.status,
      published_at: resolvePublicationTime(data.status, previousPublishedAt, now),
      updated_by: context.userId,
      updated_at: now,
    };
    const result = data.id
      ? await context.supabase.from("opinion_posts").update(values).eq("id", data.id).select("*").single()
      : await context.supabase.from("opinion_posts").insert({ ...values, created_by: context.userId }).select("*").single();
    if (result.error) throw new Error("Artikel belum dapat disimpan. Pastikan alamat artikel belum digunakan.");
    return result.data;
  });

export const deleteOpinionPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("opinion_posts")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Artikel belum dapat dihapus.");
    return { deleted: true };
  });
