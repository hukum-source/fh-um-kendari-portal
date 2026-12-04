import { describe, expect, it } from "vitest";
import { canStudentRevise, reviewTransitions, toCsv } from "@/lib/service-config";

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
