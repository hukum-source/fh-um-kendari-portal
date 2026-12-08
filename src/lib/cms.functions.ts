import { normalizeLink } from "@/lib/link-normalize";
import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { cleanBody } from "./rich-text.server";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import type { PortalIdentity } from "./portal.functions";
import { brandVisibility } from "./portal-brand";
import { isValidWaPhone } from "./whatsapp";

async function invalidateCmsMediaCache() {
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

function safeHttpsUrl(value: string | null) {
  if (value === null || value.length === 0) return;
  try {
    if (new URL(value).protocol !== "https:") throw new Error("Gunakan alamat HTTPS.");
  } catch {
    throw new Error("Tautan harus berupa alamat HTTPS yang valid.");
  }
}

export const getCmsWorkspace = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const [
      pagesResult,
      navigationResult,
      identityResult,
      newsResult,
      agendaResult,
      homeResult,
      bannerResult,
    ] = await Promise.all([
      context.supabase
        .from("cms_pages")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("navigation_items")
        .select("*")
        .order("sort_order")
        .order("label")
        .limit(500),
      context.supabase.from("portal_settings").select("value").eq("key", "identity").maybeSingle(),
      context.supabase
        .from("news_posts")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("agendas")
        .select("*")
        .order("starts_at", { ascending: false })
        .limit(200),
      context.supabase
        .from("home_content_items")
        .select("*")
        .order("sort_order")
        .order("updated_at", { ascending: false })
        .limit(300),
      context.supabase
        .from("banners")
        .select("*")
        .order("priority", { ascending: false })
        .order("updated_at", { ascending: false })
        .limit(200),
    ]);

    if (
      pagesResult.error ||
      navigationResult.error ||
      identityResult.error ||
      newsResult.error ||
      agendaResult.error ||
      homeResult.error ||
      bannerResult.error
    ) {
      throw new Error("Ruang pengelolaan belum dapat dimuat.");
    }

    let navigation = navigationResult.data ?? [];
    try {
      const { ensureInventoryNavigationInDatabase } = await import("./navigation-seed.server");
      const ensured = await ensureInventoryNavigationInDatabase(
        context.supabase,
        navigation,
        context.userId,
      );
      navigation = ensured.navigation;
    } catch {
      navigation = navigationResult.data ?? [];
    }

    return {
      pages: pagesResult.data ?? [],
      navigation,
      identity: (identityResult.data?.value as unknown as PortalIdentity | undefined) ?? null,
      news: newsResult.data ?? [],
      agendas: agendaResult.data ?? [],
      homeItems: homeResult.data ?? [],
      banners: bannerResult.data ?? [],
    };
  });

const pageInputSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  slug: z
    .string()
    .transform((value) =>
      value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 120)
        .replace(/^-+|-+$/g, ""),
    )
    .pipe(
      z
        .string()
        .min(1, "Alamat laman wajib berisi huruf atau angka.")
        .max(120)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Alamat laman belum valid."),
    ),
  summary: z.string().max(800),
  cover_image_url: z
    .string()
    .nullable()
    .transform((v) => normalizeLink(v)),
  body: z.string().max(200000),
  status: z.enum(["draft", "published"]),
});

export const saveCmsPage = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => pageInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    data.cover_image_url = normalizeLink(data.cover_image_url);
    safeHttpsUrl(data.cover_image_url);
    const now = new Date().toISOString();
    const values = {
      title: data.title,
      slug: data.slug,
      summary: data.summary,
      cover_image_url: data.cover_image_url,
      body: cleanBody(data.body),
      status: data.status,
      updated_by: context.userId,
      updated_at: now,
      published_at: data.status === "published" ? now : null,
    };

    if (data.id) {
      const { data: page, error } = await context.supabase
        .from("cms_pages")
        .update(values)
        .eq("id", data.id)
        .select("*")
        .single();
      if (error)
        throw new Error("Laman belum dapat disimpan. Pastikan URL unik dan isinya lengkap.");
      await invalidateCmsMediaCache();
      return page;
    }

    const { data: page, error } = await context.supabase
      .from("cms_pages")
      .insert({ ...values, created_by: context.userId })
      .select("*")
      .single();
    if (error) throw new Error("Laman belum dapat disimpan. Pastikan URL unik dan isinya lengkap.");
    await invalidateCmsMediaCache();
    return page;
  });

export const deleteCmsPage = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: deleted, error } = await context.supabase
      .from("cms_pages")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Laman belum dapat dihapus.");
    await invalidateCmsMediaCache();
    return { deleted: true };
  });

