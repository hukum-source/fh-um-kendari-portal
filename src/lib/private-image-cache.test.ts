import { describe, expect, it, vi } from "vitest";
import { getCachedPrivateImageUrl, loadPrivateImageUrl } from "./private-image-cache";

describe("private-image-cache", () => {
  it("deduplicates concurrent loads and caches resolved URLs", async () => {
    const download = vi.fn(async () => ({
      mime: "image/webp",
      base64: "UklGRg==",
    }));

    const [first, second] = await Promise.all([
      loadPrivateImageUrl("content-media", "news/a.webp", download),
      loadPrivateImageUrl("content-media", "news/a.webp", download),
    ]);

    expect(download).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(getCachedPrivateImageUrl("content-media", "news/a.webp")).toBe(first);

    const third = await loadPrivateImageUrl("content-media", "news/a.webp", download);
    expect(third).toBe(first);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("evicts failed requests from inflight cache so subsequent retries execute", async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce({ mime: "image/png", base64: "iVBORw==" });

    await expect(loadPrivateImageUrl("portal-files", "logo.png", download)).rejects.toThrow(
      "transient",
    );
    expect(getCachedPrivateImageUrl("portal-files", "logo.png")).toBeNull();

    const recovered = await loadPrivateImageUrl("portal-files", "logo.png", download);
    expect(recovered).toBeTruthy();
    expect(download).toHaveBeenCalledTimes(2);
  });
});
