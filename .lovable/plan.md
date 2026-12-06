# E-Bimbingan Tugas Akhir — rancangan integrasi

## Hasil audit

Portal sudah mempunyai akun Mahasiswa/Dosen, profil, program studi, dashboard per peran, notifikasi langsung, audit aktivitas, berkas privat, kop/footer dan verifikasi surat. Belum ada tabel E-Bimbingan atau kewenangan Dekan. Sistem lama tetap dipertahankan, tanpa registrasi ulang, perubahan framework atau penghapusan data.

Laporan audit lengkap disimpan pada `.lovable/reviews/e-bimbingan-audit.md` dan ditampilkan bersama pertanyaan penentuan akun Dekan.

## Hasil yang akan dibangun

- Satu menu **E-Bimbingan Tugas Akhir**, terintegrasi dengan dashboard yang ada; menu lama tidak dihapus atau dipindahkan lagi.
- Proyek tugas akhir mahasiswa memakai profil dan program studi yang sudah tersedia, dengan jenis dokumen yang dapat diatur fakultas.
- Penetapan dan pergantian Pembimbing 1/2 berdasarkan keputusan Dekan, beserta alasan, tanggal efektif, pembuat keputusan dan riwayat yang tidak ditimpa.
- Bimbingan bertahap: Tahap 2 hanya terbuka setelah Tahap 1 tervalidasi; penggantian pembimbing tidak mengulang tahap kecuali keputusan Dekan menyatakannya.
- Dokumen berversi, pembaca PDF, highlight kuning, komentar dan tanggapan yang melekat pada versi asal.
- Chat terpisah untuk setiap tahap, lampiran, riwayat konsultasi dan notifikasi perubahan.
- Laporan PDF tiap tahap langsung tersedia setelah tahap tersebut divalidasi, tanpa menunggu tahap lain.
- Pengajuan surat setelah dua tahap selesai dan persyaratan administrasi terpenuhi; draf untuk cetak, tiga tanda tangan manual, unggah hasil pindai, pemeriksaan akhir dan unduhan mahasiswa.
- Verifikasi QR publik yang hanya menampilkan informasi dokumen resmi, tanpa berkas tugas akhir, chat atau catatan revisi. NIM disembunyikan secara bawaan.

## Menu menurut kewenangan

| Pengguna     | Bagian dalam E-Bimbingan                                                                                                            | Batas kewenangan                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Super Admin  | Ringkasan, Mahasiswa & Pembimbing, Administrasi Keputusan, Monitoring, Laporan & Surat, Template & Nomor, Arsip & Audit, Pengaturan | Menjalankan keputusan resmi Dekan; tidak membuat keputusan penugasan sendiri |
| Dekan        | Ringkasan, Penetapan & Pergantian, Riwayat Keputusan, Monitoring, Laporan, Pengesahan                                               | Menetapkan Pembimbing 1/2 dan perubahan, dengan alasan dan tanggal efektif   |
| Dosen        | Mahasiswa Bimbingan, Dokumen & Revisi, Chat & Konsultasi, Validasi, Laporan & Pengesahan                                            | Hanya proyek/tahap penugasannya; peran Pembimbing 1/2 ditentukan per proyek  |
| Mahasiswa    | Bimbingan Saya, Pembimbing & Tahapan, Dokumen & Revisi, Chat & Konsultasi, Laporan, Surat Keterangan                                | Hanya proyek dan dokumen milik sendiri                                       |
| Admin/Tendik | Tidak ada akses modul baru secara bawaan                                                                                            | Hak portal lama tetap; penambahan kewenangan modul tidak otomatis            |

Untuk akun dengan kewenangan ganda, ruang kerja yang diizinkan tersedia dalam E-Bimbingan tanpa mengganti peran utama portal. Akun Dekan dipilih dari akun lama oleh Super Admin; aktivasi menunggu penentuan pemilik, tanpa mengarang pejabat.

## Alur utama

1. Mahasiswa membuat proyek memakai identitas profil lama dan mengisi judul/jenis tugas akhir.
2. Dekan mencatat keputusan beserta tanggal efektif dan dua pembimbing yang berbeda. Super Admin dapat mencatat pelaksanaan keputusan yang sudah disahkan; tidak dapat mengesahkan atas nama Dekan.
3. Mahasiswa mengunggah PDF Tahap 1; pembimbing membaca, menyorot teks, memberi komentar dan mencatat konsultasi. Revisi menghasilkan versi baru.
4. Pembimbing 1 memvalidasi tahap secara atomik; laporan Tahap 1 dibekukan dan Tahap 2 dibuka.
5. Tahap 2 berjalan dengan pola yang sama. Laporan Tahap 2 diterbitkan setelah validasi Pembimbing 2.
6. Mahasiswa mengajukan surat; Super Admin memeriksa administrasi dan menyiapkan PDF untuk cetak.
7. Pembimbing 1, Pembimbing 2 dan Dekan menandatangani secara manual. Super Admin mengunggah PDF hasil pindai; masing-masing pihak mengonfirmasi pengesahan, lalu Super Admin memeriksa arsip final.
8. Status resmi menjadi sah hanya ketika tiga konfirmasi, hasil pindai dan pemeriksaan akhir terpenuhi. Mahasiswa mengunduh PDF final; QR menampilkan status keabsahan.

