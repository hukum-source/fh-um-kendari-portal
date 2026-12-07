import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { resolvePortalRole } from "./access-rules";
import { announcementSchema, type PublicBroadcast } from "./announcements";
import { notifyAnnouncementRecipients } from "./notifications.server";
import { createPublicPortalClient } from "./portal-data.server";
import { getSupabaseAdmin } from "./supabase-admin.server";

async function assertAnnouncementStaff(supabase: SupabaseClient<Database>, userId: string) {
  const checks = await Promise.all(
    (["admin", "super_admin", "tendik"] as const).map((role) =>
      supabase.rpc("has_role", { _user_id: userId, _role: role }),
    ),
  );
  if (checks.some((item) => item.error)) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!checks.some((item) => item.data)) throw new Error("Akses ditolak.");
}

export const listAnnouncements = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertAnnouncementStaff(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Daftar pengumuman belum dapat dimuat.");
    return { announcements: data ?? [] };
  });

export const listMyActiveBroadcasts = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }): Promise<{ broadcasts: PublicBroadcast[] }> => {
    const rolesResult = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesResult.error) return { broadcasts: [] };
    const role = resolvePortalRole((rolesResult.data ?? []).map((row) => row.role));
    const targetRoles = role ? [role, "public"] : ["public"];
    const reader = (await getSupabaseAdmin()) ?? context.supabase;
    const { data, error } = await reader
      .from("announcements")
      .select("id,title,body,audience_roles,published_at,created_at")
      .eq("status", "published")
      .overlaps("audience_roles", targetRoles)
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(10);
    if (error || !data) return { broadcasts: [] };
    return { broadcasts: data };
  });

export const listPublicActiveBroadcasts = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ broadcasts: PublicBroadcast[] }> => {
    const reader = (await getSupabaseAdmin()) ?? createPublicPortalClient();
    if (!reader) return { broadcasts: [] };
    const { data, error } = await reader
      .from("announcements")
      .select("id,title,body,audience_roles,published_at,created_at")
      .eq("status", "published")
      .contains("audience_roles", ["public"])
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(10);
    if (error || !data) return { broadcasts: [] };
    return { broadcasts: data };
  },
);

export const saveAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => announcementSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAnnouncementStaff(context.supabase, context.userId);
    const { id, ...fields } = data;
    const row = {
      ...fields,
      updated_by: context.userId,
      published_at: fields.status === "published" ? new Date().toISOString() : null,
    };
    const result = id
      ? await context.supabase.from("announcements").update(row).eq("id", id).select("*").single()
      : await context.supabase
          .from("announcements")
          .insert({ ...row, created_by: context.userId })
          .select("*")
          .single();
    if (result.error || !result.data) throw new Error("Pengumuman belum dapat disimpan.");
    if (result.data.status === "published") {
      await notifyAnnouncementRecipients(context.supabase, result.data);
    }
    return { announcement: result.data };
  });

export const deleteAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAnnouncementStaff(context.supabase, context.userId);
    const { error } = await context.supabase.from("announcements").delete().eq("id", data.id);
    if (error) throw new Error("Pengumuman belum dapat dihapus.");
    return { deleted: true };
  });

export const getMyNotifications = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("notifications")
      .select("id,title,body,href,read_at,created_at,notification_type")
      .eq("recipient_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error("Notifikasi belum dapat dimuat.");
    return { notifications: data ?? [] };
  });

export const getMyUnreadNotificationCount = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const { count, error } = await context.supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", context.userId)
      .is("read_at", null);
    if (error) throw new Error("Jumlah notifikasi belum dapat dimuat.");
    return { count: count ?? 0 };
  });

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({ id: z.string().uuid().optional(), all: z.boolean().optional() })
      .refine(
        (value) => Boolean(value.id) !== Boolean(value.all),
        "Pilih satu notifikasi atau tandai semua.",
      )
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("recipient_id", context.userId)
      .is("read_at", null);
    if (data.id) query = query.eq("id", data.id);
    const { error } = await query;
    if (error) throw new Error("Status notifikasi belum dapat diperbarui.");
    return { saved: true };
  });

export const deleteReadNotifications = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        ids: z.array(z.string().uuid()).min(1).max(200).optional(),
        allRead: z.boolean().optional(),
      })
      .refine(
        (value) => Boolean(value.ids?.length) !== Boolean(value.allRead),
        "Pilih notifikasi terbaca atau pilih hapus semua terbaca.",
      )
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const writer = (await getSupabaseAdmin()) ?? context.supabase;
    let query = writer
      .from("notifications")
      .delete()
      .eq("recipient_id", context.userId)
      .not("read_at", "is", null);
    if (data.ids?.length) {
      query = query.in("id", data.ids);
    }
    const { data: deletedRows, error } = await query.select("id");
    if (error) {
      if (
        error.code === "42501" ||
        error.message.toLowerCase().includes("permission denied") ||
        error.message.toLowerCase().includes("row-level security")
      ) {
        throw new Error(
          "Izin hapus notifikasi belum aktif di basis data. Jalankan /sql/notifications-delete-read.sql di Supabase SQL Editor atau aktifkan SUPABASE_SERVICE_ROLE_KEY.",
        );
      }
      throw new Error("Notifikasi belum dapat dihapus.");
    }
    return { deletedIds: (deletedRows ?? []).map((row) => row.id) };
  });
