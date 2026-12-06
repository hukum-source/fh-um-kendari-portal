import type { PublicNavigationItem } from "./portal.functions";

export type NavigationNode = {
  item: PublicNavigationItem;
  children: NavigationNode[];
};

export const PUBLIC_INVENTORY_NAV_ITEM: PublicNavigationItem = {
  id: "10000000-0000-4000-8000-000000000099",
  parent_id: null,
  label: "Inventaris",
  target_type: "module",
  target_url: "/inventaris",
  page_slug: "inventaris",
  sort_order: 6,
};

export const INVENTORY_NAV_SEED_KEY = "inventory_nav_seeded";

export function hasInventoryNavigationItem(
  items: ReadonlyArray<Pick<PublicNavigationItem, "target_url" | "page_slug">>,
): boolean {
  return items.some((item) => {
    const url = item.target_url?.replace(/\/+$/, "");
    return url === "/inventaris" || item.page_slug === "inventaris";
  });
}

export const DEFAULT_PUBLIC_NAVIGATION: PublicNavigationItem[] = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    parent_id: null,
    label: "Beranda",
    target_type: "internal",
    target_url: "/",
    page_slug: null,
    sort_order: 0,
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    parent_id: null,
    label: "Profil Fakultas",
    target_type: "submenu",
    target_url: null,
    page_slug: null,
    sort_order: 1,
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    parent_id: null,
    label: "Program Studi",
    target_type: "submenu",
    target_url: null,
    page_slug: null,
    sort_order: 2,
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    parent_id: null,
    label: "SDM",
    target_type: "submenu",
    target_url: null,
    page_slug: null,
    sort_order: 3,
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    parent_id: null,
    label: "Kemitraan",
    target_type: "page",
    target_url: "/laman/kemitraan",
    page_slug: "kemitraan",
    sort_order: 4,
  },
  {
    id: "10000000-0000-4000-8000-000000000006",
    parent_id: null,
    label: "Berita & Agenda",
    target_type: "submenu",
    target_url: null,
    page_slug: null,
    sort_order: 5,
  },
  PUBLIC_INVENTORY_NAV_ITEM,
  {
    id: "10000000-0000-4000-8000-000000000007",
    parent_id: null,
    label: "Layanan",
    target_type: "submenu",
    target_url: null,
    page_slug: null,
    sort_order: 7,
  },
  {
    id: "10000000-0000-4000-8000-000000000008",
    parent_id: "10000000-0000-4000-8000-000000000002",
    label: "Sejarah",
    target_type: "page",
    target_url: "/laman/sejarah",
    page_slug: "sejarah",
    sort_order: 0,
  },
  {
    id: "10000000-0000-4000-8000-000000000009",
    parent_id: "10000000-0000-4000-8000-000000000002",
    label: "Visi dan Misi",
    target_type: "page",
    target_url: "/laman/visi-dan-misi",
    page_slug: "visi-dan-misi",
    sort_order: 1,
  },
  {
    id: "10000000-0000-4000-8000-00000000000a",
    parent_id: "10000000-0000-4000-8000-000000000002",
    label: "Struktur Organisasi",
    target_type: "page",
    target_url: "/laman/struktur-organisasi",
    page_slug: "struktur-organisasi",
    sort_order: 2,
  },
  {
    id: "10000000-0000-4000-8000-00000000000b",
    parent_id: "10000000-0000-4000-8000-000000000002",
    label: "Sambutan Dekan",
    target_type: "page",
    target_url: "/laman/sambutan-dekan",
    page_slug: "sambutan-dekan",
    sort_order: 3,
  },
  {
    id: "10000000-0000-4000-8000-00000000000c",
    parent_id: "10000000-0000-4000-8000-000000000003",
    label: "Profil Prodi S1",
    target_type: "page",
    target_url: "/laman/profil-prodi-s1",
    page_slug: "profil-prodi-s1",
    sort_order: 0,
  },
  {
    id: "10000000-0000-4000-8000-00000000000d",
    parent_id: "10000000-0000-4000-8000-000000000003",
    label: "Profil Prodi S2",
    target_type: "page",
    target_url: "/laman/profil-prodi-s2",
    page_slug: "profil-prodi-s2",
    sort_order: 1,
  },
  {
    id: "10000000-0000-4000-8000-00000000000e",
    parent_id: "10000000-0000-4000-8000-000000000004",
    label: "Daftar Dosen",
    target_type: "module",
    target_url: "/dosen",
    page_slug: "daftar-dosen",
    sort_order: 0,
  },
  {
    id: "10000000-0000-4000-8000-00000000000f",
    parent_id: "10000000-0000-4000-8000-000000000004",
    label: "Daftar Tenaga Kependidikan",
    target_type: "module",
    target_url: "/tendik",
    page_slug: "daftar-tenaga-kependidikan",
    sort_order: 1,
  },
  {
    id: "10000000-0000-4000-8000-000000000010",
    parent_id: "10000000-0000-4000-8000-000000000006",
    label: "Arsip Berita",
    target_type: "module",
    target_url: "/berita",
    page_slug: "arsip-berita",
    sort_order: 0,
  },
  {
    id: "10000000-0000-4000-8000-000000000011",
    parent_id: "10000000-0000-4000-8000-000000000006",
    label: "Daftar Agenda",
    target_type: "module",
    target_url: "/agenda",
    page_slug: "daftar-agenda",
    sort_order: 1,
  },
  {
    id: "10000000-0000-4000-8000-000000000012",
    parent_id: "10000000-0000-4000-8000-000000000007",
    label: "Pengajuan Judul Skripsi",
    target_type: "service",
    target_url: "/layanan/judul-skripsi",
    page_slug: "pengajuan-judul-skripsi",
    sort_order: 0,
  },
  {
    id: "10000000-0000-4000-8000-000000000013",
    parent_id: "10000000-0000-4000-8000-000000000007",
    label: "Pengajuan Cek Plagiasi",
    target_type: "service",
    target_url: "/layanan/cek-plagiasi",
    page_slug: "pengajuan-cek-plagiasi",
    sort_order: 1,
  },
  {
    id: "10000000-0000-4000-8000-000000000014",
    parent_id: "10000000-0000-4000-8000-000000000007",
    label: "Validasi Jurnal",
    target_type: "service",
    target_url: "/layanan/validasi-jurnal",
    page_slug: "validasi-jurnal",
    sort_order: 2,
  },
];

