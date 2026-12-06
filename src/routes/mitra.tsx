import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute } from "@tanstack/react-router";
import { Search, Building2, ExternalLink, FileText, Handshake } from "lucide-react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicPartners } from "@/lib/partners.functions";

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
    <PortalShell portal={portal}>
      <main className="mx-auto min-h-[65vh] max-w-portal px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase  text-primary">Kerja sama</p>
          <h1 className="mt-2 flex items-center gap-3 text-3xl font-extrabold  sm:text-4xl">
            <Handshake className="size-8 text-campus-gold" /> Mitra Fakultas
          </h1>
          <div className="mt-4 h-1 w-14 rounded-full bg-campus-red" />
        </div>
        {partners.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-y py-4">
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
            <p role="status" className="text-sm text-muted-foreground">
              {filtered.length} mitra
            </p>
          </div>
        )}
        {partners.length > 0 && filtered.length === 0 && (
          <p className="py-8 text-sm text-muted-foreground">
            Tidak ada mitra yang sesuai dengan pencarian.
          </p>
        )}
        <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
          {error ? (
            <p className="p-8 text-center text-muted-foreground">{error}</p>
          ) : partners.length === 0 ? (
            <p className="p-10 text-center text-muted-foreground">
              Belum ada data mitra yang dipublikasikan.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="portal-gradient text-primary-foreground">
                  <tr>
                    <th className="w-14 px-4 py-3 text-left">No</th>
                    <th className="w-28 px-4 py-3 text-left">Logo</th>
                    <th className="px-4 py-3 text-left">Nama Instansi</th>
                    <th className="px-4 py-3 text-left">Jenis & Tingkat</th>
                    <th className="px-4 py-3 text-left">Implementasi</th>
                    <th className="w-40 px-4 py-3 text-left">Dokumen SK</th>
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
                            className="size-16 rounded-lg border bg-background object-contain p-1"
                          />
                        ) : (
                          <span className="flex size-16 items-center justify-center rounded-lg bg-muted text-muted-foreground">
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
      </main>
    </PortalShell>
  );
}
