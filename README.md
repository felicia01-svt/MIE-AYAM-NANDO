# POS Mie Ayam Pangsit Bangka "NANDO"

Aplikasi kasir (Point of Sale) berbasis web untuk UMKM Mie Ayam Pangsit Bangka "NANDO", Plaju, Palembang.
Dibuat sebagai **Progressive Web App (PWA)**: bisa di-install di HP, tablet, atau laptop dan tetap berjalan tanpa internet.

## Masalah yang diselesaikan

| Masalah (wawancara pemilik, 5 Desember 2026) | Solusi di aplikasi |
| --- | --- |
| Total pesanan dihitung dengan kalkulator | Kasir memilih menu, total dan kembalian dihitung otomatis |
| Pembayaran QRIS dicek satu per satu, pelanggan mengetik nominal sendiri | QR dibuat otomatis lengkap dengan nominal belanja (QRIS bernominal) |
| Tidak ada pencatatan transaksi | Setiap transaksi tersimpan dengan nomor unik dan struk |
| Pendapatan direkap manual setiap hari | Laporan harian, bulanan, tahunan, rincian tunai/QRIS, menu terlaris, ekspor CSV |

## Fitur

- Login kasir dan pemilik dengan PIN (awal: kasir `1111`, pemilik `9999`, ubah di Pengaturan).
- Halaman kasir: 21 menu asli dalam 4 kategori, pilihan jenis mie (mie, bihun, mie lebar).
- Pembayaran tunai (hitung kembalian, tombol uang pas) dan QRIS bernominal.
- Struk transaksi yang bisa dicetak (printer thermal 58 mm).
- Riwayat transaksi per tanggal dan pembatalan transaksi dengan PIN pemilik serta alasan.
- Laporan pendapatan harian, bulanan, tahunan beserta grafik, menu terlaris, ekspor CSV, dan cetak.
- Kelola menu: tambah, ubah harga, tandai habis, hapus.
- Pengaturan: nama toko, kode QRIS toko, PIN, backup dan pulihkan data (JSON), serta data contoh untuk demo.
- PWA: bisa di-install dan tetap jalan saat offline.

## Teknologi

HTML, CSS, JavaScript tanpa framework · PWA (Web App Manifest + Service Worker) · penyimpanan lokal browser (localStorage) · pembuatan QR dengan library `qrcode-generator` (MIT) · format QRIS mengikuti standar EMVCo (tag 54 untuk nominal, CRC16-CCITT) · hosting statis di Vercel.

## Batasan

- Data tersimpan di satu perangkat. Lakukan backup berkala dari menu Pengaturan.
- Status lunas QRIS masih dikonfirmasi kasir. Verifikasi otomatis membutuhkan integrasi *payment gateway* (pengembangan selanjutnya).
- QRIS bawaan adalah **QRIS DEMO** dan tidak bisa dibayar. Untuk dipakai sungguhan, tempel teks QRIS statis toko di Pengaturan.

## Cara deploy ke Vercel (sekitar 5 menit)

1. Ekstrak file zip.
2. Buka <https://github.com/new>, buat repository baru bernama `pos-nando`, lalu klik **Create repository**.
3. Klik **uploading an existing file**, lalu seret **semua isi** folder `pos-nando` (`index.html`, `css`, `js`, `icons`, `manifest.webmanifest`, `sw.js`, `vercel.json`, `README.md`). Jangan seret folder luarnya. Setelah itu klik **Commit changes**.
4. Buka <https://vercel.com>, masuk dengan akun GitHub, lalu pilih **Add New → Project**. Pilih repository `pos-nando`, set **Framework Preset** ke **Other**, dan klik **Deploy**.
5. Link aplikasi akan muncul, misalnya `https://pos-nando.vercel.app`. Buka link itu di Chrome HP, lalu ketuk menu **⋮ → Install app / Tambahkan ke layar utama**.

## Coba di komputer tanpa deploy

Jalankan server statis dari dalam folder ini, misalnya `python -m http.server 8000`, lalu buka <http://localhost:8000>.
