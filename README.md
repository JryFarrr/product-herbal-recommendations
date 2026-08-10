# Sistem Rekomendasi Produk Herbal yang Lagi Hype

Alat bantu untuk seller/reseller produk herbal (jamu, kunyit asam, madu,
dll) agar tahu produk apa yang sedang ramai dibicarakan orang di TikTok
dan Instagram — supaya bisa ambil keputusan stok/jual lebih cepat dari
kompetitor.

## Cara Kerjanya

1. Setiap hari, sistem otomatis memantau postingan di bawah hashtag
   kategori herbal umum (#jamu, #herbal, #obatherbal, dst) di TikTok dan
   Instagram — **tidak perlu dikasih tau dulu produk apa yang mau
   dipantau**. Sistem sendiri yang membaca captionnya dan menemukan nama
   produk spesifik yang lagi dibicarakan (pakai AI buat baca & rapikan
   nama produknya).
2. Data itu dibandingkan dengan hari-hari sebelumnya — jadi yang
   terlihat bukan cuma "produk yang rame," tapi produk yang **benar-benar
   sedang naik daun**.
3. Hasilnya muncul di satu halaman web berupa daftar ranking: produk
   paling "hype" ada di paling atas, lengkap dengan grafik kecil tren
   naik/turunnya.
4. Seller tinggal buka halaman itu tiap hari untuk memutuskan produk apa
   yang sebaiknya distok sekarang.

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
| **Data TikTok/Instagram** (Apify) | **Berbayar sesuai pemakaian** — ini biaya paling nyata | Ada kredit gratis kecil (~$5/bulan), tapi karena dicek tiap hari, kemungkinan besar perlu naik ke paket berbayar mulai ~$39/bulan begitu pemakaian rutin jalan |
| **AI buat baca & rapikan nama produk** (Claude API) | **Berbayar sesuai pemakaian** — ~$1,5/bulan | API key terpisah, dibayar lewat console.anthropic.com — **bukan** bagian dari langganan Claude Pro/Max yang mungkin sudah kamu punya, itu dua sistem billing yang beda |
| **Nama domain** (opsional) | ~Rp150.000–250.000/tahun | Hanya kalau mau alamat sendiri (misal namatoko.com), bukan alamat gratis dari Vercel |
| **Jasa development** | Rp0 | Dibangun sendiri, tidak ada biaya developer terpisah |

**Ringkasnya:** bisa mulai dengan **Rp0** selama masih di paket gratis
semua, dan realistisnya akan naik ke sekitar **$40–52/bulan
(~Rp640rb–830rb)** begitu Apify perlu paket berbayar karena pengecekan
hariannya jalan terus, ditambah ~$1,5/bulan buat Claude API. Angka Apify
ini masih perkiraan — baru akan terlihat pasti setelah dicoba jalan
beberapa hari.

## Dokumen Teknis

- Spesifikasi desain: [`docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md`](docs/superpowers/specs/2026-08-11-herbal-hype-recommendation-design.md)
- Rencana implementasi: [`docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md`](docs/superpowers/plans/2026-08-11-herbal-hype-recommendation.md)
