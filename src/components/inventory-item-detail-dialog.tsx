import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import {
  Archive,
  ArchiveRestore,
  Camera,
  ExternalLink,
  History,
  Package,
  Pencil,
  Printer,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import { promptInput } from "@/components/confirm-dialog";
import { InventoryPhotoGallery } from "@/components/inventory-photo-gallery";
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
import type {
  InventoryItemHistoryRow,
  InventoryItemPhotoRow,
  InventoryItemRow,
  InventoryRoomRow,
  InventoryUnitRow,
} from "@/lib/inventory-database";
import {
  archiveInventoryItem,
  correctInventoryHistory,
  recordInventoryMutation,
} from "@/lib/inventory.functions";
import {
  buildInventoryPublicUrl,
  canWriteInventoryUnit,
  INVENTORY_CONDITION_LABELS,
  INVENTORY_OWNERSHIP_LABELS,
  INVENTORY_STATUS_LABELS,
  type InventoryAccessContext,
  type InventoryCondition,
  type InventoryHistoryKind,
  type InventoryOperationalStatus,
} from "@/lib/inventory-rules";

const HISTORY_KIND_LABELS: Record<InventoryHistoryKind, string> = {
  initial: "Pendataan Awal",
  condition_location_change: "Mutasi Kondisi / Lokasi",
  archive_change: "Perubahan Status Arsip",
  correction: "Koreksi Tercatat",
};

function formatCurrencyIdr(value: number | null | undefined) {
  if (value === null || value === undefined) return "-";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(d) + " WITA"
  );
}

type InventoryItemDetailDialogProps = {
  item: InventoryItemRow | null;
  units: InventoryUnitRow[];
  rooms: InventoryRoomRow[];
  photos: InventoryItemPhotoRow[];
  histories: InventoryItemHistoryRow[];
  access: InventoryAccessContext;
  onClose: () => void;
  onEditGeneral: (item: InventoryItemRow) => void;
  onPrintQr: (item: InventoryItemRow) => void;
  onUpdated: () => Promise<void> | void;
};

