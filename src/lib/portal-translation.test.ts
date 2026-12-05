// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { translatePage } from "./portal-translation";

it("translates dynamic content and restores the latest source without editing user input", async () => {
  document.body.innerHTML =
    '<main data-public-portal>Berita</main><input placeholder="Cari" value="Rahasia"><div contenteditable="true">Masuk</div><span translate="no">Batal</span>';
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

it("keeps private text local and ignores delayed results after switching back", async () => {
  document.body.innerHTML =
    "<main data-public-portal><p>Kabar kampus</p><form>Catatan mahasiswa</form><div data-private>Pesan pribadi</div></main><aside>Data akun</aside>";
  let finish!: (s: string) => void;
  const engine = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const stop = translatePage(engine, vi.fn());
  expect(engine).toHaveBeenCalledTimes(1);
  expect(engine).toHaveBeenCalledWith("Kabar kampus");
  stop();
  finish("Campus news");
  await Promise.resolve();
  expect(document.querySelector("p")!.textContent).toBe("Kabar kampus");
  document.body.replaceChildren();
});

it("translates dashboard labels locally and excludes letter details and student records", () => {
  document.body.innerHTML = `
    <div data-dashboard-portal><button>Form Layanan</button><p>Nama pemohon</p></div>
    <main data-public-portal>
      <dd data-private title="Penerima surat">Berita</dd>
      <section data-local-translation><p>Catatan pengajuan</p><button>Simpan</button></section>
      <form><input placeholder="Identitas pemohon"></form>
      <article>Pengumuman fakultas terbaru</article>
    </main>`;
  const engine = vi.fn(async (value: string) => value);
  const stop = translatePage(engine, vi.fn());
  try {
    expect(engine.mock.calls).toEqual([["Pengumuman fakultas terbaru"]]);
    expect(document.querySelector("button")!.textContent).toBe("Service Forms");
    expect(document.querySelector("section button")!.textContent).toBe("Save");
    expect(document.querySelector("dd")!.textContent).toBe("Berita");
  } finally {
    stop();
    document.body.replaceChildren();
  }
});
