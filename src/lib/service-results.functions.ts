import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "./auth-mfa-middleware";
import { readResultSettings, resultBucket } from "./service-result.server";
import {
  automaticResultKeys,
  resultSettingsSchema,
  resultServiceKey,
} from "./service-result-schema";
import { extractFields } from "./letter-template";
import { normalizeConfiguredFields } from "./outgoing-letter-config";
import { renderStudentLetter } from "./student-letter-document.server";
import { serviceKeys, serviceConfig } from "./service-config";
import { catalogClient } from "./service-catalog-database";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canUploadServiceResult, validateResultUpload } from "./service-result-upload";
import { notifyRecipients } from "./notifications.server";
import { readNumberingSchemes, writeNumberingSchemes } from "./letter-numbering.server";
import * as mammoth from "mammoth";
import PizZip from "pizzip";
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
} from "./letterhead";
import {
  readServerLetterheadBundle,
  resolveServerLetterheadForOrientation,
} from "./letterhead.server";
import { convertDocxToPdf } from "./docx-to-pdf.server";
import {
  convertDocxBytesToPdf,
  convertDocxToHtmlSafe,
  renderHeaderOrFooterPartsHtml,
} from "./suket-pdf-generator.server";
import {
  ensureSuketKopAndFooterInDocx,
  readPortalLetterheadForDocx,
} from "./suket-kop-footer.server";
async function assertAdmin(db: SupabaseClient<Database>, userId: string) {
  const [a, s] = await Promise.all([
    db.rpc("has_role", { _user_id: userId, _role: "admin" }),
    db.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (a.error || s.error || (!a.data && !s.data)) throw new Error("Akses ditolak.");
}

async function applyPortalKopToServiceDocx(
  db: SupabaseClient<Database>,
  bytes: Uint8Array,
): Promise<Uint8Array> {
  try {
    const portalKop = await readPortalLetterheadForDocx(db);
    return ensureSuketKopAndFooterInDocx(bytes, {
      letterhead: portalKop.letterhead,
      templateDocxBytes: portalKop.templateDocxBytes,
      logoImage: portalKop.logoImage,
      landscapeTemplateDocxBytes: portalKop.landscapeTemplateDocxBytes,
      landscapeLogoImage: portalKop.landscapeLogoImage,
    });
  } catch {
    return bytes;
  }
}

async function buildServiceResultDocxHtml(
  bytes: Buffer | Uint8Array,
  kopBundle: Awaited<ReturnType<typeof readServerLetterheadBundle>>,
  origin = "",
): Promise<string> {
  const rawBody = await convertDocxToHtmlSafe(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  );
  const bodyHtml = trimTrailingEmptyBlocks(rawBody);
  const zip = new PizZip(bytes);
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

  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const baseTag = cleanOrigin ? `<base href="${cleanOrigin.replace(/"/g, "&quot;")}/">` : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${baseTag}<title>Hasil Layanan</title><style>@page{size:${pageSizeCss("A4", orientation)};${pageMarginCss}}html,body{background:#fff;color:#111}body{font-family:"Times New Roman",Times,serif;font-size:12pt;line-height:1.5;margin:0;padding:16px 24px 2.2cm}${letterheadCss}${documentFooterCss}${reportLetterheadCss(orientation)}.docx-kop p{margin:2px 0}.docx-footer p,.docx-footer td{text-align:center!important}main{max-width:100%}main p{margin:8px 0;text-align:justify}main table{border-collapse:collapse;width:100%;max-width:100%;margin:8px 0}main td,main th{padding:4px 6px;vertical-align:top;border:none}img{max-width:100%;height:auto}@media print{html,body{height:auto;min-height:0}body{padding:0 0 1.2cm}a{color:inherit;text-decoration:none}}${pageBrandingCss(kopBundle.letterhead, origin, ".kop,.document-footer,.docx-kop,.docx-footer", orientation)}</style></head><body>${headerMarkup}<main>${bodyHtml}</main>${footerMarkup}</body></html>`;
}

export const getResultTemplateSettings = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const [templates, catalog, numberingSchemes] = await Promise.all([
      context.supabase
        .from("letter_templates")
        .select("id,name,fields,file_path")
        .order("name")
        .limit(200),
      catalogClient(context.supabase)
        .from("service_catalog")
        .select("id,title,fields")
        .order("title")
        .limit(200),
      readNumberingSchemes(context.supabase),
    ]);
    if (templates.error || catalog.error) throw new Error("Template hasil belum dapat dimuat.");
    const services = [
      ...serviceKeys.map((key) => ({
        key,
        label: serviceConfig[key].label,
        fields: serviceConfig[key].fields.map((f) => ({ key: f.key, label: f.label })),
      })),
      ...(catalog.data ?? []).map((s) => ({
        key: `custom_${s.id}`,
        label: s.title,
        fields: z
          .array(z.object({ id: z.string(), label: z.string() }))
          .parse(s.fields)
          .map((f) => ({ key: f.id, label: f.label })),
      })),
    ];
    const settings = await Promise.all(
      services.map(async (s) => ({
        service: s.key,
        value: await readResultSettings(context.supabase, s.key),
      })),
    );
    return {
      services,
      numberingSchemes: numberingSchemes.filter((scheme) => scheme.is_active),
      templates: (templates.data ?? []).map((t) => ({
        ...t,
        fields: normalizeConfiguredFields(t.fields),
      })),
      settings,
    };
  });
export const saveResultTemplateSettings = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z.object({ service: resultServiceKey, value: resultSettingsSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    if (data.value.template_id) {
      if (!data.value.numbering_scheme_id) {
        throw new Error("Pilih skema nomor surat aktif dari Manajemen Surat terlebih dahulu.");
      }
      const schemes = await readNumberingSchemes(context.supabase);
      if (
        !schemes.some((scheme) => scheme.id === data.value.numbering_scheme_id && scheme.is_active)
      ) {
        throw new Error("Skema penomoran yang dipilih tidak ditemukan atau sedang nonaktif.");
      }
      const t = await context.supabase
        .from("letter_templates")
        .select("file_path")
        .eq("id", data.value.template_id)
        .maybeSingle();
      if (t.error || !t.data) throw new Error("Template tidak ditemukan.");
      const file = await context.supabase.storage
        .from("letter-templates")
        .download(t.data.file_path);
      if (file.error || !file.data) throw new Error("Berkas template tidak ditemukan.");
      const buffer = await file.data.arrayBuffer();
      for (const f of extractFields(buffer))
        if (
          !automaticResultKeys.includes(f.key) &&
          !data.value.field_mapping[f.key] &&
          !Object.hasOwn(data.value.constants, f.key)
        )
          throw new Error(`Pilih sumber data untuk ${f.label}.`);
      try {
        renderStudentLetter(buffer, {});
      } catch {
        throw new Error("Penulisan isian template Word tidak valid.");
      }
    }
    const result = await context.supabase.from("portal_settings").upsert({
      key: `service_result_${data.service}`,
      value: data.value,
      is_public: false,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (result.error) throw new Error("Template hasil belum dapat disimpan.");
    return { saved: true };
  });
export const getServiceResultDownload = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        kind: z.enum(["builtin", "custom"]),
        format: z.enum(["auto", "docx", "pdf"]).optional().default("auto"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const [adminRole, superAdminRole] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (adminRole.error || superAdminRole.error)
      throw new Error("Izin akun belum dapat diverifikasi.");
    const isPrivileged = Boolean(adminRole.data || superAdminRole.data);
    let query =
      data.kind === "builtin"
        ? context.supabase
            .from("service_requests")
            .select("result_file_path,status")
            .eq("id", data.id)
        : catalogClient(context.supabase)
            .from("service_catalog_submissions")
            .select("result_file_path,status")
            .eq("id", data.id);
    if (!isPrivileged) query = query.eq("student_id", context.userId);
    const row = await query.maybeSingle();
    if (row.error || !row.data?.result_file_path || row.data.status !== "approved")
      throw new Error("Hasil belum tersedia atau Anda tidak memiliki akses.");
    const file = await context.supabase.storage
      .from(resultBucket)
      .download(row.data.result_file_path);
    if (file.error || !file.data) throw new Error("Hasil belum dapat diunduh.");
    const rawBuffer = await file.data.arrayBuffer();
    const isStoredPdf = row.data.result_file_path.toLowerCase().endsWith(".pdf");

    if (data.format === "docx" && isStoredPdf) {
      throw new Error(
        "Hasil layanan diunggah petugas dalam format PDF sehingga tidak tersedia sebagai berkas Word.",
      );
    }

    let outBytes: Uint8Array;
    let outPdf = isStoredPdf;
    if (!isStoredPdf) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const enhancedBytes = await applyPortalKopToServiceDocx(
        supabaseAdmin,
        new Uint8Array(rawBuffer),
      );
      if (data.format === "pdf") {
        const kopBundle = await readServerLetterheadBundle(supabaseAdmin);
        const orientation = detectDocxOrientation(enhancedBytes);
        const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
        const enhancedBuf = enhancedBytes.buffer.slice(
          enhancedBytes.byteOffset,
          enhancedBytes.byteOffset + enhancedBytes.byteLength,
        ) as ArrayBuffer;
        outBytes = await convertDocxBytesToPdf(enhancedBytes).catch(() =>
          convertDocxToPdf(enhancedBuf, resolvedKop.pdfFallback),
        );
        outPdf = true;
      } else {
        outBytes = enhancedBytes;
      }
    } else {
      outBytes = new Uint8Array(rawBuffer);
    }

    let binary = "";
    for (let i = 0; i < outBytes.length; i += 8192)
      binary += String.fromCharCode(...outBytes.subarray(i, i + 8192));
    return {
      base64: btoa(binary),
      filename: `hasil-layanan-${data.id}.${outPdf ? "pdf" : "docx"}`,
      mime: outPdf
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  });

export const getServiceResultPreview = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        kind: z.enum(["builtin", "custom"]),
        origin: z.string().trim().max(300).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const [adminRole, superAdminRole] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (adminRole.error || superAdminRole.error)
      throw new Error("Izin akun belum dapat diverifikasi.");
    const isPrivileged = Boolean(adminRole.data || superAdminRole.data);
    let query =
      data.kind === "builtin"
        ? context.supabase
            .from("service_requests")
            .select("result_file_path,status")
            .eq("id", data.id)
        : catalogClient(context.supabase)
            .from("service_catalog_submissions")
            .select("result_file_path,status")
            .eq("id", data.id);
    if (!isPrivileged) query = query.eq("student_id", context.userId);
    const row = await query.maybeSingle();
    if (row.error || !row.data?.result_file_path || row.data.status !== "approved")
      throw new Error("Hasil belum tersedia atau Anda tidak memiliki akses.");
    const file = await context.supabase.storage
      .from(resultBucket)
      .download(row.data.result_file_path);
    if (file.error || !file.data) throw new Error("Hasil belum dapat dibaca.");
    const bytes = Buffer.from(await file.data.arrayBuffer());
    const lower = row.data.result_file_path.toLowerCase();
    if (lower.endsWith(".pdf")) {
      return {
        format: "pdf" as const,
        filename: `hasil-layanan-${data.id}.pdf`,
        pdfBase64: bytes.toString("base64"),
        hasDocx: false,
      };
    }
    if (!lower.endsWith(".docx")) {
      throw new Error("Format hasil layanan tidak didukung untuk pratinjau.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const enhancedBytes = await applyPortalKopToServiceDocx(supabaseAdmin, new Uint8Array(bytes));
    const enhancedBuf = enhancedBytes.buffer.slice(
      enhancedBytes.byteOffset,
      enhancedBytes.byteOffset + enhancedBytes.byteLength,
    ) as ArrayBuffer;
    const kopBundle = await readServerLetterheadBundle(supabaseAdmin);
    const orientation = detectDocxOrientation(enhancedBytes);
    const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
    const [pdfBytes, htmlPreview] = await Promise.all([
      convertDocxBytesToPdf(enhancedBytes).catch(() =>
        convertDocxToPdf(enhancedBuf, resolvedKop.pdfFallback),
      ),
      buildServiceResultDocxHtml(enhancedBytes, kopBundle, data.origin ?? ""),
    ]);
    return {
      format: "pdf" as const,
      filename: `hasil-layanan-${data.id}.docx`,
      pdfBase64: Buffer.from(pdfBytes).toString("base64"),
      htmlPreview,
      hasDocx: true,
    };
  });

export const getServiceResultPrint = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        kind: z.enum(["builtin", "custom"]),
        origin: z.string().trim().max(300).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const [adminRole, superAdminRole] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "super_admin" }),
    ]);
    if (adminRole.error || superAdminRole.error)
      throw new Error("Izin akun belum dapat diverifikasi.");
    const isPrivileged = Boolean(adminRole.data || superAdminRole.data);
    let query =
      data.kind === "builtin"
        ? context.supabase
            .from("service_requests")
            .select("result_file_path,status")
            .eq("id", data.id)
        : catalogClient(context.supabase)
            .from("service_catalog_submissions")
            .select("result_file_path,status")
            .eq("id", data.id);
    if (!isPrivileged) query = query.eq("student_id", context.userId);
    const row = await query.maybeSingle();
    if (row.error || !row.data?.result_file_path || row.data.status !== "approved")
      throw new Error("Hasil belum tersedia atau Anda tidak memiliki akses.");
    const file = await context.supabase.storage
      .from(resultBucket)
      .download(row.data.result_file_path);
    if (file.error || !file.data) throw new Error("Hasil belum dapat dibaca.");
    const bytes = Buffer.from(await file.data.arrayBuffer());
    if (row.data.result_file_path.toLowerCase().endsWith(".pdf")) {
      return {
        pdfBase64: bytes.toString("base64"),
        filename: `hasil-layanan-${data.id}.pdf`,
      };
    }
    if (!row.data.result_file_path.toLowerCase().endsWith(".docx"))
      throw new Error("Format hasil layanan tidak didukung untuk dicetak.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const enhancedBytes = await applyPortalKopToServiceDocx(supabaseAdmin, new Uint8Array(bytes));
    const enhancedBuf = enhancedBytes.buffer.slice(
      enhancedBytes.byteOffset,
      enhancedBytes.byteOffset + enhancedBytes.byteLength,
    ) as ArrayBuffer;
    const kopBundle = await readServerLetterheadBundle(supabaseAdmin);
    const orientation = detectDocxOrientation(enhancedBytes);
    const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
    const [pdfBytes, html] = await Promise.all([
      convertDocxBytesToPdf(enhancedBytes)
        .catch(() => convertDocxToPdf(enhancedBuf, resolvedKop.pdfFallback))
        .catch(() => null),
      buildServiceResultDocxHtml(enhancedBytes, kopBundle, data.origin ?? ""),
    ]);
    if (pdfBytes) {
      return {
        pdfBase64: Buffer.from(pdfBytes).toString("base64"),
        html,
        filename: `hasil-layanan-${data.id}.pdf`,
      };
    }
    return { html };
  });

