import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";

const fieldSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  type: z.enum(["short_text","paragraph","multiple_choice","checkboxes","dropdown","date","number","file"]),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  helpText: z.string().max(300).default(""),
});
const serviceSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  title: z.string().trim().min(3).max(160),
  description: z.string().max(2000).default(""),
  icon: z.enum(["file-text","book-open","clipboard-list"]).default("file-text"),
  fields: z.array(fieldSchema).min(1).max(60),
  is_published: z.boolean().default(false),
});

async function assertAdmin(supabase: any, userId: string) {
  const [admin, superAdmin] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (admin.error || superAdmin.error || (!admin.data && !superAdmin.data)) throw new Error("Akses ditolak.");
}

export const listServiceCatalog = createServerFn({ method: "GET" }).middleware([requireAuth]).handler(async ({context}) => {
  await assertAdmin(context.supabase, context.userId);
  const {data,error}=await context.supabase.from("service_catalog").select("*").order("created_at",{ascending:false});
  if(error) throw new Error("Daftar layanan belum dapat dimuat. Periksa migrasi service catalog.");
  return {services:data??[]};
});

export const saveServiceCatalog = createServerFn({ method: "POST" }).middleware([requireAuth])
.inputValidator((input)=>serviceSchema.parse(input)).handler(async ({data,context})=>{
  await assertAdmin(context.supabase,context.userId);
  const payload={slug:data.slug,title:data.title,description:data.description,icon:data.icon,fields:data.fields,is_published:data.is_published,updated_by:context.userId};
  const query=data.id
    ? context.supabase.from("service_catalog").update(payload).eq("id",data.id).select("id").maybeSingle()
    : context.supabase.from("service_catalog").insert({...payload,created_by:context.userId}).select("id").single();
  const {data:row,error}=await query;
  if(error||!row) throw new Error(error?.code==="23505"?"Alamat layanan sudah digunakan.":"Layanan belum dapat disimpan.");
  return {id:row.id};
});

export const deleteServiceCatalog = createServerFn({ method: "POST" }).middleware([requireAuth])
.inputValidator((input)=>z.object({id:z.string().uuid()}).parse(input)).handler(async ({data,context})=>{
  await assertAdmin(context.supabase,context.userId);
  const {data:service,error:readError}=await context.supabase.from("service_catalog").select("slug").eq("id",data.id).maybeSingle();
  if(readError||!service) throw new Error("Layanan tidak ditemukan.");
  const {count,error:countError}=await context.supabase.from("service_requests").select("id",{count:"exact",head:true}).eq("service",service.slug);
  if(countError) throw new Error("Riwayat pengajuan belum dapat diperiksa.");
  if((count??0)>0) throw new Error("Layanan memiliki riwayat pengajuan. Nonaktifkan publikasi, jangan hapus agar riwayat mahasiswa tetap aman.");
  const {error}=await context.supabase.from("service_catalog").delete().eq("id",data.id);
  if(error) throw new Error("Layanan belum dapat dihapus.");
  return {deleted:true};
});
