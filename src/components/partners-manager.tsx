import { useMemo, useState } from "react";
import { Building2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deletePartner, listPartners, savePartner } from "@/lib/partners.functions";

type Partner = {
  id: string;
  name: string;
  category: "institution" | "government" | "industry" | "community" | "education" | "other";
  cooperation_type: string;
  description: string;
  logo_url: string;
  website_url: string;
  contact_person: string;
  contact_email: string;
  contact_phone: string;
  agreement_number: string;
  start_date: string | null;
  end_date: string | null;
  status: "active" | "inactive" | "expired";
  notes: string;
  created_at: string;
};
type PartnerForm = Omit<Partner, "id" | "created_at">;
type InitialData = Awaited<ReturnType<typeof listPartners>>;

const emptyForm: PartnerForm = {
  name: "", category: "institution", cooperation_type: "", description: "", logo_url: "", website_url: "",
  contact_person: "", contact_email: "", contact_phone: "", agreement_number: "", start_date: null,
  end_date: null, status: "active", notes: "",
};
const categories = [
  ["institution", "Lembaga / institusi"], ["government", "Instansi pemerintah"], ["industry", "Dunia usaha / industri"],
  ["community", "Komunitas / organisasi"], ["education", "Perguruan tinggi / pendidikan"], ["other", "Lainnya"],
] as const;
const statuses = [["active", "Aktif"], ["inactive", "Tidak aktif"], ["expired", "Kedaluwarsa"]] as const;

