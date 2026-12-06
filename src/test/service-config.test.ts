import { describe, expect, it } from "vitest";
import {
  canStudentRevise,
  reviewTransitions,
  toCsv,
  serviceConfig,
  isPlagiarismAttempt,
} from "@/lib/service-config";

describe("layanan mahasiswa", () => {
  it("mahasiswa hanya bisa merevisi saat status Perlu Revisi", () => {
    expect(canStudentRevise("revision")).toBe(true);
    expect(canStudentRevise("submitted")).toBe(false);
    expect(canStudentRevise("approved")).toBe(false);
  });
  it("pengajuan yang disetujui atau ditolak sudah final", () => {
    expect(reviewTransitions.approved).toEqual([]);
    expect(reviewTransitions.rejected).toEqual([]);
  });
  it("CSV memakai pemisah titik koma dan meloloskan tanda kutip", () => {
    expect(toCsv([{ a: 'x"y', b: 1 }])).toBe('\uFEFFa;b\n"x""y";1');
  });
});

it("cek plagiasi memiliki empat isian dan lampiran wajib", () => {
  expect(serviceConfig.cek_plagiasi.fields.map((f) => f.key)).toEqual([
    "nama_lengkap",
    "nim",
    "konsentrasi",
    "plagiasi_ke",
  ]);
  expect(serviceConfig.cek_plagiasi.fields.every((f) => f.required)).toBe(true);
  expect(serviceConfig.cek_plagiasi.fileRequired).toBe(true);
  expect(["1", "3", "10"].every(isPlagiarismAttempt)).toBe(true);
  expect(["", "0", "-1", "1.5", "abc"].some(isPlagiarismAttempt)).toBe(false);
});

it("pendaftaran tugas akhir memiliki identitas, jenis, dan tiga alternatif judul", () => {
  expect(serviceConfig.judul_skripsi.fields.map((f) => f.key)).toEqual([
    "nama_lengkap",
    "nim",
    "program_studi",
    "konsentrasi",
    "jenis_tugas_akhir",
    "judul_1",
    "judul_2",
    "judul_3",
  ]);
  expect(serviceConfig.judul_skripsi.fields.filter((f) => f.required).map((f) => f.key)).toEqual([
    "nama_lengkap",
    "nim",
    "program_studi",
    "konsentrasi",
    "jenis_tugas_akhir",
    "judul_1",
  ]);
  expect(
    serviceConfig.judul_skripsi.fields.find((f) => f.key === "program_studi")?.options,
  ).toEqual(["Magister Hukum", "Magister Kenotariatan", "Ilmu Hukum"]);
  expect(serviceConfig.judul_skripsi.fields.find((f) => f.key === "konsentrasi")?.options).toEqual([
    "Pidana",
    "Perdata",
    "HTN",
  ]);
  expect(
    serviceConfig.judul_skripsi.fields.find((f) => f.key === "jenis_tugas_akhir")?.options,
  ).toEqual(["Tesis", "Skripsi", "Jurnal", "Legal Memorandum"]);
  expect(serviceConfig.judul_skripsi.fileRequired).toBe(false);
});
