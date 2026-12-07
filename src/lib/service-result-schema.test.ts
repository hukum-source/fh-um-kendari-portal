import { expect, it } from "vitest";
import {
  emptyResultSettings,
  mergeResultData,
  resultRoute,
  resultServiceKey,
  resultSettingsSchema,
} from "./service-result-schema";
it("routes submissions with a result template directly to approved student results", () => {
  expect(resultRoute({ templateId: "template" })).toBe("approved");
});
it("routes submissions without a result template to the admin queue", () => {
  expect(resultRoute(null)).toBe("submitted");
});
it("maps form answers into the certificate while keeping trusted identity", () => {
  const result = mergeResultData(
    { journal: "Jurnal Uji", nama_mahasiswa: "Palsu" },
    { name: "Mahasiswa Uji", nim: "20261234", program: "Ilmu Hukum" },
    { ...emptyResultSettings, field_mapping: { nama_jurnal: "journal" } },
    "Artikel Uji",
    "Surat Keterangan",
    "SJ/2026/1",
    new Date("2026-12-05T09:32:00Z"),
  );
  expect(result["nama_jurnal"]).toBe("Jurnal Uji");
  expect(result["nama_mahasiswa"]).toBe("Mahasiswa Uji");
  expect(result["judul_artikel"]).toBe("Artikel Uji");
});
it("allows removal of a result template for manual review", () => {
  expect(resultSettingsSchema.safeParse(emptyResultSettings).success).toBe(true);
});
it("excludes validasi_jurnal from configurable automatic result template keys", () => {
  expect(resultServiceKey.safeParse("validasi_jurnal").success).toBe(false);
  expect(resultServiceKey.safeParse("judul_skripsi").success).toBe(true);
  expect(resultServiceKey.safeParse("cek_plagiasi").success).toBe(true);
  expect(resultServiceKey.safeParse("custom_11111111-1111-4111-8111-111111111111").success).toBe(
    true,
  );
});
