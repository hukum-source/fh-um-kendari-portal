import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, LoaderCircle, Pencil, Save, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteNewsPost, saveNewsPost } from "@/lib/news-agenda.functions";
import { formatWitaDate } from "@/lib/portal-dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type NewsRow = Tables<"news_posts">;
type NewsDraft = {
  id?: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  cover_image_url: string;
};

const blankNews = (): NewsDraft => ({ title: "", slug: "", summary: "", body: "", cover_image_url: "" });

function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toDraft(row: NewsRow): NewsDraft {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    body: row.body,
    cover_image_url: row.cover_image_url ?? "",
  };
}

export function NewsManager({ initialNews }: { initialNews: NewsRow[] }) {
  const [news, setNews] = useState(initialNews);
  const [draft, setDraft] = useState<NewsDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = useServerFn(saveNewsPost);
  const remove = useServerFn(deleteNewsPost);

  async function submit(status: "draft" | "published") {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          title: draft.title,
          slug: draft.slug,
          summary: draft.summary,
          body: draft.body,
          cover_image_url: draft.cover_image_url || null,
          status,
        },
      });
      setNews((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setDraft(toDraft(saved));
      setMessage(status === "published" ? "Berita diterbitkan." : "Draf berita tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Berita belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removeNews(row: NewsRow) {
    if (!window.confirm(`Hapus berita “${row.title}”?`)) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      setNews((current) => current.filter((item) => item.id !== row.id));
      if (draft?.id === row.id) setDraft(null);
      setMessage("Berita dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Berita belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
      <div>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="font-semibold text-foreground">Daftar berita</h3>
          <Button type="button" size="sm" disabled={saving} onClick={() => setDraft(blankNews())}>
            <FilePlus2 aria-hidden="true" /> Tulis berita
          </Button>
        </div>
        {message && <p role="status" className="mb-4 text-sm text-muted-foreground">{message}</p>}
        {news.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">Belum ada berita tersimpan.</p>
        ) : (
          <div className="divide-y border-y">
            {news.map((row) => (
              <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h4 className="font-semibold text-foreground">{row.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.status === "published" ? "Terbit" : "Draf"}
                    {row.published_at ? ` · ${formatWitaDate(row.published_at)}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${row.title}`} onClick={() => setDraft(toDraft(row))}>
                    <Pencil aria-hidden="true" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" disabled={saving} aria-label={`Hapus ${row.title}`} onClick={() => void removeNews(row)}>
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {draft && (
        <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-foreground">{draft.id ? "Edit berita" : "Berita baru"}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>Batal</Button>
          </div>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="news-title">Judul berita</Label>
              <Input id="news-title" value={draft.title} maxLength={200} onChange={(event) => setDraft((current) => current && ({
                ...current,
                title: event.target.value,
                slug: current.id ? current.slug : slugify(event.target.value),
              }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="news-slug">Alamat berita</Label>
              <Input id="news-slug" value={draft.slug} maxLength={120} onChange={(event) => setDraft((current) => current && ({ ...current, slug: slugify(event.target.value) }))} />
              <p className="text-xs text-muted-foreground">/berita/{draft.slug || "alamat-berita"}</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="news-summary">Ringkasan</Label>
              <Textarea id="news-summary" rows={3} value={draft.summary} maxLength={800} onChange={(event) => setDraft((current) => current && ({ ...current, summary: event.target.value }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="news-cover">URL gambar sampul (HTTPS, opsional)</Label>
              <Input id="news-cover" type="url" value={draft.cover_image_url} maxLength={2048} placeholder="https://…" onChange={(event) => setDraft((current) => current && ({ ...current, cover_image_url: event.target.value }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="news-body">Isi berita</Label>
              <Textarea id="news-body" rows={9} value={draft.body} maxLength={50000} onChange={(event) => setDraft((current) => current && ({ ...current, body: event.target.value }))} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={saving || !draft.title.trim() || !draft.slug} onClick={() => void submit("draft")}>
                {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />} Simpan draf
              </Button>
              <Button type="button" disabled={saving || !draft.title.trim() || !draft.slug} onClick={() => void submit("published")}>Terbitkan</Button>
              {draft.id && news.find((row) => row.id === draft.id)?.status === "published" && (
                <Button asChild type="button" variant="ghost"><Link to="/berita/$slug" params={{ slug: draft.slug }}>Lihat berita</Link></Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