export function getPageSlugAliases(slug: string): string[] {
  const normalized = slug.trim().toLowerCase();
  if (normalized === "visi-misi") return ["visi-misi", "visi-dan-misi"];
  if (normalized === "visi-dan-misi") return ["visi-dan-misi", "visi-misi"];
  return [normalized];
}

export function isMatchingPageSlug(
  itemSlug: string | null | undefined,
  currentSlug?: string,
): boolean {
  if (!itemSlug || !currentSlug) return false;
  const aliases = getPageSlugAliases(currentSlug);
  return aliases.includes(itemSlug.trim().toLowerCase());
}

export function ensurePublicInventoryNavigation(
  items: PublicNavigationItem[],
): PublicNavigationItem[] {
  if (hasInventoryNavigationItem(items)) return items;

  const servicesRoot = items.find(
    (item) => item.parent_id === null && item.label.trim().toLocaleLowerCase("id-ID") === "layanan",
  );
  const maxRootOrder = items
    .filter((item) => item.parent_id === null)
    .reduce((max, item) => Math.max(max, Math.round(item.sort_order)), -1);

  return [
    ...items,
    {
      ...PUBLIC_INVENTORY_NAV_ITEM,
      sort_order: servicesRoot ? Math.round(servicesRoot.sort_order) : maxRootOrder + 1,
    },
  ];
}

export function buildNavigationTree(items: PublicNavigationItem[]): NavigationNode[] {
  // Hide the retired online exam-registration destination from public navigation.
  const visibleItems = items.filter(
    (item) =>
      item.target_url !== "/layanan/pendaftaran-ujian" &&
      item.target_url !== "/layanan/pendaftaran-ujian/" &&
      item.label.trim().toLocaleLowerCase("id-ID") !== "pendaftaran ujian",
  );
  const nodes = visibleItems.map((item) => ({ item, children: [] as NavigationNode[] }));
  const byId = new Map(nodes.map((node) => [node.item.id, node]));
  const roots: NavigationNode[] = [];
  for (const node of nodes) {
    if (node.item.parent_id) {
      const parent = byId.get(node.item.parent_id);
      if (parent) parent.children.push(node);
      else roots.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNodes = (siblings: NavigationNode[]) => {
    siblings.sort(
      (first, second) =>
        first.item.sort_order - second.item.sort_order ||
        first.item.label.localeCompare(second.item.label, "id-ID"),
    );
    for (const sibling of siblings) sortNodes(sibling.children);
  };
  sortNodes(roots);
  return roots;
}

export function navigationEntries(
  nodes: NavigationNode[],
  parent = "",
): Array<{ item: PublicNavigationItem; category: string }> {
  return nodes.flatMap((node) =>
    node.children.length > 0
      ? navigationEntries(
          node.children,
          parent ? `${parent} / ${node.item.label}` : node.item.label,
        )
      : node.item.target_type !== "submenu"
        ? [{ item: node.item, category: parent }]
        : [],
  );
}
