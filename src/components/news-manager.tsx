import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, Pencil, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteNewsPost } from "@/lib/news-agenda.functions";
import { formatWitaDate } from "@/lib/portal-dates";
import { Button } from "@/components/ui/button";
import { PaginationBar, usePagination } from "@/components/paged-list";

type NewsRow = Tables<"news_posts">;
export function NewsManager({ initialNews }: { initialNews: NewsRow[] }) {
  const [news, setNews] = useState(initialNews);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const remove = useServerFn(deleteNewsPost);
  const pager = usePagination(news, 10);

  async function removeNews(row: NewsRow) {
    if (!window.confirm(`Hapus berita “${row.title}”?`)) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      setNews((current) => current.filter((item) => item.id !== row.id));
      setMessage("Berita dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Berita belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6">
      <div>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="font-semibold text-foreground">Daftar berita</h3>
          <Button asChild size="sm" className="portal-gradient text-primary-foreground">
            <Link to="/dashboard/berita/tulis" search={{}}><FilePlus2 aria-hidden="true" /> Tulis berita</Link>
          </Button>
        </div>
        {message && <p role="status" className="mb-4 text-sm text-muted-foreground">{message}</p>}
        {news.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">Belum ada berita tersimpan.</p>
        ) : (
          <div className="divide-y border-y">
            {pager.pageItems.map((row) => (
              <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h4 className="font-semibold text-foreground">{row.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.status === "published" ? "Terbit" : "Draf"}
                    {row.published_at ? ` · ${formatWitaDate(row.published_at)}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button asChild size="icon" variant="ghost">
                    <Link to="/dashboard/berita/tulis" search={{ id: row.id }} aria-label={`Edit ${row.title}`}><Pencil aria-hidden="true" /></Link>
                  </Button>
                  <Button type="button" size="icon" variant="ghost" disabled={saving} aria-label={`Hapus ${row.title}`} onClick={() => void removeNews(row)}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
        <PaginationBar {...pager} onPage={pager.setPage} label="berita" />
      </div>

    </div>
  );
}
