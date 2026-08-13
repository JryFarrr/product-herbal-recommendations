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

## Perkiraan Biaya

| Kebutuhan | Biaya | Catatan |
|---|---|---|
| **Hosting web** (Vercel) | Gratis untuk mulai | Upgrade (~$20/bulan) hanya kalau butuh performa lebih besar |
| **Database** (Neon Postgres) | Gratis untuk mulai | Cukup untuk 8–20 produk yang dipantau; upgrade kalau riwayat datanya sudah menumpuk banyak (bulanan) |
| **Data TikTok/Instagram** (Apify) | **Rp0 di mode manual v1** | Kredit gratis Apify (~$5/bulan) kemungkinan besar cukup untuk 2x pengecekan manual per minggu-ish; baru perlu paket berbayar (~$39/bulan) kalau upgrade ke pengecekan otomatis harian |
| **AI buat baca & rapikan nama produk** (Ollama lokal) | **Rp0** | Jalan di model lokal (Ollama + qwen2.5:7b) di komputer sendiri, bukan API berbayar — gak ada biaya per-request. Butuh Ollama ter-install lokal dan modelnya sudah di-pull |
| **Nama domain** (opsional) | ~Rp150.000–250.000/tahun | Hanya kalau mau alamat sendiri (misal namatoko.com), bukan alamat gratis dari Vercel |
| **Jasa development** | Rp0 | Dibangun sendiri, tidak ada biaya developer terpisah |

**Ringkasnya:** dengan mode manual (v1, dipakai sekarang), realistisnya
**Rp0** — semua masih masuk kredit/paket gratis. Kalau nanti upgrade ke
pengecekan otomatis harian, biayanya naik ke sekitar **$40–52/bulan
(~Rp640rb–830rb)**. Angka Apify ini masih perkiraan — baru akan terlihat
pasti setelah dicoba jalan beberapa kali.

## Dokumen Teknis

- Spesifikasi desain: [`docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md`](docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md)
- Rencana implementasi: [`docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md`](docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md)
