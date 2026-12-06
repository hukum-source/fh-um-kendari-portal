import { expect, test } from "vitest";
import { canUploadServiceResult, validateResultUpload } from "./service-result-upload";

test("hasil layanan menerima PDF dan DOCX", () => {
  expect(validateResultUpload({ name: "hasil.pdf", size: 100 }).mime).toBe("application/pdf");
  expect(validateResultUpload({ name: "hasil.docx", size: 100 }).extension).toBe("docx");
  expect(() => validateResultUpload({ name: "hasil.html", size: 100 })).toThrow();
});
test("hasil yang telah diterbitkan tidak dapat ditimpa", () => {
  expect(canUploadServiceResult("approved", "mahasiswa/hasil.docx")).toBe(false);
  expect(canUploadServiceResult("approved", null)).toBe(true);
});
test("pengajuan ditolak tidak boleh menerima hasil", () => {
  expect(canUploadServiceResult("rejected", null)).toBe(false);
  expect(canUploadServiceResult("submitted", null)).toBe(true);
  expect(canUploadServiceResult("in_review", null)).toBe(true);
  expect(canUploadServiceResult("revision", null)).toBe(true);
});
