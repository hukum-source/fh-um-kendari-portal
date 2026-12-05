// Only published portal text is eligible. Never log text or provider URLs.
const cache = new Map<string, string>();
let pending = 0;
async function request(text: string) {
  if (pending >= 12) throw Error("Translation busy");
  pending++;
  try {
    const url = new URL("https://translate.googleapis.com/translate_a/single");
    url.search = new URLSearchParams({
      client: "gtx",
      sl: "id",
      tl: "en",
      dt: "t",
      q: text,
    }).toString();
    const response = await fetch(url, {
      signal: AbortSignal.timeout(9000),
      redirect: "error",
    });
    if (!response.ok) throw Error("Translation unavailable");
    const payload: unknown = await response.json();
    if (!Array.isArray(payload) || !Array.isArray(payload[0]))
      throw Error("Invalid translation");
    const result = payload[0]
      .map((row: unknown) =>
        Array.isArray(row) && typeof row[0] === "string" ? row[0] : "",
      )
      .join("")
      .trim();
    if (!result) throw Error("Empty translation");
    return result;
  } catch {
    throw Error("Translation unavailable");
  } finally {
    pending--;
  }
}
export async function translatePublicBatch(lines: string[]) {
  const missing = [...new Set(lines)].filter((s) => !cache.has(s));
  const results = new Map(lines.map((s) => [s, cache.get(s)]));
  if (missing.length) {
    const combined = await request(
      missing.map((s) => s.replace(/[\r\n]+/g, " ")).join("\n"),
    );
    const parts = combined.split(/\r?\n/);
    const aligned =
      parts.length === missing.length && parts.every((s) => s.trim());
    for (const [i, s] of missing.entries()) {
      const value = aligned ? (parts[i] ?? "").trim() : await request(s);
      results.set(s, value);
      cache.set(s, value);
      if (cache.size > 2500) cache.delete(cache.keys().next().value!);
    }
  }
  return lines.map((s) => results.get(s)!);
}
