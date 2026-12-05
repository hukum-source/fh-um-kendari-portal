import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuthSession } from "@/lib/auth-session";
import { submitCustomServiceRequest } from "@/lib/service-catalog.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

type Field = { id:string; label:string; type:"short_text"|"paragraph"|"multiple_choice"|"checkboxes"|"dropdown"|"date"|"number"|"file"; required:boolean; options:string[]; helpText:string };
type Service = { slug:string; title:string; description:string; fields:Field[] };

export function CustomServiceForm({ service }: { service:Service }) {
  const { session, ready } = useAuthSession();
  const submit = useServerFn(submitCustomServiceRequest);
  const [answers,setAnswers] = useState<Record<string,string|string[]>>({});
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [code,setCode] = useState("");
  function setValue(id:string,value:string|string[]) { setAnswers((old)=>({...old,[id]:value})); }
  async function send(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const result = await submit({data:{slug:service.slug,answers}});
      setCode(result.code);
    } catch (err) { setError(err instanceof Error ? err.message : "Pengajuan gagal dikirim."); }
    finally { setBusy(false); }
  }
  if (!ready) return <p className="mt-8 text-sm text-muted-foreground">Memeriksa sesi akun…</p>;
  if (!session?.user) return <div className="mt-8 space-y-3"><p>Masuk dengan akun mahasiswa untuk mengisi formulir layanan ini.</p><Button asChild><a href={"/auth?service="+encodeURIComponent(service.slug)}>Masuk untuk mengajukan</a></Button></div>;
  if (code) return <div className="mt-8 rounded-xl border border-emerald-600/30 bg-emerald-50 p-5 text-emerald-900"><h2 className="font-semibold">Pengajuan berhasil dikirim</h2><p className="mt-1 text-sm">Nomor pengajuan: <strong>{code}</strong></p><p className="mt-2 text-sm">Pantau status melalui menu Layanan Mahasiswa di dashboard.</p><Button className="mt-4" variant="outline" onClick={()=>{setCode("");setAnswers({});}}>Kirim pengajuan lain</Button></div>;
  return <form onSubmit={send} className="mt-8 space-y-5 rounded-xl border bg-background p-4 sm:p-6">
    <div><h2 className="text-lg font-bold">Formulir Pengajuan</h2><p className="text-sm text-muted-foreground">Isi semua pertanyaan yang bertanda wajib.</p></div>
    {service.fields.map((f,i)=><div key={f.id} className="grid gap-2">
      <Label htmlFor={"custom-"+f.id}>{i+1}. {f.label}{f.required&&<span className="text-destructive"> *</span>}</Label>
      {f.helpText&&<p className="text-sm text-muted-foreground">{f.helpText}</p>}
      {f.type==="short_text" ? <Input id={"custom-"+f.id} required={f.required} value={String(answers[f.id]??"")} onChange={e=>setValue(f.id,e.target.value)}/> :
      f.type==="paragraph" ? <Textarea id={"custom-"+f.id} required={f.required} value={String(answers[f.id]??"")} onChange={e=>setValue(f.id,e.target.value)}/> :
      f.type==="date" ? <Input id={"custom-"+f.id} type="date" required={f.required} value={String(answers[f.id]??"")} onChange={e=>setValue(f.id,e.target.value)}/> :
      f.type==="number" ? <Input id={"custom-"+f.id} type="number" required={f.required} value={String(answers[f.id]??"")} onChange={e=>setValue(f.id,e.target.value)}/> :
      f.type==="file" ? <Input id={"custom-"+f.id} type="text" placeholder="Tempel tautan berkas (Google Drive, OneDrive, dll.)" required={f.required} value={String(answers[f.id]??"")} onChange={e=>setValue(f.id,e.target.value)}/> :
      f.type==="checkboxes" ? <div className="grid gap-2">{f.options.map(o=><label key={o} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={(answers[f.id] as string[]??[]).includes(o)} onChange={e=>setValue(f.id,e.target.checked?[...(answers[f.id] as string[]??[]),o]:(answers[f.id] as string[]??[]).filter(x=>x!==o))}/>{o}</label>)}</div> :
      f.type==="multiple_choice" ? <div className="grid gap-2">{f.options.map(o=><label key={o} className="flex items-center gap-2 text-sm"><input type="radio" name={f.id} required={f.required} checked={answers[f.id]===o} onChange={()=>setValue(f.id,o)}/>{o}</label>)}</div> :
      <select id={"custom-"+f.id} required={f.required} className="h-10 rounded-md border bg-background px-3 text-sm" value={String(answers[f.id]??"")} onChange={e=>setValue(f.id,e.target.value)}><option value="">Pilih jawaban</option>{f.options.map(o=><option key={o} value={o}>{o}</option>)}</select>}
    </div>)}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={busy}>{busy?"Mengirim…":"Kirim pengajuan"}</Button>
  </form>;
}
