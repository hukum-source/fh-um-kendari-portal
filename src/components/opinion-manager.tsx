import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, LoaderCircle, Pencil, Save, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteOpinionPost, saveOpinionPost } from "@/lib/opinion.functions";
import { formatWitaDate } from "@/lib/portal-dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type OpinionRow = Tables<"opinion_posts">;
type OpinionDraft = {
  id?: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  author_name: string;
  author_role: string;
  cover_image_url: string;
};

const blankOpinion = (): OpinionDraft => ({
  title: "", slug: "", summary: "", body: "", author_name: "", author_role: "", cover_image_url: "",
});

function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toDraft(row: OpinionRow): OpinionDraft {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    summary: row.summary,
    body: row.body,
    author_name: row.author_name,
    author_role: row.author_role,
    cover_image_url: row.cover_image_url ?? "",
  };
}

export function OpinionManager({ initialOpinions }: { initialOpinions: OpinionRow[] }) {
  const [opinions, setOpinions] = useState(initialOpinions);
  const [draft, setDraft] = useState<OpinionDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = useServerFn(saveOpinionPost);
  const remove = useServerFn(deleteOpinionPost);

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
          author_name: draft.author_name,
          author_role: draft.author_role,
          cover_image_url: draft.cover_image_url || null,
          status,
        },
      });
      setOpinions((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setDraft(toDraft(saved));
      setMessage(status === "published" ? "Artikel diterbitkan." : "Draf artikel tersimpan.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Artikel belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removeOpinion(row: OpinionRow) {
    if (!window.confirm(`Hapus artikel “${row.title}”?`)) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      setOpinions((current) => current.filter((item) => item.id !== row.id));
      if (draft?.id === row.id) setDraft(null);
      setMessage("Artikel dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Artikel belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
      <div>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="font-semibold text-foreground">Daftar Opini & Artikel</h3>
          <Button type="button" size="sm" disabled={saving} onClick={() => setDraft(blankOpinion())}>
            <FilePlus2 aria-hidden="true" /> Tulis artikel
          </Button>
        </div>
        {message && <p role="status" className="mb-4 text-sm text-muted-foreground">{message}</p>}
        {opinions.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">Belum ada artikel tersimpan.</p>
        ) : (
          <div className="divide-y border-y">
            {opinions.map((row) => (
              <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h4 className="font-semibold text-foreground">{row.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{row.author_name} · {row.status === "published" ? "Terbit" : "Draf"}{row.published_at ? ` · ${formatWitaDate(row.published_at)}` : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button type="button" size="icon" variant="ghost" aria-label={`Edit ${row.title}`} onClick={() => setDraft(toDraft(row))}><Pencil aria-hidden="true" /></Button>
                  <Button type="button" size="icon" variant="ghost" disabled={saving} aria-label={`Hapus ${row.title}`} onClick={() => void removeOpinion(row)}><Trash2 aria-hidden="true" /></Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {draft && (
        <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-foreground">{draft.id ? "Edit artikel" : "Artikel baru"}</h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>Batal</Button>
          </div>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="opinion-title">Judul artikel</Label>
              <Input id="opinion-title" value={draft.title} maxLength={200} onChange={(event) => setDraft((current) => current && ({ ...current, title: event.target.value, slug: current.id ? current.slug : slugify(event.target.value) }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="opinion-slug">Alamat artikel</Label>
              <Input id="opinion-slug" value={draft.slug} maxLength={120} onChange={(event) => setDraft((current) => current && ({ ...current, slug: slugify(event.target.value) }))} />
              <p className="text-xs text-muted-foreground">/opini/{draft.slug || "alamat-artikel"}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="opinion-author">Nama penulis</Label>
                <Input id="opinion-author" value={draft.author_name} maxLength={160} onChange={(event) => setDraft((current) => current && ({ ...current, author_name: event.target.value }))} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="opinion-role">Jabatan atau keterangan penulis</Label>
                <Input id="opinion-role" value={draft.author_role} maxLength={200} onChange={(event) => setDraft((current) => current && ({ ...current, author_role: event.target.value }))} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="opinion-summary">Ringkasan</Label>
              <Textarea id="opinion-summary" rows={3} value={draft.summary} maxLength={800} onChange={(event) => setDraft((current) => current && ({ ...current, summary: event.target.value }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="opinion-cover">URL gambar sampul (HTTPS, opsional)</Label>
              <Input id="opinion-cover" type="url" value={draft.cover_image_url} maxLength={2048} placeholder="https://…" onChange={(event) => setDraft((current) => current && ({ ...current, cover_image_url: event.target.value }))} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="opinion-body">Isi artikel</Label>
              <Textarea id="opinion-body" rows={9} value={draft.body} maxLength={50000} onChange={(event) => setDraft((current) => current && ({ ...current, body: event.target.value }))} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={saving || !draft.title.trim() || !draft.slug || !draft.author_name.trim()} onClick={() => void submit("draft")}>
                {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />} Simpan draf
              </Button>
              <Button type="button" disabled={saving || !draft.title.trim() || !draft.slug || !draft.author_name.trim()} onClick={() => void submit("published")}>Terbitkan</Button>
              {draft.id && opinions.find((row) => row.id === draft.id)?.status === "published" && (
                <Button asChild type="button" variant="ghost"><Link to="/opini/$slug" params={{ slug: draft.slug }}>Lihat artikel</Link></Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
