import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  emptyResultSettings,
  resultSettingsSchema,
  mergeResultData,
} from "./service-result-schema";
import { renderStudentLetter } from "./student-letter-document.server";
import { allocateUniqueOutgoingNumber } from "./letter-numbering.server";
import { detectDocxOrientation } from "./letterhead";
import {
  readServerLetterheadBundle,
  resolveServerLetterheadForOrientation,
} from "./letterhead.server";
import {
  ensureSuketKopAndFooterInDocx,
  readPortalLetterheadForDocx,
} from "./suket-kop-footer.server";
export const resultBucket = "student-letter-results";
export async function readResultSettings(db: SupabaseClient<Database>, service: string) {
  const row = await db
    .from("portal_settings")
    .select("value")
    .eq("key", `service_result_${service}`)
    .maybeSingle();
  if (row.error) throw new Error("Template hasil belum dapat diperiksa.");
  return row.data ? resultSettingsSchema.parse(row.data.value) : emptyResultSettings;
}
/** Caller must first verify the student's role and validate the service answers. */
export async function generateServiceResult(
  db: SupabaseClient<Database>,
  input: {
    service: string;
    userId: string;
    id: string;
    answers: Record<string, string>;
    title: string;
    label: string;
  },
) {
  const settings = await readResultSettings(db, input.service);
  if (!settings.template_id) return null;
  const template = await db
    .from("letter_templates")
    .select("id,file_path")
    .eq("id", settings.template_id)
    .maybeSingle();
  if (template.error) throw new Error("Template hasil belum dapat dibaca.");
  if (!template.data) return null; // Deleted templates restore the normal admin workflow.
  if (!settings.numbering_scheme_id) return null;
  const profile = await db
    .from("profiles")
    .select("display_name,nim,study_program_id")
    .eq("user_id", input.userId)
    .maybeSingle();
  if (profile.error || !profile.data?.display_name || !profile.data.nim)
    throw new Error("Lengkapi nama dan NIM pada profil untuk memperoleh hasil surat.");
  const program = profile.data.study_program_id
    ? await db
        .from("study_programs")
        .select("name")
        .eq("id", profile.data.study_program_id)
        .maybeSingle()
    : null;
  if (program?.error) throw new Error("Program studi belum dapat dibaca.");
  const kopBundle = await readServerLetterheadBundle(db);
  const file = await db.storage.from("letter-templates").download(template.data.file_path);
  if (file.error || !file.data) throw new Error("Berkas template hasil tidak tersedia.");
  const templateBuffer = await file.data.arrayBuffer();
  const orientation = detectDocxOrientation(templateBuffer);
  const resolvedKop = resolveServerLetterheadForOrientation(kopBundle, orientation);
  const now = new Date();
  const allocated = await allocateUniqueOutgoingNumber(db, settings.numbering_scheme_id, now);
  const number = allocated.letterNumber;
  const updatedSchemes = allocated.updatedSchemes;
  const values = mergeResultData(
    input.answers,
    { name: profile.data.display_name, nim: profile.data.nim, program: program?.data?.name ?? "" },
    settings,
    input.title,
    input.label,
    number,
    now,
    resolvedKop.kopData,
  );
  const rawOutput = renderStudentLetter(templateBuffer, values, {
    preserveMargins: false,
    orientation,
    letterheadDocxBuffer: resolvedKop.letterheadDocxBuffer,
    portalLetterhead: resolvedKop.portalLetterhead,
  });
  let output: Buffer | Uint8Array = rawOutput;
  try {
    const portalKop = await readPortalLetterheadForDocx(db);
    output = ensureSuketKopAndFooterInDocx(rawOutput, {
      letterhead: portalKop.letterhead,
      templateDocxBytes: portalKop.templateDocxBytes,
      logoImage: portalKop.logoImage,
      landscapeTemplateDocxBytes: portalKop.landscapeTemplateDocxBytes,
      landscapeLogoImage: portalKop.landscapeLogoImage,
      orientation,
    });
  } catch {
    output = rawOutput;
  }
  const path = `${input.userId}/${crypto.randomUUID()}.docx`;
  const upload = await db.storage.from(resultBucket).upload(path, output, {
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  if (upload.error) throw new Error("Hasil surat belum dapat disimpan.");
  return { path, templateId: template.data.id, number, updatedSchemes };
}
