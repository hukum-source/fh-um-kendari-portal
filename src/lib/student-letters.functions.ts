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
import {
  allocateUniqueFallbackNumber,
  allocateUniqueOutgoingNumber,
  assertUniqueLetterNumber,
  readNumberingSchemes,
  readTemplateMetaMap,
  writeNumberingSchemes,
} from "./letter-numbering.server";
import {
  normalizeConfiguredFields,
  type OutgoingNumberingScheme,
} from "./outgoing-letter-config";
import { notifyRecipients, notifyStaffRoles } from "./notifications.server";
import { statusLabels, type ServiceStatus } from "./service-config";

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
    const fields = normalizeConfiguredFields(template.data?.fields ?? []);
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
      enabled: settings.enabled,
      available: settings.enabled && Boolean(template.data),
      fields: template.data
        ? studentLetterFields(fields)
        : manualActiveFields.map((field) => ({
            ...field,
            type: "text" as const,
            required: true,
            options: [],
            enabled: true,
            helpText: "",
          })),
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
    if (data.numbering_scheme_id) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const schemes = await readNumberingSchemes(supabaseAdmin);
      const scheme = schemes.find((s) => s.id === data.numbering_scheme_id);
      if (!scheme) throw new Error("Skema penomoran surat yang dipilih tidak ditemukan.");
      if (!data.number_prefix.trim()) {
        data.number_prefix = scheme.code;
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
    const [settings, metaMap] = await Promise.all([
      readSettings(supabaseAdmin),
      readTemplateMetaMap(supabaseAdmin),
    ]);
    if (!settings.enabled) throw new Error("Layanan Surat Aktif Kuliah sedang dinonaktifkan.");
    const [template, profile] = await Promise.all([
      settings.template_id
        ? supabaseAdmin
            .from("letter_templates")
            .select("id,name,file_path,fields")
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

    const now = new Date();
    if (!template.data) {
      const answers = validateStudentLetterAnswers(manualActiveFields, data.answers);
      const number = await allocateUniqueFallbackNumber(supabaseAdmin, "PENGAJUAN", now);
      const merged = buildStudentLetterData(
        answers,
        {
          name: profile.data.display_name,
          nim: profile.data.nim ?? "",
          program: program.data.name,
        },
        settings,
        number,
        now,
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
      const studentTag = profile.data.nim?.trim()
        ? `${profile.data.display_name} (NIM ${profile.data.nim.trim()})`
        : profile.data.display_name;
      await notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
        excludeUserId: context.userId,
        title: "Pengajuan Surat Aktif Kuliah baru",
        body: `${studentTag} mengajukan Surat Keterangan Aktif Kuliah (${number}). Menunggu peninjauan petugas.`,
        href: "/dashboard?menu=services",
        notificationType: "student_letter",
      });
      return { id: saved.data.id, automatic: false };
    }

    const file = await supabaseAdmin.storage
      .from("letter-templates")
      .download(template.data.file_path);
    if (file.error || !file.data) throw new Error("Template surat belum dapat dibaca.");
    const buffer = await file.data.arrayBuffer();
    const detectedFields = extractFields(buffer);
    const configuredFields = normalizeConfiguredFields(template.data.fields ?? []);
    const fields = configuredFields.length
      ? configuredFields.filter((field) => detectedFields.some((detected) => detected.key === field.key))
      : detectedFields.map((field) => ({
          ...field,
          type: "text" as const,
          required: true,
          options: [],
          enabled: true,
          helpText: "",
        }));
    const answers = validateStudentLetterAnswers(fields, data.answers);

    const templateMeta = metaMap[template.data.id];
    const schemeId = settings.numbering_scheme_id || templateMeta?.numbering_scheme_id || null;
    let number = "";
    let letterType = templateMeta?.letter_type?.trim() || "Surat Keterangan Aktif Kuliah";
    let updatedSchemes: OutgoingNumberingScheme[] | null = null;

    if (schemeId) {
      // A selected scheme is authoritative: never silently issue a fallback number if it is invalid or inactive.
      const allocated = await allocateUniqueOutgoingNumber(supabaseAdmin, schemeId, now);
      number = allocated.letterNumber;
      letterType = allocated.scheme.letter_type || letterType;
      updatedSchemes = allocated.updatedSchemes;
    } else {
      number = await allocateUniqueFallbackNumber(
        supabaseAdmin,
        settings.number_prefix || "SK",
        now,
      );
    }

    const merged = buildStudentLetterData(
      answers,
      { name: profile.data.display_name, nim: profile.data.nim ?? "", program: program.data.name },
      settings,
      number,
      now,
      letterType,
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
    if (updatedSchemes) {
      await writeNumberingSchemes(supabaseAdmin, updatedSchemes, context.userId);
    }
    const studentTag = profile.data.nim?.trim()
      ? `${profile.data.display_name} (NIM ${profile.data.nim.trim()})`
      : profile.data.display_name;
    await Promise.all([
      notifyRecipients(context.supabase, {
        recipientIds: [context.userId],
        title: `${letterType} diterbitkan`,
        body: `Surat nomor ${number} berhasil diterbitkan otomatis dan siap diunduh.`,
        href: "/dashboard?menu=student-letters",
        notificationType: "student_letter",
      }),
      notifyStaffRoles(context.supabase, ["admin", "super_admin"], {
        excludeUserId: context.userId,
        title: `${letterType} terbit otomatis`,
        body: `${studentTag} menerbitkan ${letterType} (${number}).`,
        href: "/dashboard?menu=services",
        notificationType: "student_letter",
      }),
    ]);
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
        letter_number: z.string().trim().max(120).optional(),
        numbering_scheme_id: z.string().trim().max(80).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions(context.supabase, context.userId);
    if (!role.staff) throw new Error("Akses ditolak.");
    const row = await context.supabase
      .from("student_letters")
      .select("user_id,status,letter_number,answers")
      .eq("id", data.id)
      .maybeSingle();
    if (row.error || !row.data || ["approved", "rejected"].includes(row.data.status))
      throw new Error("Pengajuan tidak ditemukan atau sudah selesai.");
    if (row.data.user_id === context.userId)
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    if (data.status === "rejected" && !data.note) throw new Error("Catatan penolakan wajib diisi.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let nextNumber = row.data.letter_number;
    const nextAnswers =
      row.data.answers && typeof row.data.answers === "object" && !Array.isArray(row.data.answers)
        ? { ...(row.data.answers as Record<string, Json | undefined>) }
        : {};
    let updatedSchemes: OutgoingNumberingScheme[] | null = null;

    if (data.status === "approved") {
      if (data.letter_number && data.letter_number.trim()) {
        await assertUniqueLetterNumber(supabaseAdmin, data.letter_number, {
          direction: "outgoing",
          exclude: { table: "student_letters", id: data.id },
        });
        nextNumber = data.letter_number.trim();
        nextAnswers["nomor_surat"] = nextNumber;
      } else if (data.numbering_scheme_id) {
        const allocated = await allocateUniqueOutgoingNumber(
          supabaseAdmin,
          data.numbering_scheme_id,
          new Date(),
        );
        nextNumber = allocated.letterNumber;
        updatedSchemes = allocated.updatedSchemes;
        nextAnswers["nomor_surat"] = nextNumber;
        nextAnswers["jenis_surat"] = allocated.scheme.letter_type;
      } else if (/^PENGAJUAN\//i.test(nextNumber)) {
        const settings = await readSettings(supabaseAdmin);
        if (settings.numbering_scheme_id) {
          const allocated = await allocateUniqueOutgoingNumber(
            supabaseAdmin,
            settings.numbering_scheme_id,
            new Date(),
          );
          nextNumber = allocated.letterNumber;
          updatedSchemes = allocated.updatedSchemes;
          nextAnswers["nomor_surat"] = nextNumber;
          nextAnswers["jenis_surat"] = allocated.scheme.letter_type;
        }
      }
    }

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
      .update({
        status: data.status,
        admin_note: data.note,
        letter_number: nextNumber,
        answers: nextAnswers as NonNullable<Json>,
        ...(path ? { file_path: path } : {}),
      })
      .eq("id", data.id)
      .eq("status", row.data.status)
      .select("id")
      .maybeSingle();
    if (saved.error || !saved.data) {
      if (path) await supabaseAdmin.storage.from(bucket).remove([path]);
      throw new Error("Status surat belum dapat disimpan.");
    }
    if (updatedSchemes) {
      await writeNumberingSchemes(supabaseAdmin, updatedSchemes, context.userId);
    }
    const statusText = statusLabels[data.status as ServiceStatus] ?? data.status;
    const reviewTitle =
      data.status === "in_review"
        ? "Surat Aktif Kuliah sedang ditinjau"
        : data.status === "approved"
          ? "Surat Aktif Kuliah disetujui"
          : "Surat Aktif Kuliah ditolak";
    await notifyRecipients(context.supabase, {
      recipientIds: [row.data.user_id],
      title: reviewTitle,
      body: `Pengajuan surat (${nextNumber}) berstatus ${statusText}.${data.note ? ` Catatan: ${data.note}` : ""}`,
      href: "/dashboard?menu=student-letters",
      notificationType: "student_letter",
    });
    return { saved: true, letter_number: nextNumber };
  });
