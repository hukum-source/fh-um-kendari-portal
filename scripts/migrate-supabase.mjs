#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const BUCKETS = [
  {
    id: "profile-photos",
    public: true,
    fileSizeLimit: 3145728,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  {
    id: "portal-files",
    public: false,
    fileSizeLimit: 52428800,
    allowedMimeTypes: [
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
    ],
  },
  { id: "content-media", public: false, fileSizeLimit: 10485760 },
  { id: "custom-service-files", public: false, fileSizeLimit: 20971520 },
  {
    id: "guidance-files",
    public: false,
    fileSizeLimit: 20971520,
    allowedMimeTypes: [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/msword",
    ],
  },
  {
    id: "inventory-files",
    public: false,
    fileSizeLimit: 10485760,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  { id: "lecturer-evidence", public: false, fileSizeLimit: 20971520 },
  {
    id: "lecturer-photos",
    public: false,
    fileSizeLimit: 5242880,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  { id: "letter-templates", public: false, fileSizeLimit: 20971520 },
  { id: "service-files", public: false, fileSizeLimit: 20971520 },
  { id: "student-letter-results", public: false, fileSizeLimit: 20971520 },
];

// Topologically sorted (parents before children) across all 53 public tables.
const ORDERED_TABLES = [
  { name: "study_programs", key: "id" },
  { name: "profiles", key: "user_id" },
  { name: "user_roles", key: "id" },
  { name: "portal_settings", key: "key" },
  { name: "navigation_items", key: "id" },
  { name: "cms_pages", key: "id" },
  { name: "news_posts", key: "id" },
  { name: "agendas", key: "id" },
  { name: "banners", key: "id" },
  { name: "home_content_items", key: "id" },
  { name: "partners", key: "id" },
  { name: "announcements", key: "id" },
  { name: "notifications", key: "id" },
  { name: "opinion_posts", key: "id" },
  { name: "lecturer_profiles", key: "id" },
  { name: "tendik_profiles", key: "id" },
  { name: "lecturer_academic_entries", key: "id" },
  { name: "letter_templates", key: "id" },
  { name: "letter_template_versions", key: "id" },
  { name: "service_catalog", key: "id" },
  { name: "service_catalog_submissions", key: "id" },
  { name: "service_requests", key: "id" },
  { name: "service_request_events", key: "id" },
  { name: "student_letters", key: "id" },
  { name: "letters", key: "id" },
  { name: "letter_events", key: "id" },
  { name: "inventory_units", key: "id" },
  { name: "inventory_rooms", key: "id" },
  { name: "inventory_permissions", key: "id" },
  { name: "inventory_items", key: "id" },
  { name: "inventory_item_photos", key: "id" },
  { name: "inventory_item_histories", key: "id" },
  { name: "guidance_permissions", key: "id" },
  { name: "guidance_settings", key: "id" },
  { name: "guidance_number_sequences", key: "kind,year" },
  { name: "guidance_projects", key: "id" },
  { name: "dean_decisions", key: "id" },
  { name: "supervisor_assignments", key: "id" },
  { name: "guidance_stages", key: "id" },
  { name: "guidance_documents", key: "id" },
  { name: "guidance_document_versions", key: "id" },
  { name: "document_annotations", key: "id" },
  { name: "annotation_replies", key: "id" },
  { name: "guidance_sessions", key: "id" },
  { name: "guidance_validations", key: "id" },
  { name: "guidance_chat_rooms", key: "id" },
  { name: "guidance_messages", key: "id" },
  { name: "guidance_attachments", key: "id" },
  { name: "guidance_reports", key: "id" },
  { name: "guidance_report_signatures", key: "id" },
  { name: "audit_logs", key: "id" },
  { name: "page_views", key: "id" },
  { name: "login_attempts", key: "id" },
];

function requireEnv(name) {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`Variabel lingkungan ${name} belum diisi.`);
  return val;
}

function getTargetAdmin() {
  const url = requireEnv("SUPABASE_URL");
  const key = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  return { url, client: createClient(url, key, { auth: { persistSession: false } }) };
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const k = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[k] = "true";
      } else {
        flags[k] = next;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

async function ensureBuckets(client) {
  for (const b of BUCKETS) {
    const opts = { public: b.public, fileSizeLimit: b.fileSizeLimit };
    if (b.allowedMimeTypes) opts.allowedMimeTypes = b.allowedMimeTypes;
    const { error } = await client.storage.createBucket(b.id, opts);
    if (error && !/already exists/i.test(error.message)) {
      throw new Error(`Gagal membuat bucket ${b.id}: ${error.message}`);
    }
  }
}

async function runStatus() {
  const { url, client } = getTargetAdmin();
  console.log(`Target Supabase: ${new URL(url).hostname}`);
  const bucketsRes = await client.storage.listBuckets();
  console.log(
    `Storage buckets (${bucketsRes.data?.length ?? 0}/11):`,
    (bucketsRes.data ?? []).map((b) => b.id).sort(),
  );
  const usersRes = await client.auth.admin.listUsers({ perPage: 1, page: 1 });
  console.log(
    "Auth reachable:",
    !usersRes.error,
    "sample users:",
    usersRes.data?.users?.length ?? 0,
  );
  let ready = 0;
  let missing = 0;
  for (const { name } of ORDERED_TABLES) {
    const { error, count } = await client.from(name).select("*", { count: "exact" }).limit(1);
    if (error) {
      missing++;
    } else {
      ready++;
      if ((count ?? 0) > 0) console.log(`  - ${name}: ${count} baris`);
    }
  }
  console.log(`Tabel tersedia: ${ready}/${ORDERED_TABLES.length}, belum ada: ${missing}`);
}

async function runSchema() {
  const schemaPath = path.resolve(process.cwd(), "scripts/supabase-full-schema.sql");
  const fullSql = fs.readFileSync(schemaPath, "utf8");
  const dbUrl =
    process.env.TARGET_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.LOVABLE_DB_MIGRATION_URL?.trim();
  const accessToken = process.env.SUPABASE_ACCESS_TOKEN?.trim();

  if (dbUrl) {
    console.log("Menjalankan skema lengkap melalui koneksi PostgreSQL...");
    const sql = postgres(dbUrl, { ssl: "require", max: 1 });
    try {
      await sql.unsafe(fullSql);
      console.log("Skema berhasil diterapkan via PostgreSQL.");
    } finally {
      await sql.end();
    }
    return;
  }

  if (accessToken) {
    const url = requireEnv("SUPABASE_URL");
    const projectRef =
      process.env.SUPABASE_PROJECT_ID?.trim() || new URL(url).hostname.split(".")[0];
    console.log(
      `Menjalankan skema lengkap via Supabase Management API (project: ${projectRef})...`,
    );
    const sections = fullSql.split(/\n(?=-- >>> )/);
    for (let i = 0; i < sections.length; i++) {
      const query = sections[i].trim();
      if (!query) continue;
      const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Gagal di bagian ${i + 1}/${sections.length}: HTTP ${res.status} ${text}`);
      }
      console.log(`  [${i + 1}/${sections.length}] OK`);
    }
    console.log("Skema berhasil diterapkan via Management API.");
    return;
  }

  throw new Error(
    "Set DATABASE_URL / LOVABLE_DB_MIGRATION_URL atau SUPABASE_ACCESS_TOKEN untuk menjalankan skema otomatis, atau tempel scripts/supabase-full-schema.sql di SQL Editor Supabase.",
  );
}

async function upsertTableRows(client, name, key, rows) {
  if (!rows.length) return { ok: 0, failed: 0 };
  let ordered = rows;
  if (name === "navigation_items") {
    ordered = [...rows].sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0));
  } else if (name === "inventory_item_histories") {
    ordered = [...rows].sort(
      (a, b) => (a.corrects_history_id ? 1 : 0) - (b.corrects_history_id ? 1 : 0),
    );
  }

  let ok = 0;
  let failed = 0;
  for (let i = 0; i < ordered.length; i += 200) {
    const chunk = ordered.slice(i, i + 200);
    const { error } = await client.from(name).upsert(chunk, { onConflict: key });
    if (!error) {
      ok += chunk.length;
      continue;
    }
    for (const row of chunk) {
      const { error: rowErr } = await client.from(name).upsert(row, { onConflict: key });
      if (rowErr) {
        failed++;
        console.warn(`  ! [${name}] gagal baris ${row[key]}: ${rowErr.message}`);
      } else {
        ok++;
      }
    }
  }
  return { ok, failed };
}

async function listAllStorageFiles(storage, bucket, prefix = "") {
  const results = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await storage.from(bucket).list(prefix, { limit: 100, offset });
    if (error) throw new Error(`Gagal daftar file ${bucket}/${prefix}: ${error.message}`);
    if (!data?.length) break;
    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        results.push(...(await listAllStorageFiles(storage, bucket, fullPath)));
      } else {
        results.push({ path: fullPath, mimetype: item.metadata?.mimetype });
      }
    }
    if (data.length < 100) break;
  }
  return results;
}

async function runDataMigration() {
  const sourceUrl = requireEnv("SOURCE_SUPABASE_URL");
  const sourceKey = requireEnv("SOURCE_SUPABASE_SERVICE_ROLE_KEY");
  const source = createClient(sourceUrl, sourceKey, { auth: { persistSession: false } });
  const { client: target } = getTargetAdmin();

  await ensureBuckets(target);

  // 1. Migrate Auth users preserving UUID
  console.log("1/3 Memigrasikan akun pengguna (auth.users) dengan UUID tetap...");
  let userCount = 0;
  for (let page = 1; ; page++) {
    const { data, error } = await source.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Gagal membaca auth.users sumber: ${error.message}`);
    const users = data?.users ?? [];
    if (!users.length) break;
    for (const u of users) {
      const { error: createErr } = await target.auth.admin.createUser({
        id: u.id,
        email: u.email,
        phone: u.phone || undefined,
        email_confirm: Boolean(u.email_confirmed_at),
        phone_confirm: Boolean(u.phone_confirmed_at),
        user_metadata: u.user_metadata ?? {},
        app_metadata: u.app_metadata ?? {},
      });
      if (createErr && !/already|exists/i.test(createErr.message)) {
        console.warn(`  ! Gagal membuat user ${u.email ?? u.id}: ${createErr.message}`);
      } else {
        userCount++;
      }
    }
    if (users.length < 200) break;
  }
  console.log(`   Selesai migrasi ${userCount} akun.`);

  // 2. Migrate tables in topological order
  console.log("2/3 Memigrasikan tabel database...");
  for (const { name, key } of ORDERED_TABLES) {
    const rows = [];
    let missing = false;
    for (let from = 0; ; from += 1000) {
      const { data, error } = await source
        .from(name)
        .select("*")
        .range(from, from + 999);
      if (error) {
        if (/schema cache|does not exist/i.test(error.message)) {
          missing = true;
          break;
        }
        throw new Error(`Gagal membaca tabel ${name} sumber: ${error.message}`);
      }
      rows.push(...(data ?? []));
      if ((data ?? []).length < 1000) break;
    }
    if (missing || !rows.length) continue;
    const res = await upsertTableRows(target, name, key, rows);
    console.log(`   - ${name}: ${res.ok} ok, ${res.failed} gagal`);
  }

  // 3. Migrate storage files
  console.log("3/3 Memigrasikan berkas storage...");
  await migrateBucketsBetweenClients(source, target);
  console.log("Migrasi data & storage selesai.");
}

async function migrateBucketsBetweenClients(source, target) {
  await ensureBuckets(target);
  for (const { id: bucket } of BUCKETS) {
    let files = [];
    try {
      files = await listAllStorageFiles(source.storage, bucket);
    } catch {
      continue;
    }
    if (!files.length) continue;
    let uploaded = 0;
    for (const f of files) {
      const dl = await source.storage.from(bucket).download(f.path);
      if (dl.error) {
        console.warn(`  ! Gagal unduh ${bucket}/${f.path}: ${dl.error.message}`);
        continue;
      }
      const bytes = Buffer.from(await dl.data.arrayBuffer());
      const up = await target.storage.from(bucket).upload(f.path, bytes, {
        upsert: true,
        contentType: f.mimetype || undefined,
      });
      if (up.error) {
        console.warn(`  ! Gagal unggah ${bucket}/${f.path}: ${up.error.message}`);
      } else {
        uploaded++;
      }
    }
    console.log(`   - bucket ${bucket}: ${uploaded}/${files.length} berkas`);
  }
}

async function runStorageMigration() {
  const sourceUrl = requireEnv("SOURCE_SUPABASE_URL");
  const sourceKey = requireEnv("SOURCE_SUPABASE_SERVICE_ROLE_KEY");
  const source = createClient(sourceUrl, sourceKey, { auth: { persistSession: false } });
  const { client: target } = getTargetAdmin();
  console.log("Menyalin berkas storage dari proyek sumber...");
  await migrateBucketsBetweenClients(source, target);
  console.log("Sinkronisasi storage selesai.");
}

function walkFiles(dirPath, rootDir = dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full, rootDir));
    } else if (entry.isFile()) {
      files.push({
        full,
        rel: path.relative(rootDir, full).split(path.sep).join("/"),
      });
    }
  }
  return files;
}

