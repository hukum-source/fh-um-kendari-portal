# FH UM Kendari Portal

# MASTER PROMPT LOVABLE

# PORTAL FAKULTAS HUKUM UNIVERSITAS MUHAMMADIYAH KENDARI



Bangun portal CMS Fakultas Hukum Universitas Muhammadiyah Kendari (FH UM Kendari) yang responsif, menggunakan basis data persisten, dan siap dikembangkan untuk operasional fakultas. Bahasa antarmuka adalah Bahasa Indonesia. Gunakan zona waktu Asia/Makassar (WITA) untuk jadwal tayang, tanggal layanan, dan statistik harian.



Bangun laman publik dan dashboard terpisah untuk Super Admin, Admin, Dosen, dan Mahasiswa. Implementasikan navigasi, formulir, penyimpanan, izin akses, penerbitan konten, dan alur layanan secara fungsional.



## 1. TEKNOLOGI DAN ARSITEKTUR



- Gunakan React, TypeScript, Tailwind CSS, dan komponen shadcn/ui. Ikuti struktur dan dependensi proyek yang sudah tersedia jika proyek telah dibuat.

- Gunakan backend yang sudah terhubung pada proyek, dengan PostgreSQL, autentikasi, penyimpanan berkas, fungsi server, dan dukungan real-time melalui Lovable Cloud atau Supabase.

- Jika portal laravel yang sudah ada akan diintegrasikan, sediakan lapisan layanan untuk integrasi API. Pembuatan aplikasi Lovable ini tidak mencakup pembangunan ulang layanan Laravel.

- Gunakan migrasi basis data, foreign key, indeks, dan Row Level Security (RLS). Terapkan pemeriksaan peran dan kepemilikan data di server. Menyembunyikan tombol di antarmuka saja tidak cukup untuk mengendalikan akses.

- Simpan kredensial integrasi pada secret server. Berkas naskah mahasiswa, lampiran internal, dan dokumen privat memakai penyimpanan privat dengan akses berdasarkan izin serta URL bertanda tangan dengan masa berlaku.

- Gunakan data nyata yang dimasukkan melalui dashboard atau berasal dari integrasi yang benar-benar terhubung. Jangan mengarang nama pejabat, foto, tautan resmi, angka statistik, maupun hasil pemeriksaan. Siapkan struktur awal menu dan label layanan. Tampilkan keadaan kosong yang jelas ketika data belum tersedia.

- Setiap halaman harus menangani kondisi memuat, kosong, gagal, akses ditolak, dan berhasil. Validasi di antarmuka dan di server. Cegah pengajuan ganda ketika tombol ditekan berulang kali.

- Pertahankan fungsi yang sudah berhasil pada setiap tahap. Lakukan perubahan skema melalui migrasi yang menjaga data yang ada.



## 2. IDENTITAS VISUAL, HEADER, DAN NAVIGASI



Gunakan dasar putih, gradien merah marun #8B0000 ke merah terang #D62828, dan font Roboto. Gunakan gradien secara terukur pada tombol utama, aksen navigasi, dan banner. Buat antarmuka institusional, rapi, mudah dibaca, serta nyaman di desktop dan ponsel.



### Header kecil



- Tampilkan nomor kontak dan email di kiri pada desktop.

- Tampilkan ikon Facebook, Instagram, TikTok, YouTube, dan tombol CTA di kanan. Contoh label CTA adalah Hubungi Kami.

- Kontak bisa diketuk, email membuka aplikasi email, dan ikon membuka akun resmi di tab baru dengan label aksesibilitas.

- Pada ponsel, tata elemen menjadi dua baris jika ruang terbatas.

- Kelola nomor kontak, email, teks serta tujuan CTA, URL media sosial, urutan ikon, dan status tampil dari dashboard.

- Tampilkan ikon hanya jika diaktifkan dan mempunyai URL yang valid.



### Header utama



- Tampilkan logo, nama Fakultas Hukum Universitas Muhammadiyah Kendari, dan deskripsi singkat.

- Gunakan navigasi bertingkat yang berasal dari basis data. Navigasi desktop dan ponsel menggunakan susunan menu yang sama.

- Tampilkan Masuk bagi pengunjung. Setelah masuk, tampilkan Dashboard dan Keluar. Arahkan tombol Dashboard berdasarkan peran akun.

