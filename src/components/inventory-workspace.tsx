import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Building2,
  Camera,
  CheckCircle2,
  Database,
  Eye,
  FileSpreadsheet,
  LayoutGrid,
  LayoutList,
  Lock,
  MapPin,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Rows3,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { InventoryItemDetailDialog } from "@/components/inventory-item-detail-dialog";
import { confirmAction } from "@/components/confirm-dialog";
import { InventoryLabelPrinter } from "@/components/inventory-label-printer";
import { InventoryReportsPanel } from "@/components/inventory-reports-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { InventoryItemPhotoRow, InventoryItemRow } from "@/lib/inventory-database";
import {
  archiveInventoryItem,
  deleteInventoryPermission,
  deleteInventoryRoom,
  deleteInventoryUnit,
  createInventoryItem,
  getInventoryWorkspace,
  revokeInventoryPermission,
  saveInventoryPermission,
  saveInventoryRoom,
  saveInventoryUnit,
  updateInventoryItem,
  type InventoryWorkspaceData,
} from "@/lib/inventory.functions";
import {
  computeInventoryDashboardStats,
  generateInventoryCode,
  INVENTORY_CONDITION_LABELS,
  INVENTORY_OWNERSHIP_LABELS,
  INVENTORY_PERMISSION_ROLE_LABELS,
  INVENTORY_STATUS_LABELS,
  INVENTORY_UNIT_TYPE_LABELS,
  type InventoryCondition,
  type InventoryOperationalStatus,
  type InventoryOwnershipType,
  type InventoryPermissionRole,
} from "@/lib/inventory-rules";
import type { Letterhead } from "@/lib/letterhead";
import { getPrintableLetterhead } from "@/lib/letterhead.functions";

type WorkspaceTab = "overview" | "items" | "labels" | "reports" | "settings";
type InventoryItemViewMode = "card" | "tiles" | "table" | "detail";

function workspaceConditionDotClass(item: InventoryItemRow): string {
  if (item.condition === "lost" || item.condition === "major_damage") {
    return "bg-destructive";
  }
  if (item.condition === "minor_damage" || item.operational_status === "in_repair") {
    return "bg-amber-500";
  }
  return "bg-emerald-600";
}

function InventoryWorkspaceThumbnail({
  itemName,
  publicToken,
  photoId,
  className,
  iconClassName = "size-8 text-primary/35",
  showEmptyLabel = false,
}: {
  itemName: string;
  publicToken: string;
  photoId?: string | undefined;
  className: string;
  iconClassName?: string;
  showEmptyLabel?: boolean;
}) {
  const [imgBroken, setImgBroken] = useState(false);
  const photoUrl =
    photoId && !imgBroken
      ? `/api/public/inventory-photo/${photoId}?token=${encodeURIComponent(publicToken)}`
      : null;

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={itemName}
        loading="lazy"
        decoding="async"
        onError={() => setImgBroken(true)}
        className={className}
      />
    );
  }

  return (
    <div className="flex size-full flex-col items-center justify-center gap-1.5 text-muted-foreground/60">
      <Package aria-hidden="true" className={iconClassName} />
      {showEmptyLabel && <span className="text-[11px] font-medium">Foto belum tersedia</span>}
    </div>
  );
}

type ItemFormState = {
  inventory_code: string;
  name: string;
  category: string;
  brand: string;
  model: string;
  serial_number: string;
  specifications: string;
  purchase_year: string;
  purchase_date: string;
  acquisition_cost: string;
  funding_source: string;
  condition: InventoryCondition;
  operational_status: InventoryOperationalStatus;
  ownership_type: InventoryOwnershipType;
  owner_unit_id: string;
  room_id: string;
  building_name: string;
  floor_name: string;
  room_name: string;
  responsible_name: string;
  recorded_at: string;
  public_notes: string;
  internal_notes: string;
  initial_reason: string;
};

function createEmptyItemForm(defaultUnitId: string): ItemFormState {
  const now = new Date();
  return {
    inventory_code: "",
    name: "",
    category: "",
    brand: "",
    model: "",
    serial_number: "",
    specifications: "",
    purchase_year: String(now.getFullYear()),
    purchase_date: "",
    acquisition_cost: "",
    funding_source: "",
    condition: "good",
    operational_status: "active",
    ownership_type: "faculty_unit",
    owner_unit_id: defaultUnitId,
    room_id: "",
    building_name: "",
    floor_name: "",
    room_name: "",
    responsible_name: "",
    recorded_at: now.toISOString().slice(0, 10),
    public_notes: "",
    internal_notes: "",
    initial_reason: "Pendataan awal barang inventaris.",
  };
}

