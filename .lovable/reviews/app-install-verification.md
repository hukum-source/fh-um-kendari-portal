# Pemeriksaan pemasangan dan notifikasi

- Manifest dan ikon 512 px berhasil dibaca dari portal (HTTP 200).
- Tawaran pemasangan diuji dengan simulasi pilihan peramban pada ukuran komputer 1280×900 dan ponsel 390×844: tombol dapat diklik dan hilang setelah pilihan diterima; tidak tertutup tombol bantuan.
- Pembacaan jumlah notifikasi diuji melalui dashboard dengan sesi akun yang sah. Akun saat pemeriksaan mempunyai 0 notifikasi belum dibaca; badge menerima angka 0.
- API badge disimulasikan pada browser uji; ini membuktikan pemanggilan dan pembacaan data, bukan dukungan badge sistem operasi.
- Uji aturan angka 3, pembersihan angka 0, perangkat tanpa dukungan dan penolakan API lulus.
- Pengujian terkait layanan, persuratan, folder, navigasi dan tampilan pimpinan lulus setelah perbaikan kompatibilitas tipe data uji.
- Pemeriksaan terakhir dashboard tidak menghasilkan kesalahan browser; catatan kompilasi terakhir menyatakan build OK.
- Belum diuji: pemasangan nyata dari URL terbit pada perangkat pengguna, angka badge nyata, push ketika aplikasi tertutup, alur data tersimpan E-Bimbingan/Inventaris.
- Kedua modul belum diaktifkan penuh: tabel dan ruang berkas belum tersedia, serta alur transaksi/izin calon migrasi perlu diperbaiki sesuai rancangan.