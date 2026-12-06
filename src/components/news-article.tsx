import { CalendarDays, FolderOpen, Tag, UserRound } from "lucide-react";
import { RichContent } from "@/components/rich-content";
import { formatWitaDate } from "@/lib/portal-dates";

export type ArticleData = {
  title: string;
  summary: string;
  body: string;
  cover_image_url: string | null;
  published_at: string | null;
  author_name?: string;
  category?: string;
  tags?: string[];
  cover_caption?: string;
};

/** Public article layout, shared by the news page and the editor's live preview. */
export function NewsArticle({
  news,
  eyebrow = "Berita Fakultas",
  emptyBody,
}: {
  news: ArticleData;
  eyebrow?: string;
  emptyBody: string;
}) {
  const tags = news.tags ?? [];
  return (
    <article className="mx-auto max-w-6xl">
      <p className="text-xs font-bold uppercase text-primary">{news.category || eyebrow}</p>
      <h1 className="mt-3 text-3xl font-bold leading-tight text-foreground sm:text-4xl">
        {news.title || "Judul belum diisi"}
      </h1>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        {news.author_name && (
          <span className="flex items-center gap-1.5">
            <UserRound aria-hidden="true" className="size-4 text-campus-gold" /> {news.author_name}
          </span>
        )}
        {news.published_at && (
          <time dateTime={news.published_at} className="flex items-center gap-1.5">
            <CalendarDays aria-hidden="true" className="size-4 text-campus-gold" />{" "}
            {formatWitaDate(news.published_at)}
          </time>
        )}
        {news.category && (
          <span className="flex items-center gap-1.5">
            <FolderOpen aria-hidden="true" className="size-4 text-campus-gold" /> {news.category}
          </span>
        )}
      </div>
      {news.cover_image_url && (
        <figure className="mt-8">
          <img
            src={news.cover_image_url}
            alt={news.cover_caption || ""}
            className="mx-auto h-auto max-h-[34rem] w-auto max-w-full rounded-xl object-contain"
          />
          {news.cover_caption && (
            <figcaption className="mt-2 text-sm italic text-muted-foreground">
              {news.cover_caption}
            </figcaption>
          )}
        </figure>
      )}
      {news.summary && (
        <p className="mt-8 border-l-4 border-campus-gold pl-4 text-lg leading-8 text-muted-foreground">
          {news.summary}
        </p>
      )}
      <div className="mt-8 border-t pt-6 text-base leading-8 text-foreground">
        <RichContent
          body={news.body}
          empty={<p className="text-muted-foreground">{emptyBody}</p>}
        />
      </div>
      {tags.length > 0 && (
        <div className="mt-10 flex flex-wrap items-center gap-2 border-t pt-6">
          <Tag aria-hidden="true" className="size-4 text-primary" />
          {tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-campus-gold/20 px-3 py-1 text-xs font-semibold text-foreground"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}