- Pastikan menu dapat dibuka dengan sentuhan dan keyboard serta memiliki indikator fokus yang jelas.



### Pita broadcast



- Tempatkan di bawah header.

- Gerakkan pesan dari kiri ke kanan. Sediakan jeda dan tampilan statis untuk pengguna yang mengaktifkan pengurangan animasi.

- Admin yang berwenang dapat mengatur teks, tautan opsional, waktu mulai dan berakhir dalam WITA, serta status aktif.

- Broadcast publik dan notifikasi akun dikelola dari dashboard. Notifikasi akun mencakup perubahan status layanan, permintaan revisi, dan penerbitan hasil.



## 3. URUTAN BERANDA



Bangun beranda dengan urutan berikut setelah header dan pita broadcast.



1. Slider Kegiatan. Setiap slide memiliki foto, judul, deskripsi, dan tautan opsional. Sumber slide dapat berasal dari input manual atau berita yang sudah terbit. Kelola urutan dan status tayang.

2. Statistik Fakultas. Tampilkan empat kartu Mahasiswa Aktif, Dosen Aktif, Tenaga Kependidikan, dan Kerja Sama. Kelola label, ikon, urutan, dan visibilitas. Mahasiswa Aktif mengikuti data akademik semester aktif. Dosen Aktif dan Tenaga Kependidikan mengikuti status aktif pada data SDM. Kerja Sama menghitung jumlah perjanjian aktif. Sediakan mode angka manual per kartu saat sumber data belum terhubung. Bila data kosong, tampilkan keadaan kosong yang sesuai.

3. Akses Cepat. Buat deretan kartu horizontal untuk Tracer Study, Admisi, RPL, Repository, dan SIMAK. Kartu bergerak otomatis, dapat dijeda, digeser pada ponsel, dan dikendalikan dengan tombol navigasi. Kelola judul, ikon atau gambar, tautan internal atau eksternal, urutan, dan status tampil. Admin dapat menambah, mengubah, menghapus, atau menyembunyikan kartu.

4. Banner Beranda. Tampilkan banner horizontal yang sedang aktif dan sesuai jadwal. Penempatan awal berada setelah Akses Cepat dan sebelum Layanan Mahasiswa.

5. Layanan Mahasiswa. Sediakan tombol Pengajuan Judul Skripsi, Pengajuan Cek Plagiasi, dan Validasi Jurnal. Setiap tombol membuka laman persyaratan dan formulir layanan masing-masing.

6. Sambutan Dekan. Tampilkan foto, nama, jabatan, dan sambutan Dekan FH UM Kendari.

7. Pimpinan Program Studi. Tampilkan profil Ketua Prodi S1 dan Ketua Prodi S2, masing-masing berisi foto, nama, jabatan, serta tautan ke detail profil.

8. Tentang Fakultas. Tampilkan foto kampus, deskripsi singkat, dan tombol Lihat Selengkapnya menuju laman Profil Fakultas. Pada desktop foto dan deskripsi berdampingan. Pada ponsel keduanya tersusun vertikal. Kelola foto, ringkasan, dan laman tujuan.

9. Berita Fakultas. Tampilkan hingga lima kartu berita terbit dengan foto, judul, tanggal, ringkasan, dan tautan detail. Sediakan tautan ke arsip berita.

10. Agenda. Tampilkan agenda mendatang dengan judul, tanggal, waktu, lokasi, dan tautan detail.

11. Kemitraan. Tampilkan slider logo atau foto mitra serta tautan menuju tabel seluruh mitra.

12. Video Fakultas. Sediakan hingga tiga video YouTube yang dipilih pengelola. Kelola URL, judul, urutan, dan visibilitas.

13. Footer. Tampilkan statistik kunjungan real-time dan negara pengunjung di atas baris hak cipta.



Popup Banner muncul sebagai dialog saat beranda dibuka, secara terpisah dari urutan konten di atas. Pengelola dapat mengatur visibilitas setiap bagian beranda.



## 4. MANAJEMEN BANNER



Buat Dashboard → Konten Publik → Manajemen Banner. Admin dan Super Admin yang berwenang dapat menambah, mengubah, menghapus, menjadwalkan, dan melihat pratinjau banner versi desktop dan ponsel.



Buat dua jenis penempatan.



### Banner Beranda



- Banner horizontal di beranda. Penempatan awal setelah Akses Cepat.

