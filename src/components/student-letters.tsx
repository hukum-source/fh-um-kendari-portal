import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FileCheck2, Download, LoaderCircle, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { LetterTemplates, type LetterTemplate } from "./letter-templates";
import { listLetterTemplates } from "@/lib/letters.functions";
import { getStudentLetterWorkspace, getStudentLetterDownload, issueStudentLetter, saveStudentLetterSettings } from "@/lib/student-letters.functions";
import { emptyActiveLetterSettings } from "@/lib/student-letter-schema";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { deliverFile } from "@/lib/file-download";

type Workspace = Awaited<ReturnType<typeof getStudentLetterWorkspace>>;
export function StudentLetters({ initialData }: { initialData: Workspace }) {
  const [workspace, setWorkspace] = useState(initialData);
  const [settings, setSettings] = useState(initialData.settings ?? emptyActiveLetterSettings);
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [ready, setReady] = useState<{ id: string; blob: Blob; filename: string } | null>(null);
  const loadTemplates = useServerFn(listLetterTemplates);
  const reload = useServerFn(getStudentLetterWorkspace);
  const issue = useSavingServerFn(issueStudentLetter);
  const saveSettings = useSavingServerFn(saveStudentLetterSettings);
  const getFile = useServerFn(getStudentLetterDownload);
  useEffect(() => { if (workspace.staff) void loadTemplates().then(r => setTemplates(r.templates)).catch(() => setMessage("Template belum dapat dimuat.")); }, [loadTemplates, workspace.staff]);
  async function prepare(id: string) {
    const file = await getFile({ data: { id } });
    const binary = atob(file.base64);
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    setReady({ id, blob: new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), filename: file.filename });
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(""); setReady(null);
    const id = requestId ?? crypto.randomUUID(); setRequestId(id);
    try {
      const result = await issue({ data: { request_id: id, answers } });
      setWorkspace(await reload()); setRequestId(null);
      await prepare(result.id);
      setMessage("Surat berhasil dibuat dan siap diunduh.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Surat belum dapat dibuat."); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true); setMessage("");
    try { await saveSettings({ data: settings }); setWorkspace(await reload()); setMessage("Pengaturan surat tersimpan."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Pengaturan belum dapat disimpan."); }
    finally { setBusy(false); }
  }
  async function prepareHistory(id: string) {
    setBusy(true); setMessage(""); setReady(null);
    try { await prepare(id); } catch (error) { setMessage(error instanceof Error ? error.message : "Unduhan belum tersedia."); }
    finally { setBusy(false); }
  }
  const hasIdentity = Boolean(workspace.identity.name && workspace.identity.nim && workspace.identity.program);
  return <div className="space-y-6">
    <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileCheck2 /></span><h2 className="text-xl font-bold">Surat Keterangan Aktif Kuliah</h2></div>
    {workspace.staff ? <>
      <LetterTemplates templates={templates} onChange={setTemplates} />
      <section className="space-y-4 border-t pt-5">
        <h3 className="font-semibold">Pengaturan surat aktif kuliah</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Template hasil surat<select aria-label="Template hasil surat" value={settings.template_id ?? ""} onChange={e => setSettings({ ...settings, template_id: e.target.value || null })} className="h-10 w-full rounded-md border bg-background px-3"><option value="">Pilih template</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Awalan nomor surat<Input value={settings.number_prefix} maxLength={60} onChange={e => setSettings({ ...settings, number_prefix: e.target.value })} /></label>
          <label className="grid gap-1.5 text-sm font-medium">Nama penandatangan<Input value={settings.signer_name} maxLength={200} onChange={e => setSettings({ ...settings, signer_name: e.target.value })} /></label>
          <label className="grid gap-1.5 text-sm font-medium">Jabatan penandatangan<Input value={settings.signer_title} maxLength={200} onChange={e => setSettings({ ...settings, signer_title: e.target.value })} /></label>
        </div>
        <label className="flex items-center gap-3 text-sm font-medium"><Switch checked={settings.enabled} onCheckedChange={enabled => setSettings({ ...settings, enabled })} />Aktifkan penerbitan otomatis</label>
        <Button disabled={busy} onClick={() => void save()}>{busy ? <LoaderCircle className="animate-spin" /> : <Save />}Simpan pengaturan</Button>
      </section>
    </> : !workspace.available ? <p role="status" className="border-l-2 border-primary bg-muted/40 p-4 text-sm text-muted-foreground">Layanan surat aktif kuliah belum tersedia. Template resmi sedang disiapkan oleh fakultas.</p> : <form onSubmit={submit} className="space-y-4">
      <dl className="grid gap-4 border-y py-4 sm:grid-cols-3">{[["Nama mahasiswa", workspace.identity.name], ["NIM", workspace.identity.nim], ["Program studi", workspace.identity.program]].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value || "Belum diisi"}</dd></div>)}</dl>
      {!hasIdentity && <p role="alert" className="text-sm text-destructive">Lengkapi nama, NIM, dan program studi pada profil akun terlebih dahulu.</p>}
      <div className="grid gap-4 sm:grid-cols-2">{workspace.fields.map(field => <label key={field.key} className="grid gap-1.5 text-sm font-medium">{field.label}<Input required maxLength={5000} value={answers[field.key] ?? ""} onChange={e => { setAnswers({ ...answers, [field.key]: e.target.value }); setRequestId(null); }} /></label>)}</div>
      <Button type="submit" disabled={busy || !hasIdentity}>{busy ? <LoaderCircle className="animate-spin" /> : <FileCheck2 />}Buat surat</Button>
    </form>}
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    {ready && <div className="flex flex-wrap items-center gap-3 border-l-4 border-campus-gold bg-muted/40 p-4"><FileCheck2 className="text-primary" /><span className="font-medium">Surat siap diunduh</span><Button onClick={() => void deliverFile(ready.blob, ready.filename)}><Download />Unduh surat Word</Button></div>}
    <section className="space-y-3 border-t pt-5"><h3 className="font-semibold">{workspace.staff ? "Riwayat surat mahasiswa" : "Surat saya"}</h3>
      {!workspace.letters.length ? <p className="py-5 text-sm text-muted-foreground">Belum ada surat aktif kuliah.</p> : <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-muted"><tr><th className="p-3 text-left">Nomor surat</th><th className="p-3 text-left">Mahasiswa</th><th className="p-3 text-left">Tanggal</th><th className="p-3 text-right">Dokumen</th></tr></thead><tbody>{workspace.letters.map(letter => {
        const values = letter.answers && typeof letter.answers === "object" && !Array.isArray(letter.answers) ? letter.answers : {};
        return <tr key={letter.id} className="border-t"><td className="max-w-64 break-all p-3">{letter.letter_number}</td><td className="p-3">{String(values["nama_mahasiswa"] ?? "—")}</td><td className="whitespace-nowrap p-3">{new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Makassar" }).format(new Date(letter.created_at))}</td><td className="p-3 text-right"><Button variant="outline" size="sm" disabled={busy} onClick={() => void prepareHistory(letter.id)}><Download />Siapkan unduhan</Button></td></tr>;
      })}</tbody></table></div>}
    </section>
  </div>;
}