export function InventoryItemDetailDialog({
  item,
  units,
  rooms,
  photos,
  histories,
  access,
  onClose,
  onEditGeneral,
  onPrintQr,
  onUpdated,
}: InventoryItemDetailDialogProps) {
  const runMutation = useServerFn(recordInventoryMutation);
  const runArchive = useServerFn(archiveInventoryItem);
  const runCorrection = useServerFn(correctInventoryHistory);

  const [tab, setTab] = useState<"info" | "photos" | "history">("info");
  const [qrPreview, setQrPreview] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [mutCondition, setMutCondition] = useState<InventoryCondition>("good");
  const [mutStatus, setMutStatus] = useState<InventoryOperationalStatus>("active");
  const [mutUnitId, setMutUnitId] = useState<string>("");
  const [mutRoomId, setMutRoomId] = useState<string>("");
  const [mutBuilding, setMutBuilding] = useState<string>("");
  const [mutFloor, setMutFloor] = useState<string>("");
  const [mutRoomName, setMutRoomName] = useState<string>("");
  const [mutReason, setMutReason] = useState<string>("");

  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [corrCondition, setCorrCondition] = useState<string>("");
  const [corrStatus, setCorrStatus] = useState<string>("");
  const [corrLocation, setCorrLocation] = useState<string>("");
  const [corrReason, setCorrReason] = useState<string>("");
  const openedItemId = useRef<string | null>(null);

  useEffect(() => {
    if (!item) {
      openedItemId.current = null;
      return;
    }
    if (openedItemId.current !== item.id) {
      setTab("info");
      setErrorMsg(null);
      setStatusMsg(null);
      openedItemId.current = item.id;
    }
    setMutCondition(item.condition);
    setMutStatus(item.operational_status);
    setMutUnitId(item.owner_unit_id);
    setMutRoomId(item.room_id ?? "");
    setMutBuilding(item.building_name);
    setMutFloor(item.floor_name);
    setMutRoomName(item.room_name);
    setMutReason("");
    setCorrectingId(null);

    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://fh.umkendari.ac.id";
    const url = buildInventoryPublicUrl(origin, item.public_token);
    void QRCode.toDataURL(url, { width: 160, margin: 1 })
      .then(setQrPreview)
      .catch(() => setQrPreview(""));
  }, [item]);

  if (!item) return null;

  const currentItem = item;
  const canEdit = canWriteInventoryUnit(access, currentItem.owner_unit_id);
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const ownerUnit = unitMap.get(currentItem.owner_unit_id);
  const itemPhotos = photos.filter((p) => p.item_id === currentItem.id);
  const itemHistories = histories.filter((h) => h.item_id === currentItem.id);

  const availableRoomsForMut = rooms.filter((r) => r.unit_id === mutUnitId && r.is_active);
  const transferableUnits = access.isInventoryAdmin
    ? units.filter((u) => u.is_active)
    : units.filter((u) => u.is_active && access.officerUnitIds.includes(u.id));

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://fh.umkendari.ac.id";
  const publicUrl = buildInventoryPublicUrl(origin, currentItem.public_token);

  async function handleSaveMutation(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await runMutation({
        data: {
          item_id: currentItem.id,
          condition: mutCondition,
          operational_status: mutStatus,
          owner_unit_id: mutUnitId,
          room_id: mutRoomId || null,
          building_name: mutBuilding,
          floor_name: mutFloor,
          room_name: mutRoomName,
          reason: mutReason,
        },
      });
      setMutReason("");
      setStatusMsg("Mutasi kondisi dan/atau lokasi tercatat ke riwayat.");
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Mutasi belum dapat dicatat.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveAction(action: "archive" | "dispose" | "restore") {
    const labelMap = {
      archive: "Arsipkan Barang",
      dispose: "Tandai Barang Dihapuskan",
      restore: "Pulihkan Barang ke Aktif",
    };
    const reason = await promptInput(labelMap[action], {
      description: `Masukkan alasan untuk "${currentItem.name}" (${currentItem.inventory_code}). Riwayat barang tetap tersimpan.`,
      placeholder:
        action === "dispose"
          ? "Contoh: Rusak berat dan telah disetujui penghapusan BMN/kampus"
          : "Tuliskan alasan lengkap…",
    });
    if (!reason || reason.trim().length < 3) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await runArchive({
        data: {
          item_id: currentItem.id,
          action,
          reason,
        },
      });
      setStatusMsg("Status pengarsipan barang berhasil diperbarui.");
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Status arsip belum dapat diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctingId) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await runCorrection({
        data: {
          item_id: currentItem.id,
          corrects_history_id: correctingId,
          condition_after: corrCondition ? (corrCondition as InventoryCondition) : null,
          operational_after: corrStatus ? (corrStatus as InventoryOperationalStatus) : null,
          location_after: corrLocation,
          reason: corrReason,
        },
      });
      setCorrectingId(null);
      setCorrReason("");
      setStatusMsg("Catatan koreksi riwayat berhasil ditambahkan tanpa menghapus log asal.");
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Koreksi riwayat belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
            <div>
              <DialogTitle className="text-lg font-bold">{currentItem.name}</DialogTitle>
              <DialogDescription className="mt-1 font-mono text-xs">
                Kode: {currentItem.inventory_code} · {ownerUnit?.name ?? "Unit Kampus"} · Foto{" "}
                {itemPhotos.length}/6 sisi
              </DialogDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onPrintQr(currentItem)}
                className="gap-1.5"
              >
                <Printer aria-hidden="true" className="size-3.5" />
                Cetak Stiker QR
              </Button>
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onEditGeneral(currentItem)}
                  className="gap-1.5"
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                  Ubah Data Umum
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        {errorMsg && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p
            role="status"
            className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
          >
            {statusMsg}
          </p>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="mt-2">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="info" className="gap-1.5">
              <Package aria-hidden="true" className="size-3.5" />
              Detail Barang
            </TabsTrigger>
            <TabsTrigger value="photos" className="gap-1.5">
              <Camera aria-hidden="true" className="size-3.5" />
              Foto 6 Sisi ({itemPhotos.length}/6)
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5">
              <History aria-hidden="true" className="size-3.5" />
              Riwayat & Mutasi ({itemHistories.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="info" className="mt-4 space-y-4">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_13rem]">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border p-4">
                  <h4 className="border-b pb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Identitas & Spesifikasi
                  </h4>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">ID Internal</dt>
                      <dd className="font-mono text-xs">{currentItem.id}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Kode Inventaris</dt>
                      <dd className="font-mono font-semibold">{currentItem.inventory_code}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Kategori</dt>
                      <dd>{currentItem.category}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Merek / Model</dt>
                      <dd>
                        {[currentItem.brand, currentItem.model].filter(Boolean).join(" · ") || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Nomor Seri</dt>
                      <dd className="font-mono text-xs">{currentItem.serial_number || "-"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Spesifikasi</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-xs text-foreground">
                        {currentItem.specifications || "-"}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border p-4">
                  <h4 className="border-b pb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Perolehan, Lokasi & Pengelola
                  </h4>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Tahun / Tgl Beli</dt>
                      <dd className="tabular-nums">
                        {currentItem.purchase_year}
                        {currentItem.purchase_date ? ` · ${currentItem.purchase_date}` : ""}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Harga Perolehan</dt>
                      <dd className="tabular-nums">
                        {formatCurrencyIdr(currentItem.acquisition_cost)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Sumber Dana</dt>
                      <dd>{currentItem.funding_source || "-"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Kondisi</dt>
                      <dd className="font-semibold">
                        {INVENTORY_CONDITION_LABELS[currentItem.condition]}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Status Operasional</dt>
                      <dd className="font-semibold">
                        {INVENTORY_STATUS_LABELS[currentItem.operational_status]}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Kepemilikan</dt>
                      <dd>{INVENTORY_OWNERSHIP_LABELS[currentItem.ownership_type]}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Unit Pemilik</dt>
                      <dd>{ownerUnit?.name ?? "-"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Lokasi</dt>
                      <dd className="text-right">
                        {[currentItem.building_name, currentItem.floor_name, currentItem.room_name]
                          .filter(Boolean)
                          .join(" · ") || "-"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Penanggung Jawab</dt>
                      <dd className="font-medium">{currentItem.responsible_name}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Pendataan</dt>
                      <dd className="text-xs text-right">
                        {currentItem.recorded_at} · {currentItem.recorded_by_name || "-"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <aside className="flex flex-col items-center justify-between rounded-lg border bg-muted/25 p-4 text-center">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    QR Publik Aset
                  </p>
                  {qrPreview ? (
                    <img
                      src={qrPreview}
                      alt={`QR ${currentItem.inventory_code}`}
                      decoding="async"
                      className="mx-auto mt-3 size-36 rounded border bg-white p-1.5"
                    />
                  ) : null}
                  <p className="mt-2 break-all font-mono text-[10px] text-muted-foreground">
                    {publicUrl}
                  </p>
                </div>
                <a
                  href={`/inventaris/${currentItem.public_token}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  Buka halaman QR publik
                  <ExternalLink aria-hidden="true" className="size-3" />
                </a>
              </aside>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border p-3.5 text-sm">
                <p className="text-xs font-bold text-muted-foreground">Catatan Kondisi (Publik)</p>
                <p className="mt-1 whitespace-pre-wrap text-foreground">
                  {currentItem.public_notes || "-"}
                </p>
              </div>
              <div className="rounded-lg border p-3.5 text-sm">
                <p className="text-xs font-bold text-muted-foreground">
                  Catatan Internal Petugas (Privat)
                </p>
                <p className="mt-1 whitespace-pre-wrap text-foreground">
                  {currentItem.internal_notes || "-"}
                </p>
              </div>
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  Pengarsipan menjaga seluruh histori aset tetap utuh tanpa menghapus audit trail.
                </p>
                <div className="flex flex-wrap gap-2">
                  {!currentItem.is_archived ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleArchiveAction("archive")}
                        className="gap-1.5"
                      >
                        <Archive aria-hidden="true" className="size-3.5" />
                        Arsipkan
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => void handleArchiveAction("dispose")}
                        className="gap-1.5"
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        Tandai Dihapuskan
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleArchiveAction("restore")}
                      className="gap-1.5"
                    >
                      <ArchiveRestore aria-hidden="true" className="size-3.5" />
                      Pulihkan ke Aktif
                    </Button>
                  )}
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="photos" className="mt-4">
            <InventoryPhotoGallery
              item={currentItem}
              photos={itemPhotos}
              canEdit={canEdit}
              onUpdated={onUpdated}
            />
          </TabsContent>

          <TabsContent value="history" className="mt-4 space-y-5">
            {canEdit && (
              <form
                onSubmit={(e) => void handleSaveMutation(e)}
                className="space-y-3 rounded-lg border bg-muted/25 p-4"
              >
                <div className="flex items-center gap-2 border-b pb-2">
                  <Wrench aria-hidden="true" className="size-4 text-primary" />
                  <h4 className="text-sm font-bold text-foreground">
                    Catat Mutasi Kondisi, Status Operasional, atau Perpindahan Lokasi
                  </h4>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <Label htmlFor="mut-condition" className="text-xs">
                      Kondisi Baru
                    </Label>
                    <select
                      id="mut-condition"
                      value={mutCondition}
                      onChange={(e) => setMutCondition(e.target.value as InventoryCondition)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      {Object.entries(INVENTORY_CONDITION_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mut-status" className="text-xs">
                      Status Operasional Baru
                    </Label>
                    <select
                      id="mut-status"
                      value={mutStatus}
                      onChange={(e) => setMutStatus(e.target.value as InventoryOperationalStatus)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      {Object.entries(INVENTORY_STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mut-unit" className="text-xs">
                      Unit Pemilik / Tujuan
                    </Label>
                    <select
                      id="mut-unit"
                      value={mutUnitId}
                      onChange={(e) => {
                        setMutUnitId(e.target.value);
                        setMutRoomId("");
                      }}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      {transferableUnits.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.code} · {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="mut-room-select" className="text-xs">
                      Pilih Ruangan Terdaftar
                    </Label>
                    <select
                      id="mut-room-select"
                      value={mutRoomId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMutRoomId(val);
                        const r = rooms.find((itemRoom) => itemRoom.id === val);
                        if (r) {
                          setMutBuilding(r.building);
                          setMutFloor(r.floor);
                          setMutRoomName(r.room_name);
                        }
                      }}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      <option value="">Isi lokasi manual</option>
                      {availableRoomsForMut.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.building} · {r.floor || "-"} · {r.room_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="mut-building" className="text-xs">
                      Gedung
                    </Label>
                    <Input
                      id="mut-building"
                      value={mutBuilding}
                      disabled={Boolean(mutRoomId)}
                      onChange={(e) => setMutBuilding(e.target.value)}
                      placeholder="Nama gedung"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="mut-floor" className="text-xs">
                      Lantai
                    </Label>
                    <Input
                      id="mut-floor"
                      value={mutFloor}
                      disabled={Boolean(mutRoomId)}
                      onChange={(e) => setMutFloor(e.target.value)}
                      placeholder="Lantai"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label htmlFor="mut-room-name" className="text-xs">
                      Ruangan
                    </Label>
                    <Input
                      id="mut-room-name"
                      value={mutRoomName}
                      disabled={Boolean(mutRoomId)}
                      onChange={(e) => setMutRoomName(e.target.value)}
                      placeholder="Nama ruangan"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="mut-reason" className="text-xs">
                    Alasan Perubahan / Perpindahan (Wajib)
                  </Label>
                  <Textarea
                    id="mut-reason"
                    required
                    minLength={3}
                    rows={2}
                    value={mutReason}
                    onChange={(e) => setMutReason(e.target.value)}
                    placeholder="Contoh: Dipindahkan ke Ruang Peradilan Semu untuk kegiatan praktikum"
                    className="mt-1 text-sm"
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={busy}>
                    {busy ? "Menyimpan…" : "Simpan Mutasi ke Riwayat"}
                  </Button>
                </div>
              </form>
            )}

            {correctingId && access.isInventoryAdmin && (
              <form
                onSubmit={(e) => void handleSaveCorrection(e)}
                className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck aria-hidden="true" className="size-4 text-amber-600" />
                    <h4 className="text-sm font-bold text-foreground">
                      Tambahkan Koreksi Tercatat (Entri Asal Tidak Dihapus)
                    </h4>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setCorrectingId(null)}
                  >
                    Batal
                  </Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="corr-cond" className="text-xs">
                      Kondisi Seharusnya
                    </Label>
                    <select
                      id="corr-cond"
                      value={corrCondition}
                      onChange={(e) => setCorrCondition(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      <option value="">Sesuai entri sebelumnya</option>
                      {Object.entries(INVENTORY_CONDITION_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="corr-stat" className="text-xs">
                      Status Seharusnya
                    </Label>
                    <select
                      id="corr-stat"
                      value={corrStatus}
                      onChange={(e) => setCorrStatus(e.target.value)}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                    >
                      <option value="">Sesuai entri sebelumnya</option>
                      {Object.entries(INVENTORY_STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="corr-loc" className="text-xs">
                      Lokasi Seharusnya
                    </Label>
                    <Input
                      id="corr-loc"
                      value={corrLocation}
                      onChange={(e) => setCorrLocation(e.target.value)}
                      placeholder="Opsional"
                      className="mt-1 h-9 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="corr-reason" className="text-xs">
                    Catatan Koreksi Resmi (Wajib min. 5 karakter)
                  </Label>
                  <Textarea
                    id="corr-reason"
                    required
                    minLength={5}
                    rows={2}
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="Jelaskan kesalahan pencatatan sebelumnya dan dasar koreksi…"
                    className="mt-1 text-sm"
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={busy}>
                    Catat Koreksi Append-Only
                  </Button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {itemHistories.map((h) => (
                <article key={h.id} className="rounded-lg border bg-card p-3.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <span className="font-semibold text-foreground">
                      {HISTORY_KIND_LABELS[h.entry_kind] ?? h.entry_kind}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(h.changed_at)} · Oleh {h.changed_by_name || "-"}
                    </span>
                  </div>
                  <div className="mt-2.5 grid gap-2 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-muted-foreground">Kondisi: </span>
                      <span className="font-medium">
                        {h.condition_before
                          ? (INVENTORY_CONDITION_LABELS[h.condition_before as InventoryCondition] ??
                            h.condition_before)
                          : "-"}
                        {" -> "}
                        {h.condition_after
                          ? (INVENTORY_CONDITION_LABELS[h.condition_after as InventoryCondition] ??
                            h.condition_after)
                          : "-"}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Status: </span>
                      <span className="font-medium">
                        {h.operational_before
                          ? (INVENTORY_STATUS_LABELS[
                              h.operational_before as InventoryOperationalStatus
                            ] ?? h.operational_before)
                          : "-"}
                        {" -> "}
                        {h.operational_after
                          ? (INVENTORY_STATUS_LABELS[
                              h.operational_after as InventoryOperationalStatus
                            ] ?? h.operational_after)
                          : "-"}
                      </span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-muted-foreground">Unit & Lokasi: </span>
                      <span>
                        {[h.unit_before_name, h.location_before].filter(Boolean).join(" · ") || "-"}
                        {" -> "}
                        {[h.unit_after_name, h.location_after].filter(Boolean).join(" · ") || "-"}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 rounded bg-muted/40 px-2.5 py-1.5 text-xs text-foreground">
                    Alasan: {h.reason}
                  </p>
                  {access.isInventoryAdmin && h.entry_kind !== "correction" && (
                    <div className="mt-2 flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setCorrectingId(h.id);
                          setCorrCondition(h.condition_after ?? "");
                          setCorrStatus(h.operational_after ?? "");
                          setCorrLocation(h.location_after ?? "");
                          setCorrReason("");
                        }}
                        className="h-7 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Koreksi Entri Ini
                      </Button>
                    </div>
                  )}
                </article>
              ))}
              {itemHistories.length === 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Belum ada riwayat tercatat untuk barang ini.
                </p>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
