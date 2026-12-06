export const resultUploadMaxBytes = 10 * 1024 * 1024;
export function validateResultUpload(file: { name: string; size: number }) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension !== "pdf" && extension !== "docx")
    throw new Error("Gunakan dokumen PDF atau Word .docx.");
  if (!file.size || file.size > resultUploadMaxBytes)
    throw new Error("Ukuran hasil maksimal 10 MB dan berkas tidak boleh kosong.");
  return {
    extension,
    mime:
      extension === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
}
export function canUploadServiceResult(status: string, resultPath: string | null) {
  return ["submitted", "in_review", "revision", "approved"].includes(status) && !resultPath;
}
