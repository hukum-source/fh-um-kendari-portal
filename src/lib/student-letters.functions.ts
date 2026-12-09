import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as mammoth from "mammoth";
import PizZip from "pizzip";
import type { Database, Json } from "@/integrations/supabase/types";
// Suket overhaul tables/columns are not in generated types until its migration is applied.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseDb = SupabaseClient<any, "public", any>;
import { requireAuth } from "./auth-mfa-middleware";
import {
  activeLetterSettingsSchema,
  activeLetterInputSchema,
  emptyActiveLetterSettings,
  buildStudentLetterData,
  resolveStudentSuketFields,
  studentLetterFields,
  validateStudentLetterAnswers,
} from "./student-letter-schema";
import {
  SUKET_PLACEHOLDER_CATALOG,
  extractFields,
  inspectSuketTemplate,
  normalizeSplitDocxPlaceholders,
  type SuketTemplateInspection,
  type TemplateField,
} from "./letter-template";
import { renderStudentLetter } from "./student-letter-document.server";
import { manualActiveFields } from "./service-result-schema";
import {
  allocateUniqueFallbackNumber,
  allocateUniqueOutgoingNumber,
  assertUniqueLetterNumber,
  readNumberingSchemes,
  readTemplateMetaMap,
  writeNumberingSchemes,
} from "./letter-numbering.server";
import type { OutgoingNumberingScheme } from "./outgoing-letter-config";
import { notifyRecipients, notifyStaffRoles } from "./notifications.server";
import {
  isIssuedLetterStatus,
  studentLetterStatusLabels,
  type StudentLetterStatus,
} from "./service-config";
import {
  detectDocxOrientation,
  documentFooterCss,
  letterheadCss,
  letterheadHtml,
  pageBrandingCss,
  pageMarginCss,
  pageSizeCss,
  reportLetterheadCss,
  trimTrailingEmptyBlocks,
  type PageOrientation,
} from "./letterhead";
import {
  readServerLetterheadBundle,
  resolveServerLetterheadForOrientation,
} from "./letterhead.server";
import { buildStudentLetterPdfHtml } from "./student-letter-pdf";
import { buildFallbackSuketPdfBytes, convertDocxToPdf } from "./docx-to-pdf.server";
import {
  ensureSuketKopAndFooterInDocx,
  readPortalLetterheadForDocx,
} from "./suket-kop-footer.server";
import {
  convertDocxBytesToPdf,
  convertDocxToHtmlSafe,
  renderHeaderOrFooterPartsHtml,
} from "./suket-pdf-generator.server";

const settingsKey = "active_student_letter";
const bucket = "student-letter-results";
const templateBucket = "letter-templates";