- Mendukung gambar, teks alternatif, judul, deskripsi singkat, serta tombol opsional.

- Kelola urutan ketika ada beberapa banner horizontal aktif.



### Popup Beranda



- Dialog persegi dengan rasio 1:1, muncul di tengah layar saat pengguna membuka beranda.

- Sesuaikan ukuran dengan layar ponsel. Sediakan tombol ×, penutupan melalui Esc, pengelolaan fokus keyboard, dan pengembalian fokus setelah dialog ditutup.

- Dapat berisi gambar, teks, dan tombol seperti Lihat Pengumuman atau Daftar Sekarang.

- Jika beberapa popup aktif pada waktu yang sama, pilih satu dengan prioritas tertinggi. Gunakan urutan yang konsisten saat prioritas sama.

- Sediakan pilihan sekali per sesi, sekali per hari, atau setiap kali beranda dibuka. Default sekali per sesi. Simpan preferensi penayangan berdasarkan banner pada peramban.



Setiap banner menyimpan nama pengelolaan, jenis, gambar, teks alternatif, judul dan deskripsi opsional, label serta tujuan tombol opsional, status, jadwal mulai dan selesai dalam WITA, urutan, dan prioritas bila relevan. Tujuan dapat berupa laman portal, berita, formulir layanan, atau tautan eksternal. Evaluasi jadwal tayang dari waktu server.



## 5. CMS, MANAJEMEN MENU, DAN LAMAN



Sediakan menu awal yang sepenuhnya dapat diubah.



- Beranda

- Profil Fakultas → Sejarah, Visi dan Misi, Struktur Organisasi, Sambutan Dekan

- Program Studi → Profil Prodi S1, Profil Prodi S2

- SDM → Daftar Dosen, Daftar Tenaga Kependidikan

- Kemitraan

- Berita & Agenda → Arsip Berita, Daftar Agenda

- Layanan → Pengajuan Judul Skripsi, Pengajuan Cek Plagiasi, Validasi Jurnal, Validasi Dokumen QR



### Manajemen Menu



- Sajikan menu dalam bentuk pohon induk, submenu, dan turunan. Sediakan perubahan posisi dan urutan yang juga dapat dilakukan tanpa drag-and-drop.

- Pengelola dapat menambah, mengubah, memindahkan, menyembunyikan, mengaktifkan, atau menghapus menu. Submenu dapat dipindahkan ke induk lain atau dijadikan menu utama.

- Cegah menu menjadi induk bagi dirinya sendiri atau turunannya.

- Tujuan menu dapat berupa laman yang ada, laman baru, berita atau modul portal, formulir layanan, tautan eksternal, atau induk pembuka submenu.

- Sediakan tombol Buat Laman dan Edit Isi Laman langsung pada menu terkait. Menyembunyikan menu hanya memengaruhi navigasi. Status penerbitan laman dikelola melalui editor.

- Beri opsi pemindahan submenu saat menu induk dihapus. Tampilkan dampak tindakan sebelum menyimpan.



### Manajemen Laman dan konten



- Setiap laman memiliki judul, slug atau URL unik, sampul, konten, status Draf atau Terbit, dan pratinjau.

- Gunakan editor WYSIWYG yang mendukung heading, teks tebal/miring/garis bawah, daftar, perataan, kutipan, tabel, tautan, gambar, lampiran PDF/Word/Excel, dan sematan video.

- Bersihkan HTML hasil editor dan batasi skema tautan serta sumber sematan yang diizinkan.

- Kelola Berita, Agenda, Profil Fakultas, Program Studi, Slider, Statistik Fakultas, Akses Cepat, Sambutan Dekan, Pimpinan Prodi, Tentang Fakultas, Video, Banner, dan Broadcast dari dashboard.

- Berita memiliki judul, slug, gambar, ringkasan, isi, tanggal, dan status. Agenda memiliki judul, deskripsi, waktu, lokasi, dan status publikasi.



## 6. DIREKTORI DOSEN, TENAGA KEPENDIDIKAN, DAN MITRA



### Detail Dosen



Tampilkan foto, nama dan gelar, program studi, jabatan akademik, keahlian, NIDN, biografi singkat, serta ID atau tautan Scopus, Google Scholar, SINTA, dan ORCID jika tersedia.



