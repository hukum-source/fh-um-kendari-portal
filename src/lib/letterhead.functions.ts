import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import type { Json } from "@/integrations/supabase/types";
import { emptyLetterhead, type Letterhead } from "./letterhead";
import { sanitizeRichHtml } from './rich-text.server';

const schema = z.object({
  logo_url: z.string().max(1000).refine((v) => v === "" || v.startsWith("/media/") || v.startsWith("https://"), "Logo tidak valid."),
  line1: z.string().trim().max(160), line2: z.string().trim().max(160), line3: z.string().trim().max(160),
  address: z.string().trim().max(300), contact: z.string().trim().max(300),
  template_html: z.string().max(100000).default('').transform(sanitizeRichHtml),
  footer_html: z.string().max(100000).default('').transform(sanitizeRichHtml),
  template_name: z.string().max(200).default(''),
  template_path: z.string().regex(/^$|^[a-f0-9-]{36}\.docx$/).default(''),
});

export const getLetterhead = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("portal_settings").select("value").eq("key", "letterhead").maybeSingle();
    const parsed = schema.safeParse(data?.value ?? {});
    return { letterhead: (parsed.success ? parsed.data : emptyLetterhead) as Letterhead };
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
    const { error } = await context.supabase.from("portal_settings").upsert({
      key: "letterhead", value: data as unknown as NonNullable<Json>, is_public: false, updated_by: context.userId, updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Kop belum dapat disimpan.");
    return { saved: true };
  });
