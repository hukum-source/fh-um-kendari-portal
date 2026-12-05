import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BACKUP_TABLES, type BackupFile } from "./backup";

async function assertSuperAdmin(supabase: { rpc: (fn: "has_role", args: { _user_id: string; _role: "super_admin" }) => PromiseLike<{ data: boolean | null; error: unknown }> }, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" });
  if (error || !data) throw new Error("Hanya Super Admin yang dapat mencadangkan atau memulihkan data.");
}

/** Exports every portal table as JSON. Storage files and login accounts are not included. */
export const exportBackup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BackupFile> => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tables: Record<string, unknown[]> = {};
    for (const { name } of BACKUP_TABLES) {
      const rows: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseAdmin.from(name as "profiles").select("*").range(from, from + 999);
        if (error) throw new Error(`Tabel ${name} belum dapat dicadangkan.`);
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      tables[name] = rows;
    }
    return { app: "portal-fh-umk", version: 1, created_at: new Date().toISOString(), tables: JSON.parse(JSON.stringify(tables)) };
  });

const backupSchema = z.object({
  app: z.literal("portal-fh-umk"),
  version: z.literal(1),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

/** Restores a backup by inserting or overwriting rows with the same id. Rows not in the backup stay. */
export const restoreBackup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => backupSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const report: Array<{ table: string; restored: number; failed: number }> = [];
    for (const { name, key } of BACKUP_TABLES) {
      let rows = data.tables[name] ?? [];
      if (!rows.length) continue;
      if (name === "navigation_items") rows = [...rows].sort((a, b) => (a["parent_id"] ? 1 : 0) - (b["parent_id"] ? 1 : 0));
      let restored = 0, failed = 0;
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await supabaseAdmin.from(name as "profiles").upsert(chunk as never, { onConflict: key });
        if (!error) { restored += chunk.length; continue; }
        // Retry one by one so a single row (e.g. of a deleted account) does not block the rest.
        for (const row of chunk) {
          const { error: rowError } = await supabaseAdmin.from(name as "profiles").upsert(row as never, { onConflict: key });
          if (rowError) failed++; else restored++;
        }
      }
      report.push({ table: name, restored, failed });
    }
    await supabaseAdmin.from("audit_logs").insert({ actor_id: context.userId, action: "update", module: "backup", summary: "Memulihkan data dari cadangan" } as never);
    return { report };
  });
