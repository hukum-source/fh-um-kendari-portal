import { describe, expect, it } from "vitest";
import { editServiceRequestSchema, validateAdminRequest } from "./service-admin-schema";
import {
  builtinSettingsSchema,
  defaultBuiltinSettings,
  resolveBuiltinSettings,
  configuredService,
} from "./builtin-service-settings";

const id = "aabbccdd-1122-4334-8556-123456789abc";
describe("Edit pengajuan Admin", () => {
  it("hanya menyimpan key isian yang ditentukan formulir layanan", () => {
    const result = validateAdminRequest("validasi_jurnal", {
      id,
      title: "Artikel diperbaiki",
      details: { nama_jurnal: "Jurnal Uji", peringkat: "SINTA 2", injected: "approved" },
    });
    expect(result.details).not.toHaveProperty("injected");
    expect(result.details["nama_jurnal"]).toBe("Jurnal Uji");
  });
  it("tidak menerima perubahan kepemilikan atau status lewat edit", () => {
    const data = editServiceRequestSchema.parse({
      id,
      title: "Artikel diperbaiki",
      details: {},
      student_id: id,
      status: "approved",
      file_path: "other/file.pdf",
    });
    expect(data).not.toHaveProperty("student_id");
    expect(data).not.toHaveProperty("status");
    expect(data).not.toHaveProperty("file_path");
  });
  it("menyimpan jawaban valid dan judul jurnal yang diperbaiki", () => {
    const result = validateAdminRequest("validasi_jurnal", {
      id,
      title: "Artikel diperbaiki",
      details: { nama_jurnal: "Jurnal Uji", peringkat: "SINTA 2" },
    });
    expect(result.title).toBe("Artikel diperbaiki");
    expect(result.details["peringkat"]).toBe("SINTA 2");
  });
  it("menolak jawaban wajib kosong pada koreksi pengajuan", () => {
    expect(() =>
      validateAdminRequest("validasi_jurnal", {
        id,
        title: "Artikel",
        details: { nama_jurnal: "", peringkat: "SINTA 2" },
      }),
    ).toThrow("wajib diisi");
  });
});
describe("Formulir layanan bawaan", () => {
  it("status dapat diubah tidak aktif lalu aktif tanpa mengubah isian", () => {
    const original = defaultBuiltinSettings("validasi_jurnal");
    const inactive = builtinSettingsSchema.parse({ ...original, enabled: false });
    expect(inactive.enabled).toBe(false);
    const active = builtinSettingsSchema.parse({ ...inactive, enabled: true });
    expect(active.enabled).toBe(true);
    expect(active.fieldLabels).toEqual(original.fieldLabels);
    expect(active.service).toBe("validasi_jurnal");
  });
  it("hapus menonaktifkan formulir dan tetap mempertahankan isian", () => {
    const defaults = defaultBuiltinSettings("judul_skripsi");
    const deleted = resolveBuiltinSettings("judul_skripsi", { ...defaults, enabled: false });
    expect(deleted.enabled).toBe(false);
    expect(configuredService(deleted).fields.map((field) => field.key)).toEqual([
      "nama_lengkap",
      "nim",
      "program_studi",
      "konsentrasi",
      "jenis_tugas_akhir",
      "judul_1",
      "judul_2",
      "judul_3",
    ]);
  });
  it("label dapat diedit tanpa mengubah jenis dan kewajiban isian", () => {
    const defaults = defaultBuiltinSettings("cek_plagiasi");
    const settings = builtinSettingsSchema.parse({
      ...defaults,
      label: "Cek Dokumen",
      fieldLabels: { ...defaults.fieldLabels, plagiasi_ke: "Pemeriksaan ke" },
    });
    const field = configuredService(settings).fields.find((field) => field.key === "plagiasi_ke");
    expect(field?.label).toBe("Pemeriksaan ke");
    expect(field?.type).toBe("number");
    expect(field?.required).toBe(true);
  });
  it("menolak penggantian key isian formulir bawaan", () => {
    const defaults = defaultBuiltinSettings("cek_plagiasi");
    expect(
      builtinSettingsSchema.safeParse({
        ...defaults,
        fieldLabels: { ...defaults.fieldLabels, unknown: "Tambahan" },
      }).success,
    ).toBe(false);
  });
});