export function PartnersManager({ initialData }: { initialData: InitialData }) {
  const [items, setItems] = useState(initialData.partners as Partner[]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PartnerForm>(emptyForm);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const filtered = useMemo(() => items.filter((item) => {
    const term = search.trim().toLocaleLowerCase("id-ID");
    const matches = !term || [item.name, item.cooperation_type, item.contact_person, item.agreement_number]
      .some((value) => (value ?? "").toLocaleLowerCase("id-ID").includes(term));
    return matches && (statusFilter === "all" || item.status === statusFilter)
      && (categoryFilter === "all" || item.category === categoryFilter);
  }), [items, search, statusFilter, categoryFilter]);

  function reset() { setEditingId(null); setForm(emptyForm); }
  function edit(item: Partner) {
    const { id, created_at: _createdAt, ...values } = item;
    setEditingId(id); setForm({ ...emptyForm, ...values }); setMessage("");
  }
  function update<K extends keyof PartnerForm>(key: K, value: PartnerForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  async function save() {
    setBusy(true); setMessage("");
    try {
      const result = await savePartner({ data: { ...(editingId ? { id: editingId } : {}), ...form } });
      setItems((current) => editingId
        ? current.map((item) => item.id === editingId ? result.partner as Partner : item)
        : [...current, result.partner as Partner].sort((a, b) => a.name.localeCompare(b.name, "id")));
      setMessage("Data mitra berhasil disimpan.");
      reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Data mitra belum dapat disimpan.");
    } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm("Hapus data mitra ini? Tindakan ini tidak dapat dibatalkan.")) return;
    try {
      await deletePartner({ data: { id } });
      setItems((current) => current.filter((item) => item.id !== id));
      if (editingId === id) reset();
      setMessage("Data mitra dihapus.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Data mitra belum dapat dihapus."); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold">Manajemen Mitra</h2><p className="mt-1 text-sm text-muted-foreground">Kelola lembaga mitra, informasi kerja sama, kontak, dokumen, dan masa berlaku kemitraan.</p></div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{items.length} mitra</span>
      </div>
      <section className="rounded-2xl border bg-card p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-2"><Building2 className="size-5 text-primary" /><h3 className="font-semibold">{editingId ? "Ubah data mitra" : "Tambah mitra baru"}</h3></div>
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Nama mitra *<input required value={form.name} onChange={(event) => update("name", event.target.value)} maxLength={200} className="h-10 rounded-md border bg-background px-3 font-normal" placeholder="Nama lembaga / perusahaan / instansi" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Kategori<select value={form.category} onChange={(event) => update("category", event.target.value as PartnerForm["category"])} className="h-10 rounded-md border bg-background px-3 font-normal">{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="grid gap-1.5 text-sm font-medium">Jenis kerja sama<input value={form.cooperation_type} onChange={(event) => update("cooperation_type", event.target.value)} maxLength={200} className="h-10 rounded-md border bg-background px-3 font-normal" placeholder="Pendidikan, penelitian, magang…" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Nomor MoU / PKS<input value={form.agreement_number} onChange={(event) => update("agreement_number", event.target.value)} maxLength={160} className="h-10 rounded-md border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Status<select value={form.status} onChange={(event) => update("status", event.target.value as PartnerForm["status"])} className="h-10 rounded-md border bg-background px-3 font-normal">{statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="grid gap-1.5 text-sm font-medium">Tanggal mulai<input type="date" value={form.start_date ?? ""} onChange={(event) => update("start_date", event.target.value || null)} className="h-10 rounded-md border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Tanggal berakhir<input type="date" value={form.end_date ?? ""} onChange={(event) => update("end_date", event.target.value || null)} className="h-10 rounded-md border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Nama narahubung<input value={form.contact_person} onChange={(event) => update("contact_person", event.target.value)} maxLength={200} className="h-10 rounded-md border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Nomor telepon / WhatsApp<input value={form.contact_phone} onChange={(event) => update("contact_phone", event.target.value)} maxLength={60} className="h-10 rounded-md border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Email kontak<input type="email" value={form.contact_email} onChange={(event) => update("contact_email", event.target.value)} maxLength={200} className="h-10 rounded-md border bg-background px-3 font-normal" /></label>
            <label className="grid gap-1.5 text-sm font-medium">Website (HTTPS)<input type="url" value={form.website_url} onChange={(event) => update("website_url", event.target.value)} className="h-10 rounded-md border bg-background px-3 font-normal" placeholder="https://…" /></label>
            <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">URL logo (HTTPS)<input type="url" value={form.logo_url} onChange={(event) => update("logo_url", event.target.value)} className="h-10 rounded-md border bg-background px-3 font-normal" placeholder="https://…" /></label>
          </div>
          <label className="grid gap-1.5 text-sm font-medium">Profil / ruang lingkup kerja sama<Textarea value={form.description} onChange={(event) => update("description", event.target.value)} rows={3} maxLength={5000} placeholder="Jelaskan profil mitra dan bentuk kerja sama…" /></label>
          <label className="grid gap-1.5 text-sm font-medium">Catatan internal<Textarea value={form.notes} onChange={(event) => update("notes", event.target.value)} rows={2} maxLength={5000} /></label>
          <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy || form.name.trim().length < 2} onClick={() => void save()}>{busy ? "Menyimpan…" : editingId ? "Simpan perubahan" : "Simpan mitra"}</Button>{editingId ? <Button type="button" variant="outline" onClick={reset}>Batal</Button> : <Button type="button" variant="outline" onClick={() => { reset(); setMessage(""); }}><Plus className="mr-1 size-4" />Kosongkan</Button>}</div>
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        </div>
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-48 flex-1"><Search aria-hidden="true" className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><input value={search} onChange={(event) => setSearch(event.target.value)} className="h-9 w-full rounded-md border bg-background pl-9 pr-3 text-sm" placeholder="Cari nama, jenis kerja sama, kontak, nomor MoU…" /></label>
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="all">Semua kategori</option>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="all">Semua status</option>{statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </div>
        {filtered.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Belum ada mitra yang sesuai.</p> : <div className="grid gap-3 md:grid-cols-2">{filtered.map((item) => <article key={item.id} className="rounded-xl border bg-card p-4">
          <div className="flex items-start gap-3">
            {item.logo_url ? <img src={item.logo_url} alt="" loading="lazy" className="size-12 rounded-lg border object-contain" /> : <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted"><Building2 className="size-5 text-muted-foreground" /></div>}
            <div className="min-w-0 flex-1"><div className="flex flex-wrap gap-2"><span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">{categories.find(([value]) => value === item.category)?.[1] ?? item.category}</span><span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{statuses.find(([value]) => value === item.status)?.[1] ?? item.status}</span></div><h4 className="mt-2 font-semibold">{item.name}</h4><p className="mt-1 text-sm text-muted-foreground">{item.cooperation_type || "Jenis kerja sama belum dicantumkan"}</p></div>
            <div className="flex shrink-0 gap-1"><Button type="button" size="icon" variant="ghost" aria-label={`Ubah mitra ${item.name}`} onClick={() => edit(item)}><Pencil className="size-4" /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Hapus mitra ${item.name}`} onClick={() => void remove(item.id)}><Trash2 className="size-4" /></Button></div>
          </div>
          {item.description && <p className="mt-3 text-sm">{item.description}</p>}
          <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
            {item.agreement_number && <p>MoU/PKS: {item.agreement_number}</p>}
            {(item.start_date || item.end_date) && <p>Masa kerja sama: {item.start_date || "—"} s.d. {item.end_date || "—"}</p>}
            {item.contact_person && <p>Kontak: {item.contact_person}{item.contact_phone ? ` · ${item.contact_phone}` : ""}</p>}
            {item.contact_email && <p>Email: {item.contact_email}</p>}
            {item.website_url && <a href={item.website_url} target="_blank" rel="noreferrer" className="w-fit text-primary underline">Website mitra</a>}
          </div>
        </article>)}</div>}
      </section>
    </div>
  );
}
