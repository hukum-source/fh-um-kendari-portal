/**
 * Normalizes a typed link before validation: adds https:// when the scheme is missing
 * ("facebook.com/x", "www.x.id") and upgrades http:// to https://. Internal paths
 * starting with "/" and other schemes (mailto:, tel:) are left as typed.
 */
export function normalizeLink(value: string | null | undefined): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (v.startsWith("/")) return v;
  if (/^http:\/\//i.test(v)) return "https://" + v.slice(7);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) return "https://" + v;
  return v;
}
