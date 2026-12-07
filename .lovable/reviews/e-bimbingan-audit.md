# Audit awal E-Bimbingan Tugas Akhir

Tanggal: 7 Desember 2026. Audit diperbarui setelah perubahan kode di luar percakapan: tampilan E-Bimbingan dan Inventaris sudah tersedia, tetapi tabel kedua modul belum ada pada Lovable Cloud. Tidak ada perubahan data, tabel atau izin dalam audit; pemasangan aplikasi dan badge saat portal berjalan ditambahkan secara terpisah.

## 1. Sistem saat ini

- Portal menggunakan React 19, TypeScript, TanStack Start/Router, Tailwind dan komponen shadcn/ui. Nama framework pada dependensi dipertahankan; tidak dilakukan penggantian arsitektur.
- Halaman publik berada terpisah dari dashboard terproteksi. Dashboard sekarang mengelompokkan menu per peran melalui konfigurasi bersama; modul baru dapat menjadi satu pintu E-Bimbingan dengan bagian di dalamnya.
- Login dan profil sudah tersedia. Peran yang terdaftar: Super Admin, Admin, Dosen, Mahasiswa, Tendik. **Belum ada kewenangan Dekan.** Pembimbing 1/2 belum memiliki penugasan tersendiri.
- Akun dapat memiliki beberapa peran, tetapi dashboard memilih satu peran utama. E-Bimbingan perlu membaca seluruh kewenangan akun, bukan hanya label peran utama.
- Fungsi server terproteksi menggunakan pemeriksaan login dan autentikasi dua faktor. Pengiriman identitas sesi serta perlindungan permintaan lintas situs sudah tersedia.
- Tabel `profiles` memuat nama, NIM, NIDN, foto dan program studi. `lecturer_profiles` terhubung ke akun. `study_programs` adalah data induk program studi. Tidak ada tabel mahasiswa atau fakultas tersendiri; tidak perlu membuat ulang data induk tersebut.
- Belum ada tabel proyek bimbingan, keputusan Dekan, penugasan pembimbing atau anotasi dokumen.
- Ada sembilan ruang penyimpanan berkas. Delapan bersifat privat; foto akun bersifat publik. Dokumen E-Bimbingan tidak boleh menggunakan ruang foto publik atau membuka ruang privat lama.
- Notifikasi sudah mempunyai pembatasan penerima, status dibaca dan pembaruan langsung. Saat audit, hanya tabel `notifications` terdaftar untuk pembaruan langsung.
- Audit aktivitas tersedia dengan pembacaan khusus Super Admin. Persuratan, template Word, kop/footer cetak dan verifikasi QR sudah tersedia, tetapi belum mewakili alur tiga tanda tangan manual E-Bimbingan.

## 2. Bagian yang dapat digunakan kembali

| Bagian                                | Pemakaian dalam E-Bimbingan                                          |
| ------------------------------------- | -------------------------------------------------------------------- |
| Akun, login, profil dan foto          | Mahasiswa dan dosen memakai akun lama, tanpa registrasi ulang        |
| Program studi                         | Referensi program studi mahasiswa, bukan duplikasi tabel             |
| Menu dashboard dan komponen UI        | Satu menu E-Bimbingan dengan tab sesuai kewenangan                   |
| Pemeriksaan login/dua faktor          | Semua operasi privat memakai pemeriksaan yang sama                   |
| Notifikasi dan ikon lonceng           | Pesan, revisi, validasi dan pergantian pembimbing                    |
| Kop/footer dan pengaturan ekspor      | Laporan dan surat mengikuti identitas serta margin portal            |
| Pola verifikasi QR publik             | Halaman baru dengan informasi terbatas, bukan akses dokumen akademik |
| Audit log dan pengujian PGlite/Vitest | Aktivitas baru dicatat; aturan tahapan dan akses diuji terpisah      |

## 3. Penambahan yang diperlukan

Rancangan menambahkan tabel khusus proyek, kewenangan Dekan, keputusan dan riwayat penugasan, tahap dan validasinya, konsultasi, dokumen berversi, anotasi/tanggapan, chat/lampiran, laporan/surat dan pengesahan. Detail hubungan dan rencana migrasi tersedia dalam rancangan implementasi.

