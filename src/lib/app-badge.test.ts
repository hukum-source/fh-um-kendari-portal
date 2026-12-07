import { describe, expect, it, vi } from "vitest";
import { updateAppBadge } from "./app-badge";

describe("Jumlah notifikasi pada ikon aplikasi", () => {
  it("menampilkan tiga notifikasi yang belum dibaca", async () => {
    const setAppBadge = vi.fn().mockResolvedValue(undefined);
    expect(await updateAppBadge({ setAppBadge }, 3)).toBe(true);
    expect(setAppBadge).toHaveBeenCalledWith(3);
  });
  it("menghapus tanda ketika tidak ada notifikasi belum dibaca", async () => {
    const clearAppBadge = vi.fn().mockResolvedValue(undefined);
    expect(await updateAppBadge({ clearAppBadge }, 0)).toBe(true);
    expect(clearAppBadge).toHaveBeenCalledOnce();
  });
  it("tetap berjalan pada perangkat tanpa dukungan badge", async () => {
    expect(await updateAppBadge({}, 3)).toBe(false);
  });
  it("tidak mengganggu portal jika perangkat menolak tanda ikon", async () => {
    expect(
      await updateAppBadge({ setAppBadge: vi.fn().mockRejectedValue(new Error("Denied")) }, 3),
    ).toBe(false);
  });
});
