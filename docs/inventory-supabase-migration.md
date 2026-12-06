# Panduan Migrasi Modul Inventaris: Lovable Cloud ke Supabase Mandiri

Dokumen ini menjelaskan ketergantungan backend saat ini pada **Lovable Cloud** serta langkah terstruktur untuk memigrasikan modul **Sistem Informasi Inventaris Barang Kampus** ke proyek **Supabase** mandiri tanpa merusak data, riwayat audit, maupun tautan QR Code fisik yang sudah tercetak.

---

## 1. Ketergantungan pada Lovable Cloud Saat Ini

1. **Database & Autentikasi (`auth.users`, `public.profiles`, `public.user_roles`)**:
   - Modul inventaris menggunakan sistem login portal yang sudah ada beserta fungsi helper `public.has_role(_user_id, _role)` untuk mengenali `super_admin`.
   - Seluruh otorisasi khusus inventaris (`inventory_admin`, `unit_officer`, `reader`) disimpan terpisah pada tabel `public.inventory_permissions`.
2. **Konfigurasi Lingkungan (Environment Variables)**:
   - Client: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (atau `VITE_SUPABASE_PUBLISHABLE_KEY`).
   - Server (`TanStack Start` server functions): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
   - Tidak ada kredensial atau URL penyimpanan sementara yang ditanam langsung di komponen UI.
3. **Storage Bucket (`inventory-files`)**:
   - Seluruh foto enam sisi (`front`, `back`, `left`, `right`, `top`, `bottom`) disimpan sebagai **path/storage key relatif** (`<item_id>/<side>-<uuid>.<ext>`), bukan URL penuh ataupun base64.
   - Rute server `/api/public/inventory-photo/$id?token=<public_token>` mengunduh file dari bucket privat menggunakan `supabaseAdmin` atau RPC terverifikasi token publik.

---

## 2. Langkah Migrasi Terencana ke Supabase Mandiri

### Langkah 1: Siapkan Proyek Supabase Baru & Skema Inti Portal
1. Migrasikan skema dan data inti portal yang sudah ada (`profiles`, `user_roles`, `portal_settings`, dst.) terlebih dahulu ke instance Supabase tujuan.
2. Pastikan akun pengguna pada `auth.users` dimigrasikan dengan UUID yang sama agar referensi `recorded_by`, `changed_by`, dan `inventory_permissions.user_id` tetap utuh.

### Langkah 2: Terapkan Skrip Skema Inventaris
Jalankan berkas `sql/inventory-migration.sql` di SQL Editor Supabase (atau tambahkan ke urutan migrasi `supabase/migrations/` saat sudah memutus sinkronisasi otomatis Lovable):
- Membuat 6 tabel relasional (`inventory_units`, `inventory_rooms`, `inventory_permissions`, `inventory_items`, `inventory_item_photos`, `inventory_item_histories`).
- Memasang trigger `trg_inventory_lock_immutable_fields` (mengunci `inventory_code` dan `public_token`) serta `trg_inventory_history_append_only` (memblokir `UPDATE`/`DELETE` pada riwayat).
- Mengaktifkan seluruh kebijakan RLS dan RPC publik `verify_inventory_item` / `get_public_inventory_photo`.
- Membuat bucket privat `inventory-files` dengan batas 10 MB dan filter tipe gambar (`image/jpeg`, `image/png`, `image/webp`).

### Langkah 3: Ekspor & Impor Data Inventaris (Menjaga Urutan Relasi)
Impor data secara berurutan agar *foreign key* tetap valid:
1. `inventory_units`
2. `inventory_rooms`
3. `inventory_permissions`
4. `inventory_items` *(pertahankan `id`, `inventory_code`, dan `public_token` asli agar seluruh stiker QR fisik yang sudah ditempel pada barang tetap berfungsi!)*
5. `inventory_item_photos` *(pertahankan `id` dan `storage_key` relatif)*
6. `inventory_item_histories` *(impor sebagai `INSERT` langsung sebelum mengaktifkan ulang trigger jika melakukan bulk restore, atau impor per baris dalam urutan kronologis)*

### Langkah 4: Salin Berkas Foto di Storage
1. Unduh seluruh objek dari bucket privat `inventory-files` di Lovable Cloud dengan mempertahankan struktur folder `<item_id>/<side>-<uuid>.<ext>`.
2. Unggah ke bucket `inventory-files` di proyek Supabase mandiri dengan path yang persis sama. Karena database hanya menyimpan *relative storage key*, seluruh gambar di dashboard dan halaman QR publik akan langsung tampil tanpa memperbarui kolom apa pun.

### Langkah 5: Perbarui Variabel Lingkungan Aplikasi
Ubah nilai berikut pada environment deployment aplikasi:
- `SUPABASE_URL` -> URL proyek Supabase mandiri
- `SUPABASE_ANON_KEY` -> Anon key proyek baru
- `SUPABASE_SERVICE_ROLE_KEY` -> Service role key proyek baru *(hanya di server, jangan pernah diberi awalan `VITE_`)*
- `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY`
- *(Opsional)* Atur domain utama portal tetap sama agar URL permanen QR (`/inventaris/<public_token>`) tetap mengarah ke aplikasi baru.
