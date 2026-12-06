import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/integrations/supabase/types";
import {
  hasInventoryNavigationItem,
  INVENTORY_NAV_SEED_KEY,
  PUBLIC_INVENTORY_NAV_ITEM,
} from "./portal-navigation";

type NavigationRow = Tables<"navigation_items">;

/**
 * Ensures the "Inventaris" menu item exists in `navigation_items` once so it
 * shows up in Menu Management ("Menu Navigasi") while respecting subsequent
 * admin edits, visibility toggles, or deletions.
 */
export async function ensureInventoryNavigationInDatabase(
  db: SupabaseClient<Database>,
  currentNavigation: NavigationRow[],
  actorId?: string,
): Promise<{ navigation: NavigationRow[]; seeded: boolean }> {
  if (hasInventoryNavigationItem(currentNavigation)) {
    return { navigation: currentNavigation, seeded: true };
  }

  const { data: seedSetting } = await db
    .from("portal_settings")
    .select("value")
    .eq("key", INVENTORY_NAV_SEED_KEY)
    .maybeSingle();

  if (seedSetting?.value) {
    return { navigation: currentNavigation, seeded: true };
  }

  if (currentNavigation.length === 0) {
    return { navigation: currentNavigation, seeded: false };
  }

  const roots = currentNavigation.filter((item) => item.parent_id === null);
  const servicesRoot = roots.find(
    (item) => item.label.trim().toLocaleLowerCase("id-ID") === "layanan",
  );
  const maxRootOrder = roots.reduce((max, item) => Math.max(max, item.sort_order), -1);
  const insertOrder = servicesRoot ? servicesRoot.sort_order : maxRootOrder + 1;
  const now = new Date().toISOString();

  if (servicesRoot) {
    const rootsToShift = roots.filter((item) => item.sort_order >= insertOrder);
    for (const item of rootsToShift) {
      await db
        .from("navigation_items")
        .update({ sort_order: item.sort_order + 1, updated_at: now })
        .eq("id", item.id);
    }
  }

  const { data: inserted, error: insertError } = await db
    .from("navigation_items")
    .insert({
      parent_id: null,
      label: PUBLIC_INVENTORY_NAV_ITEM.label,
      target_type: PUBLIC_INVENTORY_NAV_ITEM.target_type,
      target_url: PUBLIC_INVENTORY_NAV_ITEM.target_url,
      page_slug: PUBLIC_INVENTORY_NAV_ITEM.page_slug,
      is_visible: true,
      is_active: true,
      sort_order: insertOrder,
      updated_at: now,
    })
    .select("*")
    .single();

  if (insertError || !inserted) {
    return { navigation: currentNavigation, seeded: false };
  }

  await db.from("portal_settings").upsert({
    key: INVENTORY_NAV_SEED_KEY,
    value: { seeded: true },
    is_public: false,
    ...(actorId ? { updated_by: actorId } : {}),
    updated_at: now,
  });

  const { data: refreshed } = await db
    .from("navigation_items")
    .select("*")
    .order("sort_order")
    .order("label")
    .limit(500);

  return {
    navigation: refreshed ?? [...currentNavigation, inserted],
    seeded: true,
  };
}
