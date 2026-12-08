import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { notifyNewsUpdated, notifyPortalUpdated } from "@/hooks/use-realtime-news";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Eye,
  X,
  MonitorSmartphone,
  FilePenLine,
  ImagePlus,
  LoaderCircle,
  Save,
  Send,
  Trash2,
  Wand2,
  PencilLine,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/rich-text-editor";
import { uploadContentImage } from "@/lib/content-media";
import { saveNewsPost } from "@/lib/news-agenda.functions";
import { saveCmsPage } from "@/lib/cms.functions";
import { formatWitaDateTime, toWitaInputValue, witaInputToIso } from "@/lib/portal-dates";
import { NewsArticle } from "@/components/news-article";
import { RichContent } from "@/components/rich-content";

export type EditableContent = {
  id?: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  cover_image_url: string | null;
  status: string;
  published_at: string | null;
  author_name: string;
  category: string;
  tags: string[];
  cover_caption: string;
};

export function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 120)
    .replace(/^-+|-+$/g, "");
}

function sanitizeManualSlugInput(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+/, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 120);
}

export function ContentEditorPage({
  kind,
  initial,
}: {
  kind: "news" | "page";
  initial: EditableContent;
}) {
  const isNews = kind === "news";
  const noun = isNews ? "berita" : "laman";
  const publicPrefix = isNews ? "/berita/" : "/laman/";
  const [draft, setDraft] = useState(initial);
  const [autoSlug, setAutoSlug] = useState(
    !initial.id && (!initial.slug || initial.slug === slugify(initial.title)),
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingCoverUrl, setPendingCoverUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (pendingCoverUrl && typeof URL?.revokeObjectURL === "function") {
        URL.revokeObjectURL(pendingCoverUrl);
      }
    };
  }, [pendingCoverUrl]);
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [tagInput, setTagInput] = useState("");
  const [customTime, setCustomTime] = useState(Boolean(initial.published_at));
  const [publishInput, setPublishInput] = useState(toWitaInputValue(initial.published_at));
  let chosenIso: string | null = null;
  let timeError: string | null = null;
  if (customTime && publishInput) {
    try {
      chosenIso = witaInputToIso(publishInput);
    } catch (error) {
      timeError = error instanceof Error ? error.message : "Waktu belum valid.";
    }
  }
  const scheduled = Boolean(chosenIso && new Date(chosenIso).getTime() > Date.now());

  function addTags(raw: string) {
    const next = raw
      .split(",")
      .map((t) => t.trim().replace(/^#/, ""))
      .filter(Boolean)
      .map((t) => t.slice(0, 40));
    if (next.length)
      setDraft((current) => ({
        ...current,
        tags: [...new Set([...current.tags, ...next])].slice(0, 15),
      }));
    setTagInput("");
  }
  const navigate = useNavigate();
  const saveNews = useSavingServerFn(saveNewsPost);
  const savePage = useSavingServerFn(saveCmsPage);

  function update<K extends keyof EditableContent>(key: K, value: EditableContent[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function uploadCover(file: File) {
    if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      setPendingCoverUrl(URL.createObjectURL(file));
    }
    setUploading(true);
    setMessage(null);
    try {
      update("cover_image_url", await uploadContentImage(file, isNews ? "news" : "pages"));
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof Error ? error.message : "Foto belum dapat diunggah.",
      });
    } finally {
      setPendingCoverUrl(null);
      setUploading(false);
    }
  }

  async function submit(status: "draft" | "published") {
    const cleanSlug = slugify(draft.slug || draft.title);
    if (!cleanSlug) {
      setMessage({
        tone: "error",
        text: `Alamat ${noun} wajib berisi huruf atau angka (a-z, 0-9).`,
      });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const input = {
        ...(draft.id ? { id: draft.id } : {}),
        title: draft.title,
        slug: cleanSlug,
        summary: draft.summary,
        body: draft.body,
        cover_image_url: draft.cover_image_url || null,
        status,
      };
      const saved = isNews
        ? await saveNews({
            data: {
              ...input,
              author_name: draft.author_name,
              category: draft.category,
              tags: draft.tags,
              cover_caption: draft.cover_caption,
              published_at: customTime ? chosenIso : null,
            },
          })
        : await savePage({ data: input });
      setDraft((current) => ({
        ...current,
        id: saved.id,
        title: saved.title,
        slug: saved.slug,
        summary: saved.summary,
        body: saved.body,
        cover_image_url: saved.cover_image_url,
        status: saved.status,
        published_at: saved.published_at,
      }));
      if (saved.published_at) {
        setCustomTime(true);
        setPublishInput(toWitaInputValue(saved.published_at));
      } else {
        setCustomTime(false);
        setPublishInput("");
      }
      notifyPortalUpdated({
        table: isNews ? "news_posts" : "cms_pages",
        action: status,
        id: saved.id,
        slug: saved.slug,
      });
      if (isNews) {
        notifyNewsUpdated({ action: status, id: saved.id, slug: saved.slug });
        await navigate({
          to: "/dashboard",
          search: { menu: "news" },
          replace: true,
        });
        return;
      }
      const future = saved.published_at && new Date(saved.published_at).getTime() > Date.now();
      setMessage({
        tone: "ok",
        text:
          status === "published"
            ? future
              ? `Berita dijadwalkan tayang ${formatWitaDateTime(saved.published_at as string)}.`
              : `${isNews ? "Berita" : "Laman"} diterbitkan.`
            : `Draf ${noun} tersimpan.`,
      });
      if (!draft.id) {
        await navigate({
          to: "/dashboard/laman/tulis",
          search: { id: saved.id },
          replace: true,
        });
      }
    } catch (error) {
      setMessage({
        tone: "error",
        text: error instanceof Error ? error.message : `${noun} belum dapat disimpan.`,
      });
    } finally {
      setSaving(false);
    }
  }

  const canSave =
    !saving &&
    !uploading &&
    !(isNews && (timeError || (customTime && !publishInput))) &&
    draft.title.trim().length > 0 &&
    slugify(draft.slug || draft.title).length > 0;
  const isPublished = draft.status === "published";

  return (
    <div data-dashboard-portal="" className="dashboard-module min-h-screen bg-muted/40">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="editor-page-toolbar mx-auto flex max-w-portal flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard" search={{ menu: isNews ? "news" : "pages" }}>
              <ArrowLeft aria-hidden="true" /> {isNews ? "Daftar Berita" : "Daftar Laman"}
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-foreground">
              {draft.id ? `Edit ${noun}` : isNews ? "Tulis berita baru" : "Buat laman baru"}
            </h1>
            <p className="text-xs text-muted-foreground">
              {isPublished
                ? draft.published_at && new Date(draft.published_at).getTime() > Date.now()
                  ? "Terjadwal"
                  : "Terbit"
                : "Draf"}
              {draft.published_at ? ` · ${formatWitaDateTime(draft.published_at)}` : ""}
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Mode editor"
            className="ml-auto flex rounded-full bg-muted p-1 text-sm"
          >
            <Button
              type="button"
              role="tab"
              aria-selected={mode === "write"}
              onClick={() => setMode("write")}
              variant="ghost"
              className={`h-auto flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${mode === "write" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground"}`}
            >
              <FilePenLine aria-hidden="true" className="size-4" /> Tulis
            </Button>
            <Button
              type="button"
              role="tab"
              aria-selected={mode === "preview"}
              onClick={() => setMode("preview")}
              variant="ghost"
              className={`h-auto flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${mode === "preview" ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground"}`}
            >
              <MonitorSmartphone aria-hidden="true" className="size-4" /> Pratinjau
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {isPublished && draft.slug && (
              <Button asChild variant="ghost" size="sm">
                {isNews ? (
                  <Link to="/berita/$slug" params={{ slug: draft.slug }} target="_blank">
                    <Eye aria-hidden="true" /> Lihat
                  </Link>
                ) : (
                  <Link to="/laman/$slug" params={{ slug: draft.slug }} target="_blank">
                    <Eye aria-hidden="true" /> Lihat
                  </Link>
                )}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={!canSave}
              onClick={() => void submit("draft")}
            >
              {saving ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : (
                <Save aria-hidden="true" />
              )}{" "}
              Simpan draf
            </Button>
            <Button
              size="sm"
              className="portal-gradient text-primary-foreground"
              disabled={!canSave}
              onClick={() => void submit("published")}
            >
              <Send aria-hidden="true" /> {isNews && scheduled ? "Jadwalkan" : "Terbitkan"}
            </Button>
          </div>
        </div>
        <div aria-hidden="true" className="portal-gradient h-px" />
      </header>

      {mode === "preview" && (
        <div className="mx-auto max-w-portal px-4 py-6 sm:px-6">
          <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pratinjau — tampilan seperti yang dilihat pengunjung
          </p>
          <div className="rounded-2xl border bg-background px-4 py-10 shadow-sm sm:px-10 sm:py-14">
            {isNews ? (
              <NewsArticle
                news={{
                  ...draft,
                  published_at:
                    (customTime ? chosenIso : null) ??
                    draft.published_at ??
                    new Date().toISOString(),
                }}
                emptyBody="Isi berita belum ditambahkan."
              />
            ) : (
              <article>
                <p className="text-xs font-bold uppercase text-primary">
                  Fakultas Hukum UM Kendari
                </p>
                <h1 className="mt-3 text-3xl font-bold text-foreground sm:text-4xl">
                  {draft.title || "Judul belum diisi"}
                </h1>
                {draft.summary && (
                  <p className="mt-4 text-lg leading-7 text-muted-foreground">{draft.summary}</p>
                )}
                <div className="mt-8 border-t pt-6 text-base leading-8 text-foreground">
                  <RichContent
                    body={draft.body}
                    empty={<p className="text-muted-foreground">Isi laman belum ditambahkan.</p>}
                  />
                </div>
              </article>
            )}
          </div>
        </div>
      )}

      <main
        className={`mx-auto max-w-portal gap-6 px-4 py-6 sm:px-6 xl:grid-cols-[minmax(0,1fr)_20rem] ${mode === "preview" ? "hidden" : "grid"}`}
      >
        <div className="grid min-w-0 content-start gap-5">
          {message && (
            <p
              role={message.tone === "error" ? "alert" : "status"}
              className={`rounded-lg px-4 py-3 text-sm ${message.tone === "error" ? "bg-destructive/10 text-destructive" : "bg-campus-gold/20 text-foreground"}`}
            >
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
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  title: event.target.value,
                  slug: autoSlug ? slugify(event.target.value) : current.slug,
                }))
              }
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="content-body">Isi {noun}</Label>
            <RichTextEditor
              value={draft.body}
              onChange={(html) => update("body", html)}
              placeholder={`Tulis isi ${noun} di sini…`}
            />
          </div>
        </div>

        <aside className="grid min-w-0 content-start gap-5 xl:border-l xl:pl-6">
          <section className="border-t pt-4">
            <h2 className="text-sm font-bold text-foreground">
              {isNews ? `Foto ${noun}` : "Gambar latar judul laman"}
            </h2>
            {!isNews && (
              <p className="mt-1 text-xs text-muted-foreground">
                Tampil di belakang judul laman. Kosongkan untuk memakai gambar bawaan.
              </p>
            )}
            {pendingCoverUrl || draft.cover_image_url ? (
              <div className="mt-3">
                <img
                  key={pendingCoverUrl || draft.cover_image_url || ""}
                  src={pendingCoverUrl || draft.cover_image_url || ""}
                  alt=""
                  decoding="async"
                  className="aspect-video w-full rounded-lg object-cover"
                />
                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    <ImagePlus aria-hidden="true" /> Ganti
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => update("cover_image_url", null)}
                  >
                    <Trash2 aria-hidden="true" /> Hapus
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                variant="outline"
                className="mt-3 h-auto flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                {uploading ? (
                  <LoaderCircle aria-hidden="true" className="size-6 animate-spin" />
                ) : (
                  <ImagePlus aria-hidden="true" className="size-6 text-campus-gold" />
                )}
                {uploading ? "Mengunggah…" : "Unggah foto (JPG, PNG, WebP, maks 5 MB)"}
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void uploadCover(file);
              }}
            />
          </section>

          <section className="border-t pt-4">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="content-slug" className="text-sm font-bold">
                Alamat {noun}
              </Label>
              <div
                role="group"
                aria-label="Cara mengisi alamat"
                className="flex rounded-full bg-muted p-0.5 text-xs"
              >
                <Button
                  type="button"
                  aria-pressed={autoSlug}
                  onClick={() => {
                    setAutoSlug(true);
                    update("slug", slugify(draft.title));
                  }}
                  variant="ghost"
                  className={`h-auto text-xs flex items-center gap-1 rounded-md px-2.5 py-1 ${autoSlug ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                >
                  <Wand2 aria-hidden="true" className="size-3" /> Otomatis
                </Button>
                <Button
                  type="button"
                  aria-pressed={!autoSlug}
                  onClick={() => setAutoSlug(false)}
                  variant="ghost"
                  className={`h-auto text-xs flex items-center gap-1 rounded-md px-2.5 py-1 ${!autoSlug ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                >
                  <PencilLine aria-hidden="true" className="size-3" /> Manual
                </Button>
              </div>
            </div>
            <Input
              id="content-slug"
              className="mt-3"
              value={draft.slug}
              maxLength={120}
              readOnly={autoSlug}
              placeholder={`alamat-${noun}`}
              onChange={(event) => update("slug", sanitizeManualSlugInput(event.target.value))}
              onBlur={() => {
                if (!autoSlug) update("slug", slugify(draft.slug || draft.title));
              }}
            />
            <p className="mt-2 break-all text-xs text-muted-foreground">
              {publicPrefix}
              {draft.slug || `alamat-${noun}`}
            </p>
          </section>

          {isNews && (
            <section className="grid gap-3 border-t pt-4">
              <h2 className="text-sm font-bold text-foreground">Waktu terbit</h2>
              <div
                role="radiogroup"
                aria-label="Waktu terbit"
                className="grid grid-cols-2 gap-2 text-sm"
              >
                <Button
                  type="button"
                  role="radio"
                  aria-checked={!customTime}
                  onClick={() => setCustomTime(false)}
                  variant="outline"
                  className={`h-auto whitespace-normal rounded-md border px-3 py-2 font-medium ${!customTime ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground"}`}
                >
                  Saat diterbitkan
                </Button>
                <Button
                  type="button"
                  role="radio"
                  aria-checked={customTime}
                  onClick={() => {
                    setCustomTime(true);
                    if (!publishInput) setPublishInput(toWitaInputValue(new Date().toISOString()));
                  }}
                  variant="outline"
                  className={`h-auto whitespace-normal rounded-md border px-3 py-2 font-medium ${customTime ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground"}`}
                >
                  Atur waktu
                </Button>
              </div>
              {customTime && (
                <div className="grid gap-1.5">
                  <Label htmlFor="news-published-at" className="text-xs">
                    Tanggal dan jam (WITA)
                  </Label>
                  <Input
                    id="news-published-at"
                    type="datetime-local"
                    value={publishInput}
                    onChange={(e) => setPublishInput(e.target.value)}
                  />
                  {timeError ? (
                    <p role="alert" className="text-xs text-destructive">
                      {timeError}
                    </p>
                  ) : chosenIso ? (
                    <p className="text-xs text-muted-foreground">
                      {scheduled
                        ? "Terjadwal: berita akan tayang otomatis pada "
                        : "Ditampilkan dengan tanggal terbit "}
                      <strong className="text-foreground">{formatWitaDateTime(chosenIso)}</strong>
                    </p>
                  ) : null}
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Bisa tanggal lampau maupun mendatang, tanpa batas tahun.
              </p>
            </section>
          )}

          {isNews && (
            <section className="grid gap-3 border-t pt-4">
              <h2 className="text-sm font-bold text-foreground">Informasi berita</h2>
              <div className="grid gap-1.5">
                <Label htmlFor="news-author" className="text-xs">
                  Penulis
                </Label>
                <Input
                  id="news-author"
                  value={draft.author_name}
                  maxLength={150}
                  placeholder="Nama penulis"
                  onChange={(e) => update("author_name", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="news-category" className="text-xs">
                  Kategori
                </Label>
                <Input
                  id="news-category"
                  list="news-categories"
                  value={draft.category}
                  maxLength={80}
                  placeholder="Mis. Akademik, Kegiatan, Prestasi"
                  onChange={(e) => update("category", e.target.value)}
                />
                <datalist id="news-categories">
                  {[
                    "Akademik",
                    "Kegiatan",
                    "Prestasi",
                    "Pengumuman",
                    "Kerja Sama",
                    "Penelitian",
                    "Pengabdian",
                  ].map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="news-tags" className="text-xs">
                  Tag
                </Label>
                {draft.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draft.tags.map((tag) => (
                      <span
                        key={tag}
                        className="flex items-center gap-1 rounded-full bg-campus-gold/20 py-0.5 pl-2.5 pr-1 text-xs font-semibold"
                      >
                        #{tag}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Hapus tag ${tag}`}
                          className="size-5 rounded-full p-0.5 hover:bg-campus-gold/40"
                          onClick={() =>
                            update(
                              "tags",
                              draft.tags.filter((t) => t !== tag),
                            )
                          }
                        >
                          <X aria-hidden="true" className="size-3" />
                        </Button>
                      </span>
                    ))}
                  </div>
                )}
                <Input
                  id="news-tags"
                  value={tagInput}
                  placeholder="Ketik tag lalu tekan Enter atau koma"
                  onChange={(e) => {
                    if (e.target.value.includes(",")) addTags(e.target.value);
                    else setTagInput(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTags(tagInput);
                    }
                  }}
                  onBlur={() => addTags(tagInput)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="news-caption" className="text-xs">
                  Keterangan foto
                </Label>
                <Input
                  id="news-caption"
                  value={draft.cover_caption}
                  maxLength={300}
                  placeholder="Mis. Suasana seminar nasional di aula FH"
                  onChange={(e) => update("cover_caption", e.target.value)}
                />
              </div>
            </section>
          )}

          <section className="border-t pt-4">
            <Label htmlFor="content-summary" className="text-sm font-bold">
              Ringkasan
            </Label>
            <Textarea
              id="content-summary"
              className="mt-3"
              rows={5}
              maxLength={800}
              value={draft.summary}
              placeholder="Ringkasan singkat yang tampil di daftar dan pratinjau tautan."
              onChange={(event) => update("summary", event.target.value)}
            />
            <p className="mt-1 text-right text-xs text-muted-foreground">
              {draft.summary.length}/800
            </p>
          </section>
        </aside>
      </main>
    </div>
  );
}