export function InventoryWorkspace({
  initialWorkspace,
}: {
  initialWorkspace?: InventoryWorkspaceData;
}) {
  const fetchWorkspace = useServerFn(getInventoryWorkspace);
  const fetchPrintableKop = useServerFn(getPrintableLetterhead);
  const runCreateItem = useServerFn(createInventoryItem);
  const runArchiveItem = useServerFn(archiveInventoryItem);
  const runDeleteUnit = useServerFn(deleteInventoryUnit);
  const runDeleteRoom = useServerFn(deleteInventoryRoom);
  const runDeletePermission = useServerFn(deleteInventoryPermission);
  const runUpdateItem = useServerFn(updateInventoryItem);
  const runSaveUnit = useServerFn(saveInventoryUnit);
  const runSaveRoom = useServerFn(saveInventoryRoom);
  const runSavePermission = useServerFn(saveInventoryPermission);
  const runRevokePermission = useServerFn(revokeInventoryPermission);

  const [workspace, setWorkspace] = useState<InventoryWorkspaceData | null>(
    initialWorkspace ?? null,
  );
  const [letterhead, setLetterhead] = useState<Letterhead | null>(null);
  const [loading, setLoading] = useState(!initialWorkspace);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [conditionFilter, setConditionFilter] = useState<string>("all");
  const [ownershipFilter, setOwnershipFilter] = useState<string>("all");
  const [unitFilter, setUnitFilter] = useState<string>("all");
  const [buildingFilter, setBuildingFilter] = useState<string>("all");
  const [roomFilter, setRoomFilter] = useState<string>("all");
  const [showArchived, setShowArchived] = useState(true);
  const [itemViewMode, setItemViewMode] = useState<InventoryItemViewMode>("table");

  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [printItemIds, setPrintItemIds] = useState<string[] | undefined>(undefined);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRow | null>(null);
  const [itemForm, setItemForm] = useState<ItemFormState>(() => createEmptyItemForm(""));
  const [savingItem, setSavingItem] = useState(false);

  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [unitType, setUnitType] = useState<"university" | "faculty" | "unit">("unit");
  const [roomUnitId, setRoomUnitId] = useState("");
  const [roomBuilding, setRoomBuilding] = useState("");
  const [roomFloor, setRoomFloor] = useState("");
  const [roomName, setRoomName] = useState("");
  const [permUserId, setPermUserId] = useState("");
  const [permRole, setPermRole] = useState<InventoryPermissionRole>("unit_officer");
  const [permUnitId, setPermUnitId] = useState("");
  const [permNote, setPermNote] = useState("");
  const [savingSetting, setSavingSetting] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchWorkspace();
      setWorkspace(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Data inventaris belum dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [fetchWorkspace]);

  useEffect(() => {
    if (!initialWorkspace) {
      void refreshWorkspace();
    }
    void fetchPrintableKop()
      .then((res) => setLetterhead(res.letterhead))
      .catch(() => undefined);
  }, [fetchPrintableKop, initialWorkspace, refreshWorkspace]);

  const units = useMemo(() => workspace?.units ?? [], [workspace]);
  const rooms = useMemo(() => workspace?.rooms ?? [], [workspace]);
  const items = useMemo(() => workspace?.items ?? [], [workspace]);
  const photos = useMemo(() => workspace?.photos ?? [], [workspace]);
  const histories = useMemo(() => workspace?.histories ?? [], [workspace]);
  const access = workspace?.access;

  const writableUnits = useMemo(() => {
    if (!access) return [];
    if (access.isInventoryAdmin) return units.filter((u) => u.is_active);
    return units.filter((u) => u.is_active && access.officerUnitIds.includes(u.id));
  }, [access, units]);

  const canCreateAny = Boolean(access?.isInventoryAdmin) || writableUnits.length > 0;

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const photoCountByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of photos) {
      map.set(p.item_id, (map.get(p.item_id) ?? 0) + 1);
    }
    return map;
  }, [photos]);

  const coverPhotoByItem = useMemo(() => {
    const map = new Map<string, InventoryItemPhotoRow>();
    for (const p of photos) {
      const existing = map.get(p.item_id);
      if (!existing || p.side === "front") {
        map.set(p.item_id, p);
      }
    }
    return map;
  }, [photos]);

  const stats = useMemo(
    () =>
      computeInventoryDashboardStats({
        items,
        units,
        rooms,
        photos,
      }),
    [items, units, rooms, photos],
  );

  const buildingOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      const r = item.room_id ? roomMap.get(item.room_id) : undefined;
      const b = (r?.building ?? item.building_name).trim();
      if (b) set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [items, roomMap]);

  const roomFilterOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      const r = item.room_id ? roomMap.get(item.room_id) : undefined;
      const b = (r?.building ?? item.building_name).trim();
      if (buildingFilter !== "all" && b !== buildingFilter) continue;
      const rn = (r?.room_name ?? item.room_name).trim();
      if (rn) set.add(rn);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id-ID"));
  }, [items, roomMap, buildingFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!showArchived && (item.is_archived || item.operational_status === "disposed")) {
        return false;
      }
      if (conditionFilter !== "all" && item.condition !== conditionFilter) return false;
      if (ownershipFilter !== "all" && item.ownership_type !== ownershipFilter) return false;
      if (unitFilter !== "all" && item.owner_unit_id !== unitFilter) return false;

      const r = item.room_id ? roomMap.get(item.room_id) : undefined;
      const building = (r?.building ?? item.building_name).trim();
      const roomNameVal = (r?.room_name ?? item.room_name).trim();

      if (buildingFilter !== "all" && building !== buildingFilter) return false;
      if (roomFilter !== "all" && roomNameVal !== roomFilter) return false;

      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.inventory_code.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.serial_number.toLowerCase().includes(q) ||
        item.responsible_name.toLowerCase().includes(q)
      );
    });
  }, [
    items,
    showArchived,
    conditionFilter,
    ownershipFilter,
    unitFilter,
    buildingFilter,
    roomFilter,
    searchQuery,
    roomMap,
  ]);

  const detailItem = useMemo(
    () => (detailItemId ? (items.find((i) => i.id === detailItemId) ?? null) : null),
    [detailItemId, items],
  );

  function openCreateDialog() {
    setActionError(null);
    setActionMsg(null);
    setEditingItem(null);
    const defaultUnitId = writableUnits[0]?.id ?? "";
    setItemForm(createEmptyItemForm(defaultUnitId));
    setFormOpen(true);
  }

  function openEditDialog(item: InventoryItemRow) {
    setActionError(null);
    setActionMsg(null);
    setEditingItem(item);
    setItemForm({
      inventory_code: item.inventory_code,
      name: item.name,
      category: item.category,
      brand: item.brand,
      model: item.model,
      serial_number: item.serial_number,
      specifications: item.specifications,
      purchase_year: String(item.purchase_year),
      purchase_date: item.purchase_date ?? "",
      acquisition_cost:
        item.acquisition_cost !== null && item.acquisition_cost !== undefined
          ? String(item.acquisition_cost)
          : "",
      funding_source: item.funding_source,
      condition: item.condition,
      operational_status: item.operational_status,
      ownership_type: item.ownership_type,
      owner_unit_id: item.owner_unit_id,
      room_id: item.room_id ?? "",
      building_name: item.building_name,
      floor_name: item.floor_name,
      room_name: item.room_name,
      responsible_name: item.responsible_name,
      recorded_at: item.recorded_at,
      public_notes: item.public_notes,
      internal_notes: item.internal_notes,
      initial_reason: "",
    });
    setFormOpen(true);
  }

  function handleGenerateCode() {
    const unit = unitMap.get(itemForm.owner_unit_id);
    const year = Number(itemForm.purchase_year) || new Date().getFullYear();
    const generated = generateInventoryCode({
      unitCode: unit?.code ?? "FH",
      year,
      existingCodes: items.map((i) => i.inventory_code),
    });
    setItemForm((prev) => ({ ...prev, inventory_code: generated }));
  }

  async function handleSubmitItemForm(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionMsg(null);
    setSavingItem(true);

    try {
      const parsedCost = itemForm.acquisition_cost.trim()
        ? Number(itemForm.acquisition_cost.trim())
        : null;

      if (editingItem) {
        await runUpdateItem({
          data: {
            id: editingItem.id,
            name: itemForm.name,
            category: itemForm.category,
            brand: itemForm.brand,
            model: itemForm.model,
            specifications: itemForm.specifications,
            serial_number: itemForm.serial_number,
            purchase_year: Number(itemForm.purchase_year),
            purchase_date: itemForm.purchase_date || null,
            acquisition_cost: parsedCost,
            funding_source: itemForm.funding_source,
            ownership_type: itemForm.ownership_type,
            responsible_name: itemForm.responsible_name,
            recorded_at: itemForm.recorded_at,
            public_notes: itemForm.public_notes,
            internal_notes: itemForm.internal_notes,
          },
        });
        setActionMsg(`Data umum barang "${itemForm.name}" berhasil diperbarui.`);
      } else {
        const res = await runCreateItem({
          data: {
            inventory_code: itemForm.inventory_code,
            name: itemForm.name,
            category: itemForm.category,
            brand: itemForm.brand,
            model: itemForm.model,
            specifications: itemForm.specifications,
            serial_number: itemForm.serial_number,
            purchase_year: Number(itemForm.purchase_year),
            purchase_date: itemForm.purchase_date || null,
            acquisition_cost: parsedCost,
            funding_source: itemForm.funding_source,
            condition: itemForm.condition,
            operational_status: itemForm.operational_status,
            ownership_type: itemForm.ownership_type,
            owner_unit_id: itemForm.owner_unit_id,
            room_id: itemForm.room_id || null,
            building_name: itemForm.building_name,
            floor_name: itemForm.floor_name,
            room_name: itemForm.room_name,
            responsible_name: itemForm.responsible_name,
            recorded_at: itemForm.recorded_at,
            public_notes: itemForm.public_notes,
            internal_notes: itemForm.internal_notes,
            initial_reason: itemForm.initial_reason || "Pendataan awal barang inventaris.",
          },
        });
        setActionMsg(
          `Barang "${res.item.name}" (${res.item.inventory_code}) berhasil didaftarkan.`,
        );
        setDetailItemId(res.item.id);
      }

      setFormOpen(false);
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Data barang belum dapat disimpan.");
    } finally {
      setSavingItem(false);
    }
  }

  async function handleArchiveItem(item: InventoryItemRow) {
    const ok = await confirmAction(`Hapus barang ${item.name}?`, {
      description:
        "Barang akan dipindahkan ke arsip inventaris. Riwayat, foto, dan jejak audit tetap dipertahankan dan barang tidak lagi tampil pada daftar publik.",
      confirmLabel: "Hapus / Arsipkan",
      destructive: true,
    });
    if (!ok) return;
    setActionError(null);
    setActionMsg(null);
    try {
      await runArchiveItem({
        data: {
          item_id: item.id,
          action: "archive",
          reason: "Dihapus dari daftar aktif melalui pengelolaan inventaris.",
        },
      });
      setActionMsg(`Barang "${item.name}" berhasil diarsipkan.`);
      if (detailItemId === item.id) setDetailItemId(null);
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Barang belum dapat dihapus.");
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      const result = await runSaveUnit({
        data: {
          ...(editingUnitId ? { id: editingUnitId } : {}),
          code: unitCode,
          name: unitName,
          unit_type: unitType,
          is_active: editingUnitId
            ? (units.find((unit) => unit.id === editingUnitId)?.is_active ?? true)
            : true,
        },
      });
      setUnitCode("");
      setUnitName("");
      setEditingUnitId(null);
      setActionMsg(
        editingUnitId
          ? "Data fakultas/unit berhasil diperbarui."
          : "Data fakultas/unit berhasil ditambahkan.",
      );
      await refreshWorkspace();
      if (formOpen && result.unit) {
        setItemForm(createEmptyItemForm(result.unit.id));
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unit belum dapat disimpan.");
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      await runSaveRoom({
        data: {
          ...(editingRoomId ? { id: editingRoomId } : {}),
          unit_id: roomUnitId || units.find((unit) => unit.is_active)?.id || "",
          building: roomBuilding,
          floor: roomFloor,
          room_name: roomName,
          is_active: true,
        },
      });
      setRoomBuilding("");
      setRoomFloor("");
      setRoomName("");
      setEditingRoomId(null);
      setActionMsg("Data ruangan berhasil disimpan.");
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Ruangan belum dapat disimpan.");
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleDeactivateUnit(unit: InventoryWorkspaceData["units"][number]) {
    const ok = await confirmAction(`Nonaktifkan unit ${unit.name}?`, {
      description: "Unit tidak dihapus permanen agar data barang dan relasi lama tetap aman.",
      confirmLabel: "Nonaktifkan",
      destructive: true,
    });
    if (!ok) return;
    try {
      await runSaveUnit({
        data: {
          id: unit.id,
          code: unit.code,
          name: unit.name,
          unit_type: unit.unit_type,
          is_active: false,
        },
      });
      setActionMsg(`Unit ${unit.name} berhasil dinonaktifkan.`);
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unit belum dapat dinonaktifkan.");
    }
  }

  async function handleDeactivateRoom(room: InventoryWorkspaceData["rooms"][number]) {
    const ok = await confirmAction(`Nonaktifkan ruangan ${room.room_name}?`, {
      description: "Ruangan tidak dihapus permanen agar riwayat lokasi barang tetap utuh.",
      confirmLabel: "Nonaktifkan",
      destructive: true,
    });
    if (!ok) return;
    try {
      await runSaveRoom({
        data: {
          id: room.id,
          unit_id: room.unit_id,
          building: room.building,
          floor: room.floor,
          room_name: room.room_name,
          is_active: false,
        },
      });
      setActionMsg(`Ruangan ${room.room_name} berhasil dinonaktifkan.`);
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Ruangan belum dapat dinonaktifkan.");
    }
  }

  async function handleDeleteUnit(unit: InventoryWorkspaceData["units"][number]) {
    const ok = await confirmAction(`Hapus master fakultas/unit ${unit.name}?`, {
      description:
        "Penghapusan hanya dapat dilakukan jika unit tidak memiliki barang, gedung/ruangan, atau kewenangan yang masih terhubung.",
      confirmLabel: "Hapus Master",
      destructive: true,
    });
    if (!ok) return;
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      await runDeleteUnit({ data: { id: unit.id } });
      if (editingUnitId === unit.id) {
        setEditingUnitId(null);
        setUnitCode("");
        setUnitName("");
      }
      setActionMsg(`Master unit ${unit.name} berhasil dihapus.`);
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Master unit belum dapat dihapus.");
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleDeleteRoom(room: InventoryWorkspaceData["rooms"][number]) {
    const ok = await confirmAction(
      `Hapus lokasi ${room.building} · ${room.floor || "-"} · ${room.room_name}?`,
      {
        description:
          "Lokasi hanya dapat dihapus jika tidak lagi digunakan oleh barang inventaris. Data barang dan riwayat tidak akan dihapus.",
        confirmLabel: "Hapus Lokasi",
        destructive: true,
      },
    );
    if (!ok) return;
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      await runDeleteRoom({ data: { id: room.id } });
      if (editingRoomId === room.id) {
        setEditingRoomId(null);
        setRoomBuilding("");
        setRoomFloor("");
        setRoomName("");
      }
      setActionMsg(`Lokasi ${room.room_name} berhasil dihapus.`);
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Lokasi belum dapat dihapus.");
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleDeletePermission(id: string, userName: string) {
    const ok = await confirmAction(`Hapus kewenangan inventaris untuk ${userName}?`, {
      description:
        "Pengguna portal tetap ada. Yang dihapus hanya pemberian akses ke modul inventaris.",
      confirmLabel: "Hapus Kewenangan",
      destructive: true,
    });
    if (!ok) return;
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      await runDeletePermission({ data: { id } });
      setActionMsg("Data kewenangan inventaris berhasil dihapus.");
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Kewenangan belum dapat dihapus.");
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleGrantPermission(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      await runSavePermission({
        data: {
          user_id: permUserId,
          role: permRole,
          unit_id: permRole === "unit_officer" ? permUnitId : null,
          is_active: true,
          note: permNote,
        },
      });
      setPermNote("");
      setActionMsg("Kewenangan inventaris berhasil disimpan.");
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Kewenangan belum dapat disimpan.");
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleRevokePermission(id: string) {
    setActionError(null);
    setActionMsg(null);
    setSavingSetting(true);
    try {
      await runRevokePermission({ data: { id } });
      setActionMsg("Izin inventaris telah dinonaktifkan.");
      await refreshWorkspace();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Izin belum dapat dinonaktifkan.");
    } finally {
      setSavingSetting(false);
    }
  }

  if (loading && !workspace) {
    return (
      <section className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
        Memuat Sistem Informasi Inventaris Barang Kampus…
      </section>
    );
  }

  if (loadError) {
    return (
      <section className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-6">
        <h2 className="font-bold text-foreground">Inventaris Kampus belum dapat dimuat</h2>
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
        <Button type="button" variant="outline" onClick={() => void refreshWorkspace()}>
          <RefreshCw aria-hidden="true" className="mr-2 size-4" />
          Muat Ulang
        </Button>
      </section>
    );
  }

  if (!workspace?.schemaReady) {
    return (
      <section className="space-y-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-6">
        <div className="flex items-start gap-3">
          <Database aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-amber-600" />
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-foreground">
              Skema Database Inventaris Kampus Belum Dijalankan
            </h2>
            <p className="text-sm text-muted-foreground">
              Tabel dan bucket penyimpanan inventaris belum tersedia pada database aktif. Jalankan
              berkas migrasi{" "}
              <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs">
                sql/inventory-migration.sql
              </code>{" "}
              melalui SQL Editor untuk mengaktifkan seluruh fitur inventaris secara aman tanpa
              mengubah tabel lama.
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" onClick={() => void refreshWorkspace()}>
          <RefreshCw aria-hidden="true" className="mr-2 size-4" />
          Periksa Ulang Skema Database
        </Button>
      </section>
    );
  }

  const formRooms = rooms.filter((r) => r.unit_id === itemForm.owner_unit_id && r.is_active);
  const canSeeSettings = Boolean(access?.isInventoryAdmin || access?.isSuperAdmin);

  const summaryTiles = [
    { label: "Total Barang Terdaftar", value: stats.total, tone: "text-foreground" },
    { label: "Barang Baru", value: stats.newCount, tone: "text-sky-600 dark:text-sky-400" },
    {
      label: "Baik / Layak Digunakan",
      value: stats.goodCount,
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Rusak Ringan",
      value: stats.minorDamageCount,
      tone: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Rusak Berat",
      value: stats.majorDamageCount,
      tone: "text-orange-600 dark:text-orange-400",
    },
    {
      label: "Dalam Perbaikan",
      value: stats.inRepairCount,
      tone: "text-indigo-600 dark:text-indigo-400",
    },
    { label: "Barang Hilang", value: stats.lostCount, tone: "text-destructive" },
    { label: "Barang Dihapuskan", value: stats.disposedCount, tone: "text-muted-foreground" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Peran Inventaris Anda
          </p>
          <p className="text-sm font-bold text-foreground">
            {access?.roleLabel ?? "Pengguna"}{" "}
            <span className="font-normal text-muted-foreground">
              · {stats.completeSixPhotosCount}/{stats.total} aset foto lengkap (6/6)
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => void refreshWorkspace()}
            className="gap-1.5"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Segarkan
          </Button>
          {canCreateAny && (
            <Button type="button" size="sm" onClick={openCreateDialog} className="gap-1.5">
              <Plus aria-hidden="true" className="size-4" />
              Tambah Barang
            </Button>
          )}
        </div>
      </div>

      {actionError && !formOpen && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          {actionError}
        </p>
      )}
      {actionMsg && (
        <p
          role="status"
          className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {actionMsg}
        </p>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as WorkspaceTab)}>
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="overview" className="gap-1.5">
            <Package aria-hidden="true" className="size-3.5" />
            Ringkasan
          </TabsTrigger>
          <TabsTrigger value="items" className="gap-1.5">
            <Building2 aria-hidden="true" className="size-3.5" />
            Data Barang ({items.length})
          </TabsTrigger>
          <TabsTrigger value="labels" className="gap-1.5">
            <QrCode aria-hidden="true" className="size-3.5" />
            Cetak Label QR
          </TabsTrigger>
          <TabsTrigger value="reports" className="gap-1.5">
            <FileSpreadsheet aria-hidden="true" className="size-3.5" />
            Laporan
          </TabsTrigger>
          {canSeeSettings && (
            <TabsTrigger value="settings" className="gap-1.5">
              <ShieldCheck aria-hidden="true" className="size-3.5" />
              Hak Akses & Lokasi
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-5">
          <section
            aria-label="Statistik kondisi inventaris"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {summaryTiles.map((tile) => (
              <article key={tile.label} className="rounded-xl border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">{tile.label}</p>
                <p className={`mt-2 text-2xl font-bold tabular-nums ${tile.tone}`}>{tile.value}</p>
              </article>
            ))}
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-xl border bg-card p-4">
              <h3 className="text-sm font-bold text-foreground">Ringkasan per Fakultas / Unit</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-2">Fakultas / Unit</th>
                      <th className="px-2 py-2 text-right">Total</th>
                      <th className="px-2 py-2 text-right">Layak</th>
                      <th className="px-2 py-2 text-right">Rusak/Perbaikan</th>
                      <th className="pl-2 py-2 text-right">Foto 6/6</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums">
                    {stats.byUnit.map((row) => (
                      <tr key={row.unitId}>
                        <td className="py-2 pr-2 font-medium">
                          {row.unitName}{" "}
                          <span className="font-mono text-[11px] text-muted-foreground">
                            ({row.unitCode})
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right font-semibold">{row.total}</td>
                        <td className="px-2 py-2 text-right">{row.usableCount}</td>
                        <td className="px-2 py-2 text-right">
                          {row.minorDamageCount + row.majorDamageCount + row.inRepairCount}
                        </td>
                        <td className="pl-2 py-2 text-right">
                          {row.completePhotosCount}/{row.total}
                        </td>
                      </tr>
                    ))}
                    {stats.byUnit.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-muted-foreground">
                          Belum ada barang inventaris terdaftar.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border bg-card p-4">
              <h3 className="text-sm font-bold text-foreground">
                Ringkasan per Gedung &amp; Ruangan
              </h3>
              <div className="mt-3 max-h-80 overflow-y-auto">
                <table className="w-full border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-2">Gedung &amp; Ruangan</th>
                      <th className="px-2 py-2 text-right">Total</th>
                      <th className="px-2 py-2 text-right">Perbaikan</th>
                      <th className="pl-2 py-2 text-right">Rusak/Hilang</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y tabular-nums">
                    {stats.byLocation.map((loc) => (
                      <tr key={loc.key}>
                        <td className="py-2 pr-2">
                          <span className="block font-medium text-foreground">
                            {loc.building} · {loc.roomName}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">
                            {loc.unitName} · {loc.floor}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right font-semibold">{loc.total}</td>
                        <td className="px-2 py-2 text-right">{loc.inRepairCount}</td>
                        <td className="pl-2 py-2 text-right">{loc.damagedOrLostCount}</td>
                      </tr>
                    ))}
                    {stats.byLocation.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground">
                          Belum ada ringkasan lokasi ruangan.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </TabsContent>

        <TabsContent value="items" className="mt-4 space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="sm:col-span-2">
                <Label htmlFor="inv-search" className="text-xs font-semibold">
                  Cari Nama / Kode / Nomor Seri
                </Label>
                <div className="relative mt-1">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
                  />
                  <Input
                    id="inv-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Contoh: Proyektor, INV-FH, Epson…"
                    className="h-10 pl-9"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="inv-f-cond" className="text-xs font-semibold">
                  Kondisi
                </Label>
                <select
                  id="inv-f-cond"
                  value={conditionFilter}
                  onChange={(e) => setConditionFilter(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="all">Semua Kondisi</option>
                  {Object.entries(INVENTORY_CONDITION_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="inv-f-own" className="text-xs font-semibold">
                  Kepemilikan
                </Label>
                <select
                  id="inv-f-own"
                  value={ownershipFilter}
                  onChange={(e) => setOwnershipFilter(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="all">Semua Kepemilikan</option>
                  {Object.entries(INVENTORY_OWNERSHIP_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="inv-f-unit" className="text-xs font-semibold">
                  Fakultas / Unit
                </Label>
                <select
                  id="inv-f-unit"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="all">Semua Unit</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} · {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="inv-f-bldg" className="text-xs font-semibold">
                  Gedung
                </Label>
                <select
                  id="inv-f-bldg"
                  value={buildingFilter}
                  onChange={(e) => {
                    setBuildingFilter(e.target.value);
                    setRoomFilter("all");
                  }}
                  className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="all">Semua Gedung</option>
                  {buildingOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="inv-f-room" className="text-xs font-semibold">
                  Ruangan
                </Label>
                <select
                  id="inv-f-room"
                  value={roomFilter}
                  onChange={(e) => setRoomFilter(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                >
                  <option value="all">Semua Ruangan</option>
                  {roomFilterOptions.map((rn) => (
                    <option key={rn} value={rn}>
                      {rn}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end">
                <label className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border px-3 text-sm">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  <span>Tampilkan barang arsip / dihapuskan</span>
                </label>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-2 sm:col-span-2 lg:col-span-1 lg:justify-end">
                <div
                  role="group"
                  aria-label="Pilih tampilan inventaris"
                  className="inline-flex items-center gap-1 rounded-lg border bg-muted/40 p-1"
                >
                  {(
                    [
                      { key: "card", label: "Card", icon: LayoutGrid },
                      { key: "tiles", label: "Tiles", icon: Rows3 },
                      { key: "table", label: "Tabel", icon: Table2 },
                      { key: "detail", label: "Detail", icon: LayoutList },
                    ] as const
                  ).map(({ key, label, icon: Icon }) => {
                    const active = itemViewMode === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setItemViewMode(key)}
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
                <span className="text-xs text-muted-foreground tabular-nums">
                  Menampilkan {filteredItems.length} dari {items.length} barang
                </span>
              </div>
            </div>
          </section>

          {itemViewMode === "table" && (
            <section
              data-testid="inventory-workspace-table-view"
              className="overflow-hidden rounded-xl border bg-card"
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[54rem] border-collapse text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">Kode &amp; Barang</th>
                      <th className="px-3 py-3">Kondisi &amp; Status</th>
                      <th className="px-3 py-3">Unit &amp; Lokasi</th>
                      <th className="px-3 py-3">Penanggung Jawab</th>
                      <th className="px-3 py-3 text-center">Foto 6 Sisi</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredItems.map((item) => {
                      const unit = unitMap.get(item.owner_unit_id);
                      const room = item.room_id ? roomMap.get(item.room_id) : undefined;
                      const locText = [
                        room?.building ?? item.building_name,
                        room?.room_name ?? item.room_name,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      const pCount = photoCountByItem.get(item.id) ?? 0;

                      return (
                        <tr key={item.id} className="hover:bg-muted/25">
                          <td className="px-4 py-3">
                            <p className="font-mono text-xs font-bold text-primary">
                              {item.inventory_code}
                            </p>
                            <button
                              type="button"
                              onClick={() => setDetailItemId(item.id)}
                              className="text-left font-semibold text-foreground hover:text-primary hover:underline"
                            >
                              {item.name}
                            </button>
                            <p className="text-xs text-muted-foreground">
                              {item.category}
                              {item.brand
                                ? ` · ${[item.brand, item.model].filter(Boolean).join(" ")}`
                                : ""}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs">
                            <p className="font-semibold text-foreground">
                              {INVENTORY_CONDITION_LABELS[item.condition]}
                            </p>
                            <p className="text-muted-foreground">
                              {INVENTORY_STATUS_LABELS[item.operational_status]}
                              {item.is_archived ? " · Arsip" : ""}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs">
                            <p className="font-medium text-foreground">{unit?.name ?? "-"}</p>
                            <p className="text-muted-foreground">
                              {locText || "-"} · {INVENTORY_OWNERSHIP_LABELS[item.ownership_type]}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs text-foreground">
                            {item.responsible_name}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${
                                pCount >= 6
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-amber-600 dark:text-amber-400"
                              }`}
                            >
                              {pCount >= 6 ? (
                                <CheckCircle2 aria-hidden="true" className="size-3.5" />
                              ) : (
                                <Camera aria-hidden="true" className="size-3.5" />
                              )}
                              {pCount}/6
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1.5 px-2.5 text-xs"
                                    aria-label={`Aksi untuk ${item.name}`}
                                  >
                                    <MoreHorizontal aria-hidden="true" className="size-4" />
                                    Aksi
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-44">
                                  <DropdownMenuItem onSelect={() => setDetailItemId(item.id)}>
                                    <Eye aria-hidden="true" /> Lihat Detail
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      setPrintItemIds([item.id]);
                                      setActiveTab("labels");
                                    }}
                                  >
                                    <Printer aria-hidden="true" /> Cetak QR
                                  </DropdownMenuItem>
                                  {!item.is_archived &&
                                    (access?.isInventoryAdmin ||
                                      access?.officerUnitIds.includes(item.owner_unit_id)) && (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem onSelect={() => openEditDialog(item)}>
                                          <Pencil aria-hidden="true" /> Edit
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          className="text-destructive focus:text-destructive"
                                          onSelect={() => void handleArchiveItem(item)}
                                        >
                                          <Trash2 aria-hidden="true" /> Hapus / Arsipkan
                                        </DropdownMenuItem>
                                      </>
                                    )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredItems.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-10 text-center text-sm text-muted-foreground"
                        >
                          Tidak ada barang inventaris yang sesuai filter saat ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {itemViewMode !== "table" && filteredItems.length === 0 && (
            <section className="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
              Tidak ada barang inventaris yang sesuai filter saat ini.
            </section>
          )}

          {itemViewMode === "card" && filteredItems.length > 0 && (
            <div
              data-testid="inventory-workspace-card-view"
              className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              {filteredItems.map((item) => {
                const unit = unitMap.get(item.owner_unit_id);
                const room = item.room_id ? roomMap.get(item.room_id) : undefined;
                const locText = [
                  room?.building ?? item.building_name,
                  room?.floor ?? item.floor_name,
                  room?.room_name ?? item.room_name,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const pCount = photoCountByItem.get(item.id) ?? 0;
                const coverPhoto = coverPhotoByItem.get(item.id);
                const canModify =
                  !item.is_archived &&
                  (access?.isInventoryAdmin || access?.officerUnitIds.includes(item.owner_unit_id));

                return (
                  <article
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-xl border bg-card"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailItemId(item.id)}
                      className="block aspect-[4/3] w-full overflow-hidden border-b bg-muted/50 text-left"
                    >
                      <InventoryWorkspaceThumbnail
                        itemName={item.name}
                        publicToken={item.public_token}
                        photoId={coverPhoto?.id}
                        className="size-full object-cover transition-transform duration-300 hover:scale-105"
                        showEmptyLabel
                      />
                    </button>

                    <div className="flex flex-1 flex-col p-4">
                      <div className="flex items-center justify-between gap-2 border-b pb-2 text-[11px] text-muted-foreground">
                        <span className="truncate font-mono font-bold text-primary">
                          {item.inventory_code}
                        </span>
                        <span className="shrink-0 tabular-nums">Tahun {item.purchase_year}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDetailItemId(item.id)}
                        className="mt-2.5 line-clamp-2 text-left text-base font-bold leading-snug text-foreground hover:text-primary"
                      >
                        {item.name}
                      </button>

                      <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                        {item.category}
                        {item.brand
                          ? ` · ${[item.brand, item.model].filter(Boolean).join(" ")}`
                          : ""}
                      </p>

                      <dl className="mt-3 space-y-1.5 border-t pt-3 text-xs">
                        <div className="flex items-start gap-2 text-muted-foreground">
                          <Building2
                            aria-hidden="true"
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                          />
                          <dd className="truncate text-foreground">{unit?.name ?? "-"}</dd>
                        </div>
                        <div className="flex items-start gap-2 text-muted-foreground">
                          <MapPin
                            aria-hidden="true"
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                          />
                          <dd className="line-clamp-1">{locText || "-"}</dd>
                        </div>
                        <div className="flex items-start gap-2 text-muted-foreground">
                          <UserCheck
                            aria-hidden="true"
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                          />
                          <dd className="truncate">{item.responsible_name}</dd>
                        </div>
                      </dl>

                      <div className="mt-3 flex items-center gap-2 border-t pt-2.5 text-xs">
                        <span
                          aria-hidden="true"
                          className={`size-2 shrink-0 rounded-full ${workspaceConditionDotClass(item)}`}
                        />
                        <span className="font-semibold text-foreground">
                          {INVENTORY_CONDITION_LABELS[item.condition]}
                        </span>
                        <span className="text-muted-foreground">
                          · {INVENTORY_STATUS_LABELS[item.operational_status]}
                          {item.is_archived ? " · Arsip" : ""}
                        </span>
                      </div>
                    </div>

                    <div className="mt-auto flex items-center justify-between border-t bg-muted/20 px-4 py-2.5 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                          pCount >= 6
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {pCount >= 6 ? (
                          <CheckCircle2 aria-hidden="true" className="size-3.5" />
                        ) : (
                          <Camera aria-hidden="true" className="size-3.5" />
                        )}
                        {pCount}/6 foto
                      </span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            aria-label={`Aksi untuk ${item.name}`}
                          >
                            <MoreHorizontal aria-hidden="true" className="size-3.5" />
                            Aksi
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem onSelect={() => setDetailItemId(item.id)}>
                            <Eye aria-hidden="true" /> Lihat Detail
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              setPrintItemIds([item.id]);
                              setActiveTab("labels");
                            }}
                          >
                            <Printer aria-hidden="true" /> Cetak QR
                          </DropdownMenuItem>
                          {canModify && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem onSelect={() => openEditDialog(item)}>
                                <Pencil aria-hidden="true" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onSelect={() => void handleArchiveItem(item)}
                              >
                                <Trash2 aria-hidden="true" /> Hapus / Arsipkan
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {itemViewMode === "tiles" && filteredItems.length > 0 && (
            <div data-testid="inventory-workspace-tiles-view" className="grid gap-3 sm:grid-cols-2">
              {filteredItems.map((item) => {
                const unit = unitMap.get(item.owner_unit_id);
                const room = item.room_id ? roomMap.get(item.room_id) : undefined;
                const locText = [
                  room?.building ?? item.building_name,
                  room?.room_name ?? item.room_name,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const pCount = photoCountByItem.get(item.id) ?? 0;
                const coverPhoto = coverPhotoByItem.get(item.id);
                const canModify =
                  !item.is_archived &&
                  (access?.isInventoryAdmin || access?.officerUnitIds.includes(item.owner_unit_id));

                return (
                  <article
                    key={item.id}
                    className="flex items-stretch overflow-hidden rounded-xl border bg-card"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailItemId(item.id)}
                      className="block w-24 shrink-0 overflow-hidden border-r bg-muted/50 sm:w-28"
                    >
                      <InventoryWorkspaceThumbnail
                        itemName={item.name}
                        publicToken={item.public_token}
                        photoId={coverPhoto?.id}
                        className="size-full object-cover"
                        iconClassName="size-6 text-primary/35"
                      />
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-3.5">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-mono font-bold text-primary">
                            {item.inventory_code}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className={`size-2 rounded-full ${workspaceConditionDotClass(item)}`}
                            />
                            <span className="font-semibold text-foreground">
                              {INVENTORY_CONDITION_LABELS[item.condition]}
                            </span>
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setDetailItemId(item.id)}
                          className="mt-1 line-clamp-1 text-left text-sm font-bold text-foreground hover:text-primary"
                        >
                          {item.name}
                        </button>

                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                          {item.category}
                          {item.brand
                            ? ` · ${[item.brand, item.model].filter(Boolean).join(" ")}`
                            : ""}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t pt-2 text-[11px]">
                        <span className="truncate text-muted-foreground">
                          {unit?.code ?? "-"} · {locText || "-"} · {pCount}/6 foto
                        </span>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 shrink-0 gap-1 px-2 text-xs"
                              aria-label={`Aksi untuk ${item.name}`}
                            >
                              <MoreHorizontal aria-hidden="true" className="size-3.5" />
                              Aksi
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onSelect={() => setDetailItemId(item.id)}>
                              <Eye aria-hidden="true" /> Lihat Detail
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => {
                                setPrintItemIds([item.id]);
                                setActiveTab("labels");
                              }}
                            >
                              <Printer aria-hidden="true" /> Cetak QR
                            </DropdownMenuItem>
                            {canModify && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => openEditDialog(item)}>
                                  <Pencil aria-hidden="true" /> Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive focus:text-destructive"
                                  onSelect={() => void handleArchiveItem(item)}
                                >
                                  <Trash2 aria-hidden="true" /> Hapus / Arsipkan
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {itemViewMode === "detail" && filteredItems.length > 0 && (
            <div data-testid="inventory-workspace-detail-view" className="space-y-3.5">
              {filteredItems.map((item) => {
                const unit = unitMap.get(item.owner_unit_id);
                const room = item.room_id ? roomMap.get(item.room_id) : undefined;
                const locText = [
                  room?.building ?? item.building_name,
                  room?.floor ?? item.floor_name,
                  room?.room_name ?? item.room_name,
                ]
                  .filter(Boolean)
                  .join(" · ");
                const pCount = photoCountByItem.get(item.id) ?? 0;
                const coverPhoto = coverPhotoByItem.get(item.id);
                const canModify =
                  !item.is_archived &&
                  (access?.isInventoryAdmin || access?.officerUnitIds.includes(item.owner_unit_id));

                return (
                  <article
                    key={item.id}
                    className="flex flex-col overflow-hidden rounded-xl border bg-card sm:flex-row"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailItemId(item.id)}
                      className="block aspect-[4/3] shrink-0 overflow-hidden border-b bg-muted/50 sm:aspect-auto sm:w-56 sm:border-b-0 sm:border-r"
                    >
                      <InventoryWorkspaceThumbnail
                        itemName={item.name}
                        publicToken={item.public_token}
                        photoId={coverPhoto?.id}
                        className="size-full object-cover transition-transform duration-300 hover:scale-105"
                        showEmptyLabel
                      />
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col justify-between p-4 sm:p-5">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                            <span className="font-mono font-bold text-primary">
                              {item.inventory_code}
                            </span>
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
                              className={`size-2 shrink-0 rounded-full ${workspaceConditionDotClass(item)}`}
                            />
                            <span className="font-semibold text-foreground">
                              {INVENTORY_CONDITION_LABELS[item.condition]}
                            </span>
                            <span className="text-muted-foreground">
                              · {INVENTORY_STATUS_LABELS[item.operational_status]}
                              {item.is_archived ? " · Arsip" : ""}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setDetailItemId(item.id)}
                          className="mt-2 text-left text-base font-bold leading-snug text-foreground hover:text-primary sm:text-lg"
                        >
                          {item.name}
                        </button>

                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {item.category}
                          {item.brand
                            ? ` · ${[item.brand, item.model].filter(Boolean).join(" ")}`
                            : ""}
                          {item.specifications ? ` · ${item.specifications}` : ""}
                        </p>

                        <dl className="mt-3 grid gap-2 border-t pt-3 text-xs sm:grid-cols-3">
                          <div className="flex items-start gap-2 text-muted-foreground">
                            <Building2
                              aria-hidden="true"
                              className="mt-0.5 size-3.5 shrink-0 text-primary"
                            />
                            <div className="min-w-0">
                              <dt className="text-[11px] text-muted-foreground">Unit pemilik</dt>
                              <dd className="truncate font-medium text-foreground">
                                {unit?.name ?? "-"}
                              </dd>
                            </div>
                          </div>
                          <div className="flex items-start gap-2 text-muted-foreground">
                            <MapPin
                              aria-hidden="true"
                              className="mt-0.5 size-3.5 shrink-0 text-primary"
                            />
                            <div className="min-w-0">
                              <dt className="text-[11px] text-muted-foreground">Lokasi</dt>
                              <dd className="line-clamp-1 font-medium text-foreground">
                                {locText || "-"}
                              </dd>
                            </div>
                          </div>
                          <div className="flex items-start gap-2 text-muted-foreground">
                            <UserCheck
                              aria-hidden="true"
                              className="mt-0.5 size-3.5 shrink-0 text-primary"
                            />
                            <div className="min-w-0">
                              <dt className="text-[11px] text-muted-foreground">
                                Penanggung jawab
                              </dt>
                              <dd className="truncate font-medium text-foreground">
                                {item.responsible_name}
                              </dd>
                            </div>
                          </div>
                        </dl>

                        {item.public_notes && (
                          <p className="mt-2.5 line-clamp-2 text-xs text-muted-foreground">
                            {item.public_notes}
                          </p>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold tabular-nums ${
                            pCount >= 6
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {pCount >= 6 ? (
                            <CheckCircle2 aria-hidden="true" className="size-3.5" />
                          ) : (
                            <Camera aria-hidden="true" className="size-3.5" />
                          )}
                          {pCount}/6 dokumentasi foto
                        </span>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5 px-2.5 text-xs"
                            onClick={() => setDetailItemId(item.id)}
                          >
                            <Eye aria-hidden="true" className="size-3.5" />
                            Lihat Detail
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 px-2.5 text-xs"
                                aria-label={`Aksi untuk ${item.name}`}
                              >
                                <MoreHorizontal aria-hidden="true" className="size-4" />
                                Aksi
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem onSelect={() => setDetailItemId(item.id)}>
                                <Eye aria-hidden="true" /> Lihat Detail
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => {
                                  setPrintItemIds([item.id]);
                                  setActiveTab("labels");
                                }}
                              >
                                <Printer aria-hidden="true" /> Cetak QR
                              </DropdownMenuItem>
                              {canModify && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem onSelect={() => openEditDialog(item)}>
                                    <Pencil aria-hidden="true" /> Edit
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onSelect={() => void handleArchiveItem(item)}
                                  >
                                    <Trash2 aria-hidden="true" /> Hapus / Arsipkan
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="labels" className="mt-4">
          <InventoryLabelPrinter
            items={items}
            units={units}
            initialSelectedIds={printItemIds}
            letterhead={letterhead}
          />
        </TabsContent>

        <TabsContent value="reports" className="mt-4">
          <InventoryReportsPanel items={items} units={units} rooms={rooms} photos={photos} />
        </TabsContent>

        {canSeeSettings && (
          <TabsContent value="settings" className="mt-4 space-y-5">
            {access?.isSuperAdmin && (
              <section className="rounded-xl border bg-card p-5 space-y-4">
                <div className="flex items-center gap-2 border-b pb-3">
                  <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      Kewenangan Admin, Petugas Unit &amp; Pembaca Inventaris (Khusus Super Admin)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Hanya pengguna yang diberi izin di sini (serta Super Admin) yang dapat
                      mengakses modul Inventaris Barang Kampus.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => void handleGrantPermission(e)}
                  className="grid gap-3 rounded-lg border bg-muted/25 p-4 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <div>
                    <Label htmlFor="perm-user" className="text-xs font-semibold">
                      Pilih Pengguna Portal
                    </Label>
                    <select
                      id="perm-user"
                      required
                      value={permUserId}
                      onChange={(e) => setPermUserId(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      <option value="">-- Pilih akun pengguna --</option>
                      {workspace.assignableUsers.map((u) => (
                        <option key={u.user_id} value={u.user_id}>
                          {u.display_name}
                          {u.username ? ` (@${u.username})` : ""}
                          {u.portal_role ? ` [${u.portal_role}]` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="perm-role" className="text-xs font-semibold">
                      Peran Inventaris
                    </Label>
                    <select
                      id="perm-role"
                      value={permRole}
                      onChange={(e) => setPermRole(e.target.value as InventoryPermissionRole)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      {Object.entries(INVENTORY_PERMISSION_ROLE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <Label htmlFor="perm-unit" className="text-xs font-semibold">
                      Fakultas / Unit {permRole === "unit_officer" ? "(Wajib)" : "(Opsional)"}
                    </Label>
                    <select
                      id="perm-unit"
                      disabled={permRole !== "unit_officer"}
                      required={permRole === "unit_officer"}
                      value={permRole === "unit_officer" ? permUnitId : ""}
                      onChange={(e) => setPermUnitId(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm disabled:opacity-50"
                    >
                      <option value="">-- Pilih unit kewenangan --</option>
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code} · {u.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <Label htmlFor="perm-note" className="text-xs font-semibold">
                        Catatan
                      </Label>
                      <Input
                        id="perm-note"
                        value={permNote}
                        onChange={(e) => setPermNote(e.target.value)}
                        placeholder="SK / penugasan"
                        className="mt-1 h-9 text-sm"
                      />
                    </div>
                    <Button type="submit" size="sm" disabled={savingSetting} className="h-9 gap-1">
                      <UserPlus aria-hidden="true" className="size-3.5" />
                      Simpan
                    </Button>
                  </div>
                </form>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                        <th className="py-2 pr-3">Pengguna</th>
                        <th className="px-3 py-2">Peran Inventaris</th>
                        <th className="px-3 py-2">Fakultas / Unit</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="pl-3 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {workspace.permissions.map((perm) => (
                        <tr key={perm.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-medium text-foreground">{perm.user_name}</p>
                            {perm.username && (
                              <p className="text-xs text-muted-foreground">@{perm.username}</p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs font-semibold">
                            {INVENTORY_PERMISSION_ROLE_LABELS[perm.role]}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-muted-foreground">
                            {perm.unit_name ?? "Semua Unit"}
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {perm.is_active ? "Aktif" : "Nonaktif"}
                          </td>
                          <td className="pl-3 py-2.5 text-right">
                            <div className="flex justify-end">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={savingSetting}
                                    className="h-8 gap-1 px-2.5 text-xs"
                                  >
                                    <MoreHorizontal aria-hidden="true" className="size-4" /> Aksi
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-40">
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      setPermUserId(perm.user_id);
                                      setPermRole(perm.role);
                                      setPermUnitId(perm.unit_id ?? "");
                                      setPermNote(perm.note ?? "");
                                    }}
                                  >
                                    <Pencil aria-hidden="true" /> Edit
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    disabled={savingSetting}
                                    className="text-destructive focus:text-destructive"
                                    onSelect={() =>
                                      void handleDeletePermission(perm.id, perm.user_name)
                                    }
                                  >
                                    <Trash2 aria-hidden="true" /> Hapus
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {workspace.permissions.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-6 text-center text-xs text-muted-foreground"
                          >
                            Belum ada izin tambahan di luar Super Admin.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-xl border bg-card p-5 space-y-4">
                <h3 className="border-b pb-2 text-sm font-bold text-foreground">
                  Master Fakultas, Unit &amp; Biro ({units.length})
                </h3>
                <form
                  onSubmit={(e) => void handleAddUnit(e)}
                  className="grid gap-2.5 rounded-lg border bg-muted/25 p-3 sm:grid-cols-3"
                >
                  <div>
                    <Label htmlFor="unit-code" className="text-xs">
                      Kode Unit
                    </Label>
                    <Input
                      id="unit-code"
                      required
                      value={unitCode}
                      onChange={(e) => setUnitCode(e.target.value)}
                      placeholder="LAB-FH"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="unit-name" className="text-xs">
                      Nama Fakultas / Unit
                    </Label>
                    <Input
                      id="unit-name"
                      required
                      value={unitName}
                      onChange={(e) => setUnitName(e.target.value)}
                      placeholder="Laboratorium Hukum"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="unit-type" className="text-xs">
                      Tingkat
                    </Label>
                    <select
                      id="unit-type"
                      value={unitType}
                      onChange={(e) =>
                        setUnitType(e.target.value as "university" | "faculty" | "unit")
                      }
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      {Object.entries(INVENTORY_UNIT_TYPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <Button type="submit" size="sm" disabled={savingSetting} className="h-9 w-full">
                      {editingUnitId ? "Simpan Perubahan" : "Tambah Unit"}
                    </Button>
                    {editingUnitId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingUnitId(null);
                          setUnitCode("");
                          setUnitName("");
                        }}
                      >
                        Batal
                      </Button>
                    )}
                  </div>
                </form>

                <ul className="max-h-60 divide-y overflow-y-auto text-sm">
                  {units.map((u) => (
                    <li key={u.id} className="flex items-center justify-between py-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-primary">{u.code}</span>{" "}
                        <span className="font-medium text-foreground">{u.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {INVENTORY_UNIT_TYPE_LABELS[u.unit_type]}
                        </span>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={savingSetting}
                              className="h-8 gap-1 px-2.5 text-xs"
                              aria-label={`Aksi untuk ${u.name}`}
                            >
                              <MoreHorizontal aria-hidden="true" className="size-4" /> Aksi
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem
                              onSelect={() => {
                                setActionError(null);
                                setActionMsg(null);
                                setEditingUnitId(u.id);
                                setUnitCode(u.code);
                                setUnitName(u.name);
                                setUnitType(u.unit_type);
                              }}
                            >
                              <Pencil aria-hidden="true" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() => void handleDeleteUnit(u)}
                            >
                              <Trash2 aria-hidden="true" /> Hapus
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="rounded-xl border bg-card p-5 space-y-4">
                <h3 className="border-b pb-2 text-sm font-bold text-foreground">
                  Master Gedung, Lantai &amp; Ruangan ({rooms.length})
                </h3>
                <form
                  onSubmit={(e) => void handleAddRoom(e)}
                  className="grid gap-2.5 rounded-lg border bg-muted/25 p-3 sm:grid-cols-2"
                >
                  <div className="sm:col-span-2">
                    <Label htmlFor="room-unit" className="text-xs">
                      Fakultas / Unit
                    </Label>
                    <select
                      id="room-unit"
                      required
                      value={roomUnitId || units.find((unit) => unit.is_active)?.id || ""}
                      onChange={(e) => setRoomUnitId(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      {units
                        .filter((u) => u.is_active)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} · {u.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="room-bldg" className="text-xs">
                      Gedung
                    </Label>
                    <Input
                      id="room-bldg"
                      required
                      value={roomBuilding}
                      onChange={(e) => setRoomBuilding(e.target.value)}
                      placeholder="Gedung Fakultas Hukum"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="room-flr" className="text-xs">
                      Lantai
                    </Label>
                    <Input
                      id="room-flr"
                      value={roomFloor}
                      onChange={(e) => setRoomFloor(e.target.value)}
                      placeholder="Lantai 1"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="room-nm" className="text-xs">
                      Nama Ruangan
                    </Label>
                    <Input
                      id="room-nm"
                      required
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Ruang Sidang"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={savingSetting || !units.some((u) => u.is_active)}
                      className="h-9 w-full"
                    >
                      {editingRoomId ? "Simpan Perubahan" : "Tambah Ruangan"}
                    </Button>
                    {editingRoomId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditingRoomId(null);
                          setRoomBuilding("");
                          setRoomFloor("");
                          setRoomName("");
                        }}
                      >
                        Batal
                      </Button>
                    )}
                  </div>
                </form>

                <ul className="max-h-60 divide-y overflow-y-auto text-sm">
                  {rooms.map((r) => (
                    <li key={r.id} className="py-2">
                      <p className="font-medium text-foreground">
                        {r.building} · {r.floor || "-"} · {r.room_name}
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {unitMap.get(r.unit_id)?.name ?? "-"}
                        </p>
                        <div className="flex justify-end">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={savingSetting}
                                className="h-8 gap-1 px-2.5 text-xs"
                                aria-label={`Aksi untuk ${r.room_name}`}
                              >
                                <MoreHorizontal aria-hidden="true" className="size-4" /> Aksi
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-40">
                              <DropdownMenuItem
                                onSelect={() => {
                                  setEditingRoomId(r.id);
                                  setRoomUnitId(r.unit_id);
                                  setRoomBuilding(r.building);
                                  setRoomFloor(r.floor);
                                  setRoomName(r.room_name);
                                }}
                              >
                                <Pencil aria-hidden="true" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onSelect={() => void handleDeleteRoom(r)}
                              >
                                <Trash2 aria-hidden="true" /> Hapus
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={formOpen} onOpenChange={(open) => !open && setFormOpen(false)}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingItem
                ? `Ubah Data Umum: ${editingItem.name}`
                : "Tambah Barang Inventaris Baru"}
            </DialogTitle>
            <DialogDescription>
              {editingItem
                ? "Kode inventaris bersifat permanen. Perubahan kondisi, status operasional, atau perpindahan ruangan dilakukan melalui form Mutasi pada Detail Barang."
                : writableUnits.length === 0
                  ? "Belum ada fakultas atau unit pemilik barang yang aktif."
                  : "Pendataan identitas, kepemilikan, lokasi, kondisi, dan dokumentasi barang."}
            </DialogDescription>
          </DialogHeader>

          {actionError && (
            <p role="alert" className="text-sm text-destructive">
              {actionError}
            </p>
          )}

          {!editingItem && writableUnits.length === 0 ? (
            <form onSubmit={(e) => void handleAddUnit(e)} className="space-y-4">
              <h3 className="font-semibold text-foreground">Unit Pemilik Barang</h3>
              <div>
                <Label htmlFor="setup-unit-code">Kode Unit *</Label>
                <Input
                  id="setup-unit-code"
                  required
                  value={unitCode}
                  onChange={(e) => setUnitCode(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="setup-unit-name">Nama Fakultas / Unit *</Label>
                <Input
                  id="setup-unit-name"
                  required
                  value={unitName}
                  onChange={(e) => setUnitName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="setup-unit-type">Tingkat</Label>
                <select
                  id="setup-unit-type"
                  value={unitType}
                  onChange={(e) => setUnitType(e.target.value as "university" | "faculty" | "unit")}
                  className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                >
                  {Object.entries(INVENTORY_UNIT_TYPE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 border-t pt-3">
                <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" disabled={savingSetting}>
                  {savingSetting ? "Menyimpan…" : "Simpan Unit & Lanjutkan Pendataan"}
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSubmitItemForm(e)} className="mt-2 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="f-unit" className="text-xs font-semibold">
                    Fakultas / Unit Pemilik *
                  </Label>
                  <select
                    id="f-unit"
                    required
                    disabled={Boolean(editingItem)}
                    value={itemForm.owner_unit_id}
                    onChange={(e) =>
                      setItemForm((prev) => ({
                        ...prev,
                        owner_unit_id: e.target.value,
                        room_id: "",
                      }))
                    }
                    className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm disabled:opacity-60"
                  >
                    {(editingItem ? units : writableUnits).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} · {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label htmlFor="f-code" className="text-xs font-semibold">
                    Kode Inventaris Unik *
                  </Label>
                  <div className="mt-1 flex gap-2">
                    <Input
                      id="f-code"
                      required
                      disabled={Boolean(editingItem)}
                      value={itemForm.inventory_code}
                      onChange={(e) =>
                        setItemForm((prev) => ({
                          ...prev,
                          inventory_code: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="INV-FH-2026-0001"
                      className="h-10 font-mono text-sm disabled:opacity-70"
                    />
                    {!editingItem && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleGenerateCode}
                        className="h-10 shrink-0 gap-1 text-xs"
                      >
                        <Sparkles aria-hidden="true" className="size-3.5" />
                        Generate
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="f-name" className="text-xs font-semibold">
                    Nama Barang *
                  </Label>
                  <Input
                    id="f-name"
                    required
                    value={itemForm.name}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Contoh: Proyektor LCD Ruang Sidang"
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-cat" className="text-xs font-semibold">
                    Kategori *
                  </Label>
                  <Input
                    id="f-cat"
                    required
                    value={itemForm.category}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, category: e.target.value }))}
                    placeholder="Contoh: Elektronik / Mebel / IT"
                    className="mt-1 h-10 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="f-brand" className="text-xs font-semibold">
                    Merek
                  </Label>
                  <Input
                    id="f-brand"
                    value={itemForm.brand}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, brand: e.target.value }))}
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-model" className="text-xs font-semibold">
                    Model / Tipe
                  </Label>
                  <Input
                    id="f-model"
                    value={itemForm.model}
                    onChange={(e) => setItemForm((prev) => ({ ...prev, model: e.target.value }))}
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-sn" className="text-xs font-semibold">
                    Nomor Seri (S/N)
                  </Label>
                  <Input
                    id="f-sn"
                    value={itemForm.serial_number}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, serial_number: e.target.value }))
                    }
                    className="mt-1 h-10 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="f-spec" className="text-xs font-semibold">
                  Spesifikasi Teknis
                </Label>
                <Textarea
                  id="f-spec"
                  rows={2}
                  value={itemForm.specifications}
                  onChange={(e) =>
                    setItemForm((prev) => ({ ...prev, specifications: e.target.value }))
                  }
                  placeholder="Ukuran, daya, kapasitas, atau deskripsi teknis lain"
                  className="mt-1 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <Label htmlFor="f-year" className="text-xs font-semibold">
                    Tahun Pembelian *
                  </Label>
                  <Input
                    id="f-year"
                    type="number"
                    min={1950}
                    max={2100}
                    required
                    value={itemForm.purchase_year}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, purchase_year: e.target.value }))
                    }
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-pdate" className="text-xs font-semibold">
                    Tanggal Pembelian
                  </Label>
                  <Input
                    id="f-pdate"
                    type="date"
                    value={itemForm.purchase_date}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, purchase_date: e.target.value }))
                    }
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-cost" className="text-xs font-semibold">
                    Harga Perolehan (Rp)
                  </Label>
                  <Input
                    id="f-cost"
                    type="number"
                    min={0}
                    step="1"
                    value={itemForm.acquisition_cost}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, acquisition_cost: e.target.value }))
                    }
                    placeholder="7500000"
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-fund" className="text-xs font-semibold">
                    Sumber Dana
                  </Label>
                  <Input
                    id="f-fund"
                    value={itemForm.funding_source}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, funding_source: e.target.value }))
                    }
                    placeholder="RKAT Fakultas / Hibah"
                    className="mt-1 h-10 text-sm"
                  />
                </div>
              </div>

              {editingItem ? (
                <div className="flex items-start gap-2.5 rounded-lg border bg-muted/35 p-3 text-xs text-muted-foreground">
                  <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                  <div>
                    <p className="font-semibold text-foreground">
                      Kondisi ({INVENTORY_CONDITION_LABELS[editingItem.condition]}), Status (
                      {INVENTORY_STATUS_LABELS[editingItem.operational_status]}), &amp; Lokasi (
                      {[editingItem.building_name, editingItem.room_name]
                        .filter(Boolean)
                        .join(" · ") || "-"}
                      ) terkunci pada form edit umum.
                    </p>
                    <p className="mt-0.5">
                      Gunakan tombol <strong>Detail &rarr; Riwayat &amp; Mutasi</strong> untuk
                      mengubah kondisi, status, atau memindahkan barang agar terekam di audit trail.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label htmlFor="f-cond" className="text-xs font-semibold">
                        Kondisi Barang *
                      </Label>
                      <select
                        id="f-cond"
                        value={itemForm.condition}
                        onChange={(e) =>
                          setItemForm((prev) => ({
                            ...prev,
                            condition: e.target.value as InventoryCondition,
                          }))
                        }
                        className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                      >
                        {Object.entries(INVENTORY_CONDITION_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="f-stat" className="text-xs font-semibold">
                        Status Operasional *
                      </Label>
                      <select
                        id="f-stat"
                        value={itemForm.operational_status}
                        onChange={(e) =>
                          setItemForm((prev) => ({
                            ...prev,
                            operational_status: e.target.value as InventoryOperationalStatus,
                          }))
                        }
                        className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                      >
                        {Object.entries(INVENTORY_STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="f-room" className="text-xs font-semibold">
                        Pilih Ruangan Terdaftar
                      </Label>
                      <select
                        id="f-room"
                        value={itemForm.room_id}
                        onChange={(e) => {
                          const val = e.target.value;
                          const found = rooms.find((r) => r.id === val);
                          setItemForm((prev) => ({
                            ...prev,
                            room_id: val,
                            building_name: found?.building ?? prev.building_name,
                            floor_name: found?.floor ?? prev.floor_name,
                            room_name: found?.room_name ?? prev.room_name,
                          }));
                        }}
                        className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                      >
                        <option value="">Isi manual gedung & ruangan</option>
                        {formRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.building} · {r.floor || "-"} · {r.room_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label htmlFor="f-bldg" className="text-xs font-semibold">
                        Gedung
                      </Label>
                      <Input
                        id="f-bldg"
                        disabled={Boolean(itemForm.room_id)}
                        value={itemForm.building_name}
                        onChange={(e) =>
                          setItemForm((prev) => ({ ...prev, building_name: e.target.value }))
                        }
                        placeholder="Gedung FH"
                        className="mt-1 h-10 text-sm"
                      />
                    </div>
                    <div>
                      <Label htmlFor="f-flr" className="text-xs font-semibold">
                        Lantai
                      </Label>
                      <Input
                        id="f-flr"
                        disabled={Boolean(itemForm.room_id)}
                        value={itemForm.floor_name}
                        onChange={(e) =>
                          setItemForm((prev) => ({ ...prev, floor_name: e.target.value }))
                        }
                        placeholder="Lantai 1"
                        className="mt-1 h-10 text-sm"
                      />
                    </div>
                    <div>
                      <Label htmlFor="f-rname" className="text-xs font-semibold">
                        Ruangan
                      </Label>
                      <Input
                        id="f-rname"
                        disabled={Boolean(itemForm.room_id)}
                        value={itemForm.room_name}
                        onChange={(e) =>
                          setItemForm((prev) => ({ ...prev, room_name: e.target.value }))
                        }
                        placeholder="Ruang Dekanat"
                        className="mt-1 h-10 text-sm"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="f-own" className="text-xs font-semibold">
                    Jenis Kepemilikan *
                  </Label>
                  <select
                    id="f-own"
                    value={itemForm.ownership_type}
                    onChange={(e) =>
                      setItemForm((prev) => ({
                        ...prev,
                        ownership_type: e.target.value as InventoryOwnershipType,
                      }))
                    }
                    className="mt-1 h-10 w-full rounded-md border bg-background px-2.5 text-sm"
                  >
                    {Object.entries(INVENTORY_OWNERSHIP_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="f-resp" className="text-xs font-semibold">
                    Nama Penanggung Jawab *
                  </Label>
                  <Input
                    id="f-resp"
                    required
                    value={itemForm.responsible_name}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, responsible_name: e.target.value }))
                    }
                    placeholder="Nama penanggung jawab barang"
                    className="mt-1 h-10 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-rdate" className="text-xs font-semibold">
                    Tanggal Pendataan *
                  </Label>
                  <Input
                    id="f-rdate"
                    type="date"
                    required
                    value={itemForm.recorded_at}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, recorded_at: e.target.value }))
                    }
                    className="mt-1 h-10 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="f-pub-note" className="text-xs font-semibold">
                    Catatan Kondisi (Tampil saat QR dipindai)
                  </Label>
                  <Textarea
                    id="f-pub-note"
                    rows={2}
                    value={itemForm.public_notes}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, public_notes: e.target.value }))
                    }
                    placeholder="Catatan kondisi aman untuk publik"
                    className="mt-1 text-sm"
                  />
                </div>
                <div>
                  <Label htmlFor="f-int-note" className="text-xs font-semibold">
                    Catatan Internal Petugas (Privat)
                  </Label>
                  <Textarea
                    id="f-int-note"
                    rows={2}
                    value={itemForm.internal_notes}
                    onChange={(e) =>
                      setItemForm((prev) => ({ ...prev, internal_notes: e.target.value }))
                    }
                    placeholder="Catatan internal tidak tampil pada halaman QR publik"
                    className="mt-1 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t pt-3">
                <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" disabled={savingItem}>
                  {savingItem
                    ? "Menyimpan…"
                    : editingItem
                      ? "Simpan Perubahan Umum"
                      : "Simpan & Lanjutkan Upload Foto"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <InventoryItemDetailDialog
        item={detailItem}
        units={units}
        rooms={rooms}
        photos={photos}
        histories={histories}
        access={
          access ?? {
            canAccess: false,
            isSuperAdmin: false,
            isInventoryAdmin: false,
            canManagePermissions: false,
            officerUnitIds: [],
            roleLabel: "Tidak Ada Akses",
          }
        }
        onClose={() => setDetailItemId(null)}
        onEditGeneral={(item) => {
          setDetailItemId(null);
          openEditDialog(item);
        }}
        onPrintQr={(item) => {
          setDetailItemId(null);
          setPrintItemIds([item.id]);
          setActiveTab("labels");
        }}
        onUpdated={refreshWorkspace}
      />
    </div>
  );
}
