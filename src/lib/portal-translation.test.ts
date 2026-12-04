// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { translatePage } from "./portal-translation";

it("translates dynamic content and restores the latest source without editing user input", async () => {
  document.body.innerHTML =
    '<main>Berita</main><input placeholder="Cari" value="Rahasia"><div contenteditable="true">Masuk</div><span translate="no">Batal</span>';
  const engine = vi.fn(async (value: string) => "EN " + value);
  const stop = translatePage(engine, () => {
    throw Error("translation failed");
  });
  const main = document.querySelector("main")!;
  const input = document.querySelector("input")!;
  try {
    expect(main.textContent).toBe("News");
    expect(input.placeholder).toBe("Search");
    expect(input.value).toBe("Rahasia");
    expect(document.querySelector("div")!.textContent).toBe("Masuk");
    expect(document.querySelector("span")!.textContent).toBe("Batal");
    main.textContent = "Kegiatan terbaru";
    await vi.waitFor(() =>
      expect(main.textContent).toBe("EN Kegiatan terbaru"),
    );
    expect(engine).toHaveBeenCalledTimes(1);
  } finally {
    stop();
  }
  expect(main.textContent).toBe("Kegiatan terbaru");
  expect(input.placeholder).toBe("Cari");
  document.body.replaceChildren();
});
