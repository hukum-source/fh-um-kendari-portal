import { z } from "zod";
import {
  serviceConfig,
  serviceKeys,
  isPlagiarismAttempt,
  type ServiceField,
} from "./service-config";
import { deriveBuiltinTitle } from "./builtin-service-settings";
import { validateChoice } from "./custom-service-answers";
import { normalizeLink } from "./link-normalize";

export const editServiceRequestSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().max(500),
  details: z.record(z.string(), z.string().max(5000)),
});

export function validateAdminRequest(
  service: (typeof serviceKeys)[number],
  input: z.infer<typeof editServiceRequestSchema>,
  fieldsOverride?: ServiceField[],
) {
  const fields = fieldsOverride ?? serviceConfig[service].fields;
  const details: Record<string, string> = {};
  for (const field of fields) {
    let value = (input.details[field.key] ?? "").trim();
    if (field.type === "checkboxes") {
      value = validateChoice(
        "checkboxes",
        field.options ?? [],
        value || "[]",
        Boolean(field.required),
      );
      details[field.key] = value;
      continue;
    }
    if (field.required && !value) throw new Error(`${field.label} wajib diisi.`);
    const maxLen =
      field.max ?? (field.type === "url" ? 2048 : field.type === "textarea" ? 2000 : 500);
    if (value.length > maxLen) throw new Error(`${field.label} terlalu panjang.`);
    if (field.type === "select" && value && !field.options?.includes(value))
      throw new Error(`Pilihan ${field.label} tidak valid.`);
    if (field.type === "date" && value && !/^\d{4}-\d{2}-\d{2}$/.test(value))
      throw new Error(`Format tanggal ${field.label} tidak valid.`);
    if (field.type === "number" && value) {
      if (field.key === "plagiasi_ke" && !isPlagiarismAttempt(value))
        throw new Error("Plagiasi ke berapa harus berupa bilangan bulat positif.");
      if (field.key !== "plagiasi_ke" && !/^-?\d+(\.\d+)?$/.test(value))
        throw new Error(`${field.label} harus berupa angka.`);
    }
    if (field.type === "url") value = normalizeLink(value) ?? "";
    details[field.key] = value;
  }
  const hasPlagiasiKe = fields.some((f) => f.key === "plagiasi_ke" && f.type === "number");
  if (
    service === "cek_plagiasi" &&
    hasPlagiasiKe &&
    !isPlagiarismAttempt(details["plagiasi_ke"] ?? "")
  )
    throw new Error("Plagiasi ke berapa harus berupa bilangan bulat positif.");
  const title = deriveBuiltinTitle(
    service,
    { label: serviceConfig[service].label, fields },
    details,
    input.title,
  );
  if (title.length < 3) throw new Error("Judul minimal 3 karakter.");
  return { title, details };
}
