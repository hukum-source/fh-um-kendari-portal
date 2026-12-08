import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
  Archive,
  BadgeCheck,
  Building2,
  Camera,
  Package,
  ShieldAlert,
  UserCheck,
  Wrench,
} from "lucide-react";
import { PortalShell } from "@/components/portal-shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getPublicPortal } from "@/lib/portal.functions";
import { getPublicInventoryItem } from "@/lib/inventory.functions";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";
import {
  INVENTORY_CONDITION_LABELS,
  INVENTORY_OWNERSHIP_LABELS,
  INVENTORY_PHOTO_SIDES,
  INVENTORY_STATUS_LABELS,
  publicInventoryPhotoUrl,
  type InventoryPhotoSide,
} from "@/lib/inventory-rules";

export const Route = createFileRoute("/inventaris/$token")({
  loader: async ({ params }) => {
    const token = params.token.trim().toLowerCase();
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      /^[a-f0-9]{32}$/.test(token)
        ? getPublicInventoryItem({ data: { token } })
        : Promise.resolve({ item: null, error: null }),
    ]);
    return { portal, ...result };
  },
  head: ({ loaderData }) => {
    const itemName = loaderData?.item?.name;
    const title = itemName
      ? `${itemName} (${loaderData.item?.inventory_code}) | Inventaris FH UM Kendari`
      : "Detail Barang Inventaris | FH UM Kendari";
    const description = itemName
      ? `Informasi resmi aset inventaris ${itemName} (${loaderData.item?.inventory_code}) pada Portal Fakultas Hukum UM Kendari.`
      : "Verifikasi dan informasi resmi barang inventaris Universitas Muhammadiyah Kendari.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  errorComponent: () => (
    <p className="p-10 text-center">Informasi inventaris belum dapat dimuat. Muat ulang halaman.</p>
  ),
  notFoundComponent: () => <p className="p-10 text-center">Halaman inventaris tidak ditemukan.</p>,
  component: PublicInventoryDetailPage,
});

function formatDateTime(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(d) + " WITA"
  );
}

function formatDateOnly(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(d);
}