async function runUploadStorageDir(flags) {
  const dir = flags.dir?.trim();
  if (!dir) throw new Error("Gunakan: upload-storage --dir <folder-berisi-subfolder-bucket>");
  const baseDir = path.resolve(process.cwd(), dir);
  if (!fs.existsSync(baseDir)) throw new Error(`Folder tidak ditemukan: ${baseDir}`);
  const { client: target } = getTargetAdmin();
  await ensureBuckets(target);
  for (const { id: bucket } of BUCKETS) {
    const bucketDir = path.join(baseDir, bucket);
    if (!fs.existsSync(bucketDir)) continue;
    const files = walkFiles(bucketDir);
    let uploaded = 0;
    for (const f of files) {
      const bytes = fs.readFileSync(f.full);
      const { error } = await target.storage.from(bucket).upload(f.rel, bytes, { upsert: true });
      if (error) {
        console.warn(`  ! Gagal unggah ${bucket}/${f.rel}: ${error.message}`);
      } else {
        uploaded++;
      }
    }
    console.log(`   - bucket ${bucket}: ${uploaded}/${files.length} berkas`);
  }
  console.log("Unggah berkas storage lokal selesai.");
}

async function runBackupImport(filePath) {
  if (!filePath) throw new Error("Sertakan path file backup JSON: backup <file.json>");
  const raw = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8"));
  if (raw?.app !== "portal-fh-umk" || !raw?.tables) {
    throw new Error("Format berkas cadangan tidak valid (harus export JSON portal-fh-umk).");
  }
  const { client } = getTargetAdmin();
  for (const { name, key } of ORDERED_TABLES) {
    const rows = raw.tables[name];
    if (!Array.isArray(rows) || !rows.length) continue;
    const res = await upsertTableRows(client, name, key, rows);
    console.log(`- ${name}: ${res.ok} dipulihkan, ${res.failed} gagal`);
  }
}

