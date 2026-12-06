# E-Bimbingan Tugas Akhir · Usulan untuk persetujuan fakultas

Dasar pemeriksaan adalah cabang main pada commit `e1e13423436857548516b630d15920ca895d080f`, prompt pemilik, [rancangan sebelumnya](../../.lovable/plan.md) dan [audit sebelumnya](../../.lovable/reviews/e-bimbingan-audit.md). Dokumen ini melengkapi keduanya. Belum ada migrasi, perubahan akun, pengaktifan fitur, maupun pengujian operasional modul.

## Audit dan batas bukti

| Temuan dari repositori | Implikasi |
|---|---|
| React, TanStack Start, Tailwind, shadcn/ui, Supabase dan dashboard bersama | Tambah satu menu dan muat isi modul hanya saat dibuka. Pertahankan tata letak, URL lama, login, logo dan komponen lainnya. |
| [Menu](../../src/lib/dashboard-menu.ts), [peran](../../src/lib/access-rules.ts) dan [autentikasi](../../src/lib/auth-mfa-middleware.ts) | Peran utama tunggal tidak cukup untuk dosen yang juga Dekan. Periksa seluruh peran, mandat dan penugasan pada setiap operasi. Pertahankan pemeriksaan autentikasi dua faktor. |
| [Tipe database](../../src/integrations/supabase/types.ts) memuat profiles, lecturer_profiles, study_programs dan user_roles | Identitas memakai akun lama. Tidak ada kebutuhan membuat ulang tabel mahasiswa, dosen atau prodi. Jangan menebak relasi dosen dari kemiripan nama. |
| [Layanan judul](../../src/lib/services.functions.ts) menyimpan pilihan dalam details. Status approved juga bisa dihasilkan otomatis ketika dokumen layanan dibuat. | Sediakan tindakan eksplisit untuk menautkan permohonan milik mahasiswa yang sama. Pilih judul final dan simpan referensi sumber unik. Kolom hasil teks dan status administratif tidak memberi kewenangan pembimbing. Tidak ada konversi massal. |
| notifications, audit_logs, template dan kop, pola verifikasi surat sudah ada | Pakai lonceng lama, catat audit minimal tanpa isi chat, dan gunakan tampilan kop yang dibekukan saat terbit. Pisahkan nomor dan kode verifikasi modul. |
| Audit terdahulu melaporkan delapan bucket privat dan satu publik, serta Realtime untuk notifications | Periksa ulang di proyek aktual sebelum menyentuh skema. Jangan membuka akses bucket lama. |
| Menu, tipe tabel dan rute pada commit ini belum menunjukkan modul operasional | Hasil ini belum membuktikan ketiadaan objek di database produksi. Cocokkan hasil [pemeriksaan metadata](preflight.sql) sebelum merancang migrasi final. |

## Menu dan kewenangan

Satu pintu **E-Bimbingan Tugas Akhir** di dashboard yang ada. Gunakan tab responsif, pencarian, filter prodi/tahap/status, indikator tahap dengan teks, dan waktu WITA. Akun rangkap dapat memilih ruang kerja yang sah. Pemeriksaan server tetap berlaku meski URL atau permintaan dimanipulasi.

| Pengguna | Ruang kerja |
|---|---|
| Mahasiswa | Bimbingan saya, identitas dan penugasan, tahapan, versi dan revisi, dua konsultasi terpisah, laporan, permohonan surat, unduhan dan notifikasi. Hanya proyek sendiri. |
| Pembimbing I atau II | Daftar mahasiswa yang ditugaskan, dokumen dan anotasi, konsultasi dan chat, validasi tahap, laporan, konfirmasi pengesahan. Penugasan per proyek dan tahap. |
| Dekan | Antrean penetapan, keputusan, pergantian, riwayat, monitoring, laporan, pengesahan dan arsip. Mandat tambahan berbatas waktu pada akun yang ditunjuk. |
| Super Admin | Ringkasan, direktori mahasiswa/dosen/pembimbing, pelaksanaan keputusan sah, monitoring dokumen/tahap, template laporan dan surat, nomor, pemeriksaan administrasi, arsip pindai, notifikasi, audit, pengaturan. Tidak menetapkan sendiri atau mengonfirmasi atas nama pihak lain. |
| Admin dan Tendik | Tidak mendapat akses otomatis. Hak portal lama tetap. |

Dekan menetapkan dua dosen berbeda dengan nomor atau referensi keputusan, alasan, identitas, waktu dan tanggal efektif. Super Admin dapat menyiapkan usulan dan menjalankan keputusan yang sudah disahkan tanpa mengubah isinya. Larang peninjauan sendiri, bahkan oleh akun rangkap. Bila Dekan juga salah satu pembimbing, usulan awal menahan penerbitan sampai fakultas menentukan pejabat pengganti yang sah untuk menjaga tiga penandatangan berbeda.

## Model data tambahan yang diusulkan