Buat delapan tab terpisah, masing-masing dengan tabel publik dan formulir pengelolaan yang sesuai.



1. Penelitian. Kolom judul, tahun, peran dosen, skema atau sumber pendanaan, status, dan tautan hasil.

2. Pengabdian kepada Masyarakat (PkM). Kolom judul, tahun, peran dosen, mitra atau sasaran, lokasi, dan luaran.

3. Publikasi Buku. Kolom judul, jenis buku, peran dosen, penerbit, tahun terbit, ISBN, dan tautan buku atau katalog.

4. Publikasi Jurnal. Kolom judul artikel, nama jurnal, tahun terbit, volume, nomor, peran penulis, indeksasi atau peringkat, serta DOI atau tautan.

5. Penghargaan. Kolom nama penghargaan, kategori, tingkat, lembaga pemberi, tahun, dan tautan bukti publik.

6. Sertifikasi. Kolom nama sertifikasi, bidang kompetensi, lembaga penerbit, tahun terbit, masa berlaku, dan tautan verifikasi.

7. Riset & HKI. Kolom judul invensi atau karya, jenis HKI, peran dosen, tahun pengajuan, nomor permohonan atau pencatatan, status, dan tautan verifikasi. Dukung jenis hak cipta, paten, desain industri, dan jenis lain yang relevan. Entri dapat ditautkan ke penelitian terkait.

8. Pendidikan Eksternal. Kolom nama program, jenis kegiatan, institusi penyelenggara, bidang, lokasi atau negara, periode, dan status penyelesaian. Dukung kursus, pelatihan, short course, pertukaran akademik, dan fellowship.



Tampilkan entri terbaru lebih dahulu. Sediakan pencarian dan filter tahun pada tabel. Deretan tab dapat digeser di ponsel. Tampilkan kolom opsional sesuai data yang tersedia.



Pada Dashboard Dosen → Profil Akademik, dosen dapat menambah, mengubah, dan menghapus entri miliknya serta melampirkan bukti seperti sampul buku, sertifikat, dan bukti pencatatan HKI. Terapkan alur Draf → Diajukan untuk Ditinjau → Terbit atau Perlu Revisi. Pengelola yang berwenang dapat memberi catatan. Laman publik menampilkan versi terbit. Bukti internal hanya diakses oleh pemilik dan peninjau yang berwenang.



### Detail Tenaga Kependidikan



Tampilkan foto, nama, jabatan, unit kerja, nomor karyawan, kontak kerja, tanggal bergabung, tabel riwayat pendidikan, dan tabel sertifikasi. Sediakan pengaturan visibilitas publik pada nomor karyawan, kontak, dan informasi profil lainnya.



### Kemitraan



- Buat tabel seluruh mitra dengan nama, kategori, lokasi, bidang kerja sama, periode, dan status. Sediakan pencarian dan filter.

- Detail mitra memuat logo atau foto, deskripsi, dokumentasi kegiatan, URL situs, dan informasi kerja sama yang boleh dipublikasikan.

- Satu mitra dapat memiliki beberapa perjanjian. Simpan periode dan status per perjanjian agar kartu Kerja Sama dapat menghitung jumlah perjanjian aktif.



## 7. AUTENTIKASI, AKUN, DAN HAK AKSES



- Halaman Masuk menggunakan satu kolom identitas untuk username, NIM, atau email. Sediakan tombol tampilkan/sembunyikan kata sandi.

- Proses pencocokan username atau NIM ke akun dilakukan di server. Gunakan pesan gagal yang seragam dan pembatasan percobaan agar data akun tidak terungkap melalui formulir login.

- Sediakan Daftar Akun Mahasiswa, verifikasi NIM dan email, Lupa Kata Sandi, serta pemulihan melalui email. Jika sumber validasi NIM belum tersedia, gunakan daftar NIM yang dikelola petugas atau persetujuan admin.

- Pendaftaran publik hanya membuat akun calon Mahasiswa. Penetapan peran Dosen, Admin, dan Super Admin dilakukan melalui proses yang berwenang. Super Admin pertama diprovisikan melalui proses backend yang terkendali.

- Hubungkan akun dengan profil orang yang bersangkutan. Kelola Akun Mahasiswa, Akun Dosen, dan Akun Admin dalam submenu terpisah.



### Hak akses



