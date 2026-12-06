import { describe, expect, it } from "vitest";
import { groupCustomServiceTabs, showNativeLetterHistory } from "./service-tab-groups";

describe("Tab Surat Aktif Kuliah", () => {
  it("menggabungkan formulir aktif-kuliah ke tab surat, bukan membuat tab ganda", () => {
    const service = { slug: "aktif-kuliah", title: "Suket Aktif Kuliah" };
    const groups = groupCustomServiceTabs([service]);
    expect(groups.activeLetters).toEqual([service]);
    expect(groups.otherServices).toEqual([]);
  });
  it("tetap menggabungkan nama yang sama meskipun slug berbeda", () => {
    expect(
      groupCustomServiceTabs([
        { slug: "surat-mahasiswa", title: "  Surat Keterangan Aktif Kuliah  " },
        { slug: "pengajuan-aktif-kuliah", title: "Pengajuan Aktif Kuliah" },
      ]).activeLetters,
    ).toHaveLength(2);
  });
  it("tidak menggabungkan layanan lain atau surat tidak aktif", () => {
    const services = [
      { slug: "nonaktif-kuliah", title: "Surat Tidak Aktif Kuliah" },
      { slug: "bebas-pustaka", title: "Surat Bebas Pustaka" },
    ];
    expect(groupCustomServiceTabs(services).otherServices).toEqual(services);
  });
  it("tidak menyembunyikan riwayat surat bawaan yang masih berisi pengajuan", () => {
    expect(showNativeLetterHistory(1, 2)).toBe(true);
    expect(showNativeLetterHistory(1, 0)).toBe(false);
    expect(showNativeLetterHistory(0, 0)).toBe(true);
  });
});
