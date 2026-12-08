import { describe, expect, it } from "vitest";
import {
  buildPublicMediaResponse,
  getCachedPublicMediaResponse,
  invalidatePublicMediaCache,
} from "./public-media-response.server";

describe("public media HTTP caching headers and ETag validation", () => {
  it("sets public Cache-Control, ETag, and returns 304 when If-None-Match matches", async () => {
    const bytes = new TextEncoder().encode("test-webp-binary-content");
    const payload = {
      type: "image/webp",
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as unknown as Blob;
    const response = await buildPublicMediaResponse("media:sample.webp", payload, "image/webp");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");

    const etag = response.headers.get("ETag");
    expect(etag).toMatch(/^W\/"/);

    const request = new Request("https://example.test/api/public/media/sample.webp", {
      headers: { "if-none-match": etag ?? "" },
    });
    const conditionalResponse = await buildPublicMediaResponse(
      "media:sample.webp",
      payload,
      "image/webp",
      request,
    );
    expect(conditionalResponse.status).toBe(304);
    expect(conditionalResponse.headers.get("ETag")).toBe(etag);
  });

  it("bypasses in-memory media buffer cache during Vitest runs and accepts custom Cache-Control", async () => {
    expect(getCachedPublicMediaResponse("media:sample.webp")).toBeNull();
    invalidatePublicMediaCache("media:");

    const bytes = new TextEncoder().encode("custom-cache-control-bytes");
    const payload = {
      type: "image/jpeg",
      arrayBuffer: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    } as unknown as Blob;
    const response = await buildPublicMediaResponse(
      "lecturer-photo:1:path.jpg",
      payload,
      "image/jpeg",
      undefined,
      { cacheControl: "public, max-age=0, must-revalidate" },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=0, must-revalidate");
  });
});