const navigationInputSchema = z.object({
  id: z.string().uuid().optional(),
  parent_id: z.string().uuid().nullable(),
  label: z.string().trim().min(1).max(100),
  target_type: z.enum(["submenu", "page", "internal", "external", "service", "module"]),
  target_url: z.string().max(2048).nullable(),
  page_slug: z.string().max(120).nullable(),
  is_visible: z.boolean(),
  is_active: z.boolean(),
  sort_order: z.number().int().min(-10000).max(10000),
});

export const saveNavigationItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => navigationInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    let targetUrl = data.target_url;
    let pageSlug = data.page_slug;

    if (data.target_type === "submenu") {
      targetUrl = null;
      pageSlug = null;
    } else if (data.target_type === "page") {
      if (!pageSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pageSlug)) {
        throw new Error("Pilih URL laman yang valid.");
      }
      targetUrl = `/laman/${pageSlug}`;
    } else if (data.target_type === "external") {
      targetUrl = normalizeLink(targetUrl);
      safeHttpsUrl(targetUrl);
      if (!targetUrl) throw new Error("Masukkan tautan tujuan.");
    } else if (!targetUrl || !targetUrl.startsWith("/") || targetUrl.startsWith("//")) {
      throw new Error("Tautan portal harus dimulai dengan satu garis miring.");
    }

    const values = {
      parent_id: data.parent_id,
      label: data.label,
      target_type: data.target_type,
      target_url: targetUrl,
      page_slug: pageSlug,
      is_visible: data.is_visible,
      is_active: data.is_active,
      sort_order: data.sort_order,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      const { data: item, error } = await context.supabase
        .from("navigation_items")
        .update(values)
        .eq("id", data.id)
        .select("*")
        .single();
      if (error)
        throw new Error(
          "Menu belum dapat disimpan. Pastikan induk tidak menjadi turunannya sendiri.",
        );
      return item;
    }

    const { data: item, error } = await context.supabase
      .from("navigation_items")
      .insert(values)
      .select("*")
      .single();
    if (error)
      throw new Error(
        "Menu belum dapat disimpan. Pastikan induk tidak menjadi turunannya sendiri.",
      );
    return item;
  });

export const deleteNavigationItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const children = await context.supabase
      .from("navigation_items")
      .select("id")
      .eq("parent_id", data.id)
      .limit(1);
    if (children.error) throw new Error("Menu belum dapat diperiksa.");
    if (children.data.length > 0)
      throw new Error("Pindahkan submenu sebelum menghapus menu induk.");

    const { data: deleted, error } = await context.supabase
      .from("navigation_items")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (error || !deleted) throw new Error("Menu belum dapat dihapus.");
    return { deleted: true };
  });

export const reorderNavigationItem = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), direction: z.enum(["up", "down"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    const { data: current, error: currentError } = await context.supabase
      .from("navigation_items")
      .select("id,parent_id,sort_order")
      .eq("id", data.id)
      .single();
    if (currentError) throw new Error("Urutan menu belum dapat diperbarui.");

    const siblingQuery = context.supabase.from("navigation_items").select("id,sort_order");
    const { data: siblings, error: siblingsError } = current.parent_id
      ? await siblingQuery.eq("parent_id", current.parent_id).order("sort_order").order("label")
      : await siblingQuery.is("parent_id", null).order("sort_order").order("label");
    if (siblingsError) throw new Error("Urutan menu belum dapat diperbarui.");

    const index = siblings.findIndex((item) => item.id === current.id);
    const adjacentIndex = index + (data.direction === "up" ? -1 : 1);
    if (index < 0 || adjacentIndex < 0 || adjacentIndex >= siblings.length) return { moved: false };
    const currentItem = siblings[index];
    const adjacentItem = siblings[adjacentIndex];
    if (!currentItem || !adjacentItem) return { moved: false };

    const [firstUpdate, secondUpdate] = await Promise.all([
      context.supabase
        .from("navigation_items")
        .update({ sort_order: adjacentItem.sort_order, updated_at: new Date().toISOString() })
        .eq("id", currentItem.id),
      context.supabase
        .from("navigation_items")
        .update({ sort_order: currentItem.sort_order, updated_at: new Date().toISOString() })
        .eq("id", adjacentItem.id),
    ]);
    if (firstUpdate.error || secondUpdate.error)
      throw new Error("Urutan menu belum dapat diperbarui.");
    return { moved: true };
  });

