import { expect, test } from "vitest";
import { serviceTableColumns, serviceTableValue } from "./service-table-columns";

test("Pendaftaran Judul hanya memuat identitas, prodi, konsentrasi, jenis tugas akhir dan tiga judul", () => {
  expect(serviceTableColumns.judul_skripsi.map((column) => column.key)).toEqual([
    "identity",
    "program_studi",
    "konsentrasi",
    "jenis_tugas_akhir",
    "judul_1",
    "judul_2",
    "judul_3",
  ]);
});
test("Cek Plagiasi hanya memuat identitas, konsentrasi, urutan plagiasi dan dokumen", () => {
  expect(serviceTableColumns.cek_plagiasi.map((column) => column.key)).toEqual([
    "identity",
    "konsentrasi",
    "plagiasi_ke",
    "attachment",
  ]);
});
test("Validasi Jurnal hanya memuat identitas, judul, correspondence, terbit dan tautan", () => {
  expect(serviceTableColumns.validasi_jurnal.map((column) => column.key)).toEqual([
    "identity",
    "title",
    "autor_correspondence",
    "bulan_tahun_terbit",
    "url_artikel",
  ]);
});
test("data terbitan lama tetap terbaca tanpa dikarang", () => {
  expect(
    serviceTableValue("bulan_tahun_terbit", { title: "", details: { terbitan: "Desember 2026" } }),
  ).toBe("Desember 2026");
  expect(serviceTableValue("autor_correspondence", { title: "", details: {} })).toBe("");
});
