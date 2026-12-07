import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { getSupabaseAdmin } from "./supabase-admin.server";

type PortalRole = Database["public"]["Enums"]["app_role"];

export interface NotificationDispatchInput {
  recipientIds: string[];
  title: string;
  body: string;
  href?: string;
  notificationType?: string;
}

export async function notifyRecipients(
  db: SupabaseClient<Database>,
  input: NotificationDispatchInput,
): Promise<number> {
  const unique = [...new Set(input.recipientIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return 0;
  try {
    const admin = (await getSupabaseAdmin()) ?? db;
    const title = input.title.trim().slice(0, 180) || "Notifikasi Portal";
    const body = input.body.trim().slice(0, 1000);
    const href = input.href?.trim() || "/dashboard";
    const notificationType = input.notificationType?.trim() || "system";
    const { error } = await admin.from("notifications").insert(
      unique.map((recipient_id) => ({
        recipient_id,
        title,
        body,
        href,
        notification_type: notificationType,
      })),
    );
    return error ? 0 : unique.length;
  } catch {
    return 0;
  }
}

export async function notifyStaffRoles(
  db: SupabaseClient<Database>,
  roles: PortalRole[],
  input: Omit<NotificationDispatchInput, "recipientIds"> & { excludeUserId?: string },
): Promise<number> {
  if (roles.length === 0) return 0;
  try {
    const admin = (await getSupabaseAdmin()) ?? db;
    const { data, error } = await admin.from("user_roles").select("user_id").in("role", roles);
    if (error || !data) return 0;
    const recipientIds = data
      .map((row) => row.user_id)
      .filter((id): id is string => Boolean(id) && id !== input.excludeUserId);
    return notifyRecipients(db, {
      recipientIds,
      title: input.title,
      body: input.body,
      ...(input.href !== undefined ? { href: input.href } : {}),
      ...(input.notificationType !== undefined ? { notificationType: input.notificationType } : {}),
    });
  } catch {
    return 0;
  }
}

export async function getUserDisplayLabel(
  db: SupabaseClient<Database>,
  userId: string,
  fallback = "Mahasiswa",
): Promise<string> {
  try {
    const reader = (await getSupabaseAdmin()) ?? db;
    const { data, error } = await reader
      .from("profiles")
      .select("display_name,nim,nidn")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data) return fallback;
    const name = data.display_name?.trim() || fallback;
    const idTag = data.nim?.trim()
      ? `NIM ${data.nim.trim()}`
      : data.nidn?.trim()
        ? `NIDN ${data.nidn.trim()}`
        : "";
    return idTag ? `${name} (${idTag})` : name;
  } catch {
    return fallback;
  }
}

export async function notifyAnnouncementRecipients(
  db: SupabaseClient<Database>,
  announcement: {
    id: string;
    title: string;
    body: string;
    audience_roles: string[];
    status: string;
  },
): Promise<number> {
  if (announcement.status !== "published") return 0;
  const targetRoles = announcement.audience_roles.filter(
    (role): role is PortalRole => role !== "public",
  );
  if (targetRoles.length === 0) return 0;
  try {
    const admin = await getSupabaseAdmin();
    const client = admin ?? db;
    const { data: roleRows, error: roleError } = await client
      .from("user_roles")
      .select("user_id")
      .in("role", targetRoles);
    if (roleError || !roleRows) return 0;
    const recipientIds = [...new Set(roleRows.map((row) => row.user_id).filter(Boolean))];
    if (recipientIds.length === 0) return 0;

    const rows = recipientIds.map((recipient_id) => ({
      recipient_id,
      announcement_id: announcement.id,
      notification_type: "announcement",
      title: announcement.title.trim().slice(0, 180),
      body: announcement.body.trim().slice(0, 500),
      href: "/dashboard",
    }));

    const { error } = await client
      .from("notifications")
      .upsert(rows, { onConflict: "recipient_id,announcement_id", ignoreDuplicates: true });
    return error ? 0 : recipientIds.length;
  } catch {
    return 0;
  }
}
