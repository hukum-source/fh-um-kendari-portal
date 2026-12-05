import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ImageUploadField } from "@/components/image-upload-field";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { emptyLetterhead, letterheadCss, letterheadHtml, type Letterhead } from "@/lib/letterhead";
import { getLetterhead, saveLetterhead } from "@/lib/letterhead.functions";

const fields: Array<[keyof Letterhead, string, string]> = [
  ["line1", "Baris 1", "Contoh: Universitas Muhammadiyah Kendari"],
  ["line2", "Baris 2 (utama)", "Contoh: Fakultas Hukum"],
  ["line3", "Baris 3 (opsional)", "Contoh: Program Studi Ilmu Hukum"],
  ["address", "Alamat", "Alamat lengkap kantor"],
  ["contact", "Kontak", "Telepon · Email · Situs web"],
];

export function LetterheadManager() {
  const load = useServerFn(getLetterhead);
  const save = useSavingServerFn(saveLetterhead);
  const [form, setForm] = useState<Letterhead | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { load().then((r) => setForm(r.letterhead)).catch(() => setForm(emptyLetterhead)); }, [load]);
  if (!form) return <p className="text-sm text-muted-foreground">Memuat kop…</p>;
  async function submit() {
    if (!form) return;
    setBusy(true); setMessage("");
    try { await save({ data: form }); setMessage("Kop tersimpan. Semua ekspor layanan dan surat memakai kop ini."); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Kop belum dapat disimpan."); }
    finally { setBusy(false); }
  }
  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm">
      <div><h2 className="text-xl font-bold">Kop Surat & Ekspor</h2><p className="text-sm text-muted-foreground">Dipakai pada cetak/PDF layanan mahasiswa, bukti pengajuan, dan surat. Margin dokumen: kiri 4 cm, atas 4 cm, kanan 3 cm, bawah 3 cm.</p></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <ImageUploadField id="kop-logo" label="Logo kop" folder="home" value={form.logo_url} onChange={(url) => setForm({ ...form, logo_url: url })} />
          {fields.map(([k, label, ph]) => (
            <div key={k} className="grid gap-1.5"><Label htmlFor={`kop-${k}`}>{label}</Label><Input id={`kop-${k}`} value={form[k]} placeholder={ph} maxLength={k === "address" || k === "contact" ? 300 : 160} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></div>
          ))}
          <div className="flex items-center gap-3"><Button type="submit" disabled={busy} className="portal-gradient">{busy ? <LoaderCircle className="animate-spin" /> : <Save />} Simpan kop</Button>{message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}</div>
        </form>
        <div>
          <p className="mb-2 text-sm font-semibold">Pratinjau</p>
          <div className="rounded-xl border bg-white p-6 text-black shadow-inner">
            <style>{letterheadCss}</style>
            <div dangerouslySetInnerHTML={{ __html: letterheadHtml(form) }} />
          </div>
        </div>
      </div>
    </section>
  );
}
