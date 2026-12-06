import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";

async function assertAnnouncementStaff(supabase: any, userId: string) {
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
    const db = context.supabase as any;
    await assertAnnouncementStaff(db, context.userId);
    const { data, error } = await db
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Daftar pengumuman belum dapat dimuat.");
    return { announcements: data ?? [] };
  });

const announcementSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(180),
  body: z.string().trim().min(1).max(12000),
  audience_roles: z
    .array(z.enum(["student", "lecturer", "tendik", "admin", "super_admin"]))
    .min(1)
    .max(5),
  status: z.enum(["draft", "published", "archived"]),
});

export const saveAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => announcementSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertAnnouncementStaff(db, context.userId);
    const { id, ...fields } = data;
    const row = {
      ...fields,
      updated_by: context.userId,
      published_at: fields.status === "published" ? new Date().toISOString() : null,
    };
    const result = id
      ? await db.from("announcements").update(row).eq("id", id).select("*").single()
      : await db
          .from("announcements")
          .insert({ ...row, created_by: context.userId })
          .select("*")
          .single();
    if (result.error || !result.data) throw new Error("Pengumuman belum dapat disimpan.");
    return { announcement: result.data };
  });

export const deleteAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertAnnouncementStaff(db, context.userId);
    const { error } = await db.from("announcements").delete().eq("id", data.id);
    if (error) throw new Error("Pengumuman belum dapat dihapus.");
    return { deleted: true };
  });

export const getMyNotifications = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    const { data, error } = await db
      .from("notifications")
      .select("id,title,body,href,read_at,created_at,notification_type")
      .eq("recipient_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw new Error("Notifikasi belum dapat dimuat.");
    return { notifications: data ?? [] };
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
    const db = context.supabase as any;
    let query = db
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("recipient_id", context.userId)
      .is("read_at", null);
    if (data.id) query = query.eq("id", data.id);
    const { error } = await query;
    if (error) throw new Error("Status notifikasi belum dapat diperbarui.");
    return { saved: true };
  });