async function runCreateAdmin(flags) {
  const email = flags.email?.trim();
  const password = flags.password;
  const displayName = flags.name?.trim() || "Super Admin FH UMK";
  if (!email || !password) {
    throw new Error(
      "Gunakan: create-admin --email <email> --password <min-8-char> [--name <nama>]",
    );
  }
  const { client } = getTargetAdmin();
  const { data: created, error } = await client.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error) throw new Error(`Gagal membuat akun: ${error.message}`);
  const userId = created.user.id;
  await client
    .from("profiles")
    .upsert({ user_id: userId, display_name: displayName }, { onConflict: "user_id" });
  const { error: roleErr } = await client
    .from("user_roles")
    .upsert({ user_id: userId, role: "super_admin" }, { onConflict: "user_id,role" });
  if (roleErr)
    throw new Error(
      `Akun dibuat (${userId}), tetapi gagal set role super_admin: ${roleErr.message}`,
    );
  console.log(`Super Admin berhasil dibuat: ${email} (id: ${userId})`);
}

async function runSetSuperAdmin(flags) {
  const userId = flags.id?.trim();
  if (!userId) {
    throw new Error("Gunakan: set-super-admin --id <user-uuid>");
  }
  const { client } = getTargetAdmin();
  const { data: userRes, error: userErr } = await client.auth.admin.getUserById(userId);
  if (userErr || !userRes?.user) {
    throw new Error(`Pengguna ${userId} tidak ditemukan: ${userErr?.message ?? "not found"}`);
  }
  const { error: roleErr } = await client
    .from("user_roles")
    .upsert({ user_id: userId, role: "super_admin" }, { onConflict: "user_id,role" });
  if (roleErr) {
    throw new Error(`Gagal menetapkan peran super_admin: ${roleErr.message}`);
  }
  console.log(`Peran super_admin berhasil ditetapkan untuk ID ${userId}.`);
}

