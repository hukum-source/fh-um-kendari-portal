# Pemeriksaan akses publik

Aturan: gambar, tautan media, dan data yang telah diterbitkan harus terlihat tanpa masuk akun; draf, template asli, dan dokumen mahasiswa tetap privat.

| Tempat | Pemeriksaan kode dan hasil |
| --- | --- |
| Beranda: slider, banner popup/horizontal, sambutan, pimpinan, tentang, berita, mitra, video | Dibaca HomeContent dan getPublicHomeContent; alamat editor lama dipulihkan melalui klien publik, jadwal publikasi tetap diperiksa. Diuji tanpa akun di ponsel dan komputer; semua gambar unggahan yang tampil berhasil dimuat. |
| Navigasi, pencarian, identitas dan footer seluruh halaman publik | Dibaca PortalShell, getPublicPortal dan traffic.functions; konten publik tidak memerlukan akun. Tautan media pada pengaturan ikut dipulihkan. Statistik tidak diubah. |
| Arsip/detail berita, laman CMS termasuk gambar/tautan di HTML | Dibaca public-content.functions, portal.functions, index, laman.$slug dan berita_.$slug; seluruh bacaan publik memakai klien yang memulihkan alamat media lama. Berita dan sambutan diuji tanpa akun. |
| Daftar/detail agenda | Dibaca listPublishedAgendas/getPublishedAgenda; status dan waktu terbit tetap membatasi akses publik. Daftar dijalankan; belum ada agenda terbit. |
| Daftar/detail dosen dan tautan rekam akademik | Dibaca lecturer-public.functions, dosen_.$slug dan endpoint foto; klien publik memulihkan tautan, foto memeriksa pemilik dan publikasi. Direktori dijalankan; belum ada profil dosen terbit sehingga detail nyata tidak dapat diuji. |
| Daftar/detail tendik dan rekam jejak | Dibaca tendik-public.functions, tendik_.$slug dan TendikRecordTabs; hanya profil terbit dibaca. Foto profil publik yang tersimpan sudah dapat dimuat; direktori dijalankan. |
| Daftar mitra: logo dan dokumen SK | Dibaca partners.functions dan mitra; bacaan berbeda memakai proyeksi kolom publik serta status aktif. Alamat media dipulihkan dan pengecekan media mencakup mitra aktif. Daftar dijalankan; belum ada mitra aktif atau dokumen SK untuk diuji unduh. |
| Layanan publik dan formulir aktif | Dibaca getPublishedServiceBySlug, getPublicHomeContent; formulir aktif terbaca tanpa akun, pengajuan tetap memerlukan mahasiswa. Layanan aktif kuliah dijalankan tanpa akun. |
| Verifikasi surat publik | Dibaca verifikasi-surat.$code, verifyLetter dan kebijakan/RPC; klien lama tidak menangani kunci publik opaque. Diganti klien publik bersama yang menangani kunci tersebut, dengan RPC/proyeksi dan izin tetap sama. |
| Gambar kop/footer salinan cetak | Dibaca letterhead.functions dan tes akses; salinan cetak memulihkan alamat gambar, metadata template tetap tidak dikembalikan. Izin cetak tidak diubah. |
| Unggahan berikutnya dan pratinjau draf pengelola | Dibaca content-media dan PrivateMediaPreview; unggahan baru memakai endpoint publik yang memeriksa terbit, pratinjau lama/baru tetap mengunduh sebagai pengelola melalui izin berkas privat. |
| Penyimpanan dan pengambilan media publik | Dibaca media.$, media-access.server, portal-data.server dan kebijakan database; endpoint /api/public/media tidak bergantung pada akses editor. Bucket tetap privat, berkas tidak terbit dan path template ditolak. Diuji HTTP 200 untuk gambar terbit dan 404 untuk gambar tidak terbit/template. |
| Dokumen privat: portal-files, lampiran layanan, bukti dosen, template dan hasil mahasiswa | Dibaca private-files.functions serta alur publik yang menampilkan tautan; tidak dijadikan publik. Tes akses privat lulus. Database saat pemeriksaan tidak memiliki dokumen publik unggahan pada laman/mitra; tidak mengklaim unduhan dokumen nyata telah diuji. |

Tidak ada perubahan rekaman tersimpan, izin akun, status publikasi, pengaturan, contoh data, atau fungsi database. Pemulihan alamat terjadi pada bacaan konten dan unggahan berikutnya.