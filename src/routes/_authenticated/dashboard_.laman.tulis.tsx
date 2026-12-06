import { createFileRoute, Link } from "@tanstack/react-router";
import { ContentEditorPage, slugify, type EditableContent } from "@/components/content-editor-page";
import { getCmsWorkspace } from "@/lib/cms.functions";

type EditorSearch = {
  id?: string | undefined;
  slug?: string | undefined;
  title?: string | undefined;
};

export const Route = createFileRoute("/_authenticated/dashboard_/laman/tulis")({
  validateSearch: (search: Record<string, unknown>): EditorSearch => ({
    id: typeof search["id"] === "string" ? search["id"] : undefined,
    slug: typeof search["slug"] === "string" ? search["slug"] : undefined,
    title: typeof search["title"] === "string" ? search["title"] : undefined,
  }),
  loaderDeps: ({ search }) => ({ id: search.id, slug: search.slug, title: search.title }),
  loader: async ({ deps }) => {
    const workspace = await getCmsWorkspace();
    const rows = workspace.pages;
    const existing = deps.id
      ? rows.find((row) => row.id === deps.id)
      : deps.slug
        ? rows.find((row) => row.slug === deps.slug)
        : undefined;
    const initial: EditableContent = existing
      ? {
          id: existing.id,
          title: existing.title,
          slug: existing.slug,
          summary: existing.summary,
          body: existing.body,
          cover_image_url: existing.cover_image_url,
          status: existing.status,
          published_at: existing.published_at,
          author_name: "",
          category: "",
          tags: [],
          cover_caption: "",
        }
      : {
          title: deps.title ?? "",
          slug: deps.slug ? slugify(deps.slug) : "",
          summary: "",
          body: "",
          cover_image_url: null,
          status: "draft",
          published_at: null,
          author_name: "",
          category: "",
          tags: [],
          cover_caption: "",
        };
    return { initial, missing: Boolean(deps.id && !existing) };
  },
  head: () => ({
    meta: [
      { title: "Editor laman | FH UM Kendari" },
      { name: "description", content: "Pengelolaan laman resmi Fakultas Hukum UM Kendari." },
      { property: "og:title", content: "Editor laman | FH UM Kendari" },
      { property: "og:description", content: "Pengelolaan laman resmi Fakultas Hukum UM Kendari." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: () => (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="text-sm text-muted-foreground">
        Editor belum dapat dibuka. Pastikan akun Anda memiliki akses pengelola konten.
      </p>
      <Link to="/dashboard" className="mt-4 inline-block text-primary underline">
        Kembali ke dashboard
      </Link>
    </div>
  ),
  component: PageEditorRoute,
});

function PageEditorRoute() {
  const { initial, missing } = Route.useLoaderData();
  const { id } = Route.useSearch();
  if (missing) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">Data laman tidak ditemukan.</p>
        <Link to="/dashboard" className="mt-4 inline-block text-primary underline">
          Kembali ke dashboard
        </Link>
      </div>
    );
  }
  return <ContentEditorPage key={id ?? "baru"} kind="page" initial={initial} />;
}