function parsePgCopyValue(raw) {
  if (raw === "\\N") return null;
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "\\" && i + 1 < raw.length) {
      const c = raw[++i];
      if (c === "n") out += "\n";
      else if (c === "r") out += "\r";
      else if (c === "t") out += "\t";
      else if (c === "b") out += "\b";
      else if (c === "f") out += "\f";
      else if (c === "v") out += "\v";
      else if (c === "\\") out += "\\";
      else out += c;
    } else {
      out += raw[i];
    }
  }
  return out;
}

function sqlLiteral(val) {
  if (val === null) return "NULL";
  return `'${val.replace(/'/g, "''")}'`;
}

function parsePgDmpDatasets(buf) {
  if (buf.subarray(0, 5).toString("ascii") !== "PGDMP") {
    throw new Error("Berkas bukan format PostgreSQL custom dump (PGDMP).");
  }
  let pos = 11;
  const compAlgo = buf[pos++];
  const readInt = () => {
    const sign = buf[pos++];
    let val = 0;
    for (let i = 0; i < 4; i++) val += buf[pos++] * 256 ** i;
    return sign ? -val : val;
  };
  const readStr = () => {
    const len = readInt();
    if (len < 0) return null;
    if (len === 0) return "";
    const s = buf.subarray(pos, pos + len).toString("utf8");
    pos += len;
    return s;
  };
  for (let k = 0; k < 7; k++) readInt();
  readStr();
  readStr();
  readStr();
  const tocCount = readInt();
  const byId = new Map();
  for (let i = 0; i < tocCount; i++) {
    const dumpId = readInt();
    readInt();
    readStr();
    readStr();
    const tag = readStr();
    const desc = readStr();
    readInt();
    readStr();
    readStr();
    const copyStmt = readStr();
    const ns = readStr();
    readStr();
    readStr();
    readInt();
    readStr();
    readStr();
    while (readStr() !== null) {
      // skip dependencies
    }
    pos += 9;
    byId.set(dumpId, { dumpId, ns, tag, desc, copyStmt });
  }
  const datasets = new Map();
  while (pos < buf.length) {
    const blkType = buf[pos++];
    const dumpId = readInt();
    const entry = byId.get(dumpId);
    if (blkType !== 1) break;
    const parts = [];
    while (true) {
      const len = readInt();
      if (len <= 0) break;
      parts.push(buf.subarray(pos, pos + len));
      pos += len;
    }
    const raw = Buffer.concat(parts);
    const out = (
      compAlgo === 3 ? zlib.zstdDecompressSync(raw) : compAlgo === 1 ? zlib.gunzipSync(raw) : raw
    ).toString("utf8");
    const lines = out.split(/\n/).filter((l) => l !== "" && l !== "\\.");
    if (lines.length && entry) {
      datasets.set(`${entry.ns}.${entry.tag}`, { copyStmt: entry.copyStmt, lines });
    }
  }
  return datasets;
}

