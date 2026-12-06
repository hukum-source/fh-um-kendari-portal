import type { ServiceKey } from "./service-config";

export const serviceTableColumns: Record<ServiceKey, readonly { key: string; label: string }[]> = {
  judul_skripsi: [
    { key: "identity", label: "Nama Mahasiswa / NIM" },
    { key: "program_studi", label: "Prodi" },
    { key: "konsentrasi", label: "Konsentrasi" },
    { key: "judul_1", label: "Judul 1" },
    { key: "judul_2", label: "Judul 2" },
    { key: "judul_3", label: "Judul 3" },
  ],
  cek_plagiasi: [
    { key: "identity", label: "Nama / NIM" },
    { key: "konsentrasi", label: "Konsentrasi" },
    { key: "plagiasi_ke", label: "Plagiasi ke berapa" },
    { key: "attachment", label: "Lampiran dokumen" },
  ],
  validasi_jurnal: [
    { key: "identity", label: "Nama / NIM" },
    { key: "title", label: "Judul Artikel" },
    { key: "autor_correspondence", label: "Autor Correspondence" },
    { key: "bulan_tahun_terbit", label: "Bulan / Tahun Terbit" },
    { key: "url_artikel", label: "Link Artikel" },
  ],
};

export function serviceTableValue(
  key: string,
  row: { title: string; details: Record<string, string> },
) {
  if (key === "title") return row.title;
  if (key === "bulan_tahun_terbit") return row.details[key] || row.details["terbitan"] || "";
  return row.details[key] || "";
}
