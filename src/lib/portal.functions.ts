import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json, Tables } from "@/integrations/supabase/types";
import { createPublicPortalClient } from "./portal-data.server";

export const socialProviders = [
  "facebook",
  "instagram",
  "tiktok",
  "youtube",
  "x",
  "linkedin",
  "whatsapp",
  "threads",
  "custom",
] as const;
export type SocialProvider = (typeof socialProviders)[number];
export const socialProviderLabels: Record<SocialProvider, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X (Twitter)",
  linkedin: "LinkedIn",
  whatsapp: "WhatsApp",
  threads: "Threads",
  custom: "Lainnya",
};

export type PortalIdentity = {
  name: string;
  short_name: string;
  description: string;
  name_visible?: boolean;
  description_visible?: boolean;
  logo_url: string | null;
  contact_phone: string | null;
  contact_phone_visible?: boolean;
  contact_email: string | null;
  contact_email_visible?: boolean;
  cta_label: string | null;
  cta_url: string | null;
  cta_visible?: boolean;
  timezone: string;
  font: string;
  colors: { maroon: string; red: string };
  social_links: Array<{
    provider: SocialProvider;
    label?: string;
    url: string | null;
    is_visible: boolean;
    sort_order: number;
  }>;
};

export type PublicNavigationItem = Pick<
  Tables<"navigation_items">,
  "id" | "parent_id" | "label" | "target_type" | "target_url" | "page_slug" | "sort_order"
>;

export type PublicPage = Pick<
  Tables<"cms_pages">,
  "title" | "slug" | "summary" | "cover_image_url" | "body" | "published_at"
>;

export const getPublicPortal = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) {
    return { identity: null, navigation: [], error: "Informasi portal belum dapat dimuat." };
  }

  const [identityResult, navigationResult] = await Promise.all([
    client
      .from("portal_settings")
      .select("value")
      .eq("key", "identity")
      .eq("is_public", true)
      .maybeSingle(),
    client
      .from("navigation_items")
      .select("id,parent_id,label,target_type,target_url,page_slug,sort_order")
      .eq("is_active", true)
      .eq("is_visible", true)
      .order("sort_order", { ascending: true })
      .order("label", { ascending: true }),
  ]);

  return {
    identity: (identityResult.data?.value as unknown as PortalIdentity | undefined) ?? null,
    navigation: navigationResult.data ?? [],
    error:
      identityResult.error || navigationResult.error
        ? "Informasi portal belum dapat dimuat."
        : null,
  };
});

export const getPublishedPage = createServerFn({ method: "GET" })
  .inputValidator((input: { slug: string }) =>
    z.object({ slug: z.string().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data }) => {
    const client = createPublicPortalClient();
    if (!client) return { page: null, error: "Laman belum dapat dimuat." };

    const { data: page, error } = await client
      .from("cms_pages")
      .select("title,slug,summary,cover_image_url,body,published_at")
      .eq("slug", data.slug)
      .eq("status", "published")
      .maybeSingle();

    return { page: page as PublicPage | null, error: error ? "Laman belum dapat dimuat." : null };
  });