Nama berikut bersifat calon. Gunakan objek setara yang sudah tersedia setelah pemeriksaan kesesuaian. Jika namanya sama tetapi strukturnya berbeda, hentikan langkah tersebut dan laporkan selisih. Jangan menimpa, menghapus, mengganti nama atau menjalankan pengisian otomatis atas data lama.

| Kelompok | Relasi dan aturan |
|---|---|
| guidance_permissions, guidance_projects | Mandat Dekan, pemberi dan masa berlaku. Proyek mengacu ke akun mahasiswa, prodi, sumber pengajuan opsional, judul resmi dan jenis karya. Satu sumber tidak boleh menghasilkan proyek ganda. |
| dean_decisions, supervisor_assignments | Keputusan dan penugasan per posisi disimpan sebagai riwayat. Rentang aktif tidak tumpang tindih. Keputusan mendatang berlaku sesuai tanggal WITA. |
| guidance_stages, guidance_sessions, guidance_validations | Kunci unik proyek, nomor tahap, siklus. Sesi merujuk versi yang diperiksa. Satu validasi per siklus. Pengulangan eksplisit membuat siklus baru dan mengunci tahap lanjutan tanpa membuang riwayat. |
| guidance_documents, guidance_document_versions, document_annotations, annotation_replies | Versi unik per dokumen, lokasi privat dan hash. Anotasi merujuk versi, halaman, kutipan, kotak posisi relatif, komentar, waktu dan penulis. |
| guidance_chat_rooms, guidance_messages, guidance_attachments | Ruang per proyek dan tahap. Simpan pengirim, penugasan saat dikirim, waktu, status kirim/baca serta referensi berkas. Pesan lama tetap ada saat pembimbing berganti. |
| guidance_reports, guidance_report_signatures | Jenis laporan I, II atau surat. Simpan nomor unik, salinan identitas dan isi saat terbit, kode verifikasi acak, hash PDF serta status. Tiga konfirmasi unik terikat pada versi hasil pindai yang sama. |
| Pengaturan, nomor, notifikasi dan audit | Gunakan fasilitas lama bila kompatibel. Konfigurasi privat untuk jenis karya, persyaratan, templat, format nomor dan QR laporan. Tambahkan penghitung terkunci atau antrean penerbitan hanya bila belum tersedia. |

## Alur dan perlindungan data

1. Mahasiswa membuka proyek dengan profil yang ada. Jenis karya dapat diatur, termasuk proposal, hasil penelitian, skripsi, tesis, jurnal dan legal memorandum. Entri lama hanya ditautkan setelah pemeriksaan kepemilikan dan judul final.
2. Setelah keputusan berlaku, tahap I dibuka. Tahap II menolak unggahan, chat, review dan validasi sampai tahap I selesai. Pergantian satu atau kedua dosen memakai keputusan baru. Hak lama berakhir saat keputusan berlaku. Pembimbing pengganti hanya membaca riwayat relevan.
3. PDF.js dimuat saat dokumen dibuka. Pilih teks, sorot kuning dan klik untuk membaca atau membalas komentar. Simpan koordinat relatif per halaman agar posisi mengikuti zoom. DOCX bisa menjadi lampiran sumber. Revisi selalu membuat versi baru. Pisahkan sesi konsultasi terkonfirmasi dari pesan biasa.
4. Validasi memakai transaksi terkunci per proyek. Periksa ulang penugasan, tahap, siklus dan versi terakhir yang disetujui. Catat validasi, isi laporan, nomor, audit dan notifikasi sekali saja. Buka tahap II pada validasi I. Permintaan ganda harus menghasilkan keputusan yang sama. Pembuatan PDF yang gagal dapat diulang tanpa nomor atau validasi baru.
5. Laporan tiap tahap tersedia secara mandiri. PDF memuat kop, nomor, identitas, judul, pembimbing saat itu, periode, jumlah dan rincian sesi, versi dokumen, pembahasan, revisi, tanggapan, status, hasil dan waktu validasi, penerbit serta QR bila diaktifkan. Simpan salinan historis, termasuk saat nama dosen atau kop berubah.
6. Setelah dua validasi aktif, mahasiswa mengajukan surat. Super Admin memeriksa persyaratan. Draf bernomor memuat identitas, NIM, prodi, judul, pembimbing, periode, pernyataan, tanggal, QR dan tiga ruang tanda tangan. QR berstatus belum sah. Setelah tanda tangan basah kedua pembimbing dan Dekan, Super Admin mengunggah pindai. Setiap pihak mengonfirmasi pindai yang sama. Mengganti pindai membuat versi baru dan memerlukan konfirmasi ulang. Hanya pemeriksaan akhir setelah tiga konfirmasi yang membuka unduhan resmi. QR mengarah ke status arsip, bukan tanda tangan elektronik tersertifikasi.
7. Halaman QR tanpa login hanya menampilkan nomor, jenis, nama, judul, pembimbing historis, tanggal dan status pengesahan seperlunya. Sembunyikan NIM secara bawaan. Kode draf atau tidak dikenal tidak memperlihatkan identitas. Jangan tampilkan URL berkas, chat, catatan atau data akun. Dokumen yang dibatalkan ditandai dan tetap terlacak.