async function permissions(db: LooseDb, userId: string) {
  const [admin, superAdmin, student] = await Promise.all([
    db.rpc("has_role", { _user_id: userId, _role: "admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "student" }),
  ]);
  if (admin.error || superAdmin.error || student.error) {
    throw new Error("Izin akun belum dapat diverifikasi.");
  }
  const isAdmin = Boolean(admin.data);
  const isSuperAdmin = Boolean(superAdmin.data);
  const staff = isAdmin || isSuperAdmin;
  if (!staff && !student.data) throw new Error("Akses ditolak.");
  return {
    staff,
    admin: isAdmin,
    superAdmin: isSuperAdmin,
    student: Boolean(student.data),
  };
}

async function readSettings(db: LooseDb) {
  const r = await db.from("portal_settings").select("value").eq("key", settingsKey).maybeSingle();
  if (r.error) throw new Error("Pengaturan surat belum dapat dimuat.");
  if (!r.data) return emptyActiveLetterSettings;
  const parsed = activeLetterSettingsSchema.safeParse(r.data.value);
  return parsed.success ? parsed.data : emptyActiveLetterSettings;
}

function generateVerificationCode(): string {
  const raw = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `SL-${raw}`;
}

async function safeLogAudit(
  db: LooseDb,
  actorId: string,
  action: string,
  entityId: string,
  detail: Record<string, unknown>,
) {
  try {
    await db.from("audit_logs").insert({
      actor_id: actorId,
      action,
      entity: "student_letters",
      entity_id: entityId,
      summary: JSON.stringify(detail),
    });
  } catch {
    /* Audit logging is best-effort for environments without audit_logs or unit test mocks. */
  }
}

export type SuketTemplateVersionSummary = {
  id: string;
  template_id: string | null;
  name: string;
  letter_type: string;
  original_filename: string;
  file_path: string;
  version: number;
  fields: TemplateField[];
  inspection: Partial<SuketTemplateInspection>;
  uploaded_by: string | null;
  uploaded_by_name: string;
  is_active: boolean;
  notes: string;
  created_at: string;
  archived_at: string | null;
};

async function readSuketTemplateVersions(
  db: LooseDb,
): Promise<SuketTemplateVersionSummary[]> {
  try {
    const res = await db
      .from("letter_template_versions")
      .select(
        "id,template_id,name,letter_type,original_filename,file_path,version,fields,inspection,uploaded_by,uploaded_by_name,is_active,notes,created_at,archived_at",
      )
      .eq("letter_type", "suket_aktif")
      .order("version", { ascending: false })
      .limit(50);
    if (res.error || !res.data) return [];
    return res.data.map((row) => ({
      ...row,
      fields: Array.isArray(row.fields)
        ? z.array(z.object({ key: z.string(), label: z.string() })).parse(row.fields)
        : [],
      inspection:
        row.inspection && typeof row.inspection === "object" && !Array.isArray(row.inspection)
          ? (row.inspection as Partial<SuketTemplateInspection>)
          : {},
    }));
  } catch {
    return [];
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function applyPortalKopAndFooterToDocx(
  db: LooseDb,
  bytes: Uint8Array,
  options?: {
    verificationCode?: string;
    orientation?: PageOrientation;
  },
): Promise<Uint8Array> {
  try {
    const portalKop = await readPortalLetterheadForDocx(db);
    return ensureSuketKopAndFooterInDocx(bytes, {
      letterhead: portalKop.letterhead,
      templateDocxBytes: portalKop.templateDocxBytes,
      logoImage: portalKop.logoImage,
      landscapeTemplateDocxBytes: portalKop.landscapeTemplateDocxBytes,
      landscapeLogoImage: portalKop.landscapeLogoImage,
      ...(options?.verificationCode !== undefined
        ? { verificationCode: options.verificationCode }
        : {}),
      ...(options?.orientation !== undefined ? { orientation: options.orientation } : {}),
    });
  } catch {
    return bytes;
  }
}

function formatPrintDocxHtml(options: {
  bodyHtml: string;
  docxBuffer: ArrayBuffer | Buffer;
  kopBundle: Awaited<ReturnType<typeof readServerLetterheadBundle>>;
  origin?: string | undefined;
  title?: string | undefined;
}) {
  const {
    bodyHtml,
    docxBuffer,
    kopBundle,
    origin = "",
    title = "Surat Keterangan Aktif Kuliah",
  } = options;
  const zip = new PizZip(docxBuffer);
  const orientation = detectDocxOrientation(zip);
  const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
  const nativeHeader = renderHeaderOrFooterPartsHtml(zip, "header");
  const nativeFooter = renderHeaderOrFooterPartsHtml(zip, "footer");

  const fullChrome = letterheadHtml(kopBundle.letterhead, origin, orientation);
  const customFooterMatch = fullChrome.match(/<footer class="document-footer">[\s\S]*<\/footer>$/);
  const headerWithoutFooter = customFooterMatch
    ? fullChrome.slice(0, customFooterMatch.index)
    : fullChrome;

  const hasPortalWordKop = Boolean(resolvedKop.letterhead.template_path?.trim());
  const hasPortalKop = Boolean(
    resolvedKop.letterhead.template_html?.trim() ||
    resolvedKop.letterhead.logo_url?.trim() ||
    resolvedKop.letterhead.line1?.trim() ||
    resolvedKop.letterhead.line2?.trim() ||
    resolvedKop.letterhead.line3?.trim(),
  );
  const hasPortalFooter = Boolean(
    resolvedKop.letterhead.footer_html?.trim() ||
    resolvedKop.letterhead.address?.trim() ||
    resolvedKop.letterhead.contact?.trim(),
  );

  const headerMarkup =
    !hasPortalWordKop && hasPortalKop
      ? headerWithoutFooter
      : nativeHeader
        ? `<header class="kop kop-word docx-kop">${nativeHeader}</header>`
        : headerWithoutFooter;

  const configuredAddressContact = [
    resolvedKop.letterhead.address?.trim(),
    resolvedKop.letterhead.contact?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
  const hasAnyKop = Boolean(hasPortalKop || hasPortalWordKop || configuredAddressContact);
  const fallbackFooterLine =
    configuredAddressContact ||
    (!hasAnyKop ? "Fakultas Hukum Universitas Muhammadiyah Kendari" : "");

  const footerMarkup =
    !hasPortalWordKop && hasPortalFooter
      ? customFooterMatch
        ? customFooterMatch[0]
        : fallbackFooterLine
          ? `<footer class="document-footer"><p style="text-align:center;border-top:1px solid #555;padding-top:4px">${fallbackFooterLine.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p></footer>`
          : ""
      : nativeFooter
        ? `<footer class="document-footer docx-footer">${nativeFooter}</footer>`
        : customFooterMatch
          ? customFooterMatch[0]
          : fallbackFooterLine
            ? `<footer class="document-footer"><p style="text-align:center;border-top:1px solid #555;padding-top:4px">${fallbackFooterLine.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p></footer>`
            : "";

  const cleanBody = trimTrailingEmptyBlocks(bodyHtml);
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const baseTag = cleanOrigin ? `<base href="${cleanOrigin.replace(/"/g, "&quot;")}/">` : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${baseTag}<title>${title}</title><style>@page{size:${pageSizeCss("A4", orientation)};${pageMarginCss}}html,body{background:#fff;color:#111}body{font-family:"Times New Roman",Times,serif;font-size:12pt;line-height:1.5;margin:0;padding:16px 24px 2.2cm}${letterheadCss}${documentFooterCss}${reportLetterheadCss(orientation)}.docx-kop p{margin:2px 0}.docx-footer p,.docx-footer td{text-align:center!important}main{max-width:100%}main p{margin:8px 0;text-align:justify}main table{border-collapse:collapse;width:100%;max-width:100%;margin:8px 0}main td,main th{padding:4px 6px;vertical-align:top;border:none}img{max-width:100%;height:auto}@media print{html,body{height:auto;min-height:0}body{padding:0 0 1.2cm}a{color:inherit;text-decoration:none}}${pageBrandingCss(kopBundle.letterhead, origin, ".kop,.document-footer,.docx-kop,.docx-footer", orientation)}</style></head><body>${headerMarkup}<main>${cleanBody}</main>${footerMarkup}</body></html>`;
}

export const getStudentLetterWorkspace = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const settings = await readSettings(supabaseAdmin);

    const fetchLetters = async () => {
      try {
        const extended = await (context.supabase as unknown as LooseDb)
          .from("student_letters")
          .select(
            "id,user_id,letter_number,template_id,template_name,template_version,template_version_id,issuance_mode,answers,status,admin_note,file_path,pdf_path,verification_code,issued_at,created_at",
          )
          .order("created_at", { ascending: false })
          .limit(150);
        if (!extended.error) return extended;
      } catch {
        /* Fallback to base columns on pre-0058 schema or partial mock DB */
      }
      return (context.supabase as unknown as LooseDb)
        .from("student_letters")
        .select("id,letter_number,template_name,answers,status,admin_note,file_path,created_at")
        .order("created_at", { ascending: false })
        .limit(150);
    };

    const [template, letters, profile, templateVersions] = await Promise.all([
      settings.template_id
        ? supabaseAdmin
            .from("letter_templates")
            .select("id,name,fields,file_path")
            .eq("id", settings.template_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      fetchLetters(),
      (context.supabase as unknown as LooseDb)
        .from("profiles")
        .select("display_name,nim,study_program_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
      role.staff ? readSuketTemplateVersions(supabaseAdmin) : Promise.resolve([]),
    ]);

    if (letters.error || profile.error || template.error) {
      throw new Error("Data surat belum dapat dimuat.");
    }

    const parsedFields = z
      .array(z.object({ key: z.string(), label: z.string() }))
      .parse(template.data?.fields ?? []);

    let programName = "";
    let programDegree = "";
    if (profile.data?.study_program_id) {
      const progExtended = await (context.supabase as unknown as LooseDb)
        .from("study_programs")
        .select("name,degree")
        .eq("id", profile.data.study_program_id)
        .maybeSingle();
      if (!progExtended.error && progExtended.data) {
        programName = progExtended.data.name ?? "";
        programDegree = (progExtended.data as { degree?: string }).degree ?? "";
      } else {
        const progFallback = await (context.supabase as unknown as LooseDb)
          .from("study_programs")
          .select("name")
          .eq("id", profile.data.study_program_id)
          .maybeSingle();
        if (progFallback.error) throw new Error("Program studi belum dapat dimuat.");
        programName = progFallback.data?.name ?? "";
      }
    }

    const activeVersion = templateVersions.find((v) => v.is_active) ?? null;

    return {
      staff: role.staff,
      superAdmin: role.superAdmin,
      settings: role.staff ? settings : null,
      available: Boolean(template.data) && settings.enabled,
      issuanceMode: settings.issuance_mode ?? "automatic",
      requirementsText: settings.requirements_text ?? "",
      fields: resolveStudentSuketFields(template.data ? parsedFields : [], manualActiveFields, {
        academicYear: settings.default_academic_year,
      }),
      templateName: template.data?.name ?? "",
      templateVersion: activeVersion?.version ?? null,
      activeTemplateInspection: activeVersion?.inspection ?? null,
      templateVersions,
      letters: (letters.data ?? []).map((row) => ({
        ...row,
        pdf_path: (row as { pdf_path?: string | null }).pdf_path ?? null,
        template_version: (row as { template_version?: number | null }).template_version ?? null,
        issuance_mode: (row as { issuance_mode?: string }).issuance_mode ?? "automatic",
        verification_code: (row as { verification_code?: string | null }).verification_code ?? null,
      })),
      identity: {
        name: profile.data?.display_name ?? "",
        nim: profile.data?.nim ?? "",
        program: programName,
        degree: programDegree,
        faculty: settings.faculty_name || "Fakultas Hukum Universitas Muhammadiyah Kendari",
        academicStatus: "Aktif Kuliah" as string,
      },
    };
  });

export const saveStudentLetterSettings = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => activeLetterSettingsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.superAdmin) {
      throw new Error(
        "Hanya Super Admin yang dapat mengubah pengaturan template dan mekanisme penerbitan Suket Aktif.",
      );
    }

    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    if (data.template_id) {
      const row = await supabaseAdmin
        .from("letter_templates")
        .select("file_path")
        .eq("id", data.template_id)
        .maybeSingle();
      if (row.error || !row.data) throw new Error("Template tidak ditemukan.");
      const file = await supabaseAdmin.storage.from(templateBucket).download(row.data.file_path);
      if (file.error || !file.data) throw new Error("Berkas template tidak tersedia.");
      try {
        renderStudentLetter(await file.data.arrayBuffer(), {});
      } catch {
        throw new Error("Isian template Word tidak valid. Periksa penulisan {{...}}.");
      }
    }

    if (data.numbering_scheme_id) {
      const schemes = await readNumberingSchemes(supabaseAdmin);
      const scheme = schemes.find((s) => s.id === data.numbering_scheme_id);
      if (!scheme) throw new Error("Skema penomoran surat yang dipilih tidak ditemukan.");
      if (!data.number_prefix.trim()) {
        data.number_prefix = scheme.code;
      }
    }

    const result = await supabaseAdmin.from("portal_settings").upsert({
      key: settingsKey,
      value: data as unknown as NonNullable<Json>,
      is_public: false,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (result.error) throw new Error("Pengaturan belum dapat disimpan.");

    await safeLogAudit(supabaseAdmin, context.userId, "save_suket_settings", settingsKey, {
      enabled: data.enabled,
      issuance_mode: data.issuance_mode,
      template_id: data.template_id,
      numbering_scheme_id: data.numbering_scheme_id,
    });

    return { saved: true };
  });

async function activateVersionInternal(
  supabaseAdmin: LooseDb,
  userId: string,
  versionId: string,
) {
  const versionRow = await supabaseAdmin
    .from("letter_template_versions")
    .select("*")
    .eq("id", versionId)
    .maybeSingle();
  if (versionRow.error || !versionRow.data) {
    throw new Error("Versi template tidak ditemukan.");
  }

  await supabaseAdmin
    .from("letter_template_versions")
    .update({ is_active: false, archived_at: new Date().toISOString() })
    .eq("letter_type", "suket_aktif")
    .eq("is_active", true);

  const act = await supabaseAdmin
    .from("letter_template_versions")
    .update({ is_active: true, archived_at: null })
    .eq("id", versionId)
    .select("*")
    .single();
  if (act.error || !act.data) {
    throw new Error("Versi template belum dapat diaktifkan.");
  }

  let templateId = act.data.template_id;
  if (templateId) {
    await supabaseAdmin
      .from("letter_templates")
      .update({
        name: act.data.name,
        file_path: act.data.file_path,
        fields: act.data.fields,
        is_active: true,
        letter_type: "suket_aktif",
        version: act.data.version,
        uploaded_by_name: act.data.uploaded_by_name,
        updated_at: new Date().toISOString(),
      })
      .eq("id", templateId);
  } else {
    const inserted = await supabaseAdmin
      .from("letter_templates")
      .insert({
        name: act.data.name,
        file_path: act.data.file_path,
        fields: act.data.fields,
        created_by: userId,
        is_active: true,
        letter_type: "suket_aktif",
        version: act.data.version,
        uploaded_by_name: act.data.uploaded_by_name,
      })
      .select("id")
      .single();
    if (inserted.data) {
      templateId = inserted.data.id;
      await supabaseAdmin
        .from("letter_template_versions")
        .update({ template_id: templateId })
        .eq("id", versionId);
    }
  }

  const currentSettings = await readSettings(supabaseAdmin);
  const nextSettings = {
    ...currentSettings,
    enabled: true,
    template_id: templateId,
    template_version_id: versionId,
  };
  await supabaseAdmin.from("portal_settings").upsert({
    key: settingsKey,
    value: nextSettings as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });

  await safeLogAudit(supabaseAdmin, userId, "activate_suket_template", versionId, {
    template_id: templateId,
    version: act.data.version,
  });

  return { activated: true, templateId, versionId, version: act.data.version };
}

export const uploadSuketTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        name: z.string().trim().min(2, "Nama template wajib diisi.").max(120),
        filename: z.string().trim().min(1).max(200),
        file_base64: z.string().min(20).max(15_000_000),
        notes: z.string().trim().max(500).optional().default(""),
        activate: z.boolean().optional().default(true),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.superAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengunggah template Suket Aktif.");
    }
    if (!data.filename.toLowerCase().endsWith(".docx")) {
      throw new Error("Template utama wajib berformat Word (.docx).");
    }

    let rawBytes: Uint8Array;
    try {
      rawBytes = Uint8Array.from(atob(data.file_base64), (c) => c.charCodeAt(0));
    } catch {
      throw new Error("Berkas Word tidak dapat dibaca.");
    }
    if (rawBytes.length > 10 * 1024 * 1024) {
      throw new Error("Ukuran berkas template maksimal 10 MB.");
    }

    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const settings = await readSettings(supabaseAdmin);

    const rawBuf = rawBytes.buffer as ArrayBuffer;
    let inspection: SuketTemplateInspection;
    try {
      inspection = inspectSuketTemplate(rawBuf, {
        hasSignerName: Boolean(settings.signer_name.trim()),
        hasSignerTitle: Boolean(settings.signer_title.trim()),
        hasNumbering: Boolean(settings.numbering_scheme_id || settings.number_prefix.trim()),
      });
    } catch (err) {
      throw new Error(
        err instanceof Error
          ? err.message
          : "Template DOCX tidak valid atau penulisan placeholder {{...}} rusak.",
      );
    }

    // Normalize split XML runs so archived/uploaded DOCX renders cleanly
    const normalizedBytes = normalizeSplitDocxPlaceholders(rawBuf).generate({
      type: "uint8array",
      compression: "DEFLATE",
    });

    const profileRes = await supabaseAdmin
      .from("profiles")
      .select("display_name")
      .eq("user_id", context.userId)
      .maybeSingle();
    const uploaderName = profileRes.data?.display_name?.trim() || "Super Admin";

    const existingVersions = await readSuketTemplateVersions(supabaseAdmin);
    const nextVersion = existingVersions.reduce((max, item) => Math.max(max, item.version), 0) + 1;
    const storagePath = `suket-aktif/v${nextVersion}-${crypto.randomUUID()}.docx`;

    const uploadRes = await supabaseAdmin.storage
      .from(templateBucket)
      .upload(storagePath, normalizedBytes, {
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
    if (uploadRes.error) {
      throw new Error("Gagal menyimpan berkas template ke penyimpanan portal.");
    }

    const allFields = inspection.studentInputPlaceholders.map((f) => ({
      key: f.key,
      label: f.label,
    }));

    let templateId = settings.template_id ?? existingVersions[0]?.template_id ?? null;
    if (!templateId) {
      const createdTpl = await supabaseAdmin
        .from("letter_templates")
        .insert({
          name: data.name,
          file_path: storagePath,
          fields: allFields as NonNullable<Json>,
          created_by: context.userId,
          is_active: data.activate,
          letter_type: "suket_aktif",
          version: nextVersion,
          uploaded_by_name: uploaderName,
        })
        .select("id")
        .single();
      if (createdTpl.error || !createdTpl.data) {
        await supabaseAdmin.storage.from(templateBucket).remove([storagePath]);
        throw new Error("Catatan template belum dapat disimpan.");
      }
      templateId = createdTpl.data.id;
    }

    const versionInsert = await supabaseAdmin
      .from("letter_template_versions")
      .insert({
        template_id: templateId,
        name: data.name,
        letter_type: "suket_aktif",
        original_filename: data.filename,
        file_path: storagePath,
        version: nextVersion,
        fields: allFields as NonNullable<Json>,
        inspection: inspection as unknown as NonNullable<Json>,
        uploaded_by: context.userId,
        uploaded_by_name: uploaderName,
        is_active: false,
        notes: data.notes,
      })
      .select("id")
      .single();

    if (versionInsert.error || !versionInsert.data) {
      await supabaseAdmin.storage.from(templateBucket).remove([storagePath]);
      throw new Error("Riwayat versi template belum dapat dicatat.");
    }

    if (data.activate) {
      await activateVersionInternal(supabaseAdmin, context.userId, versionInsert.data.id);
    }

    await safeLogAudit(
      supabaseAdmin,
      context.userId,
      "upload_suket_template",
      versionInsert.data.id,
      {
        version: nextVersion,
        filename: data.filename,
        activate: data.activate,
        placeholders: inspection.allPlaceholders,
      },
    );

    return {
      templateId,
      versionId: versionInsert.data.id,
      version: nextVersion,
      inspection,
      activated: data.activate,
    };
  });

export const previewSuketTemplate = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        versionId: z.string().uuid().optional(),
        templateId: z.string().uuid().optional(),
        origin: z.string().trim().max(300).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.superAdmin) {
      throw new Error("Hanya Super Admin yang dapat melihat pratinjau template Suket Aktif.");
    }
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const settings = await readSettings(supabaseAdmin);

    let filePath = "";
    let filename = "template-suket-aktif.docx";
    if (data.versionId) {
      const v = await supabaseAdmin
        .from("letter_template_versions")
        .select("file_path,original_filename,name")
        .eq("id", data.versionId)
        .maybeSingle();
      if (v.error || !v.data) throw new Error("Versi template tidak ditemukan.");
      filePath = v.data.file_path;
      filename = v.data.original_filename || v.data.name;
    } else {
      const targetId = data.templateId ?? settings.template_id;
      if (!targetId) throw new Error("Belum ada template yang dipilih untuk dipratinjau.");
      const t = await supabaseAdmin
        .from("letter_templates")
        .select("file_path,name")
        .eq("id", targetId)
        .maybeSingle();
      if (t.error || !t.data) throw new Error("Template tidak ditemukan.");
      filePath = t.data.file_path;
      filename = t.data.name;
    }

    const dl = await supabaseAdmin.storage.from(templateBucket).download(filePath);
    if (dl.error || !dl.data) throw new Error("Berkas template tidak tersedia.");
    const rawBuffer = await dl.data.arrayBuffer();

    const inspection = inspectSuketTemplate(rawBuffer, {
      hasSignerName: Boolean(settings.signer_name.trim()),
      hasSignerTitle: Boolean(settings.signer_title.trim()),
      hasNumbering: Boolean(settings.numbering_scheme_id || settings.number_prefix.trim()),
    });

    const kopBundle = await readServerLetterheadBundle(supabaseAdmin);
    const orientation = detectDocxOrientation(rawBuffer);
    const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
    const sampleData = buildStudentLetterData(
      {
        semester: "VI (Enam)",
        tahun_akademik: settings.default_academic_year || "2025/2026",
        keperluan: "Pengajuan Beasiswa Pendidikan",
      },
      {
        name: "Andi Pratama, S.H.",
        nim: "22201001",
        program: "Ilmu Hukum",
        degree: "S1",
        faculty: settings.faculty_name || "Fakultas Hukum Universitas Muhammadiyah Kendari",
        academicStatus: "Aktif Kuliah",
      },
      {
        ...settings,
        signer_name: settings.signer_name || "Dr. Ahmad Hidayat, S.H., M.H.",
        signer_title: settings.signer_title || "Dekan Fakultas Hukum",
      },
      "001/KET/II.3.AU-1/FH/B/2026",
      new Date(),
      "Surat Keterangan Aktif Kuliah",
      {
        verificationCode: "SL-PREVIEW1",
        verificationUrl: `${(data.origin ?? "").replace(/\/+$/, "")}/verifikasi-surat/SL-PREVIEW1`,
        kop: resolvedKop.kopData,
      },
    );

    const renderedDocx = renderStudentLetter(rawBuffer, sampleData, {
      preserveMargins: true,
      letterheadDocxBuffer: resolvedKop.letterheadDocxBuffer,
      portalLetterhead: resolvedKop.portalLetterhead,
      orientation,
    });
    const enhancedDocx = await applyPortalKopAndFooterToDocx(supabaseAdmin, renderedDocx, {
      verificationCode: "SL-PREVIEW1",
      orientation,
    });
    const renderedArrayBuffer = enhancedDocx.buffer.slice(
      enhancedDocx.byteOffset,
      enhancedDocx.byteOffset + enhancedDocx.byteLength,
    ) as ArrayBuffer;
    const [bodyHtml, pdfBytes] = await Promise.all([
      convertDocxToHtmlSafe(renderedArrayBuffer),
      convertDocxBytesToPdf(enhancedDocx).catch(() =>
        convertDocxToPdf(renderedArrayBuffer, resolvedKop.pdfFallback).catch(() => null),
      ),
    ]);
    const html = formatPrintDocxHtml({
      bodyHtml,
      docxBuffer: renderedArrayBuffer,
      kopBundle,
      origin: data.origin,
      title: `Pratinjau Template — ${filename}`,
    });

    return {
      html,
      pdfBase64: pdfBytes ? uint8ToBase64(pdfBytes) : undefined,
      inspection,
      filename,
      headerIncluded: Boolean(
        inspection.hasWordHeader ||
        resolvedKop.letterhead.template_html ||
        resolvedKop.letterhead.template_path ||
        resolvedKop.letterhead.logo_url ||
        resolvedKop.letterhead.line1 ||
        resolvedKop.letterhead.line2,
      ),
    };
  });

export const activateSuketTemplateVersion = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ versionId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.superAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengaktifkan template Suket Aktif.");
    }
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    return activateVersionInternal(supabaseAdmin, context.userId, data.versionId);
  });

