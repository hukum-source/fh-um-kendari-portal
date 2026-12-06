import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  DEFAULT_STUDY_PROGRAMS,
  findDefaultStudyProgramById,
  mergeDefaultStudyPrograms,
  normalizeStudyProgramName,
  type StudyProgramOption,
} from "./study-programs";
import { getSupabaseAdmin } from "./supabase-admin.server";

export async function ensureStudyProgramsList(
  existingPrograms: readonly StudyProgramOption[],
): Promise<StudyProgramOption[]> {
  const existingNames = new Set(
    existingPrograms.map((item) => normalizeStudyProgramName(item.name)),
  );
  const missing = DEFAULT_STUDY_PROGRAMS.filter(
    (item) => !existingNames.has(normalizeStudyProgramName(item.name)),
  );

  if (missing.length === 0) {
    return mergeDefaultStudyPrograms(existingPrograms);
  }

  const admin = await getSupabaseAdmin();
  if (!admin) {
    return mergeDefaultStudyPrograms(existingPrograms);
  }

  let insertedAny = false;
  for (const item of missing) {
    const { error } = await admin.from("study_programs").insert({
      id: item.id,
      name: item.name,
      degree: item.degree,
      is_active: true,
      sort_order: item.sort_order,
    });
    if (!error) {
      insertedAny = true;
    }
  }

  if (!insertedAny) {
    return mergeDefaultStudyPrograms(existingPrograms);
  }

  const { data } = await admin
    .from("study_programs")
    .select("id,name,degree")
    .eq("is_active", true)
    .order("sort_order");

  return mergeDefaultStudyPrograms(data ?? existingPrograms);
}

export async function resolveStudyProgramIdForSave(
  db: SupabaseClient<Database>,
  studyProgramId: string | null,
): Promise<string | null> {
  if (!studyProgramId) return null;

  const fallback = findDefaultStudyProgramById(studyProgramId);
  if (!fallback) return studyProgramId;

  const admin = await getSupabaseAdmin();
  const reader = admin ?? db;

  const { data: existingRows } = await reader
    .from("study_programs")
    .select("id,name")
    .eq("is_active", true);

  const matched = (existingRows ?? []).find(
    (row) => normalizeStudyProgramName(row.name) === normalizeStudyProgramName(fallback.name),
  );
  if (matched) return matched.id;

  if (!admin) {
    throw new Error(
      `Program studi ${fallback.name} belum tersedia di database. Jalankan /sql/student-study-programs-and-ebimbingan.sql di Supabase SQL Editor.`,
    );
  }

  const { data: inserted, error } = await admin
    .from("study_programs")
    .insert({
      id: fallback.id,
      name: fallback.name,
      degree: fallback.degree,
      is_active: true,
      sort_order: fallback.sort_order,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    if (error?.code === "23505") {
      throw new Error(
        `Program studi ${fallback.name} belum dapat disimpan karena batasan unik jenjang pada tabel study_programs. Jalankan /sql/student-study-programs-and-ebimbingan.sql di Supabase SQL Editor.`,
      );
    }
    throw new Error(`Program studi ${fallback.name} belum dapat disimpan.`);
  }

  return inserted.id;
}
