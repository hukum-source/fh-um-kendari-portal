import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Handshake, LoaderCircle, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUploadField } from "@/components/image-upload-field";
import { confirmAction } from "@/components/confirm-dialog";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { deletePartner, listPartners, savePartner } from "@/lib/partners.functions";

type Partner = Awaited<ReturnType<typeof listPartners>>["partners"][number];
type Form = {
  id: string | null;
  name: string;
  cooperation_type: string;
  description: string;
  notes: string;
  logo_url: string;
  website_url: string;
  sk_document_url: string;
  status: "active" | "inactive" | "expired";
};
const empty: Form = {
  id: null,
  name: "",
  cooperation_type: "",
  description: "Nasional",
  notes: "",
  logo_url: "",
  website_url: "",
  sk_document_url: "",
  status: "active",
};
const statusLabel = {
  active: "Aktif (tampil)",
  inactive: "Tidak aktif",
  expired: "Berakhir",
} as const;

export function PartnersManager() {
  const load = useServerFn(listPartners);
  const save = useSavingServerFn(savePartner);
  const remove = useSavingServerFn(deletePartner);
  const [rows, setRows] = useState<Partner[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const refresh = () =>
    load()
      .then((r) => setRows(r.partners))
      .catch(() => {
        setRows([]);
        setMessage("Daftar mitra belum dapat dimuat.");
      });
  useEffect(() => {
    void refresh();
  }, []);

  async function submit() {
    if (!form) return;
    setBusy(true);
    setMessage("");
    try {
      await save({ data: form });
      setForm(null);
      setMessage("Mitra tersimpan.");
      await refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Mitra belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function del(p: Partner) {
    if (!(await confirmAction(`Hapus mitra "${p.name}"?`))) return;
    try {
      await remove({ data: { id: p.id } });
      await refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Mitra belum dapat dihapus.");
    }
  }

  return (
    <section className="min-w-0 space-y-5 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-soft-red text-primary">
            <Handshake className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold">Mitra Kerja Sama</h2>
            <p className="text-sm text-muted-foreground">
              Mitra berstatus Aktif tampil di laman publik{" "}
              <a href="/mitra" target="_blank" rel="noreferrer" className="text-primary underline">
                /mitra
              </a>
              .
            </p>
          </div>
        </div>
        {!form && (
          <Button className="portal-gradient" onClick={() => setForm(empty)}>
            <Plus /> Tambah mitra
          </Button>
        )}
      </div>
      {form && (
        <form
          className="grid gap-3 rounded-xl border bg-muted/30 p-4 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="md:col-span-2">
            <ImageUploadField
              id="partner-logo"
              label="Logo mitra"
              folder="home"
              value={form.logo_url}
              onChange={(url) => setForm({ ...form, logo_url: url })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-name">Nama instansi *</Label>
            <Input
              id="p-name"
              required
              value={form.name}
              maxLength={200}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-type">Jenis kerja sama</Label>
            <Input
              id="p-type"
              value={form.cooperation_type}
              maxLength={200}
              placeholder="Contoh: MoU Penelitian & Magang"
              onChange={(e) => setForm({ ...form, cooperation_type: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-level">Tingkat mitra</Label>
            <select
              id="p-level"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            >
              <option value="Internasional">Internasional</option>
              <option value="Nasional">Nasional</option>
              <option value="Lokal">Lokal</option>
            </select>
          </div>
          <div className="grid gap-1.5 md:col-span-2">
            <Label htmlFor="p-notes">Implementasi</Label>
            <textarea
              id="p-notes"
              className="min-h-20 rounded-md border border-input bg-background p-3 text-sm"
              value={form.notes}
              maxLength={2000}
              placeholder="Deskripsi bentuk implementasi kerja sama (misal: Pertukaran mahasiswa, riset bersama, guest lecture)"
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-sk">Link dokumen SK</Label>
            <Input
              id="p-sk"
              value={form.sk_document_url}
              placeholder="https://drive.google.com/…"
              onChange={(e) => setForm({ ...form, sk_document_url: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="p-web">Situs web mitra</Label>
            <Input
              id="p-web"
              value={form.website_url}
              placeholder="https://…"
              onChange={(e) => setForm({ ...form, website_url: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5 md:col-span-2">
            <Label htmlFor="p-status">Status</Label>
            <select
              id="p-status"
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as Form["status"] })}
            >
              {Object.entries(statusLabel).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-end gap-2 md:col-span-2">
            <Button type="submit" disabled={busy} className="portal-gradient">
              {busy ? <LoaderCircle className="animate-spin" /> : <Save />} Simpan
            </Button>
            <Button type="button" variant="ghost" onClick={() => setForm(null)}>
              <X /> Batal
            </Button>
          </div>
        </form>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {!rows ? (
        <p className="text-sm text-muted-foreground">Memuat mitra…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Belum ada mitra.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[980px] table-auto border-collapse font-poppins text-[11px] font-normal leading-[1.6]">
            <thead className="bg-primary text-primary-foreground">
              <tr>
                <th className="w-16 whitespace-nowrap px-3 py-3 text-center font-normal">Logo</th>
                <th className="min-w-[190px] whitespace-nowrap px-3.5 py-3 text-left font-normal">
                  Nama instansi
                </th>
                <th className="min-w-[150px] whitespace-nowrap px-3.5 py-3 text-left font-normal">
                  Jenis kerja sama
                </th>
                <th className="w-28 whitespace-nowrap px-3.5 py-3 text-center font-normal">
                  Tingkat
                </th>
                <th className="min-w-[230px] whitespace-nowrap px-3.5 py-3 text-left font-normal">
                  Implementasi
                </th>
                <th className="w-20 whitespace-nowrap px-3 py-3 text-center font-normal">SK</th>
                <th className="w-28 whitespace-nowrap px-3.5 py-3 text-left font-normal">Status</th>
                <th className="w-36 whitespace-nowrap px-3.5 py-3 text-right font-normal">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((p) => (
                <tr
                  key={p.id}
                  className="transition-colors odd:bg-background even:bg-muted/20 hover:bg-muted/35"
                >
                  <td className="px-3 py-3.5 align-middle">
                    <div className="flex justify-center">
                      {p.logo_url ? (
                        <img
                          key={p.logo_url}
                          src={p.logo_url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-9 shrink-0 rounded border bg-background object-contain p-0.5"
                        />
                      ) : (
                        "—"
                      )}
                    </div>
                  </td>
                  <td className="min-w-[190px] px-3.5 py-3.5 align-middle font-normal text-foreground">
                    {p.name}
                  </td>
                  <td className="min-w-[150px] px-3.5 py-3.5 align-middle font-normal text-foreground">
                    {p.cooperation_type || "—"}
                  </td>
                  <td className="px-3.5 py-3.5 text-center align-middle">
                    <span className="inline-block whitespace-nowrap rounded-full bg-campus-gold/20 px-2.5 py-0.5 text-[11px] font-normal">
                      {p.description || "Nasional"}
                    </span>
                  </td>
                  <td className="min-w-[230px] max-w-[300px] px-3.5 py-3.5 align-middle font-normal text-muted-foreground">
                    <p className="line-clamp-3 leading-relaxed">{p.notes || "—"}</p>
                  </td>
                  <td className="px-3 py-3.5 text-center align-middle">
                    {p.sk_document_url ? (
                      <a
                        href={p.sk_document_url}
                        target="_blank"
                        rel="noreferrer"
                        className="whitespace-nowrap text-[11px] font-normal text-primary underline"
                      >
                        Buka
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-3.5 align-middle font-normal">
                    {statusLabel[p.status as Form["status"]] ?? p.status}
                  </td>
                  <td className="px-3.5 py-3.5 text-right align-middle whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] font-normal"
                        onClick={() =>
                          setForm({
                            id: p.id,
                            name: p.name,
                            cooperation_type: p.cooperation_type ?? "",
                            description: p.description ?? "Nasional",
                            notes: p.notes ?? "",
                            logo_url: p.logo_url ?? "",
                            website_url: p.website_url ?? "",
                            sk_document_url: p.sk_document_url ?? "",
                            status: p.status as Form["status"],
                          })
                        }
                      >
                        <Pencil className="size-3" /> Ubah
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] font-normal text-destructive"
                        onClick={() => void del(p)}
                      >
                        <Trash2 className="size-3" /> Hapus
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
