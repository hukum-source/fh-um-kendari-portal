import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { requireAuth } from "./auth-mfa-middleware";
import { getSupabaseAdmin } from "./supabase-admin.server";

const PORTAL_BUCKET = "portal-files";
const FOLDER_MARKER = ".folder";
const ALLOWED_PORTAL_MIMES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/zip",
];

export type PortalStorageEntry = {
  name: string;
  id: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  metadata?: { size?: number; mimetype?: string } | null;
};

type DbClient = SupabaseClient<Database>;

function safeSegment(value: string): string {
  return value
    .trim()
    .replace(/[\\/]+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100);
}

function normalizePath(rawPath: string): string[] {
  const parts = rawPath
    .split(/[\\/]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (part === "." || part === ".." || part.includes("..")) {
      throw new Error("Jalur folder tidak valid.");
    }
  }
  return parts.map(safeSegment).filter(Boolean);
}

function joinParts(...parts: string[]): string {
  return parts.filter(Boolean).join("/");
}

async function resolveStorageDb(context: {
  supabase: DbClient;
  userId: string;
}): Promise<{ db: DbClient; isAdmin: boolean }> {
  const account = await context.supabase.auth.getUser();
  if (account.error || account.data.user?.id !== context.userId) {
    throw new Error("Akses ditolak.");
  }
  const admin = await getSupabaseAdmin();
  return { db: admin ?? context.supabase, isAdmin: Boolean(admin) };
}

function isBucketMissingError(error: { message?: string } | null | undefined): boolean {
  const msg = (error?.message ?? "").toLowerCase();
  return msg.includes("bucket not found") || msg.includes("does not exist");
}

async function ensurePortalBucket(db: DbClient, isAdmin: boolean): Promise<void> {
  if (!isAdmin) return;
  await db.storage.createBucket(PORTAL_BUCKET, {
    public: false,
    fileSizeLimit: 52428800,
    allowedMimeTypes: ALLOWED_PORTAL_MIMES,
  });
}

async function listDirectory(
  db: DbClient,
  isAdmin: boolean,
  fullPrefix: string,
): Promise<{ folders: PortalStorageEntry[]; files: PortalStorageEntry[] }> {
  let res = await db.storage
    .from(PORTAL_BUCKET)
    .list(fullPrefix, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (res.error && isBucketMissingError(res.error) && isAdmin) {
    await ensurePortalBucket(db, isAdmin);
    res = await db.storage
      .from(PORTAL_BUCKET)
      .list(fullPrefix, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  }
  if (res.error) {
    throw new Error("Penyimpanan belum tersedia. Pastikan migrasi 0024 telah diterapkan.");
  }
  const rows = (res.data ?? []).filter(
    (item) => item.name !== FOLDER_MARKER && item.name !== ".emptyFolderPlaceholder",
  ) as PortalStorageEntry[];

  const folders = rows
    .filter((item) => !item.id)
    .sort((a, b) => a.name.localeCompare(b.name, "id-ID"));
  const files = rows
    .filter((item) => Boolean(item.id))
    .sort((a, b) => a.name.localeCompare(b.name, "id-ID"));

  return { folders, files };
}

async function moveStorageTree(db: DbClient, from: string, to: string): Promise<void> {
  const { data, error } = await db.storage.from(PORTAL_BUCKET).list(from, { limit: 1000 });
  if (error) throw error;
  for (const entry of data ?? []) {
    const source = joinParts(from, entry.name);
    const target = joinParts(to, entry.name);
    if (!entry.id) {
      await moveStorageTree(db, source, target);
    } else {
      const { error: moveError } = await db.storage.from(PORTAL_BUCKET).move(source, target);
      if (moveError) throw moveError;
    }
  }
}

async function removeStorageTree(db: DbClient, prefix: string): Promise<void> {
  const { data, error } = await db.storage.from(PORTAL_BUCKET).list(prefix, { limit: 1000 });
  if (error) throw error;
  for (const entry of data ?? []) {
    const target = joinParts(prefix, entry.name);
    if (!entry.id) {
      await removeStorageTree(db, target);
    } else {
      const { error: removeError } = await db.storage.from(PORTAL_BUCKET).remove([target]);
      if (removeError) throw removeError;
    }
  }
  await db.storage.from(PORTAL_BUCKET).remove([joinParts(prefix, FOLDER_MARKER)]);
}

const pathSchema = z.string().max(500).default("");

export const listPortalFiles = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => z.object({ path: pathSchema }).parse(input))
  .handler(async ({ data, context }) => {
    const { db, isAdmin } = await resolveStorageDb(context);
    const segments = normalizePath(data.path);
    const prefix = joinParts(context.userId, ...segments);
    return listDirectory(db, isAdmin, prefix);
  });

export const createPortalFolder = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        path: pathSchema,
        name: z.string().trim().min(1, "Nama folder tidak boleh kosong.").max(300),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { db, isAdmin } = await resolveStorageDb(context);
    const baseSegments = normalizePath(data.path);
    const newSegments = normalizePath(data.name);
    if (newSegments.length === 0) {
      throw new Error("Nama folder tidak boleh kosong.");
    }

    const basePrefix = joinParts(context.userId, ...baseSegments);
    let accumulated = basePrefix;
    const markerBytes = new Uint8Array(Buffer.from("folder", "utf8"));

    for (const seg of newSegments) {
      accumulated = joinParts(accumulated, seg);
      const markerPath = joinParts(accumulated, FOLDER_MARKER);
      let up = await db.storage.from(PORTAL_BUCKET).upload(markerPath, markerBytes, {
        contentType: "text/plain",
        upsert: true,
      });
      if (up.error && isBucketMissingError(up.error) && isAdmin) {
        await ensurePortalBucket(db, isAdmin);
        up = await db.storage.from(PORTAL_BUCKET).upload(markerPath, markerBytes, {
          contentType: "text/plain",
          upsert: true,
        });
      }
      if (up.error) {
        throw new Error("Folder belum dapat dibuat. Periksa nama folder atau izin penyimpanan.");
      }
    }

    const listed = await listDirectory(db, isAdmin, basePrefix);
    const topName = newSegments[0]!;
    if (!listed.folders.some((f) => f.name.toLowerCase() === topName.toLowerCase())) {
      listed.folders = [...listed.folders, { name: topName, id: null }].sort((a, b) =>
        a.name.localeCompare(b.name, "id-ID"),
      );
    }

    return {
      createdSegments: newSegments,
      ...listed,
    };
  });