Kewenangan Dekan diusulkan sebagai penugasan khusus modul pada akun lama, bukan mengganti peran utama portal. Pembimbing 1/2 adalah penugasan pada proyek, bukan peran global baru. Admin/Tendik tidak memperoleh kewenangan menentukan pembimbing hanya karena peran administratifnya.

## 4. Risiko integrasi dan mitigasi

1. **Izin membaca profil mahasiswa:** dosen saat ini tidak boleh membaca profil mahasiswa lain secara umum. Modul hanya memberikan identitas minimal mahasiswa yang ditugaskan kepadanya, melalui pemeriksaan peserta proyek; kebijakan profil lama tidak diperluas untuk seluruh dosen.
2. **Peran utama versus kewenangan tambahan:** Dekan/pembimbing perlu dikenali walaupun akun berperan utama Admin atau Super Admin. Pemeriksaan server menggunakan seluruh peran dan penugasan.
3. **Akses tahap kedua:** bukan sekadar tombol terkunci. Transaksi server dan pembatasan data menolak unggahan, chat, review serta validasi tahap kedua sebelum tahap pertama selesai.
4. **Pergantian pembimbing:** jangan menimpa riwayat. Keputusan dan penugasan tersimpan sebagai catatan baru; laporan menyimpan identitas saat diterbitkan.
5. **Berkas akademik privat:** ruang baru privat, tautan unduh berumur singkat, validasi jenis/ukuran dan kepemilikan pada setiap operasi. Versi lama tidak ditimpa.
6. **PDF belum tentu surat sah:** draf cetak berbeda dari arsip final; tiga konfirmasi pengesahan dan pemeriksaan final wajib terpenuhi sebelum status sah.
7. **Anotasi Word/PDF:** kode penampil PDF dan anotasi kini tersedia; penyimpanan versi/komentar belum tersedia pada Cloud. PDF digunakan untuk posisi stabil, Word sebagai berkas sumber tanpa konversi otomatis.
8. **Beban dashboard:** data dokumen/chat tidak dimuat sekaligus bersama semua menu lama. Halaman E-Bimbingan mengambil data bertahap dengan pencarian dan pembagian halaman.
9. **Pemulihan cadangan:** keputusan/validasi dan arsip historis tidak boleh diubah lewat pemulihan biasa. Data modul perlu urutan relasi dan kebijakan pemulihan yang jelas.

## 5. Batas audit

Audit memeriksa struktur aktual, kebijakan akses terkait, kode modul dan skrip calon migrasi. Belum ada pengujian E-Bimbingan/Inventaris dengan data tersimpan karena tabel kedua modul belum dibuat. Tidak ada akun yang ditetapkan sebagai Dekan pada Cloud. Uji otomatis yang menggunakan data tiruan tidak membuktikan aktivasi penuh.

## 6. Temuan tambahan pada kode terbaru

- E-Bimbingan memerlukan 17 tabel dan Inventaris memerlukan 6 tabel; adapter tipe di kode tidak membuat tabel-tabel tersebut.
- Skrip calon perubahan berada di `sql/e-bimbingan-migration.sql`, `sql/e-bimbingan-enhancements.sql` dan `sql/inventory-migration.sql`, tetapi belum menjadi migrasi yang diterapkan. Skrip pengaturan program studi tidak dijalankan karena juga mengubah data lama.
- Pelaksanaan keputusan pembimbing dan mutasi barang masih terdiri dari beberapa penyimpanan terpisah; kegagalan dapat meninggalkan penugasan atau barang tanpa riwayat yang lengkap. Perlu transaksi tunggal.
- Kebijakan calon E-Bimbingan perlu pembatasan kolom sensitif agar perubahan langsung tidak melewati validasi tahap, pengesahan dan identitas penandatangan.
- Penomoran laporan perlu penguncian bersama dan izin penerbit yang tepat; cadangan penomoran non-atomik tidak aman untuk permintaan bersamaan.
- Status nonaktif perlu diperiksa konsisten pada semua tindakan. Penyimpanan dokumen perlu membatasi pengunggah berdasarkan tahap aktif, bukan keanggotaan proyek saja.
- Ruang baru `guidance-files` dan `inventory-files` belum tersedia. Tanda pada ikon aplikasi tidak otomatis tersedia pada semua perangkat; saat portal tertutup perlu pengiriman pemberitahuan latar belakang yang belum dihubungkan.
