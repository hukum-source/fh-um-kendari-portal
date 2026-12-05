import { expect, it, vi } from "vitest";
import { createBatchTranslator } from "./translation-client";
import { translatePublicBatch } from "./translation.server";
it("groups requests and preserves long paragraphs and line breaks", async () => {
  const send = vi.fn(async (lines: string[]) =>
    lines.map((s) => s.toUpperCase()),
  );
  const c = createBatchTranslator(send);
  const long = "kalimat panjang ".repeat(180) + "\nakhir";
  expect(await Promise.all(["satu", "dua", long].map(c.translate))).toEqual([
    "SATU",
    "DUA",
    long.toUpperCase(),
  ]);
  for (const [lines] of send.mock.calls)
    expect(lines.join("\n").length).toBeLessThanOrEqual(1000);
  expect(send.mock.calls[0]![0].slice(0, 2)).toEqual(["satu", "dua"]);
});
it("maps provider segments in order and reuses cached results", async () => {
  const fetcher = vi.fn(async () =>
    Response.json([[["Latest news\n"], ["Student services"]]]),
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    expect(
      await translatePublicBatch(["Berita terbaru", "Layanan mahasiswa"]),
    ).toEqual(["Latest news", "Student services"]);
    expect(await translatePublicBatch(["Layanan mahasiswa"])).toEqual([
      "Student services",
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
it("reports provider failure without replacing original copy", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
  try {
    await expect(translatePublicBatch(["Pengumuman baru"])).rejects.toThrow(
      "Translation unavailable",
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