export const toggleSuketTemplateActive = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ active: z.boolean(), versionId: z.string().uuid().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.superAdmin) {
      throw new Error("Hanya Super Admin yang dapat mengubah status aktif template.");
    }
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;

    if (data.active && data.versionId) {
      return activateVersionInternal(supabaseAdmin, context.userId, data.versionId);
    }

    const currentSettings = await readSettings(supabaseAdmin);
    if (!data.active) {
      await supabaseAdmin
        .from("letter_template_versions")
        .update({ is_active: false, archived_at: new Date().toISOString() })
        .eq("letter_type", "suket_aktif")
        .eq("is_active", true);
    }
    const nextSettings = { ...currentSettings, enabled: data.active };
    await supabaseAdmin.from("portal_settings").upsert({
      key: settingsKey,
      value: nextSettings as unknown as NonNullable<Json>,
      is_public: false,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    return { active: data.active };
  });

export const deleteSuketTemplateVersion = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ versionId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.superAdmin) {
      throw new Error("Hanya Super Admin yang dapat menghapus arsip template.");
    }
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const ver = await supabaseAdmin
      .from("letter_template_versions")
      .select("id,is_active,file_path,version")
      .eq("id", data.versionId)
      .maybeSingle();
    if (ver.error || !ver.data) throw new Error("Versi template tidak ditemukan.");
    if (ver.data.is_active) {
      throw new Error(
        "Template yang sedang aktif tidak dapat dihapus. Nonaktifkan terlebih dahulu.",
      );
    }

    const usedByLetters = await supabaseAdmin
      .from("student_letters")
      .select("id")
      .eq("template_version_id", data.versionId)
      .limit(1);
    if (!usedByLetters.error && (usedByLetters.data?.length ?? 0) > 0) {
      throw new Error(
        "Versi template ini pernah digunakan untuk menerbitkan surat resmi sehingga harus dipertahankan sebagai arsip.",
      );
    }

    const del = await supabaseAdmin
      .from("letter_template_versions")
      .delete()
      .eq("id", data.versionId);
    if (del.error) throw new Error("Versi template belum dapat dihapus.");
    await supabaseAdmin.storage.from(templateBucket).remove([ver.data.file_path]);
    await safeLogAudit(supabaseAdmin, context.userId, "delete_suket_template", data.versionId, {
      version: ver.data.version,
    });
    return { deleted: true };
  });

