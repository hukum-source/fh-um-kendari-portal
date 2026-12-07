# Aktivasi E-Bimbingan, Inventaris dan notifikasi aplikasi

## Kondisi yang sudah diperiksa

Tampilan dan kode E-Bimbingan serta Inventaris sudah tersedia di portal, tetapi **23 tabel kedua modul dan dua ruang berkasnya belum tersedia di Lovable Cloud**. Tombol aktif saja tidak membuat keduanya berfungsi. Skrip calon perubahan sudah ada, namun perlu diperbaiki sebelum diterapkan agar tidak membuka akses yang salah atau meninggalkan proses setengah tersimpan.

Akun, profil, program studi, foto, login/dua faktor, dashboard, komponen tampilan, kop/footer, notifikasi dan audit lama tetap dipakai. Tidak ada registrasi ulang atau perubahan framework, dan data lama tidak dihapus.

**Sudah dikerjakan:** metadata pemasangan aplikasi desktop/ponsel, ikon dengan logo utuh, tombol pemasangan ketika peramban menyediakan pilihan pemasangan, petunjuk iPhone/iPad, serta pembacaan jumlah notifikasi untuk badge ketika portal berjalan. Pemasangan pada perangkat nyata dan badge sistem operasi belum diuji; dukungannya berbeda-beda. Belum ada push saat aplikasi tertutup.

## 1. Aktifkan E-Bimbingan dengan alur lengkap

- Pertahankan satu menu E-Bimbingan dengan bagian menurut kewenangan: Super Admin mengelola administrasi, Dekan menetapkan pembimbing, Dosen mengelola mahasiswa penugasannya, Mahasiswa mengakses proyek sendiri. Admin/Tendik tidak otomatis mendapat kewenangan Dekan.
- Kewenangan Dekan ditetapkan pada akun lama, terpisah dari profil dan tanpa mengganti peran utama portal. Pemilik belum menyebutkan akun Dekan; sediakan pemilihan akun pada pengelolaan kewenangan, jangan menetapkan sembarang akun.
- Catat keputusan Dekan, tanggal efektif, alasan, penetapan/pergantian Pembimbing 1/2 dan riwayatnya. Super Admin hanya melaksanakan keputusan yang disahkan Dekan.
- Tahap 2 tidak dapat dimulai sebelum Tahap 1 tervalidasi, termasuk unggah, chat, review dan tindakan langsung. Pembimbing harus dua akun dosen berbeda, bukan mahasiswa pemilik proyek.
- Dokumen/revisi berversi, pembaca PDF, highlight kuning, komentar dan tanggapan tersimpan pada versi asal. Word dapat dilampirkan sebagai sumber; tidak menjanjikan konversi Word otomatis.
- Chat tiap tahap, lampiran, sesi konsultasi, notifikasi revisi/validasi/pergantian, dan riwayat tetap tersedia ketika dosen diganti.
- Pergantian tidak mengulang tahap secara otomatis. Pengulangan hanya karena keputusan eksplisit, menyimpan siklus lama dan mengunci kembali tahap berikutnya.
- Laporan tahap tersedia segera setelah tahap masing-masing tervalidasi; identitas/riwayat saat penerbitan dibekukan.
- Surat keterangan hanya diajukan setelah dua tahap tervalidasi dan syarat administrasi terpenuhi: draf cetak, tiga tanda tangan manual, hasil pindai, konfirmasi Pembimbing 1/2 serta Dekan, pemeriksaan akhir Super Admin, arsip dan unduhan mahasiswa.
- QR publik hanya memverifikasi dokumen resmi, tanpa berkas akademik, komentar atau chat. NIM disembunyikan secara bawaan; laporan historis memakai identitas saat diterbitkan.

## 2. Aktifkan Inventaris dengan seluruh fungsi yang sudah tersedia

