import { useState } from "react";
import {
  CalendarDays,
  Check,
  Facebook,
  FolderOpen,
  Link2,
  Share2,
  Tag,
  Twitter,
  UserRound,
} from "lucide-react";
import { copyText } from "@/components/action-menu";
import { WhatsAppIcon } from "@/components/portal-floating-tools";
import { RichContent } from "@/components/rich-content";
import { Button } from "@/components/ui/button";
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

function resolveAbsoluteShareUrl(url: string) {
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  if (typeof window !== "undefined") {
    try {
      return new URL(url, window.location.origin).toString();
    } catch {
      return url;
    }
  }
  return url;
}

function NewsShareBar({ title, shareUrl }: { title: string; shareUrl: string }) {
  const [copied, setCopied] = useState(false);
  const fullUrl = resolveAbsoluteShareUrl(shareUrl);
  const encodedUrl = encodeURIComponent(fullUrl);
  const encodedTitle = encodeURIComponent(title);
  const encodedWaText = encodeURIComponent(title ? `${title} — ${fullUrl}` : fullUrl);

  async function handleCopy() {
    const ok = await copyText(resolveAbsoluteShareUrl(shareUrl));
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div
      aria-label="Bagikan berita"
      className="mt-5 flex flex-wrap items-center gap-2 border-y py-3"
    >
      <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Share2 aria-hidden="true" className="size-3.5 text-primary" /> Bagikan:
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 gap-1.5 rounded-full text-xs"
        onClick={() => void handleCopy()}
      >
        {copied ? (
          <Check aria-hidden="true" className="size-3.5 text-emerald-600" />
        ) : (
          <Link2 aria-hidden="true" className="size-3.5" />
        )}
        {copied ? "Tautan disalin" : "Salin link"}
      </Button>
      <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs">
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke Facebook"
        >
          <Facebook aria-hidden="true" className="size-3.5 text-[#1877F2]" />
          Facebook
        </a>
      </Button>
      <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs">
        <a
          href={`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke Twitter"
        >
          <Twitter aria-hidden="true" className="size-3.5 text-[#1DA1F2]" />
          Twitter
        </a>
      </Button>
      <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs">
        <a
          href={`https://wa.me/?text=${encodedWaText}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Bagikan ke WhatsApp"
        >
          <WhatsAppIcon className="size-3.5 text-[#25D366]" />
          WhatsApp
        </a>
      </Button>
      <span role="status" className="sr-only">
        {copied ? "Tautan berita berhasil disalin." : ""}
      </span>
    </div>
  );
}

/** Public article layout, shared by the news page and the editor's live preview. */
export function NewsArticle({
  news,
  eyebrow = "Berita Fakultas",
  emptyBody,
  shareUrl,
}: {
  news: ArticleData;
  eyebrow?: string;
  emptyBody: string;
  shareUrl?: string;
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
      {shareUrl && <NewsShareBar title={news.title} shareUrl={shareUrl} />}
      {news.cover_image_url && (
        <figure className="mt-8">
          <img
            key={news.cover_image_url}
            src={news.cover_image_url}
            alt={news.cover_caption || ""}
            decoding="async"
            fetchPriority="high"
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