export const uploadPortalFile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        path: pathSchema,
        fileName: z.string().trim().min(1).max(200),
        contentType: z.string().trim().max(200).default("application/octet-stream"),
        base64: z.string().min(1),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { db, isAdmin } = await resolveStorageDb(context);
    const baseSegments = normalizePath(data.path);
    const cleanFileName = safeSegment(data.fileName);
    if (!cleanFileName) throw new Error("Nama berkas tidak valid.");

    const bytes = new Uint8Array(Buffer.from(data.base64, "base64"));
    if (bytes.byteLength > 50 * 1024 * 1024) {
      throw new Error("Ukuran maksimal setiap berkas adalah 50 MB.");
    }

    const lower = cleanFileName.toLowerCase();
    const resolvedType =
      data.contentType ||
      (lower.endsWith(".txt")
        ? "text/plain"
        : lower.endsWith(".csv")
          ? "text/csv"
          : "application/octet-stream");

    const basePrefix = joinParts(context.userId, ...baseSegments);
    const objectPath = joinParts(basePrefix, cleanFileName);

    let up = await db.storage.from(PORTAL_BUCKET).upload(objectPath, bytes, {
      contentType: resolvedType,
      upsert: false,
    });
    if (up.error && isBucketMissingError(up.error) && isAdmin) {
      await ensurePortalBucket(db, isAdmin);
      up = await db.storage.from(PORTAL_BUCKET).upload(objectPath, bytes, {
        contentType: resolvedType,
        upsert: false,
      });
    }
    if (up.error) {
      throw new Error(
        `Gagal mengunggah ${cleanFileName}. Pastikan jenis berkas diizinkan dan belum ada berkas bernama sama.`,
      );
    }

    return listDirectory(db, isAdmin, basePrefix);
  });

export const renamePortalEntry = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        path: pathSchema,
        oldName: z.string().trim().min(1).max(200),
        newName: z.string().trim().min(1).max(200),
        isFolder: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { db, isAdmin } = await resolveStorageDb(context);
    const baseSegments = normalizePath(data.path);
    const oldClean = safeSegment(data.oldName);
    const newClean = safeSegment(data.newName);
    if (!oldClean || !newClean) throw new Error("Nama tidak valid.");

    const basePrefix = joinParts(context.userId, ...baseSegments);
    const from = joinParts(basePrefix, oldClean);
    const to = joinParts(basePrefix, newClean);

    try {
      if (data.isFolder) {
        await moveStorageTree(db, from, to);
      } else {
        const { error } = await db.storage.from(PORTAL_BUCKET).move(from, to);
        if (error) throw error;
      }
    } catch {
      throw new Error("Nama belum dapat diubah.");
    }

    return listDirectory(db, isAdmin, basePrefix);
  });

export const movePortalEntry = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        fromPath: pathSchema,
        toPath: pathSchema,
        name: z.string().trim().min(1).max(200),
        isFolder: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { db, isAdmin } = await resolveStorageDb(context);
    const fromSegments = normalizePath(data.fromPath);
    const toSegments = normalizePath(data.toPath);
    const entryClean = safeSegment(data.name);
    if (!entryClean) throw new Error("Nama item tidak valid.");

    const fromPrefix = joinParts(context.userId, ...fromSegments);
    const toPrefix = joinParts(context.userId, ...toSegments);
    const from = joinParts(fromPrefix, entryClean);
    const to = joinParts(toPrefix, entryClean);

    if (to === from || to.startsWith(`${from}/`)) {
      throw new Error("Folder tidak dapat dipindahkan ke dalam dirinya sendiri.");
    }

    try {
      if (data.isFolder) {
        await moveStorageTree(db, from, to);
      } else {
        const { error } = await db.storage.from(PORTAL_BUCKET).move(from, to);
        if (error) throw error;
      }
    } catch {
      throw new Error("Pemindahan gagal. Pastikan folder tujuan sudah tersedia.");
    }

    return listDirectory(db, isAdmin, fromPrefix);
  });

export const deletePortalEntry = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        path: pathSchema,
        name: z.string().trim().min(1).max(200),
        isFolder: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { db, isAdmin } = await resolveStorageDb(context);
    const baseSegments = normalizePath(data.path);
    const entryClean = safeSegment(data.name);
    if (!entryClean) throw new Error("Nama item tidak valid.");

    const basePrefix = joinParts(context.userId, ...baseSegments);
    const target = joinParts(basePrefix, entryClean);

    try {
      if (data.isFolder) {
        await removeStorageTree(db, target);
      } else {
        const { error } = await db.storage.from(PORTAL_BUCKET).remove([target]);
        if (error) throw error;
      }
    } catch {
      throw new Error("Item belum dapat dihapus.");
    }

    return listDirectory(db, isAdmin, basePrefix);
  });
