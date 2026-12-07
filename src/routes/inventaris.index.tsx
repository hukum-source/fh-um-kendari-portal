import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  MapPin,
  Package,
  Search,
  UserCheck,
  Wrench,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { PublicPageShell } from "@/components/public-page-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicInventory } from "@/lib/inventory.functions";
import {
  INVENTORY_CONDITION_LABELS,
  INVENTORY_STATUS_LABELS,
  type InventoryCondition,
  type PublicInventoryItem,
} from "@/lib/inventory-rules";

export const Route = createFileRoute("/inventaris/")({
  loader: async () => {
    const [portal, inventory] = await Promise.all([getPublicPortal(), listPublicInventory()]);
    return { portal, ...inventory };
  },
  head: () => ({
    meta: [
      { title: "Inventaris Barang | FH UM Kendari" },
      {
        name: "description",
        content:
          "Daftar resmi inventaris barang dan aset Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:title", content: "Inventaris Barang | FH UM Kendari" },
      {
        property: "og:description",
        content:
          "Informasi publik aset, kondisi, lokasi, dan dokumentasi barang inventaris Fakultas Hukum UM Kendari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: () => (
    <p className="p-10 text-center">Laman inventaris barang belum dapat dimuat.</p>
  ),
  component: PublicInventoryPage,
});

function conditionDotClass(item: PublicInventoryItem): string {
  if (item.condition === "lost" || item.condition === "major_damage") {
    return "bg-destructive";
  }
  if (item.condition === "minor_damage" || item.operational_status === "in_repair") {
    return "bg-amber-500";
  }
  return "bg-emerald-600";
}

function InventoryAssetCard({ item }: { item: PublicInventoryItem }) {
  const [imgBroken, setImgBroken] = useState(false);
  const coverPhoto = item.photos.find((p) => p.side === "front") ?? item.photos[0] ?? null;
  const photoUrl =
    coverPhoto && !imgBroken
      ? `/api/public/inventory-photo/${coverPhoto.id}?token=${encodeURIComponent(item.public_token)}`
      : null;

  const locationText =
    [item.building_name, item.floor_name, item.room_name].filter(Boolean).join(" · ") || "—";
  const brandModel = [item.brand, item.model].filter(Boolean).join(" · ");

  return (
    <article className="portal-card flex flex-col bg-card">
      <Link
        to="/inventaris/$token"
        params={{ token: item.public_token }}
        className="block aspect-[4/3] overflow-hidden border-b bg-muted/50"
      >
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={item.name}
            width={400}
            height={300}
            loading="lazy"
            decoding="async"
            onError={() => setImgBroken(true)}
            className="size-full object-cover transition-opacity duration-200 hover:opacity-90"
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground/60">
            <Package aria-hidden="true" className="size-10 text-primary/35" />
            <span className="text-[11px] font-medium">Foto belum tersedia</span>
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 border-b pb-2.5 text-[11px] text-muted-foreground">
          <span className="truncate font-mono font-semibold text-foreground">
            {item.inventory_code}
          </span>
          <span className="shrink-0 tabular-nums">Tahun {item.purchase_year}</span>
        </div>

        <h2 className="mt-3 line-clamp-2 text-base font-bold leading-snug text-foreground">
          <Link
            to="/inventaris/$token"
            params={{ token: item.public_token }}
            className="transition-colors hover:text-primary"
          >
            {item.name}
          </Link>
        </h2>

        <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
          {item.category}
          {brandModel ? ` · ${brandModel}` : ""}
        </p>

        <dl className="mt-4 space-y-2 border-t pt-3 text-xs">
          <div className="flex items-start gap-2 text-muted-foreground">
            <Building2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <div className="min-w-0">
              <dt className="sr-only">Unit pemilik</dt>
              <dd className="truncate text-foreground">{item.owner_unit_name}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2 text-muted-foreground">
            <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <div className="min-w-0">
              <dt className="sr-only">Lokasi</dt>
              <dd className="line-clamp-1">{locationText}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2 text-muted-foreground">
            <UserCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <div className="min-w-0">
              <dt className="sr-only">Penanggung jawab</dt>
              <dd className="truncate">{item.responsible_name}</dd>
            </div>
          </div>
        </dl>

        <div className="mt-4 flex items-center gap-2 border-t pt-3 text-xs">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${conditionDotClass(item)}`}
          />
          <span className="font-medium text-foreground">
            {INVENTORY_CONDITION_LABELS[item.condition]}
          </span>
          <span className="text-muted-foreground">
            · {INVENTORY_STATUS_LABELS[item.operational_status]}
          </span>
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between border-t bg-muted/20 px-4 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground tabular-nums">
          <Camera aria-hidden="true" className="size-3.5 text-primary/70" />
          {item.photos.length}/6 foto
        </span>
        <Link
          to="/inventaris/$token"
          params={{ token: item.public_token }}
          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
        >
          Detail & QR <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </article>
  );
}

function PublicInventoryPage() {
  const { portal, items, units, error } = Route.useLoaderData();
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [conditionFilter, setConditionFilter] = useState<"" | InventoryCondition>("");

  const availableUnits =
    units.length > 0
      ? units
      : Array.from(
          new Map(
            items.map((item) => [
              item.owner_unit_code,
              { id: item.owner_unit_code, code: item.owner_unit_code, name: item.owner_unit_name },
            ]),
          ).values(),
        );

  const query = search.trim().toLocaleLowerCase("id-ID");
  const filtered = items.filter((item) => {
    const matchesQuery =
      !query ||
      `${item.name} ${item.inventory_code} ${item.category} ${item.brand} ${item.model} ${item.building_name} ${item.room_name} ${item.responsible_name} ${item.owner_unit_name}`
        .toLocaleLowerCase("id-ID")
        .includes(query);
    const matchesUnit = !unitFilter || item.owner_unit_name === unitFilter;
    const matchesCondition = !conditionFilter || item.condition === conditionFilter;
    return matchesQuery && matchesUnit && matchesCondition;
  });

  const pager = usePagination(filtered, 12);

  const usableCount = items.filter(
    (item) => item.condition === "new" || item.condition === "good",
  ).length;
  const repairOrIssueCount = items.filter(
    (item) =>
      item.operational_status === "in_repair" ||
      item.condition === "minor_damage" ||
      item.condition === "major_damage" ||
      item.condition === "lost",
  ).length;
  const unitNamesCount = new Set(items.map((item) => item.owner_unit_name)).size;

  return (
    <PublicPageShell
      portal={portal}
      title="Inventaris Barang"
      summary="Informasi aset dan barang inventaris resmi Fakultas Hukum Universitas Muhammadiyah Kendari, mencakup kode aset, lokasi, kondisi, serta dokumentasi enam sisi."
      icon={Package}
      heroVisual="https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1920&q=95"
      currentPath="/inventaris"
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/25 bg-card px-5 py-4 text-sm text-muted-foreground shadow-sm"
          >
            {error}
          </div>
        )}

        {items.length > 0 && (
          <section
            aria-label="Ringkasan inventaris"
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          >
            <div className="rounded-2xl border bg-card p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Package aria-hidden="true" className="size-4 text-primary" />
                <span>Total Aset Aktif</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-foreground tabular-nums">
                {items.length}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <CheckCircle2 aria-hidden="true" className="size-4 text-emerald-600" />
                <span>Kondisi Baru / Baik</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-foreground tabular-nums">
                {usableCount}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Wrench aria-hidden="true" className="size-4 text-amber-600" />
                <span>Perbaikan / Catatan</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-foreground tabular-nums">
                {repairOrIssueCount}
              </p>
            </div>
            <div className="rounded-2xl border bg-card p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Building2 aria-hidden="true" className="size-4 text-primary" />
                <span>Unit Pemilik</span>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-foreground tabular-nums">
                {unitNamesCount}
              </p>
            </div>
          </section>
        )}

        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-3.5 shadow-xs">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-2.5 size-4 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label="Cari barang inventaris"
                  placeholder="Cari nama, kode, merek, atau ruangan…"
                  className="h-9 pl-9 text-sm"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    pager.setPage(1);
                  }}
                />
              </div>
              {availableUnits.length > 1 && (
                <select
                  aria-label="Filter unit pemilik"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:w-52"
                  value={unitFilter}
                  onChange={(event) => {
                    setUnitFilter(event.target.value);
                    pager.setPage(1);
                  }}
                >
                  <option value="">Semua unit pemilik</option>
                  {availableUnits.map((unit) => (
                    <option key={unit.id} value={unit.name}>
                      {unit.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Filter kondisi barang"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm sm:w-48"
                value={conditionFilter}
                onChange={(event) => {
                  setConditionFilter(event.target.value as "" | InventoryCondition);
                  pager.setPage(1);
                }}
              >
                <option value="">Semua kondisi</option>
                {(Object.keys(INVENTORY_CONDITION_LABELS) as InventoryCondition[]).map((key) => (
                  <option key={key} value={key}>
                    {INVENTORY_CONDITION_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>
            <p role="status" className="text-xs font-medium text-muted-foreground tabular-nums">
              Menampilkan {pager.pageItems.length} dari {filtered.length} barang
            </p>
          </div>
        )}

        {!error && items.length === 0 && (
          <div className="rounded-2xl border bg-card px-6 py-12 text-center shadow-sm">
            <Package aria-hidden="true" className="mx-auto size-10 text-primary/40" />
            <h2 className="mt-4 text-base font-bold text-foreground">
              Data inventaris publik belum tersedia
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada barang inventaris aktif yang terdata atau dipublikasikan saat ini.
            </p>
          </div>
        )}

        {!error && items.length > 0 && filtered.length === 0 && (
          <p className="rounded-2xl border bg-card px-6 py-8 text-center text-sm text-muted-foreground shadow-sm">
            Tidak ada barang inventaris yang sesuai dengan pencarian atau filter.
          </p>
        )}

        {pager.pageItems.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {pager.pageItems.map((item) => (
              <InventoryAssetCard key={item.id} item={item} />
            ))}
          </div>
        )}

        <PaginationBar
          {...pager}
          onPage={(page) => {
            pager.setPage(page);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          label="barang inventaris"
        />
      </div>
    </PublicPageShell>
  );
}
