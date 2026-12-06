import { z } from "zod";
import { serviceConfig, serviceKeys, isPlagiarismAttempt } from "./service-config";
import { normalizeLink } from "./link-normalize";

export const editServiceRequestSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().max(500),
  details: z.record(z.string(), z.string().max(5000)),
});
export function validateAdminRequest(
  service: (typeof serviceKeys)[number],
  input: z.infer<typeof editServiceRequestSchema>,
) {
  const details: Record<string, string> = {};
  for (const field of serviceConfig[service].fields) {
    let value = (input.details[field.key] ?? "").trim();
    if (field.required && !value) throw new Error(`${field.label} wajib diisi.`);
    if (value.length > (field.max ?? 300)) throw new Error(`${field.label} terlalu panjang.`);
    if (field.type === "select" && value && !field.options?.includes(value))
      throw new Error(`Pilihan ${field.label} tidak valid.`);
    if (field.type === "url") value = normalizeLink(value) ?? "";
    details[field.key] = value;
  }
  if (service === "cek_plagiasi" && !isPlagiarismAttempt(details["plagiasi_ke"] ?? ""))
    throw new Error("Plagiasi ke berapa harus berupa bilangan bulat positif.");
  const title =
    service === "cek_plagiasi"
      ? `Cek Plagiasi ke-${details["plagiasi_ke"]} - ${details["nama_lengkap"]}`
      : service === "judul_skripsi"
        ? `Pendaftaran ${details["jenis_tugas_akhir"]} - ${details["nama_lengkap"]}: ${details["judul_1"]}`
        : input.title;
  if (title.length < 3) throw new Error("Judul minimal 3 karakter.");
  return { title, details };
}
