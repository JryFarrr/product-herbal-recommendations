# Sistem Rekomendasi Produk Herbal yang Lagi Hype

Alat bantu untuk seller/reseller produk herbal (jamu, kunyit asam, madu,
dll) agar tahu produk apa yang sedang ramai dibicarakan orang di TikTok
dan Instagram — supaya bisa ambil keputusan stok/jual lebih cepat dari
kompetitor.

## Cara Kerjanya

1. Sistem memantau postingan di bawah hashtag kategori herbal umum
   (#jamu, #herbal, #obatherbal, dst) di TikTok dan Instagram — **tidak
   perlu dikasih tau dulu produk apa yang mau dipantau**. Sistem sendiri
   yang membaca captionnya dan menemukan nama produk spesifik yang lagi
   dibicarakan (pakai AI buat baca & rapikan nama produknya).
2. Data itu dibandingkan dengan pengecekan sebelumnya — jadi yang
   terlihat bukan cuma "produk yang rame," tapi produk yang **benar-benar
   sedang naik daun**. Ini butuh minimal 2x pengecekan yang berjarak
   beberapa hari (lihat "Mode Pengecekan" di bawah).
3. Hasilnya muncul di satu halaman web berupa daftar ranking: produk
   paling "hype" ada di paling atas, lengkap dengan grafik kecil tren
   naik/turunnya.
4. Seller tinggal buka halaman itu untuk memutuskan produk apa yang
   sebaiknya distok sekarang.

## Mode Pengecekan

Saat ini sistemnya hanya bisa dipicu manual: ekstraksi nama produk jalan
lewat Ollama lokal, jadi endpoint ingest cuma bisa dipanggil dari sesi
`npm run dev` di komputer yang ada Ollama-nya — belum bisa dipicu dari
server terjadwal seperti Vercel Cron.

| Mode | Cara jalan | Biaya | Dapat sinyal "lagi naik"? |
|---|---|---|---|
| **Sekali cek aja** | Dijalankan manual 1x, gak diulang | Paling murah (~gratis, masuk kredit Apify) | ❌ Tidak — jadi cuma daftar statis "produk apa yang lagi dibahas", bukan tren |
| **Manual, 2x jarak beberapa hari (dipakai sekarang)** | Dijalankan manual, lalu diulang manual 3–7 hari kemudian | ~Rp0, kemungkinan besar masih masuk kredit gratis Apify | ✅ Ya — tapi cuma sekali laporan, harus diulang manual tiap mau lihat update |
| **Otomatis harian (upgrade nanti)** | Vercel Cron, jalan sendiri tiap hari — **belum bisa saat ini**, lihat catatan di atas | ~$40–52/bulan (lihat tabel biaya) | ✅ Ya, dan dashboard-nya terus update sendiri tiap hari |

Revisi ini dibangun pakai mode manual 2x. Upgrade ke otomatis harian
**bukan** lagi soal "tinggal aktifkan satu konfigurasi tambahan" — karena
ekstraksi sekarang bergantung ke Ollama yang jalan lokal, upgrade itu
butuh mindahin dulu proses ekstraksinya keluar dari Ollama lokal (misalnya
ke API cloud) sebelum ingest bisa dijadwalkan otomatis di server.

## Batasan Versi Awal (v1)

- Fokus ke produk herbal/jamu saja, belum kategori kesehatan lain.
- Halamannya bisa dibuka siapa saja yang punya link (belum ada
  akun/login pribadi).
- Produk baru masuk otomatis begitu terdeteksi, tanpa perlu di-approve
  manual dulu.

## Dokumen Teknis

- Spesifikasi desain: [`docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md`](docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md)
- Rencana implementasi: [`docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md`](docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md)
