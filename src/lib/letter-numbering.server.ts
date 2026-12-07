import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  applySchemeStartNumber,
  DEFAULT_OUTGOING_NUMBERING_SCHEMES,
  effectiveNextNumber,
  formatOutgoingNumber,
  outgoingNumberingSchemeSchema,
  outgoingNumberingSchemesListSchema,
  resolvePeriodKey,
  templateMetaMapSchema,
  type OutgoingNumberFormatOverrides,
  type OutgoingNumberingScheme,
  type TemplateMetaMap,
} from "./outgoing-letter-config";

export const NUMBERING_SETTINGS_KEY = "outgoing_letter_numbering";
export const TEMPLATE_META_SETTINGS_KEY = "letter_template_meta";

export type DbClient = SupabaseClient<Database>;

export function normalizeLetterNumber(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export async function readNumberingSchemes(db: DbClient): Promise<OutgoingNumberingScheme[]> {
  const { data, error } = await db
    .from("portal_settings")
    .select("value")
    .eq("key", NUMBERING_SETTINGS_KEY)
    .maybeSingle();
  if (error || !data?.value) return DEFAULT_OUTGOING_NUMBERING_SCHEMES;
  const parsed = outgoingNumberingSchemesListSchema.safeParse(data.value);
  return parsed.success && parsed.data.length > 0
    ? parsed.data
    : DEFAULT_OUTGOING_NUMBERING_SCHEMES;
}

export async function writeNumberingSchemes(
  db: DbClient,
  schemes: OutgoingNumberingScheme[],
  userId: string,
) {
  const { error } = await db.from("portal_settings").upsert({
    key: NUMBERING_SETTINGS_KEY,
    value: schemes as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error("Pengaturan penomoran surat keluar belum dapat disimpan.");
}

export async function readTemplateMetaMap(db: DbClient): Promise<TemplateMetaMap> {
  const { data, error } = await db
    .from("portal_settings")
    .select("value")
    .eq("key", TEMPLATE_META_SETTINGS_KEY)
    .maybeSingle();
  if (error || !data?.value) return {};
  const parsed = templateMetaMapSchema.safeParse(data.value);
  return parsed.success ? parsed.data : {};
}

export async function writeTemplateMetaMap(db: DbClient, metaMap: TemplateMetaMap, userId: string) {
  const { error } = await db.from("portal_settings").upsert({
    key: TEMPLATE_META_SETTINGS_KEY,
    value: metaMap as unknown as NonNullable<Json>,
    is_public: false,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error("Pengaturan metadata template belum dapat disimpan.");
}

export async function collectUsedLetterNumbers(
  db: DbClient,
  options?: {
    direction?: "incoming" | "outgoing";
    exclude?: { table: "letters" | "student_letters"; id: string };
  },
): Promise<Set<string>> {
  const direction = options?.direction ?? "outgoing";
  const exclude = options?.exclude;
  const used = new Set<string>();

  const lettersRes = await db
    .from("letters")
    .select("id,letter_number")
    .eq("direction", direction)
    .limit(5000);
  if (lettersRes.error) {
    throw new Error("Daftar nomor surat belum dapat diperiksa untuk validasi duplikasi.");
  }
  for (const row of lettersRes.data ?? []) {
    if (exclude?.table === "letters" && row.id === exclude.id) continue;
    const norm = normalizeLetterNumber(row.letter_number ?? "");
    if (norm) used.add(norm);
  }

  if (direction === "outgoing") {
    const studentRes = await db.from("student_letters").select("id,letter_number").limit(5000);
    if (studentRes.error) {
      throw new Error("Daftar nomor surat mahasiswa belum dapat diperiksa.");
    }
    for (const row of studentRes.data ?? []) {
      if (exclude?.table === "student_letters" && row.id === exclude.id) continue;
      const norm = normalizeLetterNumber(row.letter_number ?? "");
      if (norm) used.add(norm);
    }
  }

  return used;
}

export async function assertUniqueLetterNumber(
  db: DbClient,
  letterNumber: string,
  options?: {
    direction?: "incoming" | "outgoing";
    letterType?: string | undefined;
    exclude?: { table: "letters" | "student_letters"; id: string };
  },
) {
  const trimmed = letterNumber.trim();
  const normalized = normalizeLetterNumber(trimmed);
  if (!normalized) return;
  const used = await collectUsedLetterNumbers(db, options);
  if (used.has(normalized)) {
    const typeInfo = options?.letterType?.trim()
      ? ` pada jenis surat "${options.letterType.trim()}"`
      : "";
    throw new Error(
      `Nomor surat "${trimmed}" sudah terdaftar / telah terpakai${typeInfo}. Gunakan nomor lain agar tidak terjadi duplikasi.`,
    );
  }
}

export async function updateSchemeStartNumber(
  db: DbClient,
  schemeId: string,
  startNumber: number,
  userId: string,
  now: Date = new Date(),
): Promise<{
  scheme: OutgoingNumberingScheme;
  schemes: OutgoingNumberingScheme[];
}> {
  const schemes = await readNumberingSchemes(db);
  const schemeIdx = schemes.findIndex((s) => s.id === schemeId);
  if (schemeIdx === -1) {
    throw new Error("Jenis penomoran surat keluar tidak ditemukan.");
  }
  const updatedScheme = applySchemeStartNumber(schemes[schemeIdx]!, startNumber, now);
  const updatedSchemes = schemes.map((s, idx) => (idx === schemeIdx ? updatedScheme : s));
  await writeNumberingSchemes(db, updatedSchemes, userId);
  return { scheme: updatedScheme, schemes: updatedSchemes };
}

export async function allocateUniqueOutgoingNumber(
  db: DbClient,
  schemeId: string,
  now: Date = new Date(),
  overrides?: OutgoingNumberFormatOverrides,
  actorId?: string,
): Promise<{
  letterNumber: string;
  scheme: OutgoingNumberingScheme;
  updatedSchemes: OutgoingNumberingScheme[];
  persistedAtomically?: boolean;
}> {
  // Prefer concurrency-safe transactional RPC when deployed on Postgres
  if (typeof (db as { rpc?: unknown }).rpc === "function") {
    try {
      const rpcRes = await (
        db as unknown as {
          rpc: (
            fn: string,
            args: Record<string, unknown>,
          ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
        }
      ).rpc("allocate_outgoing_letter_number", {
        _scheme_id: schemeId,
        _actor_id: actorId ?? null,
        _problem_code: overrides?.problem_code ?? null,
        _echelon_code: overrides?.echelon_code ?? null,
        _now: now.toISOString(),
      });

      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const payload = rpcRes.data as {
          letter_number?: string;
          scheme?: unknown;
        };
        const parsedScheme = outgoingNumberingSchemeSchema.safeParse(payload.scheme);
        if (payload.letter_number && parsedScheme.success) {
          const allSchemes = await readNumberingSchemes(db);
          return {
            letterNumber: payload.letter_number,
            scheme: parsedScheme.data,
            updatedSchemes: allSchemes,
            persistedAtomically: true,
          };
        }
      } else if (
        rpcRes.error?.message &&
        /tidak ditemukan|sedang nonaktif|tidak dapat menentukan/i.test(rpcRes.error.message)
      ) {
        throw new Error(rpcRes.error.message);
      }
    } catch (err) {
      if (
        err instanceof Error &&
        /tidak ditemukan|sedang nonaktif|tidak dapat menentukan/i.test(err.message)
      ) {
        throw err;
      }
      // Fallback gracefully if RPC isn't present in test mocks or un-migrated schema
    }
  }

  const schemes = await readNumberingSchemes(db);
  const schemeIdx = schemes.findIndex((s) => s.id === schemeId);
  if (schemeIdx === -1) {
    throw new Error("Jenis penomoran surat keluar tidak ditemukan.");
  }
  const scheme = schemes[schemeIdx]!;
  if (!scheme.is_active) {
    throw new Error("Jenis penomoran yang dipilih sedang nonaktif.");
  }

  const used = await collectUsedLetterNumbers(db, { direction: "outgoing" });
  const periodKey = resolvePeriodKey(scheme.reset_period, now);
  let seq = effectiveNextNumber(scheme, now);
  let candidate = formatOutgoingNumber(scheme, seq, now, overrides);
  let guard = 0;

  while (used.has(normalizeLetterNumber(candidate)) && guard < 5000) {
    seq += 1;
    guard += 1;
    candidate = formatOutgoingNumber(scheme, seq, now, overrides);
  }

  if (used.has(normalizeLetterNumber(candidate))) {
    throw new Error(
      "Tidak dapat menentukan nomor surat unik secara otomatis. Periksa skema penomoran.",
    );
  }

  const updatedSchemes = schemes.map((s, idx) =>
    idx === schemeIdx ? { ...s, next_number: seq + 1, last_period_key: periodKey } : s,
  );

  return { letterNumber: candidate, scheme, updatedSchemes, persistedAtomically: false };
}

export async function allocateUniqueFallbackNumber(
  db: DbClient,
  prefix: string,
  now: Date = new Date(),
): Promise<string> {
  const cleanPrefix = prefix.trim().replace(/\/+$/, "") || "SK";
  const year = new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: "Asia/Makassar",
  }).format(now);
  const used = await collectUsedLetterNumbers(db, { direction: "outgoing" });
  let seq = 1;
  let candidate = `${cleanPrefix}/${year}/${String(seq).padStart(3, "0")}`;
  while (used.has(normalizeLetterNumber(candidate)) && seq < 5000) {
    seq += 1;
    candidate = `${cleanPrefix}/${year}/${String(seq).padStart(3, "0")}`;
  }
  return candidate;
}
