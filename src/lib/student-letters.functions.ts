import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { requireAuth } from "./auth-mfa-middleware";
import {
  activeLetterSettingsSchema,
  activeLetterInputSchema,
  emptyActiveLetterSettings,
  buildStudentLetterData,
  studentLetterFields,
  validateStudentLetterAnswers,
} from "./student-letter-schema";
import { extractFields } from "./letter-template";
import { renderStudentLetter } from "./student-letter-document.server";
import { manualActiveFields, resultRoute } from "./service-result-schema";

const settingsKey = "active_student_letter";
const bucket = "student-letter-results";
async function permissions(db: SupabaseClient<Database>, userId: string) {
  const [admin, superAdmin, student] = await Promise.all([
    db.rpc("has_role", { _user_id: userId, _role: "admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "student" }),
  ]);
  if (admin.error || superAdmin.error || student.error)
    throw new Error("Izin akun belum dapat diverifikasi.");
  const staff = Boolean(admin.data || superAdmin.data);
  if (!staff && !student.data) throw new Error("Akses ditolak.");
  return { staff, student: Boolean(student.data) };
}
async function readSettings(db: SupabaseClient<Database>) {
  const r = await db.from("portal_settings").select("value").eq("key", settingsKey).maybeSingle();
  if (r.error) throw new Error("Pengaturan surat belum dapat dimuat.");
  return r.data ? activeLetterSettingsSchema.parse(r.data.value) : emptyActiveLetterSettings;
}
export const getStudentLetterWorkspace = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const role = await permissions(context.supabase, context.userId);
    // Students cannot read private settings or raw templates directly; expose only form metadata after role checks.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settings = await readSettings(supabaseAdmin);
    const [template, letters, profile] = await Promise.all([
      settings.template_id
        ? supabaseAdmin
            .from("letter_templates")
            .select("id,name,fields")
            .eq("id", settings.template_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      context.supabase
        .from("student_letters")
        .select("id,letter_number,template_name,answers,status,admin_note,file_path,created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      context.supabase
        .from("profiles")
        .select("display_name,nim,study_program_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
    ]);
    if (letters.error || profile.error || template.error)
      throw new Error("Data surat belum dapat dimuat.");
    const fields = z
      .array(z.object({ key: z.string(), label: z.string() }))
      .parse(template.data?.fields ?? []);
    const program = profile.data?.study_program_id
      ? await context.supabase
          .from("study_programs")
          .select("name")
          .eq("id", profile.data.study_program_id)
          .maybeSingle()
      : null;
    if (program?.error) throw new Error("Program studi belum dapat dimuat.");
    return {
      staff: role.staff,
      settings: role.staff ? settings : null,
      available: Boolean(template.data),
      fields: template.data ? studentLetterFields(fields) : manualActiveFields,
      templateName: template.data?.name ?? "",
      letters: letters.data ?? [],
      identity: {
        name: profile.data?.display_name ?? "",
        nim: profile.data?.nim ?? "",
        program: program?.data?.name ?? "",
      },
    };
  });
export const saveStudentLetterSettings = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => activeLetterSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.staff) throw new Error("Hanya Admin atau Super Admin yang dapat mengatur layanan.");
    if (data.template_id) {
      const row = await context.supabase
        .from("letter_templates")
        .select("file_path")
        .eq("id", data.template_id)
        .maybeSingle();
      if (row.error || !row.data) throw new Error("Template tidak ditemukan.");
      const file = await context.supabase.storage
        .from("letter-templates")
        .download(row.data.file_path);
      if (file.error || !file.data) throw new Error("Berkas template tidak tersedia.");
      try {
        renderStudentLetter(await file.data.arrayBuffer(), {});
      } catch {
        throw new Error("Isian template Word tidak valid. Periksa penulisan {{...}}.");
      }
    }
    const result = await context.supabase.from("portal_settings").upsert({
      key: settingsKey,
      value: data as unknown as NonNullable<Json>,
      is_public: false,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (result.error) throw new Error("Pengaturan belum dapat disimpan.");
    return { saved: true };
  });
export const issueStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => activeLetterInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.student) throw new Error("Layanan ini hanya untuk mahasiswa.");
    const existing = await context.supabase
      .from("student_letters")
      .select("id")
      .eq("id", data.request_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing.error) throw new Error("Riwayat surat belum dapat diperiksa.");
    if (existing.data) {
      const row = await context.supabase
        .from("student_letters")
        .select("status")
        .eq("id", existing.data.id)
        .single();
      return { id: existing.data.id, automatic: row.data?.status === "approved" };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settings = await readSettings(supabaseAdmin);
    const [template, profile] = await Promise.all([
      settings.template_id
        ? supabaseAdmin
            .from("letter_templates")
            .select("id,name,file_path")
            .eq("id", settings.template_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      context.supabase
        .from("profiles")
        .select("display_name,nim,study_program_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
    ]);
    if (template.error) throw new Error("Template surat belum dapat diperiksa.");
    if (profile.error || !profile.data?.study_program_id)
      throw new Error("Lengkapi profil dan program studi terlebih dahulu.");
    const program = await context.supabase
      .from("study_programs")
      .select("name")
      .eq("id", profile.data.study_program_id)
      .maybeSingle();
    if (program.error || !program.data) throw new Error("Program studi tidak tersedia.");
    if (!template.data) {
      const answers = validateStudentLetterAnswers(manualActiveFields, data.answers);
      const number = `PENGAJUAN/${data.request_id.replace(/-/g, "").toUpperCase()}`;
      const merged = buildStudentLetterData(
        answers,
        {
          name: profile.data.display_name,
          nim: profile.data.nim ?? "",
          program: program.data.name,
        },
        settings,
        number,
        new Date(),
      );
      const saved = await supabaseAdmin
        .from("student_letters")
        .insert({
          id: data.request_id,
          user_id: context.userId,
          letter_number: number,
          template_name: "",
          file_path: "",
          answers: merged,
          status: resultRoute(null),
        })
        .select("id")
        .single();
      if (saved.error) throw new Error("Pengajuan surat belum dapat dikirim.");
      return { id: saved.data.id, automatic: false };
    }
    const file = await supabaseAdmin.storage
      .from("letter-templates")
      .download(template.data.file_path);
    if (file.error || !file.data) throw new Error("Template surat belum dapat dibaca.");
    const buffer = await file.data.arrayBuffer();
    const answers = validateStudentLetterAnswers(extractFields(buffer), data.answers);
    const now = new Date();
    const year = new Intl.DateTimeFormat("en", {
      year: "numeric",
      timeZone: "Asia/Makassar",
    }).format(now);
    const number = `${settings.number_prefix}/${year}/${data.request_id.replace(/-/g, "").toUpperCase()}`;
    const merged = buildStudentLetterData(
      answers,
      { name: profile.data.display_name, nim: profile.data.nim ?? "", program: program.data.name },
      settings,
      number,
      now,
    );
    const output = renderStudentLetter(buffer, merged);
    const path = `${context.userId}/${data.request_id}.docx`;
    const upload = await supabaseAdmin.storage.from(bucket).upload(path, output, {
      contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    if (upload.error) {
      const retry = await context.supabase
        .from("student_letters")
        .select("id")
        .eq("id", data.request_id)
        .maybeSingle();
      if (retry.data) return { id: retry.data.id, automatic: true };
      throw new Error("Hasil surat belum dapat disimpan. Coba kembali.");
    }
    const row = await supabaseAdmin
      .from("student_letters")
      .insert({
        id: data.request_id,
        user_id: context.userId,
        template_id: template.data.id,
        template_name: template.data.name,
        letter_number: number,
        answers: merged,
        file_path: path,
        status: resultRoute(template.data),
      })
      .select("id")
      .single();
    if (row.error) {
      await supabaseAdmin.storage.from(bucket).remove([path]);
      throw new Error("Surat belum dapat dicatat. Coba kembali.");
    }
    return { id: row.data.id, automatic: true };
  });
export const getStudentLetterDownload = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await permissions(context.supabase, context.userId);
    const row = await context.supabase
      .from("student_letters")
      .select("file_path,status")
      .eq("id", data.id)
      .maybeSingle();
    if (row.error || !row.data?.file_path || row.data.status !== "approved")
      throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    // Return bytes, not internal-origin URLs; the browser prepares a same-click download, also on iOS.
    const file = await context.supabase.storage.from(bucket).download(row.data.file_path);
    if (file.error || !file.data) throw new Error("Hasil surat belum dapat diunduh.");
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { base64: btoa(binary), filename: `surat-aktif-kuliah-${data.id}.docx` };
  });

export const reviewStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["in_review", "rejected", "approved"]),
        note: z.string().trim().max(3000).default(""),
        document_base64: z.string().max(14_000_000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.staff) throw new Error("Akses ditolak.");
    const row = await context.supabase
      .from("student_letters")
      .select("user_id,status")
      .eq("id", data.id)
      .maybeSingle();
    if (row.error || !row.data || ["approved", "rejected"].includes(row.data.status))
      throw new Error("Pengajuan tidak ditemukan atau sudah selesai.");
    if (row.data.user_id === context.userId)
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    if (data.status === "rejected" && !data.note) throw new Error("Catatan penolakan wajib diisi.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let path = "";
    if (data.status === "approved") {
      if (!data.document_base64) throw new Error("Unggah hasil surat Word terlebih dahulu.");
      let bytes: Uint8Array;
      try {
        bytes = Uint8Array.from(atob(data.document_base64), (c) => c.charCodeAt(0));
      } catch {
        throw new Error("Dokumen tidak valid.");
      }
      if (bytes.length > 10 * 1024 * 1024) throw new Error("Ukuran hasil surat maksimal 10 MB.");
      try {
        extractFields(bytes.buffer as ArrayBuffer);
      } catch {
        throw new Error("Gunakan dokumen Word .docx yang valid.");
      }
      path = `${row.data.user_id}/${crypto.randomUUID()}.docx`;
      const up = await supabaseAdmin.storage.from(bucket).upload(path, bytes, {
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      if (up.error) throw new Error("Hasil surat belum dapat disimpan.");
    }
    const saved = await supabaseAdmin
      .from("student_letters")
      .update({ status: data.status, admin_note: data.note, ...(path ? { file_path: path } : {}) })
      .eq("id", data.id)
      .eq("status", row.data.status)
      .select("id")
      .maybeSingle();
    if (saved.error || !saved.data) {
      if (path) await supabaseAdmin.storage.from(bucket).remove([path]);
      throw new Error("Status surat belum dapat disimpan.");
    }
    return { saved: true };
  });
