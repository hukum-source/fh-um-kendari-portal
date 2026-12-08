import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { PublicInventoryCatalog } from "@/components/public-inventory-catalog";
import { PublicPageShell } from "@/components/public-page-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { listPublicInventory } from "@/lib/inventory.functions";
import { useRealtimePortalSync } from "@/hooks/use-realtime-news";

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

function PublicInventoryPage() {
  const { portal, items, units, error } = Route.useLoaderData();
  const router = useRouter();
  useRealtimePortalSync(
    () => {
      void router.invalidate();
    },
    { tables: ["inventory_items", "inventory_item_photos"], pollIntervalMs: 15_000 },
  );

  return (
    <PublicPageShell
      portal={portal}
      title="Inventaris Barang"
      summary="Informasi aset dan barang inventaris resmi Fakultas Hukum Universitas Muhammadiyah Kendari, mencakup kode aset, lokasi, kondisi, serta dokumentasi enam sisi."
      icon={Package}
      heroVisual="https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1280&q=75"
      currentPath="/inventaris"
    >
      <PublicInventoryCatalog items={items} units={units} error={error} />
    </PublicPageShell>
  );
}
