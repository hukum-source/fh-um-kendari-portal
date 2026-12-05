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
async function aiTranslate(lines: string[]): Promise<string[]> {
  const { streamResponse } = await import("@lovable.dev/ai-gateway");
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    instructions:
      "You translate Indonesian website text of the Faculty of Law, Universitas Muhammadiyah Kendari, into natural English. Keep names of people, places, institutions, numbers, codes and URLs unchanged. Return exactly one translation per input item, in the same order.",
    input: [{ role: "user", content: JSON.stringify(lines) }],
    text: {
      format: {
        type: "json_schema",
        name: "translations",
        strict: true,
        schema: {
          type: "object",
          properties: { items: { type: "array", items: { type: "string" } } },
          required: ["items"],
          additionalProperties: false,
        },
      },
    },
  });
  let text = "";
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") text += event.delta;
  }
  const parsed: unknown = JSON.parse(text);
  const items = (parsed as { items?: unknown }).items;
  if (!Array.isArray(items) || items.length !== lines.length) throw Error("Invalid translation");
  return items.map((v, i) => (typeof v === "string" && v.trim() ? v.trim() : lines[i] ?? ""));
}

// AI fallback: on a bad answer, split the batch; single lines try Google alone.
async function aiSafe(lines: string[]): Promise<string[]> {
  try {
    return await aiTranslate(lines);
  } catch (error) {
    if (lines.length === 1) return [await request(lines[0]!)];
    const mid = Math.ceil(lines.length / 2);
    const [a, b] = await Promise.all([aiSafe(lines.slice(0, mid)), aiSafe(lines.slice(mid))]);
    return [...a, ...b];
  }
}

async function googleBatch(missing: string[]) {
  const combined = await request(missing.map((s) => s.replace(/[\r\n]+/g, " ")).join("\n"));
  const parts = combined.split(/\r?\n/);
  if (parts.length !== missing.length || !parts.every((s) => s.trim())) throw Error("Misaligned");
  return parts.map((s) => s.trim());
}

export async function translatePublicBatch(lines: string[]) {
  const missing = [...new Set(lines)].filter((s) => !cache.has(s));
  const results = new Map(lines.map((s) => [s, cache.get(s)]));
  if (missing.length) {
    let values: string[];
    try {
      values = await googleBatch(missing);
    } catch {
      values = await aiSafe(missing);
    }
    for (const [i, s] of missing.entries()) {
      const value = values[i] ?? s;
      results.set(s, value);
      cache.set(s, value);
      if (cache.size > 2500) cache.delete(cache.keys().next().value!);
    }
  }
  return lines.map((s) => results.get(s)!);
}
