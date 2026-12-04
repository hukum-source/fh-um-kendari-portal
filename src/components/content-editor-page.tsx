import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Eye, ImagePlus, LoaderCircle, Save, Send, Trash2, Wand2, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/rich-text-editor";
import { uploadContentImage } from "@/lib/content-media";
import { saveNewsPost } from "@/lib/news-agenda.functions";
import { saveCmsPage } from "@/lib/cms.functions";
import { formatWitaDate } from "@/lib/portal-dates";

export type EditableContent = {
  id?: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  cover_image_url: string | null;
  status: string;
  published_at: string | null;
};

export function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
}

export function ContentEditorPage({ kind, initial }: { kind: "news" | "page"; initial: EditableContent }) {
  const isNews = kind === "news";
  const noun = isNews ? "berita" : "laman";
  const publicPrefix = isNews ? "/berita/" : "/laman/";
  const [draft, setDraft] = useState(initial);
  const [autoSlug, setAutoSlug] = useState(!initial.id && (!initial.slug || initial.slug === slugify(initial.title)));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const saveNews = useServerFn(saveNewsPost);
  const savePage = useServerFn(saveCmsPage);

  function update<K extends keyof EditableContent>(key: K, value: EditableContent[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function uploadCover(file: File) {
    setUploading(true);
    setMessage(null);
    try {
      update("cover_image_url", await uploadContentImage(file, isNews ? "news" : "pages"));
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Foto belum dapat diunggah." });
    } finally {
      setUploading(false);
    }
  }

  async function submit(status: "draft" | "published") {
    setSaving(true);
    setMessage(null);
    try {
      const input = {
        ...(draft.id ? { id: draft.id } : {}),
        title: draft.title,
        slug: draft.slug,
        summary: draft.summary,
        body: draft.body,
        cover_image_url: draft.cover_image_url || null,
        status,
      };
      const saved = isNews ? await saveNews({ data: input }) : await savePage({ data: input });
      setDraft({ ...saved, cover_image_url: saved.cover_image_url });
      setMessage({ tone: "ok", text: status === "published" ? `${isNews ? "Berita" : "Laman"} diterbitkan.` : `Draf ${noun} tersimpan.` });
      if (!draft.id) {
        await navigate({ to: isNews ? "/dashboard/berita/tulis" : "/dashboard/laman/tulis", search: { id: saved.id }, replace: true });
      }
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : `${noun} belum dapat disimpan.` });
    } finally {
      setSaving(false);
    }
  }

  const canSave = !saving && !uploading && draft.title.trim().length > 0 && draft.slug.length > 0;
  const isPublished = draft.status === "published";

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-portal flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard"><ArrowLeft aria-hidden="true" /> Dashboard</Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-foreground">{draft.id ? `Edit ${noun}` : isNews ? "Tulis berita baru" : "Buat laman baru"}</h1>
            <p className="text-xs text-muted-foreground">
              {isPublished ? "Terbit" : "Draf"}{draft.published_at ? ` · ${formatWitaDate(draft.published_at)}` : ""}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {isPublished && draft.slug && (
              <Button asChild variant="ghost" size="sm">
                {isNews
                  ? <Link to="/berita/$slug" params={{ slug: draft.slug }} target="_blank"><Eye aria-hidden="true" /> Lihat</Link>
                  : <Link to="/laman/$slug" params={{ slug: draft.slug }} target="_blank"><Eye aria-hidden="true" /> Lihat</Link>}
              </Button>
            )}
            <Button variant="outline" size="sm" disabled={!canSave} onClick={() => void submit("draft")}>
              {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Save aria-hidden="true" />} Simpan draf
            </Button>
            <Button size="sm" className="portal-gradient text-primary-foreground" disabled={!canSave} onClick={() => void submit("published")}>
              <Send aria-hidden="true" /> Terbitkan
            </Button>
          </div>
        </div>
        <div aria-hidden="true" className="portal-gradient h-px" />
      </header>

      <main className="mx-auto grid max-w-portal gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-5">
          {message && (
            <p role={message.tone === "error" ? "alert" : "status"} className={`rounded-lg px-4 py-3 text-sm ${message.tone === "error" ? "bg-destructive/10 text-destructive" : "bg-campus-gold/20 text-foreground"}`}>
              {message.text}
            </p>
          )}
          <div className="grid gap-2">
            <Label htmlFor="content-title">Judul {noun}</Label>
            <Input
              id="content-title"
              value={draft.title}
              maxLength={200}
              placeholder={`Tulis judul ${noun}…`}
              className="h-12 bg-card text-lg font-semibold"
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value, slug: autoSlug ? slugify(event.target.value) : current.slug }))}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="content-body">Isi {noun}</Label>
            <RichTextEditor value={draft.body} onChange={(html) => update("body", html)} placeholder={`Tulis isi ${noun} di sini…`} />
          </div>
        </div>

        <aside className="grid content-start gap-5">
          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <h2 className="text-sm font-bold text-foreground">Foto {noun}</h2>
            {draft.cover_image_url ? (
              <div className="mt-3">
                <img src={draft.cover_image_url} alt="" className="aspect-video w-full rounded-lg object-cover" />
                <div className="mt-2 flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                    <ImagePlus aria-hidden="true" /> Ganti
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => update("cover_image_url", null)}>
                    <Trash2 aria-hidden="true" /> Hapus
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="mt-3 flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                {uploading ? <LoaderCircle aria-hidden="true" className="size-6 animate-spin" /> : <ImagePlus aria-hidden="true" className="size-6 text-campus-gold" />}
                {uploading ? "Mengunggah…" : "Unggah foto (JPG, PNG, WebP, maks 5 MB)"}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void uploadCover(file);
            }} />
          </section>

          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="content-slug" className="text-sm font-bold">Alamat {noun}</Label>
              <div role="group" aria-label="Cara mengisi alamat" className="flex rounded-full bg-muted p-0.5 text-xs">
                <button type="button" aria-pressed={autoSlug} onClick={() => { setAutoSlug(true); update("slug", slugify(draft.title)); }}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${autoSlug ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                  <Wand2 aria-hidden="true" className="size-3" /> Otomatis
                </button>
                <button type="button" aria-pressed={!autoSlug} onClick={() => setAutoSlug(false)}
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1 ${!autoSlug ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                  <PencilLine aria-hidden="true" className="size-3" /> Manual
                </button>
              </div>
            </div>
            <Input
              id="content-slug"
              className="mt-3"
              value={draft.slug}
              maxLength={120}
              readOnly={autoSlug}
              placeholder={`alamat-${noun}`}
              onChange={(event) => update("slug", slugify(event.target.value))}
            />
            <p className="mt-2 break-all text-xs text-muted-foreground">{publicPrefix}{draft.slug || `alamat-${noun}`}</p>
          </section>

          <section className="rounded-xl border bg-card p-4 shadow-sm">
            <Label htmlFor="content-summary" className="text-sm font-bold">Ringkasan</Label>
            <Textarea id="content-summary" className="mt-3" rows={5} maxLength={800} value={draft.summary} placeholder="Ringkasan singkat yang tampil di daftar dan pratinjau tautan." onChange={(event) => update("summary", event.target.value)} />
            <p className="mt-1 text-right text-xs text-muted-foreground">{draft.summary.length}/800</p>
          </section>
        </aside>
      </main>
    </div>
  );
}
