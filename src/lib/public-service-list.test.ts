import { describe, expect, it } from "vitest";
import { activeServiceList } from "./public-service-list";
import { defaultBuiltinSettings } from "./builtin-service-settings";

describe("layanan aktif pada laman utama", () => {
  it("menampilkan hanya formulir bawaan yang aktif dengan nama dari pengaturan", () => {
    const active = { ...defaultBuiltinSettings("validasi_jurnal"), label: "Suket Validasi Jurnal" };
    const inactive = { ...defaultBuiltinSettings("cek_plagiasi"), enabled: false };
    expect(
      activeServiceList([active, inactive], []).map((item) => [item.slug, item.label]),
    ).toEqual([["validasi-jurnal", "Suket Validasi Jurnal"]]);
  });
  it("menampilkan hanya formulir tambahan aktif termasuk suket aktif kuliah", () => {
    expect(
      activeServiceList(
        [],
        [
          {
            slug: "aktif-kuliah",
            title: "Suket Aktif Kuliah",
            description: "",
            is_published: true,
          },
          { slug: "nonaktif", title: "Tidak aktif", description: "", is_published: false },
        ],
      ).map((item) => item.slug),
    ).toEqual(["aktif-kuliah"]);
  });

  it("tidak error saat daftar layanan bawaan atau tambahan bernilai undefined", () => {
    expect(activeServiceList(undefined, undefined)).toEqual([]);
  });
});