export const issueStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => activeLetterInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.student) throw new Error("Layanan ini hanya untuk mahasiswa.");

    const existing = await (context.supabase as unknown as LooseDb)
      .from("student_letters")
      .select("id,status")
      .eq("id", data.request_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing.error) throw new Error("Riwayat surat belum dapat diperiksa.");
    if (existing.data) {
      return {
        id: existing.data.id,
        automatic: isIssuedLetterStatus(existing.data.status),
      };
    }

    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const [settings, metaMap, kopBundle] = await Promise.all([
      readSettings(supabaseAdmin),
      readTemplateMetaMap(supabaseAdmin),
      readServerLetterheadBundle(supabaseAdmin),
    ]);

    const [template, profile, activeVersions] = await Promise.all([
      settings.template_id
        ? supabaseAdmin
            .from("letter_templates")
            .select("id,name,file_path")
            .eq("id", settings.template_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      (context.supabase as unknown as LooseDb)
        .from("profiles")
        .select("display_name,nim,study_program_id")
        .eq("user_id", context.userId)
        .maybeSingle(),
      readSuketTemplateVersions(supabaseAdmin),
    ]);

    if (template.error) throw new Error("Template surat belum dapat diperiksa.");
    if (profile.error || !profile.data?.study_program_id) {
      throw new Error("Lengkapi profil dan program studi terlebih dahulu.");
    }

    let programName = "";
    let programDegree = "";
    const progExtended = await (context.supabase as unknown as LooseDb)
      .from("study_programs")
      .select("name,degree")
      .eq("id", profile.data.study_program_id)
      .maybeSingle();
    if (!progExtended.error && progExtended.data) {
      programName = progExtended.data.name ?? "";
      programDegree = (progExtended.data as { degree?: string }).degree ?? "";
    } else {
      const progFallback = await (context.supabase as unknown as LooseDb)
        .from("study_programs")
        .select("name")
        .eq("id", profile.data.study_program_id)
        .maybeSingle();
      if (progFallback.error || !progFallback.data) {
        throw new Error("Program studi tidak tersedia.");
      }
      programName = progFallback.data.name ?? "";
    }

    const now = new Date();
    const issuanceMode = settings.issuance_mode ?? "automatic";
    const isAutoIssue = Boolean(template.data) && issuanceMode === "automatic";
    const activeVersion =
      activeVersions.find((v) => v.is_active) ??
      activeVersions.find((v) => v.template_id === template.data?.id) ??
      null;

    if (!isAutoIssue) {
      const expectedFields = template.data
        ? studentLetterFields(extractFieldsFromStorageFallback(template.data.file_path))
        : manualActiveFields;
      const fieldsToValidate = resolveStudentSuketFields(
        template.data && expectedFields.length > 0 ? expectedFields : [],
        manualActiveFields,
        { academicYear: settings.default_academic_year },
      );

      let validatedAnswers: Record<string, string>;
      if (template.data) {
        const dl = await supabaseAdmin.storage
          .from(templateBucket)
          .download(template.data.file_path);
        const tplFields =
          !dl.error && dl.data
            ? resolveStudentSuketFields(
                extractFields(await dl.data.arrayBuffer()),
                manualActiveFields,
                { academicYear: settings.default_academic_year },
              )
            : fieldsToValidate;
        validatedAnswers = validateStudentLetterAnswers(tplFields, data.answers);
      } else {
        validatedAnswers = validateStudentLetterAnswers(fieldsToValidate, data.answers);
      }

      const number = await allocateUniqueFallbackNumber(supabaseAdmin, "PENGAJUAN", now);
      const merged = buildStudentLetterData(
        validatedAnswers,
        {
          name: profile.data.display_name,
          nim: profile.data.nim ?? "",
          program: programName,
          degree: programDegree,
          faculty: settings.faculty_name || "Fakultas Hukum Universitas Muhammadiyah Kendari",
          academicStatus: "Aktif Kuliah",
        },
        settings,
        number,
        now,
        "Surat Keterangan Aktif Kuliah",
        { kop: kopBundle.kopData },
      );

      const snapshot: Record<string, Json> = {
        issuance_mode: "admin_verification",
        template_id: template.data?.id ?? null,
        template_version: activeVersion?.version ?? null,
      };

      const insertPayload: Record<string, unknown> = {
        id: data.request_id,
        user_id: context.userId,
        letter_number: number,
        template_id: template.data?.id ?? null,
        template_name: template.data?.name ?? "",
        template_version: activeVersion?.version ?? null,
        template_version_id: activeVersion?.id ?? null,
        issuance_mode: "admin_verification",
        template_snapshot: snapshot,
        file_path: "",
        answers: merged,
        status: "submitted",
      };

      let saved = await supabaseAdmin
        .from("student_letters")
        .insert(insertPayload as Database["public"]["Tables"]["student_letters"]["Insert"])
        .select("id")
        .single();
      if (saved.error) {
        // Fallback if pre-0058 schema lacks extended columns
        saved = await supabaseAdmin
          .from("student_letters")
          .insert({
            id: data.request_id,
            user_id: context.userId,
            letter_number: number,
            template_name: template.data?.name ?? "",
            file_path: "",
            answers: merged,
            status: "submitted",
          })
          .select("id")
          .single();
      }
      if (saved.error) throw new Error("Pengajuan surat belum dapat dikirim.");

      const studentTag = profile.data.nim?.trim()
        ? `${profile.data.display_name} (NIM ${profile.data.nim.trim()})`
        : profile.data.display_name;
      await notifyStaffRoles((context.supabase as unknown as LooseDb), ["admin", "super_admin"], {
        excludeUserId: context.userId,
        title: "Pengajuan Surat Aktif Kuliah baru",
        body: `${studentTag} mengajukan Surat Keterangan Aktif Kuliah (${number}). Menunggu peninjauan petugas.`,
        href: "/dashboard?menu=services",
        notificationType: "student_letter",
      });
      await safeLogAudit(supabaseAdmin, context.userId, "submit_suket_request", saved.data.id, {
        number,
        mode: "admin_verification",
      });
      return { id: saved.data.id, automatic: false };
    }

    // Automatic Issuance Mode with active DOCX template
    const activeTpl = template.data!;
    const file = await supabaseAdmin.storage.from(templateBucket).download(activeTpl.file_path);
    if (file.error || !file.data) throw new Error("Template surat belum dapat dibaca.");
    const buffer = await file.data.arrayBuffer();
    const extracted = resolveStudentSuketFields(extractFields(buffer), manualActiveFields, {
      academicYear: settings.default_academic_year,
    });
    const answers = validateStudentLetterAnswers(extracted, data.answers);

    const templateMeta = metaMap[activeTpl.id];
    const schemeId = settings.numbering_scheme_id || templateMeta?.numbering_scheme_id || null;
    let number = "";
    let letterType = templateMeta?.letter_type?.trim() || "Surat Keterangan Aktif Kuliah";
    let updatedSchemes: OutgoingNumberingScheme[] | null = null;
    let persistedByRpc = false;

    if (schemeId) {
      try {
        const allocated = await allocateUniqueOutgoingNumber(supabaseAdmin, schemeId, now);
        number = allocated.letterNumber;
        letterType = allocated.scheme.letter_type || letterType;
        updatedSchemes = allocated.updatedSchemes;
        persistedByRpc = Boolean(allocated.persistedByRpc);
      } catch {
        number = await allocateUniqueFallbackNumber(
          supabaseAdmin,
          settings.number_prefix || "SK",
          now,
        );
      }
    } else {
      number = await allocateUniqueFallbackNumber(
        supabaseAdmin,
        settings.number_prefix || "SK",
        now,
      );
    }

    const verificationCode = generateVerificationCode();
    const docOrientation = detectDocxOrientation(buffer);
    const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, docOrientation);
    const merged = buildStudentLetterData(
      answers,
      {
        name: profile.data.display_name,
        nim: profile.data.nim ?? "",
        program: programName,
        degree: programDegree,
        faculty: settings.faculty_name || "Fakultas Hukum Universitas Muhammadiyah Kendari",
        academicStatus: "Aktif Kuliah",
      },
      settings,
      number,
      now,
      letterType,
      {
        verificationCode,
        kop: resolvedKop.kopData,
      },
    );

    const renderedOutput = renderStudentLetter(buffer, merged, {
      preserveMargins: true,
      letterheadDocxBuffer: resolvedKop.letterheadDocxBuffer,
      portalLetterhead: resolvedKop.portalLetterhead,
      orientation: docOrientation,
    });
    const output = await applyPortalKopAndFooterToDocx(supabaseAdmin, renderedOutput, {
      verificationCode,
      orientation: docOrientation,
    });
    const docxPath = `${context.userId}/${data.request_id}.docx`;
    const pdfPath = `${context.userId}/${data.request_id}.pdf`;

    const outputArrayBuffer = output.buffer.slice(
      output.byteOffset,
      output.byteOffset + output.byteLength,
    ) as ArrayBuffer;
    const pdfBytes = await convertDocxBytesToPdf(output).catch(() =>
      convertDocxToPdf(outputArrayBuffer, resolvedKop.pdfFallback),
    );

    const [docxUpload, pdfUpload] = await Promise.all([
      supabaseAdmin.storage.from(bucket).upload(docxPath, output, {
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      supabaseAdmin.storage.from(bucket).upload(pdfPath, pdfBytes, {
        contentType: "application/pdf",
      }),
    ]);

    if (docxUpload.error) {
      const retry = await (context.supabase as unknown as LooseDb)
        .from("student_letters")
        .select("id")
        .eq("id", data.request_id)
        .maybeSingle();
      if (retry.data) return { id: retry.data.id, automatic: true };
      if (!pdfUpload.error) await supabaseAdmin.storage.from(bucket).remove([pdfPath]);
      throw new Error("Hasil surat belum dapat disimpan. Coba kembali.");
    }

    const storedPdfPath = pdfUpload.error ? null : pdfPath;
    const templateSnapshot: Record<string, Json> = {
      template_id: activeTpl.id,
      template_name: activeTpl.name,
      template_version: activeVersion?.version ?? 1,
      template_version_id: activeVersion?.id ?? null,
      issuance_mode: "automatic",
      signer_name: settings.signer_name,
      signer_title: settings.signer_title,
      signer_nip: settings.signer_nip || "",
      verification_code: verificationCode,
    };

    const insertExtended: Record<string, unknown> = {
      id: data.request_id,
      user_id: context.userId,
      template_id: activeTpl.id,
      template_name: activeTpl.name,
      template_version: activeVersion?.version ?? 1,
      template_version_id: activeVersion?.id ?? null,
      issuance_mode: "automatic",
      template_snapshot: templateSnapshot,
      letter_number: number,
      answers: merged,
      file_path: docxPath,
      pdf_path: storedPdfPath,
      verification_code: verificationCode,
      issued_at: now.toISOString(),
      status: "approved",
    };

    let row = await supabaseAdmin
      .from("student_letters")
      .insert(insertExtended as Database["public"]["Tables"]["student_letters"]["Insert"])
      .select("id")
      .single();
    if (row.error) {
      // Fallback for pre-0058 schema
      row = await supabaseAdmin
        .from("student_letters")
        .insert({
          id: data.request_id,
          user_id: context.userId,
          template_id: activeTpl.id,
          template_name: activeTpl.name,
          letter_number: number,
          answers: merged,
          file_path: docxPath,
          status: "approved",
        })
        .select("id")
        .single();
    }

    if (row.error) {
      await supabaseAdmin.storage
        .from(bucket)
        .remove([docxPath, ...(storedPdfPath ? [storedPdfPath] : [])]);
      throw new Error("Surat belum dapat dicatat. Coba kembali.");
    }

    if (updatedSchemes && !persistedByRpc) {
      await writeNumberingSchemes(supabaseAdmin, updatedSchemes, context.userId);
    }

    const studentTag = profile.data.nim?.trim()
      ? `${profile.data.display_name} (NIM ${profile.data.nim.trim()})`
      : profile.data.display_name;
    await Promise.all([
      notifyRecipients((context.supabase as unknown as LooseDb), {
        recipientIds: [context.userId],
        title: `${letterType} diterbitkan`,
        body: `Surat nomor ${number} berhasil diterbitkan otomatis dan siap diunduh.`,
        href: "/dashboard?menu=services",
        notificationType: "student_letter",
      }),
      notifyStaffRoles((context.supabase as unknown as LooseDb), ["admin", "super_admin"], {
        excludeUserId: context.userId,
        title: `${letterType} terbit otomatis`,
        body: `${studentTag} menerbitkan ${letterType} (${number}).`,
        href: "/dashboard?menu=services",
        notificationType: "student_letter",
      }),
      safeLogAudit(supabaseAdmin, context.userId, "issue_suket_automatic", row.data.id, {
        number,
        template_id: activeTpl.id,
        template_version: activeVersion?.version ?? 1,
        verification_code: verificationCode,
      }),
    ]);
    return { id: row.data.id, automatic: true };
  });

