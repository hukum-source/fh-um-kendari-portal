// The hero section has no numeric value. Store a stable article reference there.
export const newsSlideKey = (id: string) => "news:" + id;
export function newsSlideId(value: string | null) {
  return value?.startsWith("news:") ? value.slice(5) : null;
}
type Article = {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  cover_image_url: string | null;
};
export function resolveNewsSlides<T extends { value: string | null }>(
  slides: T[],
  articles: Article[],
) {
  const byId = new Map(articles.map((article) => [article.id, article]));
  const seen = new Set<string>();
  return slides.flatMap((slide): T[] => {
    const id = newsSlideId(slide.value);
    if (id === null) return [slide];
    const article = byId.get(id);
    if (!article || seen.has(id)) return [];
    seen.add(id);
    return [
      {
        ...slide,
        title: article.title,
        subtitle: "Berita",
        body: article.summary ?? "",
        media_url: article.cover_image_url,
        link_url: "/berita/" + article.slug,
        link_label: "Baca selengkapnya",
      },
    ];
  });
}