function buildRestoreSqlFromDatasets(datasets) {
  const publicTables = ORDERED_TABLES.map((t) => `public.${t.name}`);
  const identityTables = new Set([
    "public.audit_logs",
    "public.page_views",
    "public.login_attempts",
  ]);
  const chunks = [
    "-- Ensure service_role access and disable user triggers during restore",
    "GRANT ALL ON public.service_catalog, public.service_catalog_submissions TO service_role;",
  ];
  for (const tbl of publicTables) chunks.push(`ALTER TABLE ${tbl} DISABLE TRIGGER USER;`);

  for (const tbl of ["auth.users", "auth.identities"]) {
    const ds = datasets.get(tbl);
    if (!ds) continue;
    const m = ds.copyStmt.match(/COPY\s+([^\s]+)\s+\(([^)]+)\)\s+FROM/i);
    if (!m) continue;
    let cols = m[2].split(",").map((c) => c.trim());
    const generated = tbl === "auth.users" ? new Set(["confirmed_at"]) : new Set(["email"]);
    const keepIdx = cols.map((c, idx) => (generated.has(c) ? -1 : idx)).filter((i) => i >= 0);
    cols = keepIdx.map((i) => cols[i]);
    const vals = ds.lines.map((line) => {
      const fields = line.split("\t").map(parsePgCopyValue);
      return `(${keepIdx.map((i) => sqlLiteral(fields[i])).join(",")})`;
    });
    const conflictClause =
      tbl === "auth.users"
        ? "ON CONFLICT (id) DO UPDATE SET encrypted_password = EXCLUDED.encrypted_password, email_confirmed_at = COALESCE(auth.users.email_confirmed_at, EXCLUDED.email_confirmed_at), raw_user_meta_data = EXCLUDED.raw_user_meta_data, raw_app_meta_data = EXCLUDED.raw_app_meta_data, updated_at = EXCLUDED.updated_at"
        : "ON CONFLICT DO NOTHING";
    for (let i = 0; i < vals.length; i += 100) {
      chunks.push(
        `INSERT INTO ${m[1]} (${cols.join(", ")}) VALUES\n${vals.slice(i, i + 100).join(",\n")}\n${conflictClause};`,
      );
    }
  }

  for (const tbl of [
    "public.audit_logs",
    "public.inventory_item_histories",
    "public.user_roles",
    "public.profiles",
    "public.navigation_items",
    "public.portal_settings",
    "public.study_programs",
  ]) {
    chunks.push(`DELETE FROM ${tbl};`);
  }

  for (const tbl of publicTables) {
    const ds = datasets.get(tbl);
    if (!ds) continue;
    const m = ds.copyStmt.match(/COPY\s+([^\s]+)\s+\(([^)]+)\)\s+FROM/i);
    if (!m) continue;
    const cols = m[2].split(",").map((c) => c.trim());
    let lines = ds.lines;
    if (tbl === "public.navigation_items") {
      const pIdx = cols.indexOf("parent_id");
      lines = [...lines].sort(
        (a, b) => (a.split("\t")[pIdx] === "\\N" ? 0 : 1) - (b.split("\t")[pIdx] === "\\N" ? 0 : 1),
      );
    }
    const vals = lines.map(
      (line) => `(${line.split("\t").map(parsePgCopyValue).map(sqlLiteral).join(",")})`,
    );
    const override = identityTables.has(tbl) ? " OVERRIDING SYSTEM VALUE" : "";
    for (let i = 0; i < vals.length; i += 100) {
      chunks.push(
        `INSERT INTO ${m[1]} (${cols.join(", ")})${override} VALUES\n${vals.slice(i, i + 100).join(",\n")}\nON CONFLICT DO NOTHING;`,
      );
    }
  }

  chunks.push("-- Re-enable triggers and sync sequences");
  for (const tbl of publicTables) chunks.push(`ALTER TABLE ${tbl} ENABLE TRIGGER USER;`);
  for (const tbl of identityTables) {
    chunks.push(
      `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), COALESCE((SELECT MAX(id) FROM ${tbl}), 1));`,
    );
  }
  return chunks.join("\n");
}

