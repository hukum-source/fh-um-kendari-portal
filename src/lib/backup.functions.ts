import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import {
  BACKUP_TABLES,
  EBIMBINGAN_BACKUP_TABLES,
  FROZEN_EBIMBINGAN_TABLES,
  OPTIONAL_SUKET_BACKUP_TABLES,
  type BackupFile,
} from "./backup";
import { isSchemaMissingError } from "./ebimbingan-rules";

async function assertSuperAdmin(
  supabase: {
    rpc: (
      fn: "has_role",
      args: { _user_id: string; _role: "super_admin" },
    ) => PromiseLike<{ data: boolean | null; error: unknown }>;
  },
  userId: string,
) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (error || !data)
    throw new Error("Hanya Super Admin yang dapat mencadangkan atau memulihkan data.");
}

/** Exports every portal table as JSON. Storage files and login accounts are not included. */
export const exportBackup = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tables: Record<string, unknown[]> = {};
    for (const { name } of BACKUP_TABLES) {
      const rows: unknown[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseAdmin
          .from(name as "profiles")
          .select("*")
          .range(from, from + 999);
        if (error) throw new Error(`Tabel ${name} belum dapat dicadangkan.`);
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      tables[name] = rows;
    }
    for (const { name } of [...EBIMBINGAN_BACKUP_TABLES, ...OPTIONAL_SUKET_BACKUP_TABLES]) {
      const rows: unknown[] = [];
      let missing = false;
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseAdmin
          .from(name as "profiles")
          .select("*")
          .range(from, from + 999);
        if (error) {
          if (isSchemaMissingError(error)) {
            missing = true;
            break;
          }
          throw new Error(`Tabel ${name} belum dapat dicadangkan.`);
        }
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      if (!missing) tables[name] = rows;
    }
    const file: BackupFile = {
      app: "portal-fh-umk",
      version: 1,
      created_at: new Date().toISOString(),
      tables: tables as BackupFile["tables"],
    };
    const total = Object.values(tables).reduce((n, rows) => n + rows.length, 0);
    return { json: JSON.stringify(file), created_at: file.created_at, total };
  });

const backupSchema = z.object({
  app: z.literal("portal-fh-umk"),
  version: z.literal(1),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

const OWNER_COLUMN: Record<string, string> = {
  service_requests: "student_id",
  service_catalog_submissions: "student_id",
  student_letters: "user_id",
  lecturer_profiles: "user_id",
  user_roles: "user_id",
};
function ownedByCaller(
  table: string,
  row: Record<string, unknown>,
  userId: string,
  ownLecturerIds: Set<string>,
) {
  if (table === "lecturer_academic_entries") return ownLecturerIds.has(String(row["lecturer_id"]));
  const col = OWNER_COLUMN[table];
  return !!col && row[col] === userId;
}

/** Restores a backup by inserting or overwriting rows with the same id. Rows not in the backup stay. */
export const restoreBackup = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => backupSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const report: Array<{ table: string; restored: number; failed: number }> = [];
    const own = await supabaseAdmin
      .from("lecturer_profiles")
      .select("id")
      .eq("user_id", context.userId);
    const ownLecturerIds = new Set<string>([
      ...(own.data ?? []).map((r) => r.id),
      ...(data.tables["lecturer_profiles"] ?? [])
        .filter((r) => r["user_id"] === context.userId)
        .map((r) => String(r["id"])),
    ]);
    for (const { name, key } of BACKUP_TABLES) {
      let rows = data.tables[name] ?? [];
      if (!rows.length) continue;
      // Keep only real columns of the live table, so a backup cannot inject unexpected fields.
      const cols = (await supabaseAdmin.rpc(
        "backup_table_columns" as never,
        { _table: name } as never,
      )) as unknown as { data: string[] | null; error: unknown };
      if (cols.error || !cols.data?.length) {
        report.push({ table: name, restored: 0, failed: rows.length });
        continue;
      }
      const allowed = new Set(cols.data);
      const total = rows.length;
      rows = rows
        .map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => allowed.has(k))))
        // A restore must not hand the restoring Super Admin decisions on their own requests or profiles.
        .filter((row) => !ownedByCaller(name, row, context.userId, ownLecturerIds));
      const skipped = total - rows.length;
      if (name === "navigation_items")
        rows = [...rows].sort((a, b) => (a["parent_id"] ? 1 : 0) - (b["parent_id"] ? 1 : 0));
      let restored = 0,
        failed = skipped;
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await supabaseAdmin
          .from(name as "profiles")
          .upsert(chunk as never, { onConflict: key });
        if (!error) {
          restored += chunk.length;
          continue;
        }
        // Retry one by one so a single row (e.g. of a deleted account) does not block the rest.
        for (const row of chunk) {
          const { error: rowError } = await supabaseAdmin
            .from(name as "profiles")
            .upsert(row as never, { onConflict: key });
          if (rowError) failed++;
          else restored++;
        }
      }
      report.push({ table: name, restored, failed });
    }
    for (const { name, key } of [...EBIMBINGAN_BACKUP_TABLES, ...OPTIONAL_SUKET_BACKUP_TABLES]) {
      let rows = data.tables[name] ?? [];
      if (!rows.length) continue;
      const cols = (await supabaseAdmin.rpc(
        "backup_table_columns" as never,
        { _table: name } as never,
      )) as unknown as { data: string[] | null; error: unknown };
      if (cols.error || !cols.data?.length) {
        report.push({ table: name, restored: 0, failed: rows.length });
        continue;
      }
      const allowed = new Set(cols.data);
      rows = rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([k]) => allowed.has(k))),
      );
      const ignoreDuplicates = FROZEN_EBIMBINGAN_TABLES.has(name);
      let restored = 0,
        failed = 0;
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await supabaseAdmin
          .from(name as "profiles")
          .upsert(chunk as never, { onConflict: key, ignoreDuplicates });
        if (!error) {
          restored += chunk.length;
          continue;
        }
        for (const row of chunk) {
          const { error: rowError } = await supabaseAdmin
            .from(name as "profiles")
            .upsert(row as never, { onConflict: key, ignoreDuplicates });
          if (rowError) failed++;
          else restored++;
        }
      }
      report.push({ table: name, restored, failed });
    }
    return { report };
  });
