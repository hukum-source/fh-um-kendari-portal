import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Eye, FilePlus2, FileText, GalleryHorizontal, Pencil, Send, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteNewsPost, listAdminNews, setNewsStatus } from "@/lib/news-agenda.functions";
import { saveHomeContentItem } from "@/lib/home-content.functions";
import { newsSlideKey } from "@/lib/news-slider";
import { formatWitaDate } from "@/lib/portal-dates";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { notifyNewsUpdated, useRealtimeNews } from "@/hooks/use-realtime-news";
import { confirmAction } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { ActionMenu } from "@/components/action-menu";

type NewsRow = Tables<"news_posts">;
type Slide = Tables<"home_content_items">;

export function NewsManager({
  initialNews,
  homeItems,
  onItemsChange,
  onNewsChange,
}: {
  initialNews: NewsRow[];
  onNewsChange: (news: NewsRow[]) => void;
  homeItems: Slide[];
  onItemsChange: (items: Slide[]) => void;
}) {
  const [news, setNews] = useState(initialNews);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fetchAdminNews = useServerFn(listAdminNews);
  const remove = useSavingServerFn(deleteNewsPost);
  const updateStatus = useSavingServerFn(setNewsStatus);
  const saveSlide = useSavingServerFn(saveHomeContentItem);
  const navigate = useNavigate();

  useEffect(() => {
    setNews(initialNews);
  }, [initialNews]);

  const refreshNews = useCallback(async () => {
    try {
      const latest = await fetchAdminNews();
      if (!Array.isArray(latest)) return;
      setNews(latest);
      onNewsChange(latest);
    } catch {
      // Ignore transient background refresh errors.
    }
  }, [fetchAdminNews, onNewsChange]);

  useEffect(() => {
    void refreshNews();
  }, [refreshNews]);

  useRealtimeNews(refreshNews, { pollIntervalMs: 15_000 });

  const slideFor = (row: NewsRow) =>
    homeItems.find((item) => item.section === "hero" && item.value === newsSlideKey(row.id));

  async function toggleSlide(row: NewsRow) {
    const slide = slideFor(row);
    const enabled = slide?.status !== "published";
    const order = Math.max(
      0,
      ...homeItems.filter((item) => item.section === "hero").map((item) => item.sort_order),
    );
    setSaving(true);
    setMessage(null);
    try {
      const saved = await saveSlide({
        data: {
          ...(slide ? { id: slide.id } : {}),
          section: "hero",
          title: row.title.slice(0, 200),
          subtitle: "",
          body: "",
          value: newsSlideKey(row.id),
          media_url: null,
          link_url: null,
          link_label: "",
          sort_order: slide?.sort_order ?? Math.min(10000, order + 1),
          status: enabled ? "published" : "draft",
        },
      });
      onItemsChange([saved, ...homeItems.filter((item) => item.id !== saved.id)]);
      notifyNewsUpdated({ action: "slider", id: row.id, slug: row.slug });
      setMessage(
        enabled
          ? "Berita ditambahkan ke slider utama. Atur urutan di Bagian beranda. Slide tampil saat berita terbit."
          : "Slide dinonaktifkan. Berita tetap tersimpan.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Slider belum dapat diperbarui.");
    } finally {
      setSaving(false);
    }
  }

  async function changeNewsStatus(row: NewsRow, status: "draft" | "published") {
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateStatus({ data: { id: row.id, status } });
      const next = [updated, ...news.filter((item) => item.id !== updated.id)];
      setNews(next);
      onNewsChange(next);
      notifyNewsUpdated({ action: status, id: updated.id, slug: updated.slug });
      setMessage(
        status === "published"
          ? "Berita diterbitkan dan langsung tayang secara real time."
          : "Berita dikembalikan ke draf.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Status berita belum dapat diperbarui.");
    } finally {
      setSaving(false);
    }
  }

  const pager = usePagination(news, 10);

  async function removeNews(row: NewsRow) {
    if (!(await confirmAction(`Hapus berita “${row.title}”?`))) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      const remaining = news.filter((item) => item.id !== row.id);
      setNews(remaining);
      onNewsChange(remaining);
      notifyNewsUpdated({ action: "delete", id: row.id, slug: row.slug });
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
            <Link to="/dashboard/berita/tulis" search={{}}>
              <FilePlus2 aria-hidden="true" /> Tulis berita
            </Link>
          </Button>
        </div>
        {message && (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {news.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
            Belum ada berita tersimpan.
          </p>
        ) : (
          <div className="divide-y border-y">
            {pager.pageItems.map((row) => {
              const isScheduled =
                row.status === "published" &&
                Boolean(row.published_at && new Date(row.published_at).getTime() > Date.now());
              const canQuickPublish = row.status !== "published" || isScheduled;
              return (
                <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <h4 className="font-semibold text-foreground">{row.title}</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {row.status === "published" ? (isScheduled ? "Terjadwal" : "Terbit") : "Draf"}
                      {slideFor(row)?.status === "published" && " · Slider utama"}
                      {row.published_at ? ` · ${formatWitaDate(row.published_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {canQuickPublish && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        onClick={() => void changeNewsStatus(row, "published")}
                      >
                        <Send aria-hidden="true" /> Terbitkan
                      </Button>
                    )}
                    <ActionMenu
                      label={row.title}
                      disabled={saving}
                      items={[
                        {
                          label: "Edit",
                          icon: Pencil,
                          onSelect: () =>
                            void navigate({
                              to: "/dashboard/berita/tulis",
                              search: { id: row.id },
                            }),
                        },
                        {
                          label: row.status === "published" ? "Jadikan draf" : "Terbitkan sekarang",
                          icon: row.status === "published" ? FileText : Send,
                          onSelect: () =>
                            void changeNewsStatus(
                              row,
                              row.status === "published" ? "draft" : "published",
                            ),
                        },
                        {
                          label:
                            slideFor(row)?.status === "published"
                              ? "Nonaktifkan dari slider"
                              : "Jadikan slider utama",
                          icon: GalleryHorizontal,
                          onSelect: () => void toggleSlide(row),
                        },
                        {
                          label: "Lihat berita",
                          icon: Eye,
                          hidden: row.status !== "published" || isScheduled,
                          onSelect: () => window.open(`/berita/${row.slug}`, "_blank", "noopener"),
                        },
                        {
                          label: "Hapus",
                          icon: Trash2,
                          destructive: true,
                          onSelect: () => void removeNews(row),
                        },
                      ]}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <PaginationBar {...pager} onPage={pager.setPage} label="berita" />
      </div>
    </div>
  );
}