const identityInputSchema = z.object({
  logo_url: z
    .string()
    .trim()
    .max(2048)
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? undefined : normalizeLink(value))),
  name: z.string().trim().min(1).max(160),
  short_name: z.string().trim().min(1).max(80),
  description: z.string().max(500),
  name_visible: z.boolean().optional(),
  description_visible: z.boolean().optional(),
  contact_phone: z.string().trim().max(40).nullable(),
  contact_phone_visible: z.boolean(),
  contact_email: z.string().trim().email().nullable().or(z.literal("")),
  contact_email_visible: z.boolean(),
  whatsapp_number: z.string().trim().max(30).nullable().optional(),
  whatsapp_visible: z.boolean().optional(),
  whatsapp_message: z.string().trim().max(300).nullable().optional(),
  cta_label: z.string().trim().max(80).nullable(),
  cta_url: z.string().trim().max(2048).nullable(),
  cta_visible: z.boolean(),
  social_links: z
    .array(
      z.object({
        provider: z.enum([
          "facebook",
          "instagram",
          "tiktok",
          "youtube",
          "x",
          "linkedin",
          "whatsapp",
          "threads",
          "custom",
        ]),
        label: z.string().trim().max(40).default(""),
        url: z.string().trim().max(2048).nullable(),
        is_visible: z.boolean(),
        sort_order: z.number().int().min(0).max(99),
      }),
    )
    .max(20),
});

export const updatePortalIdentity = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => identityInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertContentAdmin(context.supabase, context.userId);
    if (
      data.logo_url &&
      !/^\/api\/public\/media\/(home|news|pages|banners|inline)\/[0-9a-f-]{36}\.(png|jpe?g|webp|gif)$/i.test(
        data.logo_url,
      )
    ) {
      throw new Error("Gunakan gambar unggahan untuk logo portal.");
    }
    data.cta_url = normalizeLink(data.cta_url);
    safeHttpsUrl(data.cta_url?.startsWith("/") ? null : data.cta_url);
    const socialNames: Record<string, string> = {
      facebook: "Facebook",
      instagram: "Instagram",
      tiktok: "TikTok",
      youtube: "YouTube",
      x: "X",
      linkedin: "LinkedIn",
      whatsapp: "WhatsApp",
      threads: "Threads",
      custom: "media sosial",
    };
    data.social_links = data.social_links
      .map((link) => ({ ...link, url: normalizeLink(link.url) }))
      .filter(
        (link) =>
          link.url || ["facebook", "instagram", "tiktok", "youtube"].includes(link.provider),
      );
    for (const socialLink of data.social_links) {
      try {
        safeHttpsUrl(socialLink.url);
      } catch {
        throw new Error(
          `Tautan ${socialLink.label || socialNames[socialLink.provider]} belum valid. Contoh: https://alamat-media-sosial.com/akun-anda`,
        );
      }
    }
    if (data.contact_email && data.contact_email.length > 0 && !data.contact_email.includes("@")) {
      throw new Error("Alamat email belum valid.");
    }
    const cleanWhatsappNumber = data.whatsapp_number?.trim() || null;
    if (cleanWhatsappNumber && !isValidWaPhone(cleanWhatsappNumber)) {
      throw new Error(
        "Nomor WhatsApp (wa.me) tidak valid. Gunakan angka seperti 081234567890 atau 6281234567890.",
      );
    }

    const { data: current, error: currentError } = await context.supabase
      .from("portal_settings")
      .select("value")
      .eq("key", "identity")
      .maybeSingle();
    if (currentError) throw new Error("Identitas portal belum dapat dibaca.");
    const prior = (current?.value as unknown as Partial<PortalIdentity> | undefined) ?? {};
    const value = {
      ...brandVisibility(data, prior),
      name: data.name,
      short_name: data.short_name,
      description: data.description,
      logo_url: data.logo_url === undefined ? (prior.logo_url ?? null) : data.logo_url,
      contact_phone: data.contact_phone || null,
      contact_phone_visible: data.contact_phone_visible,
      contact_email: data.contact_email || null,
      contact_email_visible: data.contact_email_visible,
      whatsapp_number: cleanWhatsappNumber,
      whatsapp_visible: data.whatsapp_visible ?? prior.whatsapp_visible ?? true,
      whatsapp_message: data.whatsapp_message?.trim() || null,
      cta_label: data.cta_label || null,
      cta_url: data.cta_url || null,
      cta_visible: data.cta_visible,
      timezone: "Asia/Makassar",
      font: "Roboto",
      colors: { maroon: "#8B0000", red: "#D62828" },
      social_links: data.social_links,
    } as unknown as NonNullable<Json>;

    const { error } = await context.supabase.from("portal_settings").upsert({
      key: "identity",
      value,
      is_public: true,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Identitas portal belum dapat disimpan.");
    await invalidateCmsMediaCache();
    return { saved: true };
  });