- Data unit/fakultas, gedung/lantai/ruangan, barang, kode permanen, kategori, kondisi, lokasi dan penanggung jawab.
- Pencarian/filter, detail barang, enam sisi foto, mutasi kondisi/lokasi, arsip dan koreksi riwayat tanpa menghapus catatan asal.
- Label QR, cetak, laporan dan ekspor; halaman publik hanya menampilkan informasi barang yang memang boleh dipublikasikan, bukan catatan internal atau harga perolehan.
- Super Admin mengelola kewenangan; pengelola inventaris dan petugas unit dibatasi sesuai penugasan, pembaca tidak dapat mengubah data.
- Tidak mengisi ruangan, petugas atau barang fiktif dari skrip contoh. Data induk yang tidak diketahui tetap kosong sampai diisi pengelola.

## 3. Pemasangan dan tanda notifikasi

- Pertahankan pemasangan berbasis manifest tanpa cache halaman privat atau fitur offline yang tidak diminta. Pengguna desktop dapat memakai pilihan pasang Chrome/Edge; ponsel memakai pilihan pasang atau Tambahkan ke Layar Utama sesuai peramban.
- Gunakan satu kontrol pemasangan bersama pada halaman publik dan privat, tanpa tumpang tindih dengan tombol bantuan.
- Badge memakai jumlah seluruh notifikasi belum dibaca milik akun, bukan hanya jumlah pada halaman daftar; berubah ketika ada notifikasi/pengumuman, dikurangi setelah dibaca, dan dibersihkan saat keluar.
- Untuk pemberitahuan **ketika aplikasi tertutup**, sambungkan layanan web push (Firebase Cloud Messaging melalui sambungan resmi), minta izin dari tindakan pengguna pada situs yang dibuka langsung, simpan perangkat per akun, dan kirim pemberitahuan hanya untuk penerima yang berhak.
- Sambungan layanan dan izin pengguna/perangkat diperlukan sebelum push dapat aktif. Jangan meminta kredensial di chat atau menganggap adanya sambungan yang belum dibuat.
- Tanda pada ikon bukan kemampuan universal: perangkat/peramban tertentu tidak mendukung angka badge, dan shortcut biasa berbeda dari aplikasi terpasang. Gunakan pemberitahuan sistem sebagai pelengkap pada perangkat yang mendukungnya, tanpa menjanjikan tanda ikon di semua perangkat.

## Rancangan teknis dan migrasi aman

### Objek baru

**E-Bimbingan — 17 tabel:** `guidance_permissions`, `guidance_settings`, `guidance_projects`, `dean_decisions`, `supervisor_assignments`, `guidance_stages`, `guidance_documents`, `guidance_document_versions`, `document_annotations`, `annotation_replies`, `guidance_sessions`, `guidance_validations`, `guidance_chat_rooms`, `guidance_messages`, `guidance_attachments`, `guidance_reports`, `guidance_report_signatures`.

**Inventaris — 6 tabel:** `inventory_units`, `inventory_rooms`, `inventory_permissions`, `inventory_items`, `inventory_item_photos`, `inventory_item_histories`.

Relasi akun menggunakan profil lama atau UUID akun, bukan menambahkan foreign key ke tabel akun terkelola. Penugasan dan keputusan menjadi sumber riwayat, bukan menyalin data mahasiswa/dosen ke tabel baru. Snapshot laporan hanya untuk menjaga identitas historis. Setiap tabel disertai GRANT eksplisit, RLS dan indeks sesuai akses.

**Berkas:** `guidance-files` privat (PDF/DOCX, usulan batas 20 MB), `inventory-files` privat (JPEG/PNG/WebP, batas 10 MB mengikuti kode). Buat melalui pengaturan penyimpanan resmi dan kebijakan akses, bukan perubahan langsung tabel penyimpanan terkelola.

### Perbaikan wajib sebelum aktivasi