function extractFieldsFromStorageFallback(_path: string): TemplateField[] {
  return [];
}

export const reviseStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        answers: z
          .record(z.string().max(60), z.string().trim().max(5000))
          .refine((v) => Object.keys(v).length <= 80),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.student) throw new Error("Layanan revisi hanya untuk mahasiswa.");
    const row = await (context.supabase as unknown as LooseDb)
      .from("student_letters")
      .select("id,user_id,status,answers,letter_number,template_id")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (row.error || !row.data) throw new Error("Pengajuan surat tidak ditemukan.");
    if (row.data.status !== "revision") {
      throw new Error("Hanya pengajuan berstatus Perlu Revisi yang dapat diperbaiki.");
    }

    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const settings = await readSettings(supabaseAdmin);

    let tplFields: TemplateField[] = manualActiveFields;
    if (row.data.template_id) {
      const tpl = await supabaseAdmin
        .from("letter_templates")
        .select("file_path")
        .eq("id", row.data.template_id)
        .maybeSingle();
      if (tpl.data?.file_path) {
        const dl = await supabaseAdmin.storage.from(templateBucket).download(tpl.data.file_path);
        if (!dl.error && dl.data) {
          tplFields = resolveStudentSuketFields(
            extractFields(await dl.data.arrayBuffer()),
            manualActiveFields,
            { academicYear: settings.default_academic_year },
          );
        }
      }
    }

    const validatedAnswers = validateStudentLetterAnswers(tplFields, data.answers);
    const existingAnswers =
      row.data.answers && typeof row.data.answers === "object" && !Array.isArray(row.data.answers)
        ? (row.data.answers as Record<string, Json | undefined>)
        : {};
    const mergedAnswers: Record<string, Json | undefined> = {
      ...existingAnswers,
      ...validatedAnswers,
    };
    if (validatedAnswers["keperluan"]) {
      mergedAnswers["maksud"] = validatedAnswers["keperluan"];
      mergedAnswers["tujuan"] = validatedAnswers["keperluan"];
    }

    const saved = await supabaseAdmin
      .from("student_letters")
      .update({
        answers: mergedAnswers as NonNullable<Json>,
        status: "submitted",
        admin_note: "",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("status", "revision")
      .select("id")
      .maybeSingle();

    if (saved.error || !saved.data) {
      throw new Error("Perbaikan pengajuan belum dapat disimpan.");
    }

    await notifyStaffRoles((context.supabase as unknown as LooseDb), ["admin", "super_admin"], {
      excludeUserId: context.userId,
      title: "Revisi Surat Aktif Kuliah dikirim ulang",
      body: `Mahasiswa memperbarui pengajuan (${row.data.letter_number}) dan menunggu verifikasi petugas.`,
      href: "/dashboard?menu=services",
      notificationType: "student_letter",
    });
    await safeLogAudit(supabaseAdmin, context.userId, "revise_suket_request", data.id, {
      number: row.data.letter_number,
    });

    return { revised: true };
  });

