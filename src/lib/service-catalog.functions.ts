import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";

const customField = z.object({
  id: z.string().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  type: z.enum(["short_text","paragraph","multiple_choice","checkboxes","dropdown","date","number","file"]),
  required: z.boolean(),
  options: z.array(z.string()).max(30),
  helpText: z.string().max(300),
});

export const getPublishedServiceBySlug = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ slug: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: service, error } = await supabaseAdmin.from("service_catalog")
      .select("id,slug,title,description,icon,fields,is_published")
      .eq("slug", data.slug).eq("is_published", true).maybeSingle();
    if (error) throw new Error("Layanan belum dapat dimuat.");
    return { service: service ? { ...service, fields: z.array(customField).parse(service.fields) } : null };
  });

export const submitCustomServiceRequest = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
    answers: z.record(z.string(), z.union([z.string().max(5000), z.array(z.string().max(300))])),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: isStudent, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "student" });
    if (roleError || !isStudent) throw new Error("Pengajuan hanya tersedia untuk akun mahasiswa.");
    const { data: service, error } = await context.supabase.from("service_catalog")
      .select("slug,title,fields").eq("slug", data.slug).eq("is_published", true).maybeSingle();
    if (error || !service) throw new Error("Layanan tidak ditemukan atau belum dipublikasikan.");
    const fields = z.array(customField).parse(service.fields);
    const details: Record<string, string> = {};
    for (const field of fields) {
      const raw = data.answers[field.id];
      const value = Array.isArray(raw) ? raw.join(", ") : (raw ?? "").trim();
      if (field.required && !value) throw new Error(field.label + " wajib diisi.");
      if (field.type === "multiple_choice" || field.type === "dropdown") {
        if (value && !field.options.includes(value)) throw new Error("Pilihan untuk " + field.label + " tidak valid.");
      }
      if (field.type === "checkboxes" && Array.isArray(raw) && raw.some((v) => !field.options.includes(v))) {
        throw new Error("Pilihan untuk " + field.label + " tidak valid.");
      }
      details[field.id] = value;
    }
    const title = service.title + " - " + new Date().toLocaleDateString("id-ID");
    const { data: created, error: insertError } = await context.supabase.from("service_catalog_submissions")
      .insert({ service_id: service.id, service_slug: service.slug, service_title: service.title, student_id: context.userId, answers: details, fields_snapshot: fields })
      .select("id,code").single();
    if (insertError || !created) throw new Error("Pengajuan belum dapat dikirim.");
    return { id: created.id, code: created.code };
  });

export const listCustomServiceSubmissions = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const [admin, superAdmin] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (admin.error || superAdmin.error || (!admin.data && !superAdmin.data)) throw new Error("Akses ditolak.");
    const { data, error } = await context.supabase.from("service_catalog_submissions")
      .select("id,code,service_title,service_slug,student_id,answers,fields_snapshot,status,admin_note,created_at")
      .order("created_at", { ascending: false }).limit(500);
    if (error) throw new Error("Daftar pengajuan formulir kustom belum dapat dimuat. Periksa migrasi database 0032.");
    const ids = [...new Set((data ?? []).map((row) => row.student_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = ids.length ? (await supabaseAdmin.from("profiles").select("user_id,display_name,nim").in("user_id", ids)).data ?? [] : [];
    const byId = new Map(profiles.map((p) => [p.user_id, p]));
    return { submissions: (data ?? []).map((row) => ({ ...row, student_name: byId.get(row.student_id)?.display_name ?? "Mahasiswa", student_nim: byId.get(row.student_id)?.nim ?? "" })) };
  });