1. Ubah pelaksanaan keputusan, validasi tahap, penomoran, pengesahan dan mutasi barang/riwayat menjadi transaksi tunggal yang terkunci dan idempotent; tidak boleh setengah berhasil.
2. Batasi operasi langsung serta kolom sensitif agar status tahap, pemilik proyek, identitas penandatangan, isi pesan dan snapshot tidak dapat diubah untuk melewati alur.
3. Pemeriksaan modul aktif dan kesiapan seluruh tabel/fungsi/berkas harus konsisten pada semua tindakan; konfigurasi yang belum ada berarti belum aktif, bukan otomatis aktif.
4. Penomoran hanya dapat dilakukan penerbit yang berwenang, dengan penguncian bersama; hapus cadangan penomoran non-atomik.
5. Upload mengikuti tahap dan penugasan aktif, bukan keanggotaan proyek saja. Pembimbing lama tetap membaca riwayat relevan sebelum masa tugasnya berakhir, tidak menulis data baru.
6. Notifikasi diaudit dan dikirim ke peserta yang tepat; gunakan topik privat untuk pembaruan chat, tanpa penyiaran isi berkas atau data besar.
7. Akses normal memakai klien pengguna dan RLS; akses istimewa hanya setelah verifikasi kewenangan, tidak digunakan untuk melewati pembatasan unit.
8. Pertahankan kop/footer dan margin ekspor portal (kiri/atas 4 cm, kanan/bawah 3 cm). Arsip lama dan keputusan/validasi yang dibekukan tidak ditimpa melalui pemulihan biasa.

### Urutan pelaksanaan

1. Setelah rancangan disetujui, susun migrasi tambahan melalui Lovable dari skrip calon yang sudah ditinjau; jangan menjalankan skrip program studi yang mengubah data lama atau mengaktifkan modul tanpa pemeriksaan.
2. Terapkan tabel/fungsi, verifikasi keberadaannya, buat ruang privat dan kebijakannya. Jangan memasukkan data contoh sebagai data resmi.
3. Perbaiki tindakan server dan sambungkan semua kontrol yang sudah tersedia ke alur transaksi baru.
4. Uji kedua modul dengan data tersimpan dan akun uji per kewenangan; bersihkan data/berkas uji. Aktifkan menu setelah seluruh alur lolos, bukan sekadar menampilkan tombol.
5. Sambungkan push melalui pilihan sambungan resmi, uji izin/perangkat, pengumuman/pesan, baca/keluar dan pengiriman saat aplikasi ditutup.
6. Publikasikan setelah hasil pemeriksaan dinyatakan siap. Pemasangan pada URL publik memerlukan versi terbaru dipublikasikan.

## Pengujian penerimaan

- Mahasiswa lama tanpa registrasi ulang; Dekan menetapkan/mengganti pembimbing; Super Admin tidak mengambil keputusan pribadi.
- Tahap 2 terkunci pada tampilan, operasi langsung dan penyimpanan; validasi bersamaan tidak menghasilkan status/nomor ganda.
- Versi, anotasi, tanggapan, chat dan laporan tetap benar setelah revisi/pergantian/pengulangan.
- Laporan Tahap 1 tanpa menunggu Tahap 2; surat belum sah tanpa seluruh tanda tangan/pindai/pemeriksaan; mahasiswa hanya mengunduh hasil sendiri.
- Inventaris: buat barang, foto, mutasi, koreksi, arsip, label/QR, ekspor; petugas unit tidak menulis unit lain; mutasi gagal tidak meninggalkan perubahan tanpa riwayat.
- QR publik tidak mengungkap dokumen akademik atau informasi internal; link berkas privat kedaluwarsa dan akses pengguna lain ditolak.
- Uji pemasangan nyata desktop/ponsel, badge/push ketika terbuka dan tertutup pada perangkat yang mendukung; izin ditolak tidak merusak portal.
- Periksa regresi login, layanan mahasiswa, persuratan, logo, notifikasi dan halaman publik lama.

**Belum aktif penuh:** E-Bimbingan/Inventaris masih menunggu penerapan rancangan data yang aman; push saat aplikasi tertutup masih menunggu sambungan. Persetujuan rancangan ini diperlukan sesuai tahap persetujuan dalam dokumen unggahan.
