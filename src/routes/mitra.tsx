import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute } from "@tanstack/react-router";
import { Search, Building2, ExternalLink, FileText, Handshake } from "lucide-react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicPartners } from "@/lib/partners.functions";
import { PublicPageShell } from "@/components/public-page-shell";

export const Route = createFileRoute("/mitra")({
  loader: async () => {
    const [portal, result] = await Promise.all([getPublicPortal(), listPublicPartners()]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Mitra Kerja Sama | FH UM Kendari" },
      {
        name: "description",
        content:
          "Daftar mitra kerja sama Fakultas Hukum Universitas Muhammadiyah Kendari beserta jenis kerja sama dan dokumen SK.",
      },
      { property: "og:title", content: "Mitra Kerja Sama | FH UM Kendari" },
      {
        property: "og:description",
        content: "Daftar mitra kerja sama Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: () => <p className="p-10 text-center">Laman mitra belum dapat dimuat.</p>,
  notFoundComponent: () => <p className="p-10 text-center">Laman tidak ditemukan.</p>,
  component: PartnersPage,
});

function PartnersPage() {
  const { portal, partners, error } = Route.useLoaderData();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("id-ID");
  const filtered = partners.filter((item) =>
    `${item.name} ${item.cooperation_type ?? ""}`.toLocaleLowerCase("id-ID").includes(query),
  );
  const pager = usePagination(filtered, 15);

  return (
    <PublicPageShell
      portal={portal}
      title="Mitra Kerja Sama"
      summary="Daftar institusi, lembaga, dan instansi yang menjalin kerja sama tridharma perguruan tinggi dengan Fakultas Hukum Universitas Muhammadiyah Kendari."
      icon={Handshake}
      heroVisual="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1800&q=85"
    >
      <div className="space-y-6">
        {partners.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
            <div className="relative w-full sm:max-w-sm">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-3 size-4 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Cari mitra"
                placeholder="Cari mitra"
                className="h-10 pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <p role="status" className="text-sm font-semibold text-muted-foreground">
              {filtered.length} mitra ditemukan
            </p>
          </div>
        )}
        {partners.length > 0 && filtered.length === 0 && (
          <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground shadow-sm">
            Tidak ada mitra yang sesuai dengan pencarian.
          </p>
        )}
        <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          {error ? (
            <p className="p-8 text-center text-muted-foreground">{error}</p>
          ) : partners.length === 0 ? (
            <p className="p-12 text-center text-muted-foreground">
              Belum ada data mitra yang dipublikasikan.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="portal-gradient text-primary-foreground">
                  <tr>
                    <th className="w-14 px-4 py-3 text-left">No</th>
                    <th className="w-24 px-4 py-3 text-left">Logo</th>
                    <th className="px-4 py-3 text-left">Nama Instansi</th>
                    <th className="px-4 py-3 text-left">Jenis & Tingkat</th>
                    <th className="px-4 py-3 text-left">Implementasi</th>
                    <th className="w-36 px-4 py-3 text-left">Dokumen SK</th>
                  </tr>
                </thead>
                <tbody>
                  {pager.pageItems.map((p, i) => (
                    <tr key={p.id} className="border-t odd:bg-background even:bg-muted/30">
                      <td className="px-4 py-3 font-semibold text-muted-foreground">
                        {(pager.page - 1) * pager.pageSize + i + 1}
                      </td>
                      <td className="px-4 py-3">
                        {p.logo_url ? (
                          <img
                            src={p.logo_url}
                            alt={`Logo ${p.name}`}
                            loading="lazy"
                            className="size-14 rounded-lg border bg-background object-contain p-1"
                          />
                        ) : (
                          <span className="flex size-14 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <Building2 className="size-6" />
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{p.name}</p>
                        {p.website_url && (
                          <a
                            href={p.website_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            Situs web <ExternalLink className="size-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{p.cooperation_type || "—"}</p>
                        <span className="mt-1 inline-block rounded-full bg-campus-gold/20 px-2.5 py-0.5 text-xs font-semibold">
                          {p.description || "Nasional"}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-xs text-xs text-muted-foreground">
                        {p.notes || "—"}
                      </td>
                      <td className="px-4 py-3">
                        {p.sk_document_url ? (
                          <a
                            href={p.sk_document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                          >
                            <FileText className="size-3.5" /> Lihat SK
                          </a>
                        ) : (
                          <span className="text-muted-foreground">Belum tersedia</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <PaginationBar
          {...pager}
          onPage={(page) => {
            pager.setPage(page);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          label="mitra"
        />
      </div>
    </PublicPageShell>
  );
}