- Super Admin. Dashboard terpisah dengan pengelolaan akun Admin, peran dan izin, pengaturan portal, identitas visual, pengaturan dokumen, audit, dan akses operasional.

- Admin. Kelola konten, direktori, kemitraan, layanan, persuratan, trafik, broadcast, serta akun Dosen dan Mahasiswa berdasarkan izin. Perubahan peran dan pemberian izin berada pada Super Admin.

- Dosen. Kelola profil pribadi, identitas akademik, serta delapan tab dan lampiran miliknya.

- Mahasiswa. Kelola profil, kirim pengajuan, perbaiki revisi, lihat status dan riwayat, serta unduh hasil miliknya.



Terapkan isolasi pada rute, API, basis data, ekspor, dan berkas. Uji akses langsung menggunakan URL dan ID objek, termasuk percobaan lintas akun.



## 8. TIGA LAYANAN MAHASISWA



Setiap layanan memiliki laman persyaratan publik, formulir, tabel pengajuan, dan halaman detail pengelolaan sendiri. Pengunjung dapat membaca persyaratan. Mahasiswa wajib masuk untuk mengirim dan melacak pengajuan. Isi identitas dari profil akun jika tersedia.



### Pengajuan Judul Skripsi



- Formulir: identitas mahasiswa, usulan judul, ringkasan masalah, dan lampiran pendukung.

- Hasil: catatan pemeriksaan, permintaan revisi, keputusan atas judul, dan dokumen hasil jika diterbitkan.



### Pengajuan Cek Plagiasi



- Formulir: identitas mahasiswa, judul naskah, jenis dokumen, dan unggahan naskah.

- Hasil: catatan petugas, persentase kemiripan, laporan pemeriksaan, dan hasil layanan.

- Petugas dapat memasukkan persentase dan mengunggah laporan. Pemeriksaan otomatis hanya diaktifkan jika penyedia pemeriksaan sudah terintegrasi dan memberi hasil nyata.



### Validasi Jurnal



- Formulir: identitas mahasiswa, judul artikel, nama jurnal, DOI atau tautan artikel jika ada, dan bukti publikasi.

- Hasil: catatan verifikasi, keputusan, dan surat atau dokumen hasil jika diterbitkan.



### Pengelolaan pengajuan



- Status: Diajukan, Diperiksa, Perlu Revisi, Diproses, Selesai, dan Ditolak. Catat status, waktu, petugas, dan alasan pada setiap perubahan. Setelah mahasiswa mengirim revisi, pengajuan masuk kembali ke pemeriksaan.

- Mahasiswa dapat melihat catatan yang ditujukan kepadanya, riwayat, revisi, dan notifikasi saat status berubah atau hasil tersedia.

- Kelola persyaratan, format berkas, dan format dokumen hasil per layanan.

- Pada dashboard Admin dan Super Admin, sediakan tiga tabel berbeda dengan pencarian, filter prodi/status/tanggal, detail, edit, pembaruan status, hapus, cetak, ekspor PDF, dan ekspor Excel.

- Sediakan tindakan massal pada baris terpilih untuk pembaruan status, cetak, dan ekspor. Terapkan izin pada setiap baris dan tampilkan hasil tindakan. Gunakan konfirmasi untuk penghapusan dan simpan jejak audit.

- Ekspor menghasilkan berkas PDF dan Excel yang dapat diunduh. Cetak menggunakan tata letak siap cetak dan kop yang telah dipilih. Hormati filter, pilihan baris, dan izin pengguna.



## 9. PERSURATAN, KOP DOKUMEN, DAN VALIDASI QR



- Buat modul Surat Masuk, Surat Keluar, Surat Hasil Layanan, Arsip, Template dan Kop Dokumen, serta Pengaturan Validasi QR.

- Kelola kop, logo, alamat, format nomor surat, template, dan profil pejabat penanda tangan. Izinkan konfigurasi berbeda untuk surat, hasil layanan, dan laporan ekspor.

- Alur surat keluar dan surat hasil layanan: Draf → Diperiksa → Disetujui Pejabat → Diterbitkan → Diarsipkan. Batasi kewenangan persetujuan dan penerbitan melalui izin. Catat waktu dan pelaku pada setiap perubahan.

- Surat hasil layanan dapat ditautkan ke pengajuan mahasiswa. Pastikan nomor surat unik sesuai aturan penomoran yang dikonfigurasi.