export const getStudentLetterDownload = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        format: z.enum(["auto", "docx", "pdf"]).optional().default("auto"),
        orientation: z.enum(["auto", "portrait", "landscape"]).optional().default("auto"),
        paperSize: z.enum(["A4", "F4"]).optional().default("A4"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await permissions((context.supabase as unknown as LooseDb), context.userId);
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;

    let rowData: {
      file_path: string;
      pdf_path?: string | null;
      verification_code?: string | null;
      status: string;
      letter_number: string;
      answers: Json;
      created_at: string;
    } | null = null;

    const extQuery = await (context.supabase as unknown as LooseDb)
      .from("student_letters")
      .select("file_path,pdf_path,verification_code,status,letter_number,answers,created_at")
      .eq("id", data.id)
      .maybeSingle();

    if (!extQuery.error && extQuery.data) {
      rowData = extQuery.data;
    } else {
      const baseQuery = await (context.supabase as unknown as LooseDb)
        .from("student_letters")
        .select("file_path,status,letter_number,answers,created_at")
        .eq("id", data.id)
        .maybeSingle();
      if (baseQuery.error) throw new Error("Data surat belum dapat dibaca.");
      rowData = baseQuery.data;
    }

    if (!rowData || !isIssuedLetterStatus(rowData.status)) {
      throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    }

    const filePath = rowData.file_path ?? "";
    const pdfPath = rowData.pdf_path ?? "";
    const isFilePathPdf = filePath.toLowerCase().endsWith(".pdf");
    const isFilePathDocx = filePath.toLowerCase().endsWith(".docx");
    const explicitOrientation = data.orientation === "auto" ? undefined : data.orientation;
    const verificationCode =
      typeof rowData.verification_code === "string" && rowData.verification_code.trim()
        ? rowData.verification_code.trim()
        : undefined;

    if (data.format === "docx") {
      if (!isFilePathDocx) {
        throw new Error(
          "Berkas Word (.docx) tidak tersedia karena surat ini diterbitkan tanpa template Word.",
        );
      }
      const file = await (context.supabase as unknown as LooseDb).storage.from(bucket).download(filePath);
      if (file.error || !file.data) throw new Error("Hasil surat Word belum dapat diunduh.");
      const rawBytes = new Uint8Array(await file.data.arrayBuffer());
      const bytes = await applyPortalKopAndFooterToDocx(supabaseAdmin, rawBytes, {
        ...(verificationCode !== undefined ? { verificationCode } : {}),
        ...(explicitOrientation !== undefined ? { orientation: explicitOrientation } : {}),
      });
      return {
        base64: uint8ToBase64(bytes),
        filename: `surat-aktif-kuliah-${data.id}.docx`,
        mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      };
    }

    if (data.format === "pdf") {
      const storedPdf = pdfPath || (isFilePathPdf ? filePath : "");
      const kopBundle = await readServerLetterheadBundle(supabaseAdmin);
      if (isFilePathDocx) {
        const dl = await (context.supabase as unknown as LooseDb).storage.from(bucket).download(filePath);
        if (!dl.error && dl.data) {
          const rawBuf = await dl.data.arrayBuffer();
          const detectedOrientation = detectDocxOrientation(rawBuf);
          const targetOrient = explicitOrientation ?? detectedOrientation;
          const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, targetOrient);
          const enhancedBytes = await applyPortalKopAndFooterToDocx(
            supabaseAdmin,
            new Uint8Array(rawBuf),
            {
              ...(verificationCode !== undefined ? { verificationCode } : {}),
              orientation: targetOrient,
            },
          );
          const enhancedBuf = enhancedBytes.buffer.slice(
            enhancedBytes.byteOffset,
            enhancedBytes.byteOffset + enhancedBytes.byteLength,
          ) as ArrayBuffer;
          const pdfBytes = await convertDocxBytesToPdf(enhancedBytes).catch(() =>
            convertDocxToPdf(enhancedBuf, resolvedKop.pdfFallback),
          );
          return {
            base64: uint8ToBase64(pdfBytes),
            filename: `surat-aktif-kuliah-${data.id}.pdf`,
            mime: "application/pdf",
          };
        }
      }

      if (storedPdf && !explicitOrientation && data.paperSize === "A4") {
        const dl = await (context.supabase as unknown as LooseDb).storage.from(bucket).download(storedPdf);
        if (!dl.error && dl.data) {
          const bytes = new Uint8Array(await dl.data.arrayBuffer());
          return {
            base64: uint8ToBase64(bytes),
            filename: `surat-aktif-kuliah-${data.id}.pdf`,
            mime: "application/pdf",
          };
        }
      }

      const targetOrientation = explicitOrientation ?? "portrait";
      const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, targetOrientation);
      const answers =
        rowData.answers && typeof rowData.answers === "object" && !Array.isArray(rowData.answers)
          ? (rowData.answers as Record<string, unknown>)
          : {};
      const fallbackPdf = await buildFallbackSuketPdfBytes({
        letterNumber: rowData.letter_number,
        answers,
        createdAt: rowData.created_at,
        letterhead: resolvedKop.pdfFallback,
        orientation: targetOrientation,
        paperSize: data.paperSize,
      });
      return {
        base64: uint8ToBase64(fallbackPdf),
        filename: `surat-aktif-kuliah-${data.id}.pdf`,
        mime: "application/pdf",
      };
    }

    // format === "auto": preserve original preference for DOCX when available, otherwise PDF
    const preferredPath = filePath || pdfPath;
    if (!preferredPath) {
      throw new Error("Hasil surat belum tersedia atau Anda tidak memiliki akses.");
    }
    const file = await (context.supabase as unknown as LooseDb).storage.from(bucket).download(preferredPath);
    if (file.error || !file.data) throw new Error("Hasil surat belum dapat diunduh.");
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    const outIsPdf = preferredPath.toLowerCase().endsWith(".pdf");
    return {
      base64: uint8ToBase64(bytes),
      filename: `surat-aktif-kuliah-${data.id}.${outIsPdf ? "pdf" : "docx"}`,
      mime: outIsPdf
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  });

