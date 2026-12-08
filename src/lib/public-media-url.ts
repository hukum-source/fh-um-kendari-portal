/** Move portal-owned media off old editor/preview origins; leave external links untouched. */
export function normalizePublicMediaText(value: string): string {
  return value.replace(
    /(?:https?:\/\/(?:(?:[a-z0-9-]+--)?f87f2c3a-1035-4fb3-acbf-cc792d715133\.(?:lovableproject\.com|lovable\.app)|(?:[a-z0-9-]+--)?kendari-law-hub\.lovable\.app|ais-(?:dev|pre)-34wa6agprhwobtoe33neq3-683130953545\.asia-east1\.run\.app|(?:localhost|127\.0\.0\.1)(?::\d+)?))?\/(?:api\/public\/)?media\/((?:news|pages|inline|banners|home)\/[0-9a-f-]{36}\.[a-z0-9]{2,5})(?=[\s"'<>?#]|$)/gi,
    (match: string, path: string, offset: number) => {
      // Do not rewrite matching path fragments on an unrelated external origin.
      if (match.startsWith("/") && offset > 0 && !/[\s"'=>(]/.test(value.charAt(offset - 1)))
        return match;
      return `/api/public/media/${path}`;
    },
  );
}

export function normalizePublicMediaValue(value: unknown): unknown {
  if (typeof value === "string") return normalizePublicMediaText(value);
  if (Array.isArray(value)) return value.map(normalizePublicMediaValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizePublicMediaValue(item)]),
    );
  }
  return value;
}
