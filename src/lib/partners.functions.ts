import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertPartnerStaff(supabase: any, userId: string) {
  const checks = await Promise.all(
    (["admin", "super_admin", "tendik"] as const).map((role) =>
      supabase.rpc("has_role", { _user_id: userId, _role: role }),
    ),
  );
  if (checks.some((item) => item.error)) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!checks.some((item) => item.data)) throw new Error("Akses manajemen mitra ditolak.");
}

export const listPartners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase as any;
    await assertPartnerStaff(db, context.userId);
    const { data, error } = await db.from("partners").select("*").order("name", { ascending: true }).limit(2000);
    if (error) throw new Error("Daftar mitra belum dapat dimuat. Pastikan migration 0023 sudah diterapkan.");
    return { partners: data ?? [] };
  });

const optionalHttps = z.string().trim().max(1000).refine(
  (value) => value === "" || /^https:\/\//i.test(value),
  "Tautan harus menggunakan HTTPS.",
);
const partnerSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nama mitra wajib diisi.").max(200),
  category: z.enum(["institution", "government", "industry", "community", "education", "other"]),
  cooperation_type: z.string().trim().max(200),
  description: z.string().trim().max(5000),
  logo_url: optionalHttps,
  website_url: optionalHttps,
  contact_person: z.string().trim().max(200),
  contact_email: z.string().trim().max(200).refine((value) => value === "" || z.string().email().safeParse(value).success, "Format email kontak tidak valid."),
  contact_phone: z.string().trim().max(60),
  agreement_number: z.string().trim().max(160),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  status: z.enum(["active", "inactive", "expired"]),
  notes: z.string().trim().max(5000),
}).refine((value) => !value.start_date || !value.end_date || value.end_date >= value.start_date, {
  message: "Tanggal berakhir tidak boleh sebelum tanggal mulai.",
  path: ["end_date"],
});

export const savePartner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => partnerSchema.parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertPartnerStaff(db, context.userId);
    const { id, ...fields } = data;
    const row = { ...fields, updated_by: context.userId, updated_at: new Date().toISOString() };
    const result = id
      ? await db.from("partners").update(row).eq("id", id).select("*").single()
      : await db.from("partners").insert({ ...row, created_by: context.userId }).select("*").single();
    if (result.error || !result.data) throw new Error("Data mitra belum dapat disimpan.");
    return { partner: result.data };
  });

export const deletePartner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    await assertPartnerStaff(db, context.userId);
    const { error } = await db.from("partners").delete().eq("id", data.id);
    if (error) throw new Error("Data mitra belum dapat dihapus.");
    return { deleted: true };
  });
