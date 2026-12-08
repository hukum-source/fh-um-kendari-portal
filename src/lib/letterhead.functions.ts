import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import type { Json } from "@/integrations/supabase/types";
import { emptyLetterhead, type Letterhead } from "./letterhead";
import { sanitizeRichHtml } from "./rich-text.server";
import { normalizePublicMediaText, normalizePublicMediaValue } from "./public-media-url";

function normalizeLetterheadMediaText(value: string): string {
  const withoutLocalOrigin = value.replace(
    /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=\/(?:api\/public\/)?media\/)/gi,
    "",
  );
  return normalizePublicMediaText(withoutLocalOrigin);
}

const optionalLogoUrl = z
  .string()
  .max(1000)
  .default("")
  .transform(normalizeLetterheadMediaText)
  .refine(
    (v) =>
      v === "" ||
      v.startsWith("/media/") ||
      v.startsWith("/api/public/media/") ||
      v.startsWith("https://"),
    "Logo tidak valid.",
  );

const optionalRichHtml = z
  .string()
  .max(100000)
  .default("")
  .transform((v) => sanitizeRichHtml(normalizeLetterheadMediaText(v)));

const optionalTemplatePath = z
  .string()
  .regex(/^$|^[a-f0-9-]{36}\.docx$/)
  .default("");

const schema = z.object({
  logo_url: optionalLogoUrl,
  line1: z.string().trim().max(160).default(""),
  line2: z.string().trim().max(160).default(""),
  line3: z.string().trim().max(160).default(""),
  address: z.string().trim().max(300).default(""),
  contact: z.string().trim().max(300).default(""),
  template_html: optionalRichHtml,
  footer_html: optionalRichHtml,
  template_name: z.string().max(200).default(""),
  template_path: optionalTemplatePath,
  portrait_enabled: z.boolean().default(true),
  landscape_enabled: z.boolean().default(true),
  landscape_logo_url: optionalLogoUrl,
  landscape_line1: z.string().trim().max(160).default(""),
  landscape_line2: z.string().trim().max(160).default(""),
  landscape_line3: z.string().trim().max(160).default(""),
  landscape_address: z.string().trim().max(300).default(""),
  landscape_contact: z.string().trim().max(300).default(""),
  landscape_template_html: optionalRichHtml,
  landscape_footer_html: optionalRichHtml,
  landscape_template_name: z.string().max(200).default(""),
  landscape_template_path: optionalTemplatePath,
});

export const getLetterhead = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const [admin, superAdmin] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (admin.error || superAdmin.error || (!admin.data && !superAdmin.data))
      throw new Error("Akses ditolak.");
    const { data } = await context.supabase
      .from("portal_settings")
      .select("value")
      .eq("key", "letterhead")
      .maybeSingle();
    const parsed = schema.safeParse(data?.value ?? {});
    return { letterhead: (parsed.success ? parsed.data : emptyLetterhead) as Letterhead };
  });

function normalizePrintableLetterheadRecord(raw: unknown): Letterhead {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyLetterhead;
  const normalized = normalizePublicMediaValue(raw) as Record<string, unknown>;
  const str = (key: string) => (typeof normalized[key] === "string" ? normalized[key].trim() : "");
  const html = (key: string) =>
    sanitizeRichHtml(typeof normalized[key] === "string" ? normalized[key] : "");
  const bool = (key: string, fallback = true) =>
    typeof normalized[key] === "boolean" ? normalized[key] : fallback;
  return {
    logo_url: str("logo_url"),
    line1: str("line1"),
    line2: str("line2"),
    line3: str("line3"),
    address: str("address"),
    contact: str("contact"),
    template_html: html("template_html"),
    footer_html: html("footer_html"),
    portrait_enabled: bool("portrait_enabled", true),
    landscape_enabled: bool("landscape_enabled", true),
    landscape_logo_url: str("landscape_logo_url"),
    landscape_line1: str("landscape_line1"),
    landscape_line2: str("landscape_line2"),
    landscape_line3: str("landscape_line3"),
    landscape_address: str("landscape_address"),
    landscape_contact: str("landscape_contact"),
    landscape_template_html: html("landscape_template_html"),
    landscape_footer_html: html("landscape_footer_html"),
  };
}

function hasAnyLetterheadContent(h: Letterhead): boolean {
  return Boolean(
    h.logo_url ||
    h.line1 ||
    h.line2 ||
    h.line3 ||
    h.address ||
    h.contact ||
    h.template_html?.trim() ||
    h.footer_html?.trim() ||
    h.landscape_logo_url ||
    h.landscape_line1 ||
    h.landscape_line2 ||
    h.landscape_line3 ||
    h.landscape_address ||
    h.landscape_contact ||
    h.landscape_template_html?.trim() ||
    h.landscape_footer_html?.trim(),
  );
}

export const getPrintableLetterhead = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const row = await context.supabase
      .from("portal_settings")
      .select("value,updated_at")
      .eq("key", "letterhead_print")
      .eq("is_public", true)
      .maybeSingle();
    const fromPrint = normalizePrintableLetterheadRecord(row.data?.value);
    const printUpdatedAt = row.data?.updated_at ? Date.parse(row.data.updated_at) : 0;

    // Also inspect private `letterhead` (omitting template_path/template_name) so stale `letterhead_print` rows never hide newer settings.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const fallbackRow = await supabaseAdmin
        .from("portal_settings")
        .select("value,updated_at")
        .eq("key", "letterhead")
        .maybeSingle();
      const fromMain = normalizePrintableLetterheadRecord(fallbackRow.data?.value);
      const mainUpdatedAt = fallbackRow.data?.updated_at
        ? Date.parse(fallbackRow.data.updated_at)
        : 0;
      if (
        hasAnyLetterheadContent(fromMain) &&
        (!hasAnyLetterheadContent(fromPrint) || mainUpdatedAt >= printUpdatedAt)
      ) {
        return { letterhead: fromMain };
      }
    } catch {
      /* Ignore fallback lookup failure in client-only contexts. */
    }
    if (hasAnyLetterheadContent(fromPrint)) {
      return { letterhead: fromPrint };
    }
    return { letterhead: emptyLetterhead };
  });

export const saveLetterhead = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => schema.parse(input))
  .handler(async ({ data, context }) => {
    const [a, s] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (!a.data && !s.data) throw new Error("Akses ditolak.");
    const {
      template_path: _path,
      template_name: _name,
      landscape_template_path: _lPath,
      landscape_template_name: _lName,
      ...printable
    } = data;
    const { error } = await context.supabase.from("portal_settings").upsert([
      {
        key: "letterhead",
        value: data as unknown as NonNullable<Json>,
        is_public: false,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      },
      {
        key: "letterhead_print",
        value: printable as NonNullable<Json>,
        is_public: true,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      },
    ]);
    if (error) throw new Error("Kop belum dapat disimpan.");
    try {
      const [{ invalidatePublishedMediaSnapshot }, { invalidatePublicMediaCache }] =
        await Promise.all([
          import("./media-access.server"),
          import("./public-media-response.server"),
        ]);
      invalidatePublishedMediaSnapshot();
      invalidatePublicMediaCache("media:");
    } catch {
      /* Ignore cache invalidation in isolated test contexts. */
    }
    return { saved: true };
  });
