import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Tables } from "@/integrations/supabase/types";
import type { PublicBroadcast } from "./announcements";
import { createPublicPortalClient } from "./portal-data.server";
import {
  DEFAULT_PUBLIC_NAVIGATION,
  ensurePublicInventoryNavigation,
  getPageSlugAliases,
  hasInventoryNavigationItem,
} from "./portal-navigation";
import { getSupabaseAdmin } from "./supabase-admin.server";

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
  whatsapp_number?: string | null;
  whatsapp_visible?: boolean;
  whatsapp_message?: string | null;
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

export type PortalSettings = {
  identity: PortalIdentity | null;
  navigation: PublicNavigationItem[];
  broadcasts?: PublicBroadcast[];
  error: string | null;
};

async function fetchPublicBroadcasts(
  fallbackClient: ReturnType<typeof createPublicPortalClient>,
): Promise<PublicBroadcast[]> {
  const reader = (await getSupabaseAdmin()) ?? fallbackClient;
  if (!reader) return [];
  const { data, error } = await reader
    .from("announcements")
    .select("id,title,body,audience_roles,published_at,created_at")
    .eq("status", "published")
    .contains("audience_roles", ["public"])
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(10);
  if (error || !data) return [];
  return data;
}

export const getPublicPortal = createServerFn({ method: "GET" }).handler(async () => {
  const client = createPublicPortalClient();
  if (!client) {
    return {
      identity: null,
      navigation: DEFAULT_PUBLIC_NAVIGATION,
      broadcasts: [] as PublicBroadcast[],
      error: "Informasi portal belum dapat dimuat.",
    };
  }

  const [identityResult, navigationResult, broadcasts] = await Promise.all([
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
    fetchPublicBroadcasts(client),
  ]);

  let rawNavigation = navigationResult.data ?? [];
  let shouldForceFallback = rawNavigation.length === 0;

  if (rawNavigation.length > 0 && !hasInventoryNavigationItem(rawNavigation)) {
    try {
      const adminClient = await getSupabaseAdmin();
      if (adminClient) {
        const { data: allNav } = await adminClient
          .from("navigation_items")
          .select("*")
          .order("sort_order")
          .order("label")
          .limit(500);
        if (allNav) {
          const { ensureInventoryNavigationInDatabase } = await import("./navigation-seed.server");
          const ensured = await ensureInventoryNavigationInDatabase(adminClient, allNav);
          rawNavigation = ensured.navigation
            .filter((item) => item.is_active && item.is_visible)
            .map(({ id, parent_id, label, target_type, target_url, page_slug, sort_order }) => ({
              id,
              parent_id,
              label,
              target_type,
              target_url,
              page_slug,
              sort_order,
            }));
          shouldForceFallback = false;
        } else {
          shouldForceFallback = true;
        }
      } else {
        shouldForceFallback = true;
      }
    } catch {
      shouldForceFallback = true;
    }
  }

  const navigation =
    rawNavigation.length === 0
      ? DEFAULT_PUBLIC_NAVIGATION
      : shouldForceFallback
        ? ensurePublicInventoryNavigation(rawNavigation)
        : rawNavigation;

  return {
    identity: (identityResult.data?.value as unknown as PortalIdentity | undefined) ?? null,
    navigation,
    broadcasts,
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

    const slugCandidates = getPageSlugAliases(data.slug);
    for (const candidate of slugCandidates) {
      const { data: page, error } = await client
        .from("cms_pages")
        .select("title,slug,summary,cover_image_url,body,published_at")
        .eq("slug", candidate)
        .eq("status", "published")
        .maybeSingle();

      if (error) {
        return { page: null, error: "Laman belum dapat dimuat." };
      }
      if (page) {
        return { page: page as PublicPage, error: null };
      }
    }

    return { page: null, error: null };
  });