export const getStudentLetterPrintPreview = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        origin: z.string().trim().max(300).optional(),
        orientation: z.enum(["auto", "portrait", "landscape"]).optional().default("auto"),
        paperSize: z.enum(["A4", "F4"]).optional().default("A4"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await permissions((context.supabase as unknown as LooseDb), context.userId);
    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;

    let rowData: {
      file_path: string;
      pdf_path?: string | null;
      verification_code?: string | null;
      status: string;
      letter_number: string;
      answers: Json;
      created_at: string;
    } | null = null;

    const extQuery = await (context.supabase as unknown as LooseDb)
      .from("student_letters")
      .select("file_path,pdf_path,verification_code,status,letter_number,answers,created_at")
      .eq("id", data.id)
      .maybeSingle();

    if (!extQuery.error && extQuery.data) {
      rowData = extQuery.data;
    } else {
      const baseQuery = await (context.supabase as unknown as LooseDb)
        .from("student_letters")
        .select("file_path,status,letter_number,answers,created_at")
        .eq("id", data.id)
        .maybeSingle();
      if (baseQuery.error) throw new Error("Data surat belum dapat dibaca.");
      rowData = baseQuery.data;
    }

    if (!rowData || !isIssuedLetterStatus(rowData.status)) {
      throw new Error("Surat belum diterbitkan atau Anda tidak memiliki akses.");
    }

    const kopBundle = await readServerLetterheadBundle(supabaseAdmin);
    const filePath = rowData.file_path ?? "";
    const explicitOrientation = data.orientation === "auto" ? undefined : data.orientation;
    const verificationCode =
      typeof rowData.verification_code === "string" && rowData.verification_code.trim()
        ? rowData.verification_code.trim()
        : undefined;

    if (filePath.toLowerCase().endsWith(".docx")) {
      const dl = await (context.supabase as unknown as LooseDb).storage.from(bucket).download(filePath);
      if (!dl.error && dl.data) {
        const rawBuffer = await dl.data.arrayBuffer();
        const detectedOrientation = detectDocxOrientation(rawBuffer);
        const targetOrient = explicitOrientation ?? detectedOrientation;
        const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, targetOrient);
        const enhancedBytes = await applyPortalKopAndFooterToDocx(
          supabaseAdmin,
          new Uint8Array(rawBuffer),
          {
            ...(verificationCode !== undefined ? { verificationCode } : {}),
            orientation: targetOrient,
          },
        );
        const enhancedBuf = enhancedBytes.buffer.slice(
          enhancedBytes.byteOffset,
          enhancedBytes.byteOffset + enhancedBytes.byteLength,
        ) as ArrayBuffer;
        const [bodyHtml, pdfBytes] = await Promise.all([
          convertDocxToHtmlSafe(enhancedBuf),
          convertDocxBytesToPdf(enhancedBytes).catch(() =>
            convertDocxToPdf(enhancedBuf, resolvedKop.pdfFallback).catch(() => null),
          ),
        ]);
        const html = formatPrintDocxHtml({
          bodyHtml,
          docxBuffer: enhancedBuf,
          kopBundle,
          origin: data.origin,
          title: `Surat Keterangan Aktif Kuliah — ${rowData.letter_number}`,
        });
        return {
          html,
          ...(pdfBytes ? { pdfBase64: uint8ToBase64(pdfBytes) } : {}),
          hasDocx: true,
          filename: `surat-aktif-kuliah-${data.id}.pdf`,
        };
      }
    }

    if (filePath.toLowerCase().endsWith(".pdf")) {
      const dl = await (context.supabase as unknown as LooseDb).storage.from(bucket).download(filePath);
      if (!dl.error && dl.data) {
        const bytes = new Uint8Array(await dl.data.arrayBuffer());
        return {
          pdfBase64: uint8ToBase64(bytes),
          hasDocx: false,
          filename: `surat-aktif-kuliah-${data.id}.pdf`,
        };
      }
    }

    const targetOrientation = explicitOrientation ?? "portrait";
    const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, targetOrientation);
    const answers =
      rowData.answers && typeof rowData.answers === "object" && !Array.isArray(rowData.answers)
        ? (rowData.answers as Record<string, unknown>)
        : {};
    const html = buildStudentLetterPdfHtml({
      answers,
      letterhead: kopBundle.letterhead,
      origin: data.origin ?? "",
      createdAt: rowData.created_at,
      orientation: targetOrientation,
      paperSize: data.paperSize,
    });
    const fallbackPdf = await buildFallbackSuketPdfBytes({
      letterNumber: rowData.letter_number,
      answers,
      createdAt: rowData.created_at,
      letterhead: resolvedKop.pdfFallback,
      orientation: targetOrientation,
      paperSize: data.paperSize,
    }).catch(() => null);
    return {
      html,
      ...(fallbackPdf ? { pdfBase64: uint8ToBase64(fallbackPdf) } : {}),
      hasDocx: false,
      filename: `surat-aktif-kuliah-${data.id}.pdf`,
    };
  });