function PublicInventoryDetailPage() {
  const { portal, item, error } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["inventory_items", "inventory_item_photos"], pollIntervalMs: 15_000 },
  );
  const [previewSide, setPreviewSide] = useState<{
    id: string;
    src: string;
    label: string;
    caption: string;
    documentedAt: string;
  } | null>(null);

  const photoBySide = new Map<InventoryPhotoSide, NonNullable<typeof item>["photos"][number]>(
    (item?.photos ?? []).map((p) => [p.side, p]),
  );

  const isDisposedOrArchived = Boolean(
    item &&
    (item.is_archived ||
      item.operational_status === "archived" ||
      item.operational_status === "disposed"),
  );
  const isLost = item?.condition === "lost";

  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-4xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            Sistem Informasi Inventaris Barang Kampus
          </p>
          {item && (
            <span className="font-mono text-xs font-semibold text-muted-foreground">
              Kode: {item.inventory_code}
            </span>
          )}
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-foreground sm:text-3xl">
          {item ? item.name : "Verifikasi Aset Inventaris"}
        </h1>

        <div
          className={`mt-5 rounded-xl border p-5 ${
            !item || error
              ? "border-destructive/40 bg-destructive/5"
              : isDisposedOrArchived || isLost
                ? "border-amber-500/40 bg-amber-500/10"
                : "border-emerald-500/35 bg-emerald-500/10"
          }`}
        >
          <div className="flex items-start gap-3">
            {!item || error ? (
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-destructive" />
            ) : isDisposedOrArchived ? (
              <Archive aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-amber-600" />
            ) : isLost || item.operational_status === "in_repair" ? (
              <Wrench aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-amber-600" />
            ) : (
              <BadgeCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-emerald-600" />
            )}
            <div className="space-y-1">
              <p className="font-bold text-foreground">
                {error
                  ? error
                  : !item
                    ? "Barang inventaris tidak ditemukan atau kode QR tidak valid."
                    : item.operational_status === "disposed"
                      ? "Aset ini berstatus Dihapuskan dari inventaris aktif."
                      : item.is_archived || item.operational_status === "archived"
                        ? "Aset ini berstatus Diarsipkan."
                        : item.condition === "lost"
                          ? "Aset ini tercatat Hilang."
                          : "Aset tercatat sah pada Sistem Informasi Inventaris Kampus."}
              </p>
              {item && (
                <p className="text-xs text-muted-foreground">
                  Kondisi: {INVENTORY_CONDITION_LABELS[item.condition]} · Status:{" "}
                  {INVENTORY_STATUS_LABELS[item.operational_status]} · Pembaruan terakhir:{" "}
                  {formatDateTime(item.updated_at)}
                </p>
              )}
            </div>
          </div>
        </div>

        {item && (
          <div className="mt-6 space-y-6">
            <section className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border bg-card p-5">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Package aria-hidden="true" className="size-4 text-primary" />
                  <h2 className="font-bold text-foreground">Identitas & Kondisi Barang</h2>
                </div>
                <dl className="mt-4 grid grid-cols-[8.5rem_minmax(0,1fr)] gap-y-2.5 gap-x-3 text-sm">
                  <dt className="text-muted-foreground">Kode Inventaris</dt>
                  <dd className="font-mono font-semibold text-foreground">{item.inventory_code}</dd>

                  <dt className="text-muted-foreground">Kategori</dt>
                  <dd className="text-foreground">{item.category}</dd>

                  <dt className="text-muted-foreground">Merek / Model</dt>
                  <dd className="text-foreground">
                    {[item.brand, item.model].filter(Boolean).join(" · ") || "-"}
                  </dd>

                  {item.serial_number && (
                    <>
                      <dt className="text-muted-foreground">Nomor Seri</dt>
                      <dd className="font-mono text-foreground">{item.serial_number}</dd>
                    </>
                  )}

                  <dt className="text-muted-foreground">Tahun Pembelian</dt>
                  <dd className="tabular-nums text-foreground">{item.purchase_year}</dd>

                  <dt className="text-muted-foreground">Kondisi Terkini</dt>
                  <dd className="font-semibold text-foreground">
                    {INVENTORY_CONDITION_LABELS[item.condition]}
                  </dd>

                  <dt className="text-muted-foreground">Status Operasional</dt>
                  <dd className="font-semibold text-foreground">
                    {INVENTORY_STATUS_LABELS[item.operational_status]}
                  </dd>
                </dl>
              </div>

              <div className="rounded-xl border bg-card p-5">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Building2 aria-hidden="true" className="size-4 text-primary" />
                  <h2 className="font-bold text-foreground">
                    Kepemilikan, Lokasi & Penanggung Jawab
                  </h2>
                </div>
                <dl className="mt-4 grid grid-cols-[8.5rem_minmax(0,1fr)] gap-y-2.5 gap-x-3 text-sm">
                  <dt className="text-muted-foreground">Kepemilikan</dt>
                  <dd className="text-foreground">
                    {INVENTORY_OWNERSHIP_LABELS[item.ownership_type]}
                  </dd>

                  <dt className="text-muted-foreground">Unit Pemilik</dt>
                  <dd className="text-foreground">
                    {item.owner_unit_name} ({item.owner_unit_code})
                  </dd>

                  <dt className="text-muted-foreground">Gedung</dt>
                  <dd className="text-foreground">{item.building_name || "-"}</dd>

                  <dt className="text-muted-foreground">Lantai / Ruangan</dt>
                  <dd className="text-foreground">
                    {[item.floor_name, item.room_name].filter(Boolean).join(" · ") || "-"}
                  </dd>

                  <dt className="text-muted-foreground">Penanggung Jawab</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-foreground">
                    <UserCheck aria-hidden="true" className="size-4 shrink-0 text-primary" />
                    <span>{item.responsible_name}</span>
                  </dd>

                  {item.public_notes && (
                    <>
                      <dt className="text-muted-foreground">Catatan Kondisi</dt>
                      <dd className="whitespace-pre-wrap text-foreground">{item.public_notes}</dd>
                    </>
                  )}
                </dl>
              </div>
            </section>

            <section className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div className="flex items-center gap-2">
                  <Camera aria-hidden="true" className="size-4 text-primary" />
                  <h2 className="font-bold text-foreground">Dokumentasi Foto Enam Sisi</h2>
                </div>
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {item.photos.length}/6 sisi terdokumentasi
                </span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {INVENTORY_PHOTO_SIDES.map((slot) => {
                  const photo = photoBySide.get(slot.side);
                  const photoSrc = photo ? publicInventoryPhotoUrl(photo, item.public_token) : null;

                  return (
                    <article
                      key={slot.side}
                      className="flex flex-col overflow-hidden rounded-lg border bg-background"
                    >
                      <div className="flex items-center justify-between border-b px-3 py-2 text-xs">
                        <span className="font-semibold text-foreground">{slot.label}</span>
                        <span className="text-muted-foreground">
                          {photo ? formatDateOnly(photo.documented_at) : "Belum ada"}
                        </span>
                      </div>
                      {photo && photoSrc ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewSide({
                              id: photo.id,
                              src: photoSrc,
                              label: slot.label,
                              caption: photo.caption,
                              documentedAt: photo.documented_at,
                            })
                          }
                          className="group relative aspect-4/3 w-full overflow-hidden bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <img
                            key={photoSrc}
                            src={photoSrc}
                            alt={`${slot.label} ${item.name}`}
                            loading="lazy"
                            decoding="async"
                            className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                          />
                        </button>
                      ) : (
                        <div className="flex aspect-4/3 items-center justify-center bg-muted/40 px-4 text-center text-xs text-muted-foreground">
                          Foto {slot.label.toLowerCase()} belum diunggah
                        </div>
                      )}
                      {photo?.caption && (
                        <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                          {photo.caption}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        <Dialog open={Boolean(previewSide)} onOpenChange={(open) => !open && setPreviewSide(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {previewSide?.label} — {item?.name}
              </DialogTitle>
              <DialogDescription>
                {previewSide?.caption || "Dokumentasi visual aset inventaris"} · Tanggal:{" "}
                {formatDateOnly(previewSide?.documentedAt)}
              </DialogDescription>
            </DialogHeader>
            {previewSide && item && (
              <div className="overflow-hidden rounded-lg border bg-muted">
                <img
                  key={previewSide.src}
                  src={previewSide.src}
                  alt={`${previewSide.label} ${item.name}`}
                  decoding="async"
                  className="max-h-[70dvh] w-full object-contain"
                />
              </div>
            )}
          </DialogContent>
        </Dialog>

        <div className="mt-6 flex flex-wrap items-center gap-5">
          <Link to="/inventaris" className="text-sm font-semibold text-primary hover:underline">
            ← Lihat daftar inventaris
          </Link>
          <Link to="/" className="text-sm font-semibold text-muted-foreground hover:text-primary">
            Beranda portal
          </Link>
        </div>
      </main>
    </PortalShell>
  );
}
