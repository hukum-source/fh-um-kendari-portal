import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  LayoutGrid,
  LayoutList,
  MapPin,
  Package,
  Rows3,
  Search,
  Table2,
  UserCheck,
  Wrench,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { PaginationBar, usePagination } from "@/components/paged-list";
import {
  INVENTORY_CONDITION_LABELS,
  INVENTORY_OWNERSHIP_LABELS,
  INVENTORY_STATUS_LABELS,
  publicInventoryPhotoUrl,
  type InventoryCondition,
  type PublicInventoryItem,
} from "@/lib/inventory-rules";

export type PublicInventoryViewMode = "card" | "tiles" | "table" | "detail";

export type PublicInventoryUnitSummary = {
  id: string;
  code: string;
  name: string;
};

function conditionDotClass(item: PublicInventoryItem): string {
  if (item.condition === "lost" || item.condition === "major_damage") {
    return "bg-destructive";
  }
  if (item.condition === "minor_damage" || item.operational_status === "in_repair") {
    return "bg-amber-500";
  }
  return "bg-emerald-600";
}

function getCoverPhotoUrl(item: PublicInventoryItem): string | null {
  const coverPhoto = item.photos.find((p) => p.side === "front") ?? item.photos[0] ?? null;
  return coverPhoto ? publicInventoryPhotoUrl(coverPhoto, item.public_token) : null;
}

function InventoryThumbnail({
  item,
  className,
  iconClassName = "size-10 text-primary/35",
  showEmptyLabel = false,
}: {
  item: PublicInventoryItem;
  className: string;
  iconClassName?: string;
  showEmptyLabel?: boolean;
}) {
  const [imgBroken, setImgBroken] = useState(false);
  const rawUrl = getCoverPhotoUrl(item);

  useEffect(() => {
    setImgBroken(false);
  }, [rawUrl]);

  const photoUrl = rawUrl && !imgBroken ? rawUrl : null;

  if (photoUrl) {
    return (
      <img
        key={photoUrl}
        src={photoUrl}
        alt={item.name}
        loading="lazy"
        decoding="async"
        onError={() => setImgBroken(true)}
        className={className}
      />
    );
  }

  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground/60">
      <Package aria-hidden="true" className={iconClassName} />
      {showEmptyLabel && <span className="text-[11px] font-medium">Foto belum tersedia</span>}
    </div>
  );
}