- Saat terbit, hasilkan PDF dengan QR unik di area tanda tangan. QR mengarah ke URL publik validasi dengan token yang sulit ditebak.

- Pada laman Validasi Dokumen, tampilkan metadata publik yang diizinkan seperti nomor surat, jenis dokumen, tanggal terbit, pejabat penerbit, dan hasil Terbit, Dibatalkan, atau Kode Tidak Ditemukan. Sediakan pencarian berdasarkan kode validasi.

- Lindungi berkas dan data pribadi. QR berfungsi untuk verifikasi terhadap arsip portal. Integrasi tanda tangan elektronik dapat dihubungkan pada proses penerbitan sesuai kebutuhan fakultas.

- Simpan salinan dokumen terbit dan pengaturan kop yang dipakai untuk penerbitannya agar perubahan template berikutnya tidak mengubah arsip.



## 10. TRAFIK REAL-TIME, NEGARA PENGUNJUNG, DAN AUDIT



Tambahkan tiga kartu statistik publik di footer.



1. Online Sekarang: jumlah pengunjung unik yang aktif pada laman publik dalam lima menit terakhir.

2. Tayangan Halaman Hari Ini: jumlah pembukaan atau navigasi halaman publik sejak pukul 00.00 WITA. Tiga halaman yang dibuka satu pengunjung dihitung sebagai tiga tayangan.

3. Pengunjung Hari Ini: jumlah pengunjung unik berdasarkan pengenal peramban anonim sejak pukul 00.00 WITA. Kunjungan berulang dari peramban yang sama dihitung sekali per hari.



- Gunakan pencatatan navigasi halaman dan heartbeat berkala untuk kehadiran pengunjung. Cegah hitungan ganda akibat retry atau pendaftaran event ganda.

- Kirim pembaruan agregat melalui mekanisme real-time backend. Saat koneksi pulih, muat kembali agregat terbaru. Pastikan hitungan online turun setelah batas aktivitas dan hitungan harian mengikuti tanggal WITA.

- Kecualikan trafik dashboard, bot yang terdeteksi, dan permintaan aset dari statistik publik.

- Tentukan negara di server melalui GeoIP alamat IP atau header kode negara yang diteruskan oleh CDN tepercaya. Jika negara belum diketahui, gunakan status Tidak diketahui. Jangan mempercayai kode negara yang dikirim peramban.

- Tampilkan ikon bendera berdasarkan kode negara, nama negara, dan jumlah pengunjung unik hari ini. Gunakan ikon globe untuk negara yang tidak diketahui. VPN dan proxy dapat memengaruhi perkiraan.

- Simpan kode negara dan pengenal anonim untuk analitik. Jangan simpan IP mentah pada tabel analitik atau tampilkan identitas peramban ke publik.

- Dashboard Trafik & Audit menampilkan grafik 24 jam berjalan, halaman terpopuler, pengunjung per negara, dan audit internal.

- Log audit mencatat perubahan akun, izin, konten, pengajuan, dan persuratan, termasuk pelaku, waktu, tindakan, dan objek terkait. Batasi akses ke log sesuai izin.

- Pengaturan Portal → Footer menyediakan visibilitas kartu, daftar negara, dan jumlah negara yang ditampilkan.



## 11. SUSUNAN DASHBOARD DAN PENGATURAN PORTAL



Susun grup menu Admin dan Super Admin sesuai hak akses.



- Ringkasan: pengajuan masuk, antrean pemeriksaan, surat menunggu persetujuan, konten terjadwal, dan trafik 24 jam.

- Layanan Mahasiswa: tiga layanan dengan submenu terpisah.

- Persuratan: surat masuk, surat keluar, surat layanan, arsip, template dan kop, serta konfigurasi QR.

- Konten Publik: berita, agenda, laman, menu, slider kegiatan, statistik fakultas, akses cepat, sambutan Dekan, pimpinan prodi, Tentang Fakultas, video YouTube, dan banner.

- Direktori: profil fakultas, program studi, dosen, tenaga kependidikan, dan mitra.

- Pengguna: akun Admin, Dosen, dan Mahasiswa. Izin dan peran berada di dashboard Super Admin.

- Notifikasi & Broadcast: pesan publik terjadwal dan notifikasi akun.

- Pengaturan Portal: logo, favicon, nama, deskripsi, warna, kontak, email, CTA, tautan dan urutan media sosial, visibilitas bagian beranda, dan pengaturan footer.

- Trafik & Audit: statistik real-time, grafik, negara pengunjung, dan aktivitas internal.



## 12. STRUKTUR DATA DAN IMPLEMENTASI BERTAHAP



Siapkan skema untuk akun, profil, peran dan izin, prodi, direktori dosen dan tendik, delapan kelompok data akademik dosen, peninjauan publikasi, mitra dan perjanjian, menu pohon, laman, berita, agenda, slider, statistik fakultas, akses cepat, video, broadcast, notifikasi, banner, pengaturan portal, tiga jenis pengajuan layanan, riwayat status, lampiran, surat, template, validasi QR, audit, dan agregat trafik. Gunakan relasi yang mencerminkan kepemilikan dan alur persetujuan.



Kerjakan berurutan dan verifikasi setiap tahap sebelum melanjutkan.



1. Fondasi. Skema, autentikasi, peran dan izin, dashboard, tata letak publik, pengaturan identitas, CMS laman, dan menu bertingkat.

2. Konten publik. Seluruh bagian beranda, banner horizontal dan popup, berita, agenda, broadcast, prodi, kemitraan, profil SDM, dan delapan tab dosen beserta alur peninjauan.

3. Layanan. Tiga formulir dan tabel, lampiran privat, revisi, notifikasi, cetak, PDF, Excel, dan tindakan massal.

4. Dokumen dan pemantauan. Persuratan, kop, persetujuan, penerbitan PDF, validasi QR, trafik real-time, GeoIP, dan audit.



Jika satu siklus Lovable hanya cukup untuk sebagian pekerjaan, tuntaskan satu alur yang dapat diuji dari awal hingga akhir. Laporkan hasil aktual, migrasi yang diterapkan, integrasi yang memerlukan kredensial atau URL resmi, dan tahap yang masih terbuka. Jangan mengganti fungsi backend yang belum tersedia dengan keberhasilan palsu.



## 13. KRITERIA PENERIMAAN



Verifikasi dengan akun dan data pengujian yang jelas.



- Menu bertingkat dapat dibuat dari dashboard. Laman dapat dibuat atau diedit dari menu, dipratinjau, dan diterbitkan. Navigasi desktop dan ponsel mengikuti perubahan.

- Ikon Facebook, Instagram, TikTok, dan YouTube mengikuti URL, urutan, dan visibilitas pengaturan. Broadcast bergerak dari kiri ke kanan, mengikuti jadwal, dan dapat dijeda.

- Seluruh susunan beranda tampil sesuai konfigurasi. Banner horizontal dan popup mematuhi jadwal, prioritas, dan frekuensi. Popup dapat ditutup dengan keyboard atau sentuhan.

- Masuk menggunakan username, NIM, atau email berhasil untuk akun yang valid. Lupa kata sandi mengikuti alur email yang benar-benar berfungsi setelah konfigurasi.

- Setiap peran masuk ke dashboard yang sesuai. Mahasiswa dan dosen tidak bisa membaca atau mengedit data privat akun lain melalui URL, API, maupun berkas.

- Dosen dapat mengirim entri di setiap tab. Pengelola dapat meninjau dan menerbitkannya. Hanya data terbit yang muncul di profil publik.

- Ketiga layanan berjalan dari formulir, pengiriman, pemeriksaan, revisi jika diperlukan, sampai hasil. Tabel, ekspor PDF/Excel, cetak, dan tindakan massal berfungsi.

- Surat terbit dapat dipindai, kode yang benar menghasilkan data publik yang tepat, dan pembatalan surat mengubah hasil validasi.

- Kartu footer diperbarui tanpa reload, pengunjung unik dan tayangan dihitung sesuai definisi, negara menampilkan ikon yang benar, dan batas hari mengikuti WITA.

- Status kosong, kesalahan, dan pembatasan izin tampil jelas. Tidak ada tombol utama yang berhenti pada tampilan tanpa fungsi.



Mulai dengan menganalisis proyek yang sedang terbuka di Lovable. Jika proyek kosong, buat fondasi dan struktur database. Setelah itu, langsung implementasikan tahap pertama dan lanjutkan tahap berikutnya berdasarkan hasil pengujian.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/f87f2c3a-1035-4fb3-acbf-cc792d715133).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
