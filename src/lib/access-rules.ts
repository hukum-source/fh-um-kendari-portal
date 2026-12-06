import type { Database } from "@/integrations/supabase/types";

export type PortalRole = Database["public"]["Enums"]["app_role"];

const rolePriority: PortalRole[] = ["super_admin", "admin", "lecturer", "tendik", "student"];

export function resolvePortalRole(roles: readonly PortalRole[]): PortalRole | null {
  return rolePriority.find((role) => roles.includes(role)) ?? null;
}

export function roleCanManageContent(role: PortalRole | null) {
  return role === "admin" || role === "super_admin";
}

export function roleCanManageAccounts(role: PortalRole | null) {
  return role === "super_admin";
}