export const reviewStudentLetter = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum(["in_review", "revision", "rejected", "approved", "completed"]),
        note: z.string().trim().max(3000).default(""),
        document_base64: z.string().max(14_000_000).optional(),
        file_name: z.string().trim().max(200).optional(),
        letter_number: z.string().trim().max(120).optional(),
        numbering_scheme_id: z.string().trim().max(80).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const role = await permissions((context.supabase as unknown as LooseDb), context.userId);
    if (!role.staff) throw new Error("Akses ditolak.");

    const row = await (context.supabase as unknown as LooseDb)
      .from("student_letters")
      .select("user_id,status,letter_number,answers,template_id,created_at")
      .eq("id", data.id)
      .maybeSingle();

    if (row.error || !row.data || ["approved", "completed", "rejected"].includes(row.data.status)) {
      throw new Error("Pengajuan tidak ditemukan atau sudah selesai.");
    }
    if (row.data.user_id === context.userId) {
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    }
    if ((data.status === "rejected" || data.status === "revision") && !data.note) {
      throw new Error(
        data.status === "revision"
          ? "Catatan perbaikan (revisi) wajib diisi."
          : "Catatan penolakan wajib diisi.",
      );
    }

    const supabaseAdmin = (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as LooseDb;
    const [settings, kopBundle] = await Promise.all([
      readSettings(supabaseAdmin),
      readServerLetterheadBundle(supabaseAdmin),
    ]);

    const now = new Date();
    let nextNumber = row.data.letter_number;
    const nextAnswers =
      row.data.answers && typeof row.data.answers === "object" && !Array.isArray(row.data.answers)
        ? { ...(row.data.answers as Record<string, Json | undefined>) }
        : {};
    let updatedSchemes: OutgoingNumberingScheme[] | null = null;
    let persistedByRpc = false;

    const issuing = isIssuedLetterStatus(data.status);
    let docxPath = "";
    let pdfPath = "";
    let verificationCode =
      typeof nextAnswers["kode_verifikasi"] === "string" && nextAnswers["kode_verifikasi"].trim()
        ? nextAnswers["kode_verifikasi"].trim()
        : "";

    if (issuing) {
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
          now,
        );
        nextNumber = allocated.letterNumber;
        updatedSchemes = allocated.updatedSchemes;
        persistedByRpc = Boolean(allocated.persistedByRpc);
        nextAnswers["nomor_surat"] = nextNumber;
        nextAnswers["jenis_surat"] = allocated.scheme.letter_type;
      } else if (/^PENGAJUAN\//i.test(nextNumber)) {
        if (settings.numbering_scheme_id) {
          const allocated = await allocateUniqueOutgoingNumber(
            supabaseAdmin,
            settings.numbering_scheme_id,
            now,
          );
          nextNumber = allocated.letterNumber;
          updatedSchemes = allocated.updatedSchemes;
          persistedByRpc = Boolean(allocated.persistedByRpc);
          nextAnswers["nomor_surat"] = nextNumber;
          nextAnswers["jenis_surat"] = allocated.scheme.letter_type;
        } else {
          nextNumber = await allocateUniqueFallbackNumber(
            supabaseAdmin,
            settings.number_prefix || "SK",
            now,
          );
          nextAnswers["nomor_surat"] = nextNumber;
        }
      }

      if (!verificationCode) {
        verificationCode = generateVerificationCode();
        nextAnswers["kode_verifikasi"] = verificationCode;
      }
      const formattedDate = new Intl.DateTimeFormat("id-ID", {
        dateStyle: "long",
        timeZone: "Asia/Makassar",
      }).format(now);
      nextAnswers["tanggal"] = formattedDate;
      nextAnswers["tanggal_surat"] = formattedDate;
      if (!nextAnswers["nama_pejabat"] && settings.signer_name) {
        nextAnswers["nama_pejabat"] = settings.signer_name;
        nextAnswers["penandatangan"] = settings.signer_name;
      }
      if (!nextAnswers["jabatan_pejabat"] && settings.signer_title) {
        nextAnswers["jabatan_pejabat"] = settings.signer_title;
        nextAnswers["jabatan_penandatangan"] = settings.signer_title;
      }
      if (!nextAnswers["nip_pejabat"] && settings.signer_nip) {
        nextAnswers["nip_pejabat"] = settings.signer_nip;
      }

      if (data.document_base64) {
        let bytes: Uint8Array;
        try {
          bytes = Uint8Array.from(atob(data.document_base64), (c) => c.charCodeAt(0));
        } catch {
          throw new Error("Dokumen tidak valid.");
        }
        if (bytes.length > 10 * 1024 * 1024) {
          throw new Error("Ukuran hasil surat maksimal 10 MB.");
        }

        const looksPdf =
          data.file_name?.toLowerCase().endsWith(".pdf") ||
          new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";

        if (looksPdf) {
          if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
            throw new Error("Dokumen PDF tidak valid.");
          }
          pdfPath = `${row.data.user_id}/${crypto.randomUUID()}.pdf`;
          const up = await supabaseAdmin.storage
            .from(bucket)
            .upload(pdfPath, bytes, { contentType: "application/pdf" });
          if (up.error) throw new Error("Hasil surat PDF belum dapat disimpan.");
          docxPath = pdfPath;
        } else {
          try {
            extractFields(bytes.buffer as ArrayBuffer);
          } catch {
            throw new Error("Gunakan dokumen Word (.docx) atau PDF yang valid.");
          }
          let processedBytes = bytes;
          try {
            const portalKop = await readPortalLetterheadForDocx(supabaseAdmin);
            processedBytes = ensureSuketKopAndFooterInDocx(bytes, {
              letterhead: portalKop.letterhead,
              templateDocxBytes: portalKop.templateDocxBytes,
              logoImage: portalKop.logoImage,
              landscapeTemplateDocxBytes: portalKop.landscapeTemplateDocxBytes,
              landscapeLogoImage: portalKop.landscapeLogoImage,
              verificationCode,
            });
          } catch {
            processedBytes = bytes;
          }
          docxPath = `${row.data.user_id}/${crypto.randomUUID()}.docx`;
          const up = await supabaseAdmin.storage.from(bucket).upload(docxPath, processedBytes, {
            contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          });
          if (up.error) throw new Error("Hasil surat belum dapat disimpan.");

          try {
            const uploadedBuf = processedBytes.buffer.slice(
              processedBytes.byteOffset,
              processedBytes.byteOffset + processedBytes.byteLength,
            ) as ArrayBuffer;
            const resolvedKop = resolveServerLetterheadForOrientation(
              kopBundle,
              detectDocxOrientation(uploadedBuf),
            );
            const convertedPdf = await convertDocxBytesToPdf(processedBytes).catch(() =>
              convertDocxToPdf(uploadedBuf, resolvedKop.pdfFallback),
            );
            const pPath = `${row.data.user_id}/${crypto.randomUUID()}.pdf`;
            const pdfUp = await supabaseAdmin.storage
              .from(bucket)
              .upload(pPath, convertedPdf, { contentType: "application/pdf" });
            if (!pdfUp.error) pdfPath = pPath;
          } catch {
            /* Keep DOCX when optional PDF conversion fails. */
          }
        }
      } else {
        // Auto-generate from active Suket template (or clean fallback PDF when no DOCX template exists)
        const targetTemplateId = row.data.template_id ?? settings.template_id;
        let generatedFromTemplate = false;
        if (targetTemplateId) {
          const tpl = await supabaseAdmin
            .from("letter_templates")
            .select("id,file_path")
            .eq("id", targetTemplateId)
            .maybeSingle();
          if (tpl.data?.file_path) {
            const dl = await supabaseAdmin.storage
              .from(templateBucket)
              .download(tpl.data.file_path);
            if (!dl.error && dl.data) {
              const templateBuffer = await dl.data.arrayBuffer();
              const orientation = detectDocxOrientation(templateBuffer);
              const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
              const strMap: Record<string, string> = {
                ...resolvedKop.kopData,
              };
              for (const [k, v] of Object.entries(nextAnswers)) {
                if (typeof v === "string") strMap[k] = v;
              }
              const rawRenderedDocx = renderStudentLetter(templateBuffer, strMap, {
                preserveMargins: true,
                letterheadDocxBuffer: resolvedKop.letterheadDocxBuffer,
                portalLetterhead: resolvedKop.portalLetterhead,
                orientation,
              });
              const renderedDocx = await applyPortalKopAndFooterToDocx(
                supabaseAdmin,
                rawRenderedDocx,
                { verificationCode, orientation },
              );
              docxPath = `${row.data.user_id}/${crypto.randomUUID()}.docx`;
              const up = await supabaseAdmin.storage.from(bucket).upload(docxPath, renderedDocx, {
                contentType:
                  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              });
              if (up.error) throw new Error("Hasil surat otomatis belum dapat disimpan.");
              const renderedBuf = renderedDocx.buffer.slice(
                renderedDocx.byteOffset,
                renderedDocx.byteOffset + renderedDocx.byteLength,
              ) as ArrayBuffer;
              const convertedPdf = await convertDocxBytesToPdf(renderedDocx).catch(() =>
                convertDocxToPdf(renderedBuf, resolvedKop.pdfFallback),
              );
              pdfPath = `${row.data.user_id}/${crypto.randomUUID()}.pdf`;
              await supabaseAdmin.storage
                .from(bucket)
                .upload(pdfPath, convertedPdf, { contentType: "application/pdf" });
              generatedFromTemplate = true;
            }
          }
        }
        if (!generatedFromTemplate) {
          const fallbackPdf = await buildFallbackSuketPdfBytes({
            letterNumber: nextNumber,
            answers: nextAnswers,
            createdAt: row.data.created_at ?? now.toISOString(),
            letterhead: kopBundle.pdfFallback,
          });
          pdfPath = `${row.data.user_id}/${crypto.randomUUID()}.pdf`;
          const up = await supabaseAdmin.storage
            .from(bucket)
            .upload(pdfPath, fallbackPdf, { contentType: "application/pdf" });
          if (up.error) throw new Error("Hasil surat PDF belum dapat disimpan.");
          docxPath = pdfPath;
        }
      }
    }

    const baseUpdate: Record<string, unknown> = {
      status: data.status,
      admin_note: data.note,
      letter_number: nextNumber,
      answers: nextAnswers as NonNullable<Json>,
      ...(docxPath ? { file_path: docxPath } : {}),
    };

    const extendedUpdate: Record<string, unknown> = {
      ...baseUpdate,
      ...(pdfPath ? { pdf_path: pdfPath } : {}),
      ...(verificationCode ? { verification_code: verificationCode } : {}),
      ...(issuing
        ? {
            issued_at: now.toISOString(),
            reviewed_by: context.userId,
            reviewed_at: now.toISOString(),
          }
        : { reviewed_by: context.userId, reviewed_at: now.toISOString() }),
    };

    let saved = await supabaseAdmin
      .from("student_letters")
      .update(extendedUpdate as Database["public"]["Tables"]["student_letters"]["Update"])
      .eq("id", data.id)
      .eq("status", row.data.status)
      .select("id")
      .maybeSingle();

    if (saved.error) {
      saved = await supabaseAdmin
        .from("student_letters")
        .update(baseUpdate as Database["public"]["Tables"]["student_letters"]["Update"])
        .eq("id", data.id)
        .eq("status", row.data.status)
        .select("id")
        .maybeSingle();
    }

    if (saved.error || !saved.data) {
      const cleanup = [docxPath, pdfPath].filter(Boolean);
      if (cleanup.length > 0) await supabaseAdmin.storage.from(bucket).remove(cleanup);
      throw new Error("Status surat belum dapat disimpan.");
    }

    if (updatedSchemes && !persistedByRpc) {
      await writeNumberingSchemes(supabaseAdmin, updatedSchemes, context.userId);
    }

    const statusText = studentLetterStatusLabels[data.status as StudentLetterStatus] ?? data.status;
    const reviewTitle =
      data.status === "in_review"
        ? "Surat Aktif Kuliah sedang ditinjau"
        : data.status === "revision"
          ? "Surat Aktif Kuliah perlu revisi"
          : issuing
            ? "Surat Aktif Kuliah disetujui"
            : "Surat Aktif Kuliah ditolak";

    await Promise.all([
      notifyRecipients((context.supabase as unknown as LooseDb), {
        recipientIds: [row.data.user_id],
        title: reviewTitle,
        body: `Pengajuan surat (${nextNumber}) berstatus ${statusText}.${data.note ? ` Catatan: ${data.note}` : ""}`,
        href: "/dashboard?menu=services",
        notificationType: "student_letter",
      }),
      safeLogAudit(supabaseAdmin, context.userId, `review_suket_${data.status}`, data.id, {
        number: nextNumber,
        note: data.note,
      }),
    ]);

    return { saved: true, letter_number: nextNumber };
  });

export { SUKET_PLACEHOLDER_CATALOG };