async function runRestorePgdmp(flags) {
  const localPath = flags.local?.trim();
  const bucket = flags.bucket?.trim() || "database_export_08_12_26";
  const fileName = flags.file?.trim() || "hukumumk_261208.backup";
  const { url, client } = getTargetAdmin();

  let buf;
  if (localPath) {
    buf = fs.readFileSync(path.resolve(process.cwd(), localPath));
  } else {
    console.log(`Mengunduh ${bucket}/${fileName}...`);
    const dl = await client.storage.from(bucket).download(fileName);
    if (dl.error) throw new Error(`Gagal mengunduh backup: ${dl.error.message}`);
    buf = Buffer.from(await dl.data.arrayBuffer());
  }

  const datasets = parsePgDmpDatasets(buf);
  console.log(`Terbaca ${datasets.size} tabel non-kosong dari berkas backup.`);

  const dbUrl =
    process.env.TARGET_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.LOVABLE_DB_MIGRATION_URL?.trim();
  const accessToken = process.env.SUPABASE_ACCESS_TOKEN?.trim();

  if (dbUrl || accessToken) {
    await runSchema();
    const restoreSql = buildRestoreSqlFromDatasets(datasets);
    if (dbUrl) {
      const sql = postgres(dbUrl, { ssl: "require", max: 1 });
      try {
        await sql.unsafe(restoreSql);
      } finally {
        await sql.end();
      }
    } else {
      const projectRef =
        process.env.SUPABASE_PROJECT_ID?.trim() || new URL(url).hostname.split(".")[0];
      const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query: restoreSql }),
      });
      if (!res.ok) throw new Error(`Restore gagal: HTTP ${res.status} ${await res.text()}`);
    }
    console.log("Skema + seluruh data + akun pengguna berhasil dipulihkan.");
    return;
  }

  throw new Error(
    `Skema database belum diterapkan via DATABASE_URL/SUPABASE_ACCESS_TOKEN. Silakan jalankan scripts/supabase-full-schema.sql lalu ${bucket}/restore_hukumumk_261208.sql di SQL Editor Supabase.`,
  );
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const cmd = positional[0] || "status";
  if (cmd === "status") await runStatus();
  else if (cmd === "schema") await runSchema();
  else if (cmd === "data") await runDataMigration();
  else if (cmd === "storage") await runStorageMigration();
  else if (cmd === "upload-storage") await runUploadStorageDir(flags);
  else if (cmd === "backup") await runBackupImport(positional[1]);
  else if (cmd === "restore-pgdmp") await runRestorePgdmp(flags);
  else if (cmd === "create-admin") await runCreateAdmin(flags);
  else if (cmd === "set-super-admin") await runSetSuperAdmin(flags);
  else {
    console.log(
      "Perintah: status | schema | data | storage | upload-storage --dir <folder> | backup <file.json> | restore-pgdmp | create-admin --email ... --password ... | set-super-admin --id <user-uuid>",
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("ERROR:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