## Migrasi dan peluncuran setelah persetujuan

- Jalankan pemeriksaan baca saja melalui Lovable Cloud. Bandingkan fungsi, pemicu, kebijakan, kunci, penyimpanan, publikasi dan objek yang setara. Catat objek yang digunakan ulang, ditambah atau harus ditinjau. Periksa izin akses metadata dan kemungkinan skema aplikasi lain. Jangan membagikan kredensial.
- Verifikasi cadangan database dan berkas privat secara terpisah serta uji pemulihan pada lingkungan uji. Ekspor JSON portal tidak mencakup semua berkas atau akun autentikasi. Hindari pemulihan umum yang dapat menimpa riwayat sah.
- Ajukan migrasi tambahan melalui Lovable sesuai aturan proyek. Tinjau perubahan sebelum dijalankan. Tanpa DROP, TRUNCATE, penggantian tabel, penghapusan akun, perubahan hak global atau penyalinan massal. Gunakan versi migrasi, prasyarat dan pemeriksaan pascamigrasi. Hentikan bila objek tidak kompatibel.
- Aktifkan RLS dan hak minimum sejak objek baru dibuat. Periksa identitas sesi, kewenangan aktif, kepemilikan, siklus dan tahap di server serta database. Tidak ada kunci istimewa di browser. Batasi fungsi publik pada proyeksi QR. Gunakan penyimpanan privat, validasi isi/ukuran, lokasi unik, tanpa penimpaan. Usulan batas 20 MB dan tautan maksimal lima menit. Akses yang harus dicabut seketika menggunakan pemeriksaan ulang saat unduh.
- Gunakan notifikasi penerima yang sudah ada. Chat privat hanya untuk peserta, dengan pemeriksaan saat berganti dosen dan penghentian langganan lama. Hindari isi sensitif dalam notifikasi, log, penerjemah eksternal dan halaman publik.
- Bangun berurutan dengan fitur nonaktif secara bawaan. Mulai dari proyek dan keputusan, lalu bimbingan, dokumen, chat, laporan, pengesahan dan QR. Uji di lingkungan terpisah. Uji terbatas sesudah akun Dekan ditunjuk. Jika gagal, nonaktifkan akses baca/tulis modul secara aman, pertahankan arsip dan jalankan perbaikan tambahan. Jangan memulihkan seluruh basis data di atas data baru.

## Uji penerimaan yang wajib dijalankan setelah implementasi

Semua skenario berikut masih berstatus **belum diuji**. Gunakan akun uji terisolasi, periksa hasil UI, API, RLS dan penyimpanan, lalu catat bukti tanpa data pribadi.

| No. | Skenario dan hasil yang harus diamati |
|---|---|
| 1 | Mahasiswa lama masuk tanpa akun baru, profil dan prodi cocok. |
| 2 | Dekan dapat menetapkan dua dosen berbeda. Tolak duplikasi, penugasan diri dan mandat kedaluwarsa. |
| 3 | Super Admin menjalankan keputusan sah. Tolak perubahan tanpa persetujuan Dekan. |
| 4 | Pembimbing I dapat memeriksa versi terbaru dan memvalidasi tahap I satu kali. |
| 5 | Pembimbing II ditolak sebelum validasi I termasuk permintaan langsung dan serentak. |
| 6 | Unggahan revisi membuat versi baru dan hash versi lama tetap. |
| 7 | Sorotan dan balasan tetap pada halaman dan versi asal saat zoom atau revisi. |
| 8 | Riwayat chat dan konsultasi tetap setelah pergantian. Uji tanggal efektif mendatang dan pencabutan akses lama. |
| 9 | Penggantian dosen dan pengulangan eksplisit tidak mengubah arsip laporan lama. |
| 10 | Laporan I dapat diunduh segera setelah validasi I. Uji pengulangan proses PDF tanpa nomor ganda. |
| 11 | Laporan II tersedia setelah validasi II dengan data sesi yang tepat. |
| 12 | Tolak surat sebelum dua validasi dan pemeriksaan administrasi lengkap. |
| 13 | Tolak status sah untuk draf, pindai tanpa tiga konfirmasi atau tanpa pemeriksaan akhir. Uji penggantian pindai. |
| 14 | Mahasiswa pemilik dapat mengunduh versi final yang hash-nya cocok. |
| 15 | QR dapat dipindai tanpa login. Uji kode salah, draf, sah, dibatalkan dan ketiadaan data privat. |
| 16 | Tolak akses lintas mahasiswa, dosen tanpa tugas, akun rangkap yang meninjau diri sendiri, URL kedaluwarsa dan langganan tanpa hak. |

Tambahkan uji regresi login, menu, layanan judul, profil, persuratan, notifikasi, cadangan serta tampilan desktop/tablet/ponsel. Bandingkan jumlah dan integritas data lama sebelum dan sesudah migrasi. Peluncuran menunggu hasil uji, pemeriksaan proyek aktual dan penunjukan akun Dekan.