Pergantian pembimbing mempertahankan dokumen, chat, komentar dan laporan lama. Pembimbing baru membaca riwayat tahap relevan; pembimbing lama tidak dapat menulis atau mengakses kiriman baru setelah masa penugasannya berakhir. Keputusan bertanggal mendatang tidak mengubah akses sebelum berlaku. Pengulangan tahap harus tercatat eksplisit, menyimpan siklus lama, dan mengunci kembali tahap berikutnya.

## Rancangan teknis

### Penambahan data, tanpa duplikasi akun

Semua tabel menggunakan nama snake_case, UUID sebagai identitas, waktu WITA dalam tampilan, dan referensi akun melalui `profiles.user_id`. Data identitas historis pada laporan berupa snapshot, bukan tabel mahasiswa/dosen baru.

| Tabel baru                   | Isi dan hubungan utama                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `guidance_permissions`       | Penugasan kewenangan Dekan pada akun, masa berlaku dan pemberi kewenangan; terpisah dari profil                          |
| `guidance_projects`          | Mahasiswa, program studi, judul, jenis tugas akhir dan status proyek                                                     |
| `dean_decisions`             | Proyek, catatan/nomor keputusan, alasan, tanggal efektif, pengesah, dasar dokumen privat dan instruksi pengulangan tahap |
| `supervisor_assignments`     | Proyek, tahap 1/2, akun dosen, keputusan, mulai/akhir masa tugas; baris historis dipertahankan                           |
| `guidance_stages`            | Proyek, nomor tahap, siklus dan status; siklus lama disimpan jika tahap diulang                                          |
| `guidance_sessions`          | Tahap, waktu konsultasi, pokok pembahasan dan versi yang diperiksa                                                       |
| `guidance_validations`       | Tahap/siklus, pembimbing, hasil, waktu dan bukti validasi yang tidak dapat diedit langsung                               |
| `guidance_documents`         | Proyek/tahap, kategori dan judul dokumen                                                                                 |
| `guidance_document_versions` | Dokumen, nomor versi unik, berkas privat, pengunggah dan waktu; tidak dapat ditimpa/dihapus lewat aplikasi               |
| `document_annotations`       | Versi, halaman, teks terpilih, koordinat ternormalisasi, komentar, pembuat dan waktu                                     |
| `annotation_replies`         | Anotasi, tanggapan mahasiswa dan waktu                                                                                   |
| `guidance_chat_rooms`        | Proyek/tahap; tetap sama ketika pembimbing diganti                                                                       |
| `guidance_messages`          | Ruang, pengirim, isi, waktu, status diterima/dibaca dan referensi penugasan saat dikirim                                 |
| `guidance_attachments`       | Pesan/keputusan/dokumen induk dan metadata berkas privat; izin mengikuti induknya                                        |
| `guidance_reports`           | Laporan tahap atau surat, nomor unik, kode verifikasi, snapshot identitas/riwayat, status, draf/final dan pemeriksa      |
| `guidance_report_signatures` | Laporan, pihak 1/2/Dekan, konfirmasi tanda tangan manual, waktu dan pemeriksa; bukan tanda tangan digital                |

Riwayat pergantian berasal dari keputusan dan penugasan historis; tidak dibuat tabel riwayat duplikat. Kode verifikasi disimpan pada laporan dengan pembacaan publik melalui fungsi terbatas. Audit memakai tabel `audit_logs` yang ada, ditambah riwayat proyek terstruktur bila diperlukan untuk tampilan peserta. Pengaturan jenis dokumen, format nomor, template dan persyaratan memakai konfigurasi privat modul.

### Akses dan keamanan

