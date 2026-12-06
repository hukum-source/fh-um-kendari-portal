export const documentLimit = 20 * 1024 * 1024;
export const documentBucket = "custom-service-files";
export const documentAccept = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf";
export type ServiceDocument = { path: string; name: string; size: number };
export function validateDocument(file: { name: string; size: number }) {
  if (file.size > documentLimit) throw new Error("Ukuran dokumen maksimal 20 MB.");
  if (!file.size) throw new Error("Dokumen kosong tidak dapat diunggah.");
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !documentAccept.split(",").includes(`.${extension}`))
    throw new Error("Format dokumen tidak didukung.");
}
export function readDocument(value: string): ServiceDocument | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === "object" &&
      "path" in parsed &&
      "name" in parsed &&
      "size" in parsed &&
      typeof parsed.path === "string" &&
      typeof parsed.name === "string" &&
      typeof parsed.size === "number"
    )
      return { path: parsed.path, name: parsed.name, size: parsed.size };
  } catch {
    /* Old answers may be plain text URLs. */
  }
  return null;
}
export function readChoices(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string"))
      return parsed as string[];
  } catch {
    /* Legacy comma-separated answers. */
  }
  return value.split(", ").filter(Boolean);
}
export function validateChoice(
  type: string,
  options: string[],
  raw: string | string[],
  required: boolean,
) {
  if (type === "checkboxes") {
    const values = Array.isArray(raw) ? raw : readChoices(raw);
    if (required && !values.length) throw new Error("Pilih minimal satu item.");
    if (values.some((value) => !options.includes(value)) || new Set(values).size !== values.length)
      throw new Error("Item pilihan tidak valid.");
    return JSON.stringify(values);
  }
  if (Array.isArray(raw)) throw new Error("Pilih satu item saja.");
  if (required && !raw) throw new Error("Pilih satu item.");
  if (raw && !options.includes(raw)) throw new Error("Item pilihan tidak valid.");
  return raw;
}
