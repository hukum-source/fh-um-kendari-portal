type Item = { text: string; resolve: (s: string) => void; reject: () => void };
export function createBatchTranslator(
  send: (lines: string[]) => Promise<string[]>,
) {
  const waiting: Item[] = [];
  let running = 0,
    closed = false;
  async function flush() {
    while (!closed && running < 2 && waiting.length) {
      const batch: Item[] = [];
      let length = 0;
      while (
        waiting.length &&
        batch.length < 24 &&
        length + waiting[0]!.text.length + 1 <= 1000
      ) {
        const item = waiting.shift()!;
        batch.push(item);
        length += item.text.length + 1;
      }
      running++;
      void sendWithRetry(batch.map((x) => x.text))
        .then((values) =>
          batch.forEach((item, i) => {
            const value = values[i];
            if (value) item.resolve(value);
            else item.reject();
          }),
        )
        .finally(() => {
          running--;
          void flush();
        });
    }
  }
  async function attempt(lines: string[]) {
    const values = await send(lines);
    if (values.length !== lines.length || values.some((v) => !v?.trim()))
      throw Error("Incomplete translation");
    return values;
  }
  // Retry a failed batch once, then split it so one bad line cannot block the rest.
  async function sendWithRetry(lines: string[], tries = 2): Promise<(string | null)[]> {
    try {
      return await attempt(lines);
    } catch {
      if (closed) return lines.map(() => null);
      await new Promise((r) => setTimeout(r, 800));
      if (lines.length > 1) {
        const mid = Math.ceil(lines.length / 2);
        const parts = await Promise.all([
          sendWithRetry(lines.slice(0, mid), 1),
          sendWithRetry(lines.slice(mid), 1),
        ]);
        return parts.flat();
      }
      if (tries > 1) return sendWithRetry(lines, tries - 1);
      return [null];
    }
  }
  return {
    close() {
      closed = true;
      waiting.splice(0).forEach((item) => item.resolve(""));
    },
    async translate(text: string) {
      const chunks: string[] = [];
      for (const line of text.split(/(\r?\n)/)) {
        let rest = line;
        while (rest.length > 900) {
          let end = rest.lastIndexOf(" ", 900);
          if (end < 1) end = 899;
          if (/[\uD800-\uDBFF]/.test(rest[end - 1] ?? "")) end--;
          chunks.push(rest.slice(0, end));
          rest = rest.slice(end);
        }
        chunks.push(rest);
      }
      const jobs = chunks.map((chunk) =>
        !chunk.trim() || closed
          ? Promise.resolve(chunk)
          : new Promise<string>((resolve, reject) => {
              waiting.push({
                text: chunk.trim(),
                resolve: (s) => resolve(chunk.replace(chunk.trim(), () => s)),
                reject,
              });
            }),
      );
      queueMicrotask(() => void flush());
      return (await Promise.all(jobs)).join("");
    },
  };
}