- Seluruh tabel baru mendapat GRANT eksplisit, RLS dan indeks untuk pemilik, proyek, penugasan, tahap dan waktu daftar.
- Operasi privat memakai `createServerFn` dengan `requireAuth`; akses biasa menggunakan klien pengguna dan RLS, bukan akses istimewa.
- Pemeriksaan penugasan dan kewenangan dilakukan di server serta pada kebijakan data. Tidak memercayai peran/status yang dikirim browser.
- Keputusan, pergantian, validasi, penomoran dan pengesahan memakai transaksi terkunci dengan pencegahan permintaan ganda; perubahan data, audit dan notifikasi harus berhasil bersama.
- Tidak memperluas kebijakan profil lama agar semua dosen dapat membaca mahasiswa; identitas peserta dibatasi proyek yang ditugaskan.
- Larangan meninjau data sendiri tetap berlaku untuk akun dengan peran ganda. Pembimbing tidak boleh mahasiswa yang sama atau akun dosen yang sama untuk kedua tahap.
- Bucket baru `guidance-files` bersifat privat. Bawaan usulan: PDF dan DOCX, maksimal 20 MB per unggahan; anotasi langsung hanya pada PDF. Word dipertahankan sebagai berkas sumber tanpa konversi otomatis.
- Validasi tipe/ukuran/isi, jalur, kepemilikan dan izin pada unggah/unduh; signed URL maksimal 5 menit. URL dan berkas akademik tidak diberikan pada halaman QR.
- Chat memakai pembaruan langsung privat per ruang dengan pemeriksaan peserta, tanpa menyiarkan isi berkas atau perubahan data besar. Notifikasi memakai sistem penerima yang sudah ada.
- PDF memakai snapshot yang tersimpan, kop/footer dan margin kiri/atas 4 cm, kanan/bawah 3 cm. Nomor unik dikelola terpisah dari surat lama agar tidak bentrok.
- PDF.js dimuat hanya di browser. Generator PDF harus kompatibel dengan lingkungan penerbitan portal, bukan bergantung pada aplikasi desktop/server Node.
- Halaman privat baru berada di bawah `_authenticated`; verifikasi publik mempunyai halaman dan metadata khusus. Menu lama tetap menggunakan kontrak pencarian yang berlaku.

## Rencana migrasi dan aktivasi aman

1. Setelah persetujuan, buat fungsi pemeriksaan peserta/kewenangan dan tabel tambahan melalui migrasi yang dapat ditinjau; setiap tabel disertai GRANT, RLS, indeks dan validasi.
2. Tambahkan ruang berkas privat melalui pengaturan penyimpanan resmi beserta kebijakan akses. Tidak mengubah ruang berkas lama.
3. Tambahkan transaksi keputusan, validasi, audit/notifikasi dan nomor laporan. Tidak menjalankan backfill atau memasukkan contoh ke data resmi.
4. Bangun halaman serta menu modul dalam keadaan belum aktif untuk umum; muat data modul hanya saat dibuka.
5. Bangun review PDF, chat, laporan dan alur tiga tanda tangan; sambungkan verifikasi publik yang terbatas.
6. Integrasikan pencadangan data baru sesuai urutan relasi. Jangan membiarkan restore biasa menimpa keputusan/validasi yang sudah dibekukan; berkas tetap memerlukan cadangan terpisah seperti sistem lama.
7. Uji seluruh skenario dengan akun/berkas uji berlabel contoh, lalu bersihkan. Aktifkan setelah lolos dan akun Dekan ditentukan.

Jika ada kegagalan, matikan menu modul melalui pengaturan aktivasi, bukan menghapus tabel atau mengembalikan data lama secara destruktif.

## Pengujian sebelum aktivasi

- Akun mahasiswa lama masuk tanpa registrasi ulang; dosen hanya melihat mahasiswa penugasannya; pengguna lain ditolak, termasuk lewat permintaan langsung dan penyimpanan.
- Dekan menetapkan/mengganti kedua pembimbing; Super Admin hanya menjalankan keputusan sah; penugasan mendatang belum mengubah akses.
- Tahap 2 menolak chat, unggah, review dan validasi sebelum Tahap 1 selesai, termasuk dua permintaan bersamaan.
- Versi baru tidak menimpa versi lama; highlight, komentar dan tanggapan tetap menunjuk versi asal.
- Pergantian tidak menghapus chat/laporan; dosen pengganti melihat riwayat relevan, dosen lama tidak menulis data baru; pengulangan hanya karena keputusan eksplisit.
- Laporan Tahap 1 terbit tanpa menunggu Tahap 2; snapshot/nomor laporan historis tidak berubah.
- Surat ditolak sebelum dua validasi/administrasi; draf belum sah; sah hanya setelah tiga konfirmasi tanda tangan manual, pindai final dan pemeriksaan.
- Mahasiswa mengunduh PDF final yang benar; QR tanpa login tidak membuka data privat; NIM tetap tersembunyi secara bawaan.
- Jalankan uji aturan otomatis dan alur tersimpan melalui browser pada komputer/ponsel; periksa juga login, layanan, logo, notifikasi dan persuratan lama.

**Tahap sekarang: audit dan rancangan saja. Belum ada perubahan aplikasi, database, atau hak akses. Implementasi menunggu persetujuan rancangan.**
