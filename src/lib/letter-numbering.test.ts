import { describe, expect, it } from "vitest";
import {
  allocateUniqueFallbackNumber,
  allocateUniqueOutgoingNumber,
  assertUniqueLetterNumber,
  normalizeLetterNumber,
  NUMBERING_SETTINGS_KEY,
  updateSchemeStartNumber,
} from "./letter-numbering.server";
import { DEFAULT_OUTGOING_NUMBERING_SCHEMES } from "./outgoing-letter-config";
import { activeLetterSettingsSchema, emptyActiveLetterSettings } from "./student-letter-schema";

function createMockDb({
  letters = [],
  studentLetters = [],
  schemes = DEFAULT_OUTGOING_NUMBERING_SCHEMES,
}: {
  letters?: Array<{ id: string; letter_number: string; direction?: string }>;
  studentLetters?: Array<{ id: string; letter_number: string }>;
  schemes?: typeof DEFAULT_OUTGOING_NUMBERING_SCHEMES;
}) {
  return {
    from(table: string) {
      if (table === "portal_settings") {
        return {
          select: () => ({
            eq: (_col: string, key: string) => ({
              maybeSingle: async () =>
                key === NUMBERING_SETTINGS_KEY
                  ? { data: { value: schemes }, error: null }
                  : { data: null, error: null },
            }),
          }),
          upsert: async (payload: { value: typeof DEFAULT_OUTGOING_NUMBERING_SCHEMES }) => {
            schemes = payload.value;
            return { error: null };
          },
        };
      }
      if (table === "letters") {
        return {
          select: () => ({
            eq: (_col: string, direction: string) => ({
              limit: async () => ({
                data: letters.filter((l) => (l.direction ?? "outgoing") === direction),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "student_letters") {
        return {
          select: () => ({
            limit: async () => ({
              data: studentLetters,
              error: null,
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as Parameters<typeof allocateUniqueOutgoingNumber>[0];
}

describe("penomoran terpadu anti-duplikasi untuk surat admin dan mahasiswa", () => {
  it("menormalkan spasi dan kapitalisasi nomor surat untuk pengecekan duplikat", () => {
    expect(normalizeLetterNumber("  001 / SK / FH-UMK / XII / 2026  ")).toBe(
      "001 / sk / fh-umk / xii / 2026",
    );
  });

  it("melewati nomor yang sudah dipakai oleh admin atau mahasiswa pada alokasi otomatis", async () => {
    const db = createMockDb({
      letters: [{ id: "l-1", letter_number: "001/KET/II.3.AU-1/FH/B/2026" }],
      studentLetters: [{ id: "s-1", letter_number: "002/KET/II.3.AU-1/FH/B/2026" }],
    });

    const allocated = await allocateUniqueOutgoingNumber(
      db,
      "surat-keterangan",
      new Date("2026-12-06T08:00:00+08:00"),
    );

    expect(allocated.letterNumber).toBe("003/KET/II.3.AU-1/FH/B/2026");
    const updatedScheme = allocated.updatedSchemes.find((s) => s.id === "surat-keterangan");
    expect(updatedScheme?.next_number).toBe(4);

    const customAllocated = await allocateUniqueOutgoingNumber(
      db,
      "surat-tugas",
      new Date("2026-12-06T08:00:00+08:00"),
      { problem_code: "F", echelon_code: "3" },
    );
    expect(customAllocated.letterNumber).toBe("001/TGS/II.3.AU-3/FH/F/2026");
  });

  it("menolak nomor manual jika sudah digunakan oleh surat lain (admin atau mahasiswa)", async () => {
    const db = createMockDb({
      letters: [{ id: "l-1", letter_number: "001/SK/FH-UMK/XII/2026" }],
      studentLetters: [{ id: "s-1", letter_number: "002/SK/FH-UMK/XII/2026" }],
    });

    await expect(
      assertUniqueLetterNumber(db, " 002/sk/fh-umk/xii/2026 ", { direction: "outgoing" }),
    ).rejects.toThrow(/sudah terdaftar/i);

    await expect(
      assertUniqueLetterNumber(db, "002/SK/FH-UMK/XII/2026", {
        direction: "outgoing",
        exclude: { table: "student_letters", id: "s-1" },
      }),
    ).resolves.toBeUndefined();
  });

  it("mengalokasikan nomor cadangan unik tanpa menabrak nomor yang sudah terdaftar", async () => {
    const db = createMockDb({
      studentLetters: [{ id: "s-1", letter_number: "SK/2026/001" }],
    });
    const next = await allocateUniqueFallbackNumber(
      db,
      "SK",
      new Date("2026-12-06T08:00:00+08:00"),
    );
    expect(next).toBe("SK/2026/002");
  });

  it("skema pengaturan suket aktif kuliah menerima numbering_scheme_id opsional", () => {
    const parsed = activeLetterSettingsSchema.parse({
      ...emptyActiveLetterSettings,
      template_id: "858a275c-3858-474b-8109-75e2d511fc99",
      signer_name: "Dr. Dekan Hukum",
      signer_title: "Dekan Fakultas Hukum",
      numbering_scheme_id: "surat-keterangan",
    });
    expect(parsed.numbering_scheme_id).toBe("surat-keterangan");
  });

  it("mengatur start nomor surat untuk melanjutkan surat fisik lalu mengalokasikan nomor berikutnya", async () => {
    const db = createMockDb({
      schemes: DEFAULT_OUTGOING_NUMBERING_SCHEMES.map((s) => ({ ...s })),
    });
    const now = new Date("2026-12-06T08:00:00+08:00");

    const updated = await updateSchemeStartNumber(db, "surat-tugas", 45, "user-1", now);
    expect(updated.scheme.start_number).toBe(45);
    expect(updated.scheme.next_number).toBe(45);
    expect(updated.scheme.last_period_key).toBe("2026");

    const allocated = await allocateUniqueOutgoingNumber(db, "surat-tugas", now);
    expect(allocated.letterNumber).toBe("045/TGS/II.3.AU-1/FH/A/2026");
    expect(allocated.updatedSchemes.find((s) => s.id === "surat-tugas")?.next_number).toBe(46);
  });
});