export const uploadServiceResult = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input: FormData) => {
    const id = z.string().uuid().parse(input.get("id"));
    const kind = z.enum(["builtin", "custom"]).parse(input.get("kind"));
    const file = input.get("file");
    if (!(file instanceof File)) throw new Error("Pilih dokumen hasil.");
    validateResultUpload(file);
    return { id, kind, file };
  })
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const table = data.kind === "builtin" ? "service_requests" : "service_catalog_submissions";
    const read =
      data.kind === "builtin"
        ? context.supabase
            .from("service_requests")
            .select("student_id,status,result_file_path,title")
            .eq("id", data.id)
        : catalogClient(context.supabase)
            .from("service_catalog_submissions")
            .select("student_id,status,result_file_path,service_title,code")
            .eq("id", data.id);
    const row = await read.maybeSingle();
    if (
      row.error ||
      !row.data ||
      !canUploadServiceResult(row.data.status, row.data.result_file_path)
    )
      throw new Error("Pengajuan ditolak, tidak ditemukan, atau sudah memiliki hasil.");
    if (row.data.student_id === context.userId)
      throw new Error("Pengajuan milik sendiri harus ditinjau oleh petugas lain.");
    const format = validateResultUpload(data.file);
    const bytes = new Uint8Array(await data.file.arrayBuffer());
    if (format.extension === "pdf") {
      if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-")
        throw new Error("Dokumen PDF tidak valid.");
    } else {
      try {
        extractFields(bytes.buffer as ArrayBuffer);
      } catch {
        throw new Error("Dokumen Word tidak valid.");
      }
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const finalBytes =
      format.extension === "docx" ? await applyPortalKopToServiceDocx(supabaseAdmin, bytes) : bytes;
    const path = `${row.data.student_id}/${crypto.randomUUID()}.${format.extension}`;
    const uploaded = await supabaseAdmin.storage
      .from(resultBucket)
      .upload(path, finalBytes, { contentType: format.mime });
    if (uploaded.error) throw new Error("Dokumen hasil belum dapat diunggah.");
    const payload = {
      status: "approved",
      result_file_path: path,
      admin_note: "Hasil layanan diunggah oleh petugas.",
      updated_at: new Date().toISOString(),
    };
    const update =
      table === "service_requests"
        ? supabaseAdmin
            .from("service_requests")
            .update({ ...payload, reviewed_by: context.userId, reviewed_at: payload.updated_at })
            .eq("id", data.id)
            .eq("status", row.data.status)
            .is("result_file_path", null)
            .select("id")
        : catalogClient(supabaseAdmin)
            .from("service_catalog_submissions")
            .update(payload)
            .eq("id", data.id)
            .eq("status", row.data.status)
            .is("result_file_path", null)
            .select("id");
    const saved = await update.maybeSingle();
    if (saved.error || !saved.data) {
      await supabaseAdmin.storage.from(resultBucket).remove([path]);
      throw new Error("Hasil belum dapat disimpan atau pengajuan sudah berubah.");
    }
    if (data.kind === "builtin")
      await supabaseAdmin.from("service_request_events").insert({
        request_id: data.id,
        actor_id: context.userId,
        status: "approved",
        note: payload.admin_note,
      });

    const rowData = row.data as {
      student_id: string;
      title?: string;
      service_title?: string;
      code?: string;
    };
    const itemTitle =
      rowData.title ||
      (rowData.service_title
        ? `${rowData.service_title}${rowData.code ? ` (${rowData.code})` : ""}`
        : "Layanan Mahasiswa");
    await notifyRecipients(context.supabase, {
      recipientIds: [rowData.student_id],
      title: `Hasil layanan tersedia: ${itemTitle}`,
      body: `Dokumen hasil untuk pengajuan "${itemTitle}" telah diunggah petugas dan berstatus Disetujui. Silakan unduh melalui menu Pengajuan Layanan.`,
      href: "/dashboard?menu=services",
      notificationType: "service_request",
    });

    return { saved: true, result_file_path: path };
  });
export const listMyCustomSubmissions = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    const rows = await catalogClient(context.supabase)
      .from("service_catalog_submissions")
      .select("id,code,service_slug,service_title,status,admin_note,result_file_path,created_at")
      .eq("student_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(100);
    if (rows.error) throw new Error("Pengajuan tambahan belum dapat dimuat.");
    return { submissions: rows.data ?? [] };
  });
