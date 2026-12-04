import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const [a, s] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (a.error || s.error) throw new Error("Izin akun belum dapat diverifikasi.");
  if (!a.data && !s.data) throw new Error("Akses ditolak.");
}

export const listLetters = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase.from("letters").select("*").order("created_at", { ascending: false }).range(0, 4999);
    if (error) throw new Error("Daftar surat belum dapat dimuat.");
    return { letters: data ?? [] };
  });

const letterSchema = z.object({
  id: z.string().uuid().optional(),
  letter_number: z.string().trim().min(1, "Nomor surat wajib diisi.").max(120),
  letter_type: z.string().trim().min(1, "Jenis surat wajib diisi.").max(120),
  subject: z.string().trim().min(1, "Perihal wajib diisi.").max(300),
  recipient_name: z.string().trim().max(200),
  recipient_identifier: z.string().trim().max(60),
  body: z.string().max(20000),
  signer_name: z.string().trim().max(200),
  signer_title: z.string().trim().max(200),
  status: z.enum(["draft", "issued", "revoked"]),
});

export const saveLetter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => letterSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { id, ...fields } = data;
    let issuedAt: string | null = null;
    if (id) {
      const { data: current } = await context.supabase.from("letters").select("issued_at").eq("id", id).maybeSingle();
      issuedAt = current?.issued_at ?? null;
    }
    if (fields.status !== "draft" && !issuedAt) issuedAt = new Date().toISOString();
    if (fields.status === "draft") issuedAt = null;
    const row = { ...fields, issued_at: issuedAt, updated_by: context.userId };
    const result = id
      ? await context.supabase.from("letters").update(row).eq("id", id).select("*").single()
      : await context.supabase.from("letters").insert({ ...row, created_by: context.userId }).select("*").single();
    if (result.error || !result.data) throw new Error("Surat belum dapat disimpan.");
    return { letter: result.data };
  });

export const deleteLetter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("letters").delete().eq("id", data.id);
    if (error) throw new Error("Surat belum dapat dihapus.");
    return { deleted: true };
  });

export const verifyLetter = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ code: z.string().regex(/^[a-f0-9]{32}$/) }).parse(input))
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient<Database>(process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"]!, process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!, { auth: { persistSession: false } });
    const { data: rows, error } = await client.rpc("verify_letter", { _code: data.code });
    if (error) return { letter: null, error: "Verifikasi belum dapat dilakukan." };
    return { letter: rows?.[0] ?? null, error: null };
  });
