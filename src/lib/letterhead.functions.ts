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

const schema = z.object({
  logo_url: z
    .string()
    .max(1000)
    .transform(normalizeLetterheadMediaText)
    .refine(
      (v) =>
        v === "" ||
        v.startsWith("/media/") ||
        v.startsWith("/api/public/media/") ||
        v.startsWith("https://"),
      "Logo tidak valid.",
    ),
  line1: z.string().trim().max(160),
  line2: z.string().trim().max(160),
  line3: z.string().trim().max(160),
  address: z.string().trim().max(300),
  contact: z.string().trim().max(300),
  template_html: z
    .string()
    .max(100000)
    .default("")
    .transform((v) => sanitizeRichHtml(normalizeLetterheadMediaText(v))),
  footer_html: z
    .string()
    .max(100000)
    .default("")
    .transform((v) => sanitizeRichHtml(normalizeLetterheadMediaText(v))),
  template_name: z.string().max(200).default(""),
  template_path: z
    .string()
    .regex(/^$|^[a-f0-9-]{36}\.docx$/)
    .default(""),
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
  return {
    logo_url: str("logo_url"),
    line1: str("line1"),
    line2: str("line2"),
    line3: str("line3"),
    address: str("address"),
    contact: str("contact"),
    template_html: sanitizeRichHtml(
      typeof normalized["template_html"] === "string" ? normalized["template_html"] : "",
    ),
    footer_html: sanitizeRichHtml(
      typeof normalized["footer_html"] === "string" ? normalized["footer_html"] : "",
    ),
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
    h.footer_html?.trim(),
  );
}

export const getPrintableLetterhead = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const row = await context.supabase
      .from("portal_settings")
      .select("value")
      .eq("key", "letterhead_print")
      .eq("is_public", true)
      .maybeSingle();
    const fromPrint = normalizePrintableLetterheadRecord(row.data?.value);
    if (hasAnyLetterheadContent(fromPrint)) {
      return { letterhead: fromPrint };
    }
    // Fallback to private `letterhead` (omitting template_path/template_name) if `letterhead_print` is absent or empty.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const fallbackRow = await supabaseAdmin
        .from("portal_settings")
        .select("value")
        .eq("key", "letterhead")
        .maybeSingle();
      const fromMain = normalizePrintableLetterheadRecord(fallbackRow.data?.value);
      if (hasAnyLetterheadContent(fromMain)) {
        return { letterhead: fromMain };
      }
    } catch {
      /* Ignore fallback lookup failure in client-only contexts. */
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
    const { template_path: _path, template_name: _name, ...printable } = data;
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