function InventoryAssetCard({ item }: { item: PublicInventoryItem }) {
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
        <InventoryThumbnail
          item={item}
          className="size-full object-cover transition-transform duration-300 hover:scale-105"
          showEmptyLabel
        />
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

function InventoryCompactTile({ item }: { item: PublicInventoryItem }) {
  const locationText = [item.building_name, item.room_name].filter(Boolean).join(" · ") || "—";
  const brandModel = [item.brand, item.model].filter(Boolean).join(" · ");

  return (
    <article className="portal-card flex items-stretch overflow-hidden bg-card">
      <Link
        to="/inventaris/$token"
        params={{ token: item.public_token }}
        className="block w-24 shrink-0 overflow-hidden border-r bg-muted/50 sm:w-28"
      >
        <InventoryThumbnail
          item={item}
          className="size-full object-cover transition-transform duration-300 hover:scale-105"
          iconClassName="size-7 text-primary/35"
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-3.5">
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate font-mono font-semibold text-foreground">
              {item.inventory_code}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${conditionDotClass(item)}`}
              />
              <span className="font-medium text-foreground">
                {INVENTORY_CONDITION_LABELS[item.condition]}
              </span>
            </span>
          </div>

          <h2 className="mt-1 line-clamp-1 text-sm font-bold text-foreground">
            <Link
              to="/inventaris/$token"
              params={{ token: item.public_token }}
              className="transition-colors hover:text-primary"
            >
              {item.name}
            </Link>
          </h2>

          <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
            {item.category}
            {brandModel ? ` · ${brandModel}` : ""}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t pt-2 text-[11px]">
          <span className="truncate text-muted-foreground">
            {item.owner_unit_code} · {locationText}
          </span>
          <Link
            to="/inventaris/$token"
            params={{ token: item.public_token }}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline"
          >
            Detail & QR <ArrowRight aria-hidden="true" className="size-3" />
          </Link>
        </div>
      </div>
    </article>
  );
}

function InventoryDetailCard({ item }: { item: PublicInventoryItem }) {
  const locationText =
    [item.building_name, item.floor_name, item.room_name].filter(Boolean).join(" · ") || "—";
  const brandModel = [item.brand, item.model].filter(Boolean).join(" · ");

  return (
    <article className="portal-card flex flex-col overflow-hidden bg-card sm:flex-row">
      <Link
        to="/inventaris/$token"
        params={{ token: item.public_token }}
        className="block aspect-[4/3] shrink-0 overflow-hidden border-b bg-muted/50 sm:aspect-auto sm:w-56 sm:border-b-0 sm:border-r"
      >
        <InventoryThumbnail
          item={item}
          className="size-full object-cover transition-transform duration-300 hover:scale-105"
          showEmptyLabel
        />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col justify-between p-4 sm:p-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <span className="font-mono font-semibold text-foreground">{item.inventory_code}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">Tahun {item.purchase_year}</span>
              {item.serial_number && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>No. Seri {item.serial_number}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{INVENTORY_OWNERSHIP_LABELS[item.ownership_type]}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-full ${conditionDotClass(item)}`}
              />
              <span className="font-semibold text-foreground">
                {INVENTORY_CONDITION_LABELS[item.condition]}
              </span>
              <span className="text-muted-foreground">
                · {INVENTORY_STATUS_LABELS[item.operational_status]}
              </span>
            </div>
          </div>

          <h2 className="mt-2 text-base font-bold leading-snug text-foreground sm:text-lg">
            <Link
              to="/inventaris/$token"
              params={{ token: item.public_token }}
              className="transition-colors hover:text-primary"
            >
              {item.name}
            </Link>
          </h2>

          <p className="mt-0.5 text-xs text-muted-foreground">
            {item.category}
            {brandModel ? ` · ${brandModel}` : ""}
          </p>

          <dl className="mt-3 grid gap-2 border-t pt-3 text-xs sm:grid-cols-3">
            <div className="flex items-start gap-2 text-muted-foreground">
              <Building2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">Unit pemilik</dt>
                <dd className="truncate font-medium text-foreground">{item.owner_unit_name}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2 text-muted-foreground">
              <MapPin aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">Lokasi</dt>
                <dd className="line-clamp-1 font-medium text-foreground">{locationText}</dd>
              </div>
            </div>
            <div className="flex items-start gap-2 text-muted-foreground">
              <UserCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <div className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">Penanggung jawab</dt>
                <dd className="truncate font-medium text-foreground">{item.responsible_name}</dd>
              </div>
            </div>
          </dl>

          {item.public_notes && (
            <p className="mt-2.5 line-clamp-2 text-xs text-muted-foreground">{item.public_notes}</p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground tabular-nums">
            <Camera aria-hidden="true" className="size-3.5 text-primary/70" />
            {item.photos.length}/6 dokumentasi foto
          </span>
          <Link
            to="/inventaris/$token"
            params={{ token: item.public_token }}
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
          >
            Detail & QR <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

function InventoryTableGrid({ items }: { items: PublicInventoryItem[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] border-collapse text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <th className="px-4 py-3">Barang</th>
              <th className="px-3 py-3">Kode &amp; Tahun</th>
              <th className="px-3 py-3">Unit &amp; Lokasi</th>
              <th className="px-3 py-3">Penanggung Jawab</th>
              <th className="px-3 py-3">Kondisi &amp; Status</th>
              <th className="px-3 py-3 text-center">Foto</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {items.map((item) => {
              const locationText =
                [item.building_name, item.floor_name, item.room_name].filter(Boolean).join(" · ") ||
                "—";
              const brandModel = [item.brand, item.model].filter(Boolean).join(" · ");

              return (
                <tr key={item.id} className="transition-colors hover:bg-muted/25">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Link
                        to="/inventaris/$token"
                        params={{ token: item.public_token }}
                        className="block size-11 shrink-0 overflow-hidden rounded-lg border bg-muted/50"
                      >
                        <InventoryThumbnail
                          item={item}
                          className="size-full object-cover"
                          iconClassName="size-5 text-primary/40"
                        />
                      </Link>
                      <div className="min-w-0">
                        <Link
                          to="/inventaris/$token"
                          params={{ token: item.public_token }}
                          className="line-clamp-1 font-semibold text-foreground transition-colors hover:text-primary"
                        >
                          {item.name}
                        </Link>
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                          {item.category}
                          {brandModel ? ` · ${brandModel}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <p className="font-mono font-semibold text-foreground">{item.inventory_code}</p>
                    <p className="text-muted-foreground tabular-nums">Tahun {item.purchase_year}</p>
                  </td>
                  <td className="px-3 py-3 text-xs">
                    <p className="font-medium text-foreground">{item.owner_unit_name}</p>
                    <p className="line-clamp-1 text-muted-foreground">{locationText}</p>
                  </td>
                  <td className="px-3 py-3 text-xs text-foreground">{item.responsible_name}</td>
                  <td className="px-3 py-3 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`size-2 shrink-0 rounded-full ${conditionDotClass(item)}`}
                      />
                      <span className="font-medium text-foreground">
                        {INVENTORY_CONDITION_LABELS[item.condition]}
                      </span>
                    </div>
                    <p className="pl-4 text-muted-foreground">
                      {INVENTORY_STATUS_LABELS[item.operational_status]}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-center text-xs text-muted-foreground tabular-nums">
                    {item.photos.length}/6
                  </td>
                  <td className="px-4 py-3 text-right text-xs">
                    <Link
                      to="/inventaris/$token"
                      params={{ token: item.public_token }}
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      Detail & QR <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PublicInventoryCatalog({
  items,
  units,
  error,
}: {
  items: PublicInventoryItem[];
  units: PublicInventoryUnitSummary[];
  error?: string | null;
}) {
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [conditionFilter, setConditionFilter] = useState<"" | InventoryCondition>("");
  const [viewMode, setViewMode] = useState<PublicInventoryViewMode>("card");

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

  const viewOptions: Array<{
    key: PublicInventoryViewMode;
    label: string;
    icon: typeof LayoutGrid;
  }> = [
    { key: "card", label: "Card", icon: LayoutGrid },
    { key: "tiles", label: "Tiles", icon: Rows3 },
    { key: "table", label: "Tabel", icon: Table2 },
    { key: "detail", label: "Detail", icon: LayoutList },
  ];

  return (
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

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Pilih tampilan inventaris"
              className="inline-flex items-center gap-1 rounded-lg border bg-muted/40 p-1"
            >
              {viewOptions.map(({ key, label, icon: Icon }) => {
                const active = viewMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(key)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <p role="status" className="text-xs font-medium text-muted-foreground tabular-nums">
              Menampilkan {pager.pageItems.length} dari {filtered.length} barang
            </p>
          </div>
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

      {pager.pageItems.length > 0 && viewMode === "card" && (
        <div
          data-testid="public-inventory-card-view"
          className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
        >
          {pager.pageItems.map((item) => (
            <InventoryAssetCard key={item.id} item={item} />
          ))}
        </div>
      )}

      {pager.pageItems.length > 0 && viewMode === "tiles" && (
        <div data-testid="public-inventory-tiles-view" className="grid gap-3.5 sm:grid-cols-2">
          {pager.pageItems.map((item) => (
            <InventoryCompactTile key={item.id} item={item} />
          ))}
        </div>
      )}

      {pager.pageItems.length > 0 && viewMode === "table" && (
        <div data-testid="public-inventory-table-view">
          <InventoryTableGrid items={pager.pageItems} />
        </div>
      )}

      {pager.pageItems.length > 0 && viewMode === "detail" && (
        <div data-testid="public-inventory-detail-view" className="space-y-4">
          {pager.pageItems.map((item) => (
            <InventoryDetailCard key={item.id} item={item} />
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
  );
}
