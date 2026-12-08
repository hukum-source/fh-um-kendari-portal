type PrivateImagePayload = {
  mime: string;
  base64: string;
};

type DownloadFn = (args: {
  data: {
    bucket:
      "portal-files" | "service-files" | "lecturer-evidence" | "lecturer-photos" | "content-media";
    path: string;
  };
}) => Promise<PrivateImagePayload>;

const MAX_CACHE_ENTRIES = 160;
const resolvedUrls = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();

function cacheKey(bucket: string, path: string) {
  return `${bucket}:${path}`;
}

function toRenderableUrl(file: PrivateImagePayload): string {
  if (
    typeof atob === "function" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function"
  ) {
    try {
      const binary = atob(file.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return URL.createObjectURL(
        new Blob([bytes], { type: file.mime || "application/octet-stream" }),
      );
    } catch {
      // Fallback to data URI when base64 decoding or Blob creation fails
    }
  }
  return `data:${file.mime};base64,${file.base64}`;
}

function setCachedUrl(key: string, url: string) {
  if (resolvedUrls.has(key)) {
    const previousUrl = resolvedUrls.get(key);
    resolvedUrls.delete(key);
    if (
      previousUrl &&
      previousUrl !== url &&
      previousUrl.startsWith("blob:") &&
      typeof URL?.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(previousUrl);
    }
  } else if (resolvedUrls.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = resolvedUrls.keys().next().value;
    if (oldestKey) {
      const oldestUrl = resolvedUrls.get(oldestKey);
      resolvedUrls.delete(oldestKey);
      if (oldestUrl?.startsWith("blob:") && typeof URL?.revokeObjectURL === "function") {
        URL.revokeObjectURL(oldestUrl);
      }
    }
  }
  resolvedUrls.set(key, url);
}

export function getCachedPrivateImageUrl(bucket: string, path: string): string | null {
  const key = cacheKey(bucket, path);
  const existing = resolvedUrls.get(key);
  if (!existing) return null;
  resolvedUrls.delete(key);
  resolvedUrls.set(key, existing);
  return existing;
}

export function seedPrivateImageUrl(
  bucket: string,
  path: string,
  source: Blob | string,
): string | null {
  if (!path) return null;
  const key = cacheKey(bucket, path);
  if (typeof source === "string") {
    setCachedUrl(key, source);
    return source;
  }
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const url = URL.createObjectURL(source);
    setCachedUrl(key, url);
    return url;
  }
  return null;
}

export function invalidatePrivateImageUrl(bucket: string, path: string): void {
  const key = cacheKey(bucket, path);
  inflightRequests.delete(key);
  const existing = resolvedUrls.get(key);
  if (existing) {
    resolvedUrls.delete(key);
    if (existing.startsWith("blob:") && typeof URL?.revokeObjectURL === "function") {
      URL.revokeObjectURL(existing);
    }
  }
}

export async function loadPrivateImageUrl(
  bucket:
    "portal-files" | "service-files" | "lecturer-evidence" | "lecturer-photos" | "content-media",
  path: string,
  download: DownloadFn,
): Promise<string> {
  const cached = getCachedPrivateImageUrl(bucket, path);
  if (cached) return cached;

  const key = cacheKey(bucket, path);
  const pending = inflightRequests.get(key);
  if (pending) return pending;

  const request = download({ data: { bucket, path } })
    .then((file) => {
      const url = toRenderableUrl(file);
      setCachedUrl(key, url);
      return url;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, request);
  return request;
}
