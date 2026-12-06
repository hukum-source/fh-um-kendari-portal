import { describe, expect, it } from "vitest";
import {
  applySchemeStartNumber,
  DEFAULT_OUTGOING_NUMBERING_SCHEMES,
  effectiveNextNumber,
  formatOutgoingNumber,
  normalizeConfiguredFields,
  previewNextOutgoingNumber,
  resolvePeriodKey,
  toRomanMonth,
  validateTemplateAnswers,
} from "./outgoing-letter-config";

describe("penomoran surat keluar & validasi kolom template", () => {
  it("memformat bulan Romawi dan pola nomor urut dengan padding nol", () => {
    expect(toRomanMonth(1)).toBe("I");
    expect(toRomanMonth(4)).toBe("IV");
    expect(toRomanMonth(12)).toBe("XII");

    const scheme = {
      pattern: "{NO:3}/{KODE}/{UNIT}/{ROMAWI_BULAN}/{TAHUN}",
      code: "SK",
      unit_code: "FH-UMK",
    };
    const date = new Date("2026-12-06T08:00:00+08:00");
    expect(formatOutgoingNumber(scheme, 7, date)).toBe("007/SK/FH-UMK/XII/2026");
  });

  it("memiliki 23 jenis penomoran resmi UM Kendari (8 Surat Khusus + 15 Pokok Masalah A-O) serta mereset nomor urut otomatis", () => {
    expect(DEFAULT_OUTGOING_NUMBERING_SCHEMES).toHaveLength(23);
    const kep = DEFAULT_OUTGOING_NUMBERING_SCHEMES.find((s) => s.code === "KEP")!;
    const umumA = DEFAULT_OUTGOING_NUMBERING_SCHEMES.find((s) => s.id === "umum-a")!;
    const date2026 = new Date("2026-03-10T09:00:00+08:00");

    expect(formatOutgoingNumber(kep, 1, date2026)).toBe("001/KEP/II.3.AU-1/FH/A/2026");
    expect(formatOutgoingNumber(kep, 2, date2026, { problem_code: "D", echelon_code: "3" })).toBe(
      "002/KEP/II.3.AU-3/FH/D/2026",
    );
    expect(formatOutgoingNumber(umumA, 1, date2026)).toBe("001/II.3.AU-1/FH/A/2026");

    const ketScheme = {
      ...DEFAULT_OUTGOING_NUMBERING_SCHEMES.find((s) => s.id === "surat-keterangan")!,
      next_number: 25,
      reset_period: "yearly" as const,
      last_period_key: "2025",
    };
    expect(resolvePeriodKey("yearly", date2026)).toBe("2026");
    expect(effectiveNextNumber(ketScheme, date2026)).toBe(1);
    expect(previewNextOutgoingNumber(ketScheme, date2026)).toBe("001/KET/II.3.AU-1/FH/B/2026");

    const monthlyScheme = {
      ...ketScheme,
      reset_period: "monthly" as const,
      last_period_key: "2026-03",
    };
    expect(effectiveNextNumber(monthlyScheme, date2026)).toBe(25);
    expect(effectiveNextNumber(monthlyScheme, new Date("2026-04-01T09:00:00+08:00"))).toBe(1);

    const startedScheme = applySchemeStartNumber(ketScheme, 45, date2026);
    expect(startedScheme.start_number).toBe(45);
    expect(startedScheme.next_number).toBe(45);
    expect(startedScheme.last_period_key).toBe("2026");
    expect(effectiveNextNumber(startedScheme, date2026)).toBe(45);
    expect(previewNextOutgoingNumber(startedScheme, date2026)).toBe("045/KET/II.3.AU-1/FH/B/2026");
  });

  it("memvalidasi kolom input template sesuai tipe, kewajiban isi, dan opsi pilihan", () => {
    const fields = normalizeConfiguredFields([
      { key: "nama_mahasiswa", label: "Nama Mahasiswa", type: "text", required: true },
      { key: "tanggal_kegiatan", label: "Tanggal Kegiatan", type: "date", required: true },
      { key: "jumlah_sks", label: "Jumlah SKS", type: "number", required: false },
      {
        key: "status_akademik",
        label: "Status Akademik",
        type: "select",
        required: true,
        options: ["Aktif", "Cuti"],
      },
      { key: "catatan_nonaktif", label: "Catatan", type: "text", enabled: false, required: true },
    ]);

    expect(() =>
      validateTemplateAnswers(fields, {
        nama_mahasiswa: "Andi",
        tanggal_kegiatan: "2026-12-06",
        jumlah_sks: "20",
        status_akademik: "Aktif",
      }),
    ).not.toThrow();

    expect(() =>
      validateTemplateAnswers(fields, {
        nama_mahasiswa: "",
        tanggal_kegiatan: "2026-12-06",
        status_akademik: "Aktif",
      }),
    ).toThrow(/wajib diisi/i);

    expect(() =>
      validateTemplateAnswers(fields, {
        nama_mahasiswa: "Andi",
        tanggal_kegiatan: "06-12-2026",
        status_akademik: "Aktif",
      }),
    ).toThrow(/tanggal/i);

    expect(() =>
      validateTemplateAnswers(fields, {
        nama_mahasiswa: "Andi",
        tanggal_kegiatan: "2026-12-06",
        status_akademik: "Tidak Valid",
      }),
    ).toThrow(/Pilihan/i);
  });
});
