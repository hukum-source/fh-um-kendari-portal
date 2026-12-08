import { useState } from "react";
import { Input } from "@/components/ui/input";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Search, Building2, ExternalLink, FileText, Handshake } from "lucide-react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicPartners } from "@/lib/partners.functions";
import { PublicPageShell } from "@/components/public-page-shell";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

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
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["partners"], pollIntervalMs: 15_000 },
  );
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const query = search.trim().toLocaleLowerCase("id-ID");
  const filtered = partners.filter((item) => {
    const matchesQuery =
      `${item.name} ${item.cooperation_type ?? ""} ${item.description ?? ""} ${item.notes ?? ""}`
        .toLocaleLowerCase("id-ID")
        .includes(query);
    const level = (item.description || "Nasional").trim();
    return matchesQuery && (!levelFilter || level === levelFilter);
  });
  const pager = usePagination(filtered, 15);

  return (
    <PublicPageShell
      portal={portal}
      title="Mitra Kerja Sama"
      summary="Daftar institusi, lembaga, dan instansi yang menjalin kerja sama tridharma perguruan tinggi dengan Fakultas Hukum Universitas Muhammadiyah Kendari."
      icon={Handshake}
      heroVisual="https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1280&q=75"
      currentPath="/mitra"
    >
      <div className="space-y-6">
        {partners.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-3.5 shadow-xs">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Cari mitra"
                  placeholder="Cari nama mitra, kerja sama, atau implementasi…"
                  className="h-9 pl-9 text-sm"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    pager.setPage(1);
                  }}
                />
              </div>
              <select
                aria-label="Filter tingkat mitra"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:w-44"
                value={levelFilter}
                onChange={(event) => {
                  setLevelFilter(event.target.value);
                  pager.setPage(1);
                }}
              >
                <option value="">Semua tingkat</option>
                <option value="Internasional">Internasional</option>
                <option value="Nasional">Nasional</option>
                <option value="Lokal">Lokal</option>
              </select>
            </div>
            <p role="status" className="text-xs font-medium text-muted-foreground">
              Menampilkan {pager.pageItems.length} dari {filtered.length} mitra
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
              <table className="w-full min-w-[920px] table-auto border-collapse font-poppins text-[11px] font-normal leading-[1.6] [overflow-wrap:break-word]">
                <thead className="portal-gradient text-primary-foreground">
                  <tr>
                    <th className="w-12 whitespace-nowrap px-3 py-3 text-center font-normal">No</th>
                    <th className="w-20 whitespace-nowrap px-3 py-3 text-center font-normal">
                      Logo
                    </th>
                    <th className="min-w-[200px] whitespace-nowrap px-4 py-3 text-left font-normal">
                      Nama Instansi
                    </th>
                    <th className="min-w-[160px] whitespace-nowrap px-4 py-3 text-left font-normal">
                      Jenis Kerja Sama
                    </th>
                    <th className="w-32 whitespace-nowrap px-4 py-3 text-center font-normal">
                      Tingkat
                    </th>
                    <th className="min-w-[260px] whitespace-nowrap px-4 py-3 text-left font-normal">
                      Implementasi
                    </th>
                    <th className="w-32 whitespace-nowrap px-4 py-3 text-center font-normal">
                      Dokumen SK
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pager.pageItems.map((p, i) => (
                    <tr
                      key={p.id}
                      className="transition-colors odd:bg-background even:bg-muted/20 hover:bg-muted/40"
                    >
                      <td className="px-3 py-3.5 text-center align-middle font-normal text-muted-foreground">
                        {(pager.page - 1) * pager.pageSize + i + 1}
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <div className="flex justify-center">
                          {p.logo_url ? (
                            <img
                              key={p.logo_url}
                              src={p.logo_url}
                              alt={`Logo ${p.name}`}
                              loading="lazy"
                              decoding="async"
                              className="size-10 shrink-0 rounded-md border bg-background object-contain p-0.5"
                            />
                          ) : (
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                              <Building2 className="size-4" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="min-w-[200px] px-4 py-3.5 align-middle">
                        <div className="space-y-1">
                          <p className="font-normal text-foreground">{p.name}</p>
                          {p.website_url && (
                            <a
                              href={p.website_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-normal text-primary hover:underline"
                            >
                              Situs web <ExternalLink className="size-3 shrink-0" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="min-w-[160px] px-4 py-3.5 align-middle text-foreground">
                        {p.cooperation_type || "—"}
                      </td>
                      <td className="px-4 py-3.5 text-center align-middle">
                        <span className="inline-block whitespace-nowrap rounded-full bg-campus-gold/20 px-3 py-1 text-[11px] font-normal text-foreground">
                          {p.description || "Nasional"}
                        </span>
                      </td>
                      <td className="min-w-[260px] max-w-[380px] px-4 py-3.5 align-middle font-normal text-muted-foreground">
                        <p className="line-clamp-3 leading-relaxed">{p.notes || "—"}</p>
                      </td>
                      <td className="px-4 py-3.5 text-center align-middle">
                        {p.sk_document_url ? (
                          <a
                            href={p.sk_document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/30 px-3 py-1 text-[11px] font-normal text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                          >
                            <FileText className="size-3 shrink-0" /> Lihat SK
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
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
