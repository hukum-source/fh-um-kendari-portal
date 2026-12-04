import { expect, it } from "vitest";
import { newsSlideKey, resolveNewsSlides } from "./news-slider";
it("preserves manual order and follows the current published article without duplicates", () => {
  const manual = { value: "", title: "Manual" };
  const linked = { value: newsSlideKey("a"), title: "Judul lama" };
  const article = {
    id: "a",
    title: "Judul baru",
    slug: "baru",
    summary: "Ringkasan",
    cover_image_url: "/foto.jpg",
  };
  const slides = [
    manual,
    linked,
    linked,
    { value: newsSlideKey("removed"), title: "Ditarik" },
  ];
  expect(resolveNewsSlides(slides, [article])).toEqual([
    manual,
    {
      ...linked,
      title: article.title,
      subtitle: "Berita",
      body: article.summary,
      media_url: article.cover_image_url,
      link_url: "/berita/baru",
      link_label: "Baca selengkapnya",
    },
  ]);
  expect(resolveNewsSlides(slides, [])).toEqual([manual]);
});
