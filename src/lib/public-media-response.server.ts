type CachedMediaEntry = {
  bytes: Uint8Array;
  contentType: string;
  etag: string;
  expiresAt: number;
};

const MEDIA_CACHE_TTL_MS = 5 * 60_000;
const MEDIA_CACHE_MAX_ENTRIES = 160;
const MEDIA_CACHE_MAX_BYTES = 5 * 1024 * 1024;
const PUBLIC_CACHE_CONTROL = "public, max-age=300, stale-while-revalidate=3600";

export function inferMediaContentType(path: string, blobType?: string | null): string {
  if (blobType && blobType !== "application/octet-stream") return blobType;
  const ext = path.split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "svg") return "image/svg+xml";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return "application/octet-stream";
}

const mediaBufferCache = new Map<string, CachedMediaEntry>();

function isTestRuntime() {
  return typeof process !== "undefined" && Boolean(process.env["VITEST"]);
}

function computeWeakEtag(cacheKey: string, bytes: Uint8Array): string {
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(bytes.length / 256));
  for (let i = 0; i < bytes.length; i += step) {
    hash ^= bytes[i] ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `W/"${cacheKey.length}-${bytes.length}-${(hash >>> 0).toString(36)}"`;
}

function getCachedEntry(cacheKey: string): CachedMediaEntry | null {
  if (isTestRuntime()) return null;
  const entry = mediaBufferCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    mediaBufferCache.delete(cacheKey);
    return null;
  }
  mediaBufferCache.delete(cacheKey);
  mediaBufferCache.set(cacheKey, entry);
  return entry;
}

function setCachedEntry(cacheKey: string, entry: CachedMediaEntry) {
  if (isTestRuntime() || entry.bytes.byteLength > MEDIA_CACHE_MAX_BYTES) return;
  if (mediaBufferCache.size >= MEDIA_CACHE_MAX_ENTRIES) {
    const oldest = mediaBufferCache.keys().next().value;
    if (oldest) mediaBufferCache.delete(oldest);
  }
  mediaBufferCache.set(cacheKey, entry);
}

export function invalidatePublicMediaCache(prefix?: string) {
  if (!prefix) {
    mediaBufferCache.clear();
    return;
  }
  for (const key of mediaBufferCache.keys()) {
    if (key.startsWith(prefix)) mediaBufferCache.delete(key);
  }
}

function buildHeaders(
  contentType: string,
  etag: string,
  cacheControl = PUBLIC_CACHE_CONTROL,
): HeadersInit {
  return {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
  };
}

export function getCachedPublicMediaResponse(
  cacheKey: string,
  request?: Request,
  options?: { cacheControl?: string },
): Response | null {
  const entry = getCachedEntry(cacheKey);
  if (!entry) return null;
  const cacheControl = options?.cacheControl ?? PUBLIC_CACHE_CONTROL;
  const ifNoneMatch = request?.headers.get("if-none-match");
  if (ifNoneMatch && ifNoneMatch === entry.etag) {
    return new Response(null, {
      status: 304,
      headers: buildHeaders(entry.contentType, entry.etag, cacheControl),
    });
  }
  return new Response(new Uint8Array(entry.bytes), {
    headers: buildHeaders(entry.contentType, entry.etag, cacheControl),
  });
}

export async function buildPublicMediaResponse(
  cacheKey: string,
  blob: Blob,
  contentType: string,
  request?: Request,
  options?: { cacheControl?: string },
): Promise<Response> {
  const rawBuffer =
    typeof blob.arrayBuffer === "function"
      ? await blob.arrayBuffer()
      : await new Response(blob).arrayBuffer();
  const buffer = new Uint8Array(rawBuffer);
  const etag = computeWeakEtag(cacheKey, buffer);
  const cacheControl = options?.cacheControl ?? PUBLIC_CACHE_CONTROL;
  const entry: CachedMediaEntry = {
    bytes: buffer,
    contentType,
    etag,
    expiresAt: Date.now() + MEDIA_CACHE_TTL_MS,
  };
  setCachedEntry(cacheKey, entry);

  const ifNoneMatch = request?.headers.get("if-none-match");
  if (ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: buildHeaders(contentType, etag, cacheControl),
    });
  }

  return new Response(new Uint8Array(buffer), {
    headers: buildHeaders(contentType, etag, cacheControl),
  });
}
