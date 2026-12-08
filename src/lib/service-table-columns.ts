import { serviceConfig, type ServiceField, type ServiceKey } from "./service-config";
import { readChoices } from "./custom-service-answers";

export const serviceTableColumns: Record<ServiceKey, readonly { key: string; label: string }[]> = {
  judul_skripsi: [
    { key: "identity", label: "Nama Mahasiswa / NIM" },
    { key: "program_studi", label: "Prodi" },
    { key: "konsentrasi", label: "Konsentrasi" },
    { key: "jenis_tugas_akhir", label: "Jenis Tugas Akhir" },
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

export function resolveBuiltinTableColumns(
  service: ServiceKey,
  activeFields: readonly ServiceField[],
) {
  const byKey = new Map(activeFields.map((f) => [f.key, f]));
  const baseDefaultKeys = new Set(serviceConfig[service].fields.map((f) => f.key));
  const baseColumns = serviceTableColumns[service]
    .filter((col) => {
      if (col.key === "identity" || col.key === "title" || col.key === "attachment") return true;
      return byKey.has(col.key);
    })
    .map((col) => {
      const active = byKey.get(col.key);
      return active ? { key: col.key, label: active.label } : col;
    });
  const addedColumns = activeFields
    .filter((f) => !baseDefaultKeys.has(f.key))
    .map((f) => ({ key: f.key, label: f.label }));
  return [...baseColumns, ...addedColumns];
}

export function serviceTableValue(
  key: string,
  row: { title: string; details: Record<string, string> },
) {
  if (key === "title") return row.title;
  const raw =
    key === "bulan_tahun_terbit"
      ? row.details[key] || row.details["terbitan"] || ""
      : row.details[key] || "";
  if (raw.startsWith("[") && raw.endsWith("]")) {
    const choices = readChoices(raw);
    if (choices.length > 0) return choices.join("; ");
  }
  return raw;
}
