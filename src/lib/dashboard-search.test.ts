import { describe, expect, it } from "vitest";
import { dashboardSearchFor, parseDashboardSearch } from "./dashboard-search";

describe("navigasi dashboard", () => {
  it("membaca tautan langsung ke Layanan Mahasiswa", () => {
    expect(parseDashboardSearch({ menu: "services" })).toEqual({ menu: "services" });
  });

  it("mengabaikan nilai menu kosong atau bukan teks", () => {
    for (const menu of [undefined, null, "", 1, ["backup"], { key: "audit" }]) {
      expect(parseDashboardSearch({ menu })).toEqual({});
    }
  });

  it("menghapus parameter menu saat kembali ke Beranda tanpa mengubah riwayat sebelumnya", () => {
    const previous = { menu: "news", filter: "aktif" };
    const next = dashboardSearchFor(previous, "overview");
    expect(next).toStrictEqual({ filter: "aktif" });
    expect(previous.menu).toBe("news");
    expect(dashboardSearchFor(previous, "pages")).toStrictEqual({ menu: "pages", filter: "aktif" });
  });
});
