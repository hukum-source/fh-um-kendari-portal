import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2, GripVertical, Save, LoaderCircle, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { confirmAction } from "@/components/confirm-dialog";
import { deleteServiceCatalog, listServiceCatalog, saveServiceCatalog } from "@/lib/service-catalog.functions";

type Field={id:string;label:string;type:"short_text"|"paragraph"|"multiple_choice"|"checkboxes"|"dropdown"|"date"|"number"|"file";required:boolean;options:string[];helpText:string};
type Service={id?:string;slug:string;title:string;description:string;icon:"file-text"|"book-open"|"clipboard-list";fields:Field[];is_published:boolean};
const empty=():Service=>({slug:"",title:"",description:"",icon:"file-text",is_published:false,fields:[{id:crypto.randomUUID(),label:"Pertanyaan tanpa judul",type:"short_text",required:false,options:[],helpText:""}]});
const types:[Field["type"],string][]=[["short_text","Jawaban singkat"],["paragraph","Paragraf"],["multiple_choice","Pilihan ganda"],["checkboxes","Kotak centang"],["dropdown","Dropdown"],["date","Tanggal"],["number","Angka"],["file","Unggah berkas"]];
export function ServiceCatalogManager(){
 const list=useServerFn(listServiceCatalog),save=useServerFn(saveServiceCatalog),remove=useServerFn(deleteServiceCatalog);
 const [items,setItems]=useState<Service[]>([]),[form,setForm]=useState<Service|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function refresh(){const r=await list();setItems(r.services as Service[]);}
 useEffect(()=>{void refresh().catch(e=>setError(e instanceof Error?e.message:"Data layanan gagal dimuat."));},[]);
 function patch(p:Partial<Service>){setForm(v=>v?{...v,...p}:v);}
 function patchField(id:string,p:Partial<Field>){setForm(v=>v?{...v,fields:v.fields.map(f=>f.id===id?{...f,...p}:f)}:v);}
 async function persist(){if(!form)return;setBusy(true);setError("");try{await save({data:form});setForm(null);setNotice("Layanan berhasil disimpan.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Layanan gagal disimpan.");}finally{setBusy(false);}}
 async function erase(s:Service){if(!s.id||!(await confirmAction(`Hapus layanan "${s.title}"?`,{description:"Layanan yang memiliki riwayat pengajuan tidak dapat dihapus."})))return;try{await remove({data:{id:s.id}});await refresh();setNotice("Layanan dihapus.");}catch(e){setError(e instanceof Error?e.message:"Layanan gagal dihapus.");}}
 return <section className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Manajemen Form Layanan</h2><p className="text-sm text-muted-foreground">Buat dan atur formulir layanan seperti Google Forms.</p></div><Button onClick={()=>{setError("");setForm(empty());}}><Plus className="mr-2 size-4"/>Tambah layanan</Button></div>
 {notice&&<p role="status" className="text-sm text-emerald-700">{notice}</p>}{error&&!form&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 {!items.length?<div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Belum ada layanan kustom. Tambahkan layanan pertama.</div>:<div className="grid gap-3">{items.map(s=><article key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"><div><h3 className="font-semibold">{s.title}</h3><p className="text-sm text-muted-foreground">/layanan/{s.slug} · {s.fields.length} pertanyaan · {s.is_published?"Dipublikasikan":"Draft"}</p></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={()=>setForm({...s})}><Pencil className="mr-1 size-4"/>Edit</Button><Button variant="destructive" size="sm" onClick={()=>void erase(s)}><Trash2 className="mr-1 size-4"/>Hapus</Button></div></article>)}</div>}
 {form&&<div className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6"><div className="flex items-center justify-between"><h3 className="text-lg font-bold">{form.id?"Edit layanan":"Layanan baru"}</h3><Button variant="ghost" onClick={()=>setForm(null)}>Tutup</Button></div>
 <div className="grid gap-3 sm:grid-cols-2"><div className="grid gap-1.5"><Label>Nama layanan</Label><Input value={form.title} onChange={e=>patch({title:e.target.value})}/></div><div className="grid gap-1.5"><Label>Slug / alamat URL</Label><Input value={form.slug} onChange={e=>patch({slug:e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,"-")})} placeholder="contoh: surat-keterangan"/></div></div>
 <div className="grid gap-1.5"><Label>Deskripsi</Label><Textarea value={form.description} onChange={e=>patch({description:e.target.value})}/></div>
 <div className="flex items-center gap-2"><input id="service-published" type="checkbox" checked={form.is_published} onChange={e=>patch({is_published:e.target.checked})}/><Label htmlFor="service-published">Publikasikan layanan</Label></div>
 <div className="space-y-3 border-t pt-4"><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">Pertanyaan formulir</h4><Button variant="outline" size="sm" onClick={()=>patch({fields:[...form.fields,{id:crypto.randomUUID(),label:"Pertanyaan baru",type:"short_text",required:false,options:[],helpText:""}]})}><Plus className="mr-1 size-4"/>Tambah pertanyaan</Button></div>
 {form.fields.map((f,i)=><div key={f.id} className="space-y-3 rounded-xl border bg-muted/20 p-4"><div className="flex items-center gap-2 text-xs text-muted-foreground"><GripVertical className="size-4"/>Pertanyaan {i+1}<span className="flex-1"/><Button size="sm" variant="ghost" disabled={form.fields.length===1} onClick={()=>patch({fields:form.fields.filter(x=>x.id!==f.id)})}><Trash2 className="size-4"/></Button></div>
 <Input aria-label="Judul pertanyaan" value={f.label} onChange={e=>patchField(f.id,{label:e.target.value})}/>
 <div className="grid gap-2 sm:grid-cols-2"><select aria-label="Jenis jawaban" className="h-10 rounded-md border bg-background px-3 text-sm" value={f.type} onChange={e=>patchField(f.id,{type:e.target.value as Field["type"]})}>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><Input aria-label="Petunjuk pertanyaan" placeholder="Deskripsi/petunjuk (opsional)" value={f.helpText} onChange={e=>patchField(f.id,{helpText:e.target.value})}/></div>
 {["multiple_choice","checkboxes","dropdown"].includes(f.type)&&<div className="grid gap-1.5"><Label>Opsi jawaban (satu opsi per baris)</Label><Textarea value={f.options.join("\n")} onChange={e=>patchField(f.id,{options:e.target.value.split("\n").map(x=>x.trim()).filter(Boolean)})}/></div>}
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.required} onChange={e=>patchField(f.id,{required:e.target.checked})}/>Wajib diisi</label></div>)}</div>
 {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setForm(null)}>Batal</Button><Button disabled={busy} onClick={()=>void persist()}>{busy?<LoaderCircle className="mr-2 size-4 animate-spin"/>:<Save className="mr-2 size-4"/>}Simpan layanan</Button></div></div>}</section>;
}
