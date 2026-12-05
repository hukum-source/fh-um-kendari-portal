import { expect, test } from "vitest";
import { createBatchTranslator } from "./translation-client";

test("one failing line does not leave the rest of the batch untranslated", async () => {
  const client = createBatchTranslator(async (lines) => {
    if (lines.includes("rusak")) throw Error("fail");
    return lines.map((s) => s.toUpperCase());
  });
  const [a, b] = await Promise.allSettled([client.translate("halo"), client.translate("rusak")]);
  expect(a).toEqual({ status: "fulfilled", value: "HALO" });
  expect(b.status).toBe("rejected");
});
