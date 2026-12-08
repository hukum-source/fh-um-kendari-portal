import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import type { Json } from "@/integrations/supabase/types";
import { emptyLetterhead, type Letterhead } from "./letterhead";
import { sanitizeRichHtml } from "./rich-text.server";
import { normalizePublicMediaValue } from "./public-media-url";

const schema = z.object({
  logo_url: z
    .string()
    .max(1000)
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
  template_html: z.string().max(100000).default("").transform(sanitizeRichHtml),
  footer_html: z.string().max(100000).default("").transform(sanitizeRichHtml),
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

export const getPrintableLetterhead = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const printableSchema = schema.omit({ template_path: true, template_name: true });
    const row = await context.supabase
      .from("portal_settings")
      .select("value")
      .eq("key", "letterhead_print")
      .eq("is_public", true)
      .maybeSingle();
    if (row.data?.value) {
      const parsed = printableSchema.safeParse(normalizePublicMediaValue(row.data.value));
      if (parsed.success) {
        return { letterhead: parsed.data as Letterhead };
      }
    }
    // Fallback to private `letterhead` (omitting template_path/template_name) if `letterhead_print` was not yet resaved.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const fallbackRow = await supabaseAdmin
        .from("portal_settings")
        .select("value")
        .eq("key", "letterhead")
        .maybeSingle();
      if (fallbackRow.data?.value && typeof fallbackRow.data.value === "object") {
        const raw = normalizePublicMediaValue(fallbackRow.data.value) as Record<string, unknown>;
        const { template_path: _p, template_name: _n, ...safeFields } = raw;
        const parsedFallback = printableSchema.safeParse(safeFields);
        if (parsedFallback.success) {
          return { letterhead: parsedFallback.data as Letterhead };
        }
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
    return { saved: true };
  });
