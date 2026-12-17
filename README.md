# Awak Punyo

Aplikasi kasir (POS) untuk rumah makan Padang dengan satu outlet. Ada dua peran:

- **Admin (pemilik)**: melihat dashboard, mengelola menu, kategori, stok, akun kasir, dan semua transaksi.
- **Kasir**: mencatat pesanan, menerima pembayaran tunai atau QRIS, mencetak struk, dan melihat riwayat hari ini.

> Folder ini adalah **versi AI** (salinan dari versi tugas `awak_punyo`). Tambahannya: halaman **Asisten AI** untuk pemilik (tanya-jawab, laporan mingguan/bulanan, saran masak besok) dan **laporan tutup toko** yang dikirim ke Telegram. Database-nya terpisah: `awak_punyo_ai`.

## Teknologi

| Bagian | Yang dipakai |
|---|---|
| Frontend | React + Vite + TypeScript, Tailwind CSS, shadcn/ui, Phosphor Icons, Axios, react-router-dom |
| Backend | Node.js + Express 5, Zod, bcryptjs, JSON Web Token |
| Database | PostgreSQL (Docker) + Prisma 7 |
| Pembayaran | Midtrans Core API QRIS (mode Sandbox) |
| AI | Google Gemini API (paket gratis), kirim laporan lewat Telegram Bot API |

## Cara menjalankan

Yang perlu terpasang: Node.js 20 ke atas dan Docker Desktop.

Backend dan frontend ada di folder terpisah, masing-masing punya `package.json` sendiri.

**Backend** (terminal pertama):
```bash
cd backend
npm install
```
1. Salin `backend/.env.example` menjadi `backend/.env`, lalu isi:
   - `DATABASE_URL` sesuai `docker-compose.yml`, contoh `postgresql://myuser:mypassword@127.0.0.1:5432/awak_punyo_ai?schema=public`
   - `JWT_SECRET` dengan teks acak yang panjang
   - `MIDTRANS_SERVER_KEY` dengan Server Key dari dashboard Midtrans **Sandbox** (boleh kosong, hanya QRIS yang tidak bisa dipakai)
2. Nyalakan database, buat tabel, dan isi data contoh:
   ```bash
   docker compose up -d
   npx prisma migrate dev
   npx prisma db seed
   ```
3. Jalankan backend:
   ```bash
   npm run dev          # http://localhost:5000
   ```

**Frontend** (terminal kedua):
```bash
cd frontend
npm install
npm run dev              # http://localhost:5173
```
Lalu buka http://localhost:5173.

`npx prisma db seed` (dijalankan di folder `backend`) juga bisa dipakai kapan saja untuk mengembalikan data ke kondisi awal. Perintah ini **menghapus semua data**, termasuk transaksi.

## Akun demo

Semua akun memakai kata sandi `password123`. Di server online, password **admin** berbeda (diisi sendiri lewat `SEED_ADMIN_PASSWORD`, lihat bagian Deploy).

| Peran | Email | Keterangan |
|---|---|---|
| Admin | alwahibiwafi07@gmail.com | Alwahibi Wafi |
| Kasir | nia@awakpunyo.com | Nia Sari |
| Kasir | dewi@awakpunyo.com | Dewi Anggraini |
| Kasir | fikri@awakpunyo.com | Fikri Hidayat |
| Kasir | rian@awakpunyo.com | Nonaktif, untuk mencoba login yang ditolak |

## Struktur folder

```
backend/                Express + Prisma (port 5000)
  app.ts                daftar alamat /api/... (dipakai laptop, Render, dan Vercel)
  index.ts              menyalakan server + pengecekan tiap menit (laptop dan Render)
  db.ts                 sambungan ke database
  routes/               satu file per bagian (auth, categories, menus, users, transactions, dashboard)
  middleware/           cek token (auth.ts) dan perapian pesan error (error.ts)
  lib/                  alat bantu: hitung total, nomor tiket, kurangi stok, koneksi Midtrans
  prisma/
    schema.prisma       bentuk tabel database
    seed.ts             data contoh
  generated/            dibuat otomatis oleh Prisma, jangan diedit
  .env                  rahasia (tidak ikut ke GitHub)
  docker-compose.yml    database PostgreSQL
frontend/               React + Vite (port 5173)
  src/
    api/                fungsi pemanggil backend (axios)
    context/            AuthContext (login) dan CartContext (keranjang kasir)
    components/         layout, komponen bersama, komponen shadcn/ui
    pages/              halaman admin, kasir, login, akses ditolak
    lib/                format rupiah, rumus total (sama dengan backend), tipe data
api/index.mjs           pintu masuk backend di Vercel
vercel.json             pengaturan deploy Vercel (build, alamat, cron)
docs/BRIEF.md           brief tugas
```

## Alur penting

**Login dan hak akses.** Login mengirim email dan kata sandi ke `POST /api/auth/login`. Kata sandi dicocokkan dengan bcryptjs, lalu server memberi token JWT. Frontend menyimpan token dan menempelkannya di setiap request. Kalau token habis atau tidak valid, server membalas 401 dan muncul modal "Sesi Anda telah berakhir". Kalau kasir membuka halaman admin, server membalas 403 dan muncul halaman "Akses ditolak".

**Harga selalu dari database.** Kasir hanya mengirim `menuId` dan `qty`. Harga, pajak, dan total dihitung ulang di server (`backend/lib/order.ts` dan `backend/lib/money.ts`), jadi harga tidak bisa diakali dari browser.

**Rumus total.**
```
subtotal  = Σ harga × qty
bungkus   = 2.000 kalau Bungkus, 0 kalau Makan di Tempat
pajak     = bulatkan((subtotal + bungkus) × 10%)
total     = (subtotal + bungkus + pajak), dibulatkan ke atas ke kelipatan Rp 500
```
Contoh: Rendang 19.500 + Ayam Pop 18.000 + 2 Nasi 12.000 + 2 Es Teh 11.000 = 60.500, pajak 6.050, jadi 66.550, dibulatkan menjadi **Rp 67.000**.

**Bayar tunai dalam satu `$transaction`.** Cek harga dan stok, cek uang cukup, ambil nomor tiket, simpan transaksi, lalu kurangi stok dan catat di `StockLog`. Kalau satu langkah gagal (misalnya stok habis), semuanya dibatalkan.

**Anti transaksi dobel.** Setiap pesanan punya `clientRef` (UUID dari browser). Kalau tombol bayar terkirim dua kali, server mengembalikan transaksi yang sudah ada, tidak membuat yang baru.

**QRIS.** Transaksi disimpan `PENDING`, server meminta QR ke Midtrans, lalu frontend menanyakan status setiap 3 detik. Stok baru dikurangi saat Midtrans menyatakan lunas. QR berlaku 15 menit; setelah itu kasir bisa membuat QR baru atau ganti ke tunai.

**Stok.** Stok hanya berubah lewat penjualan atau menu "Atur Stok", dan setiap perubahan tercatat di riwayat stok. Menu yang dihapus hanya diarsipkan supaya riwayat transaksi lama tetap utuh.

## Mencoba pembayaran QRIS

Karena memakai mode Sandbox, QR tidak bisa dibayar dengan aplikasi bank sungguhan. Salin alamat gambar QR, lalu bayar lewat simulator Midtrans Sandbox: https://simulator.sandbox.midtrans.com/v2/qris/index. Dalam beberapa detik layar kasir otomatis berpindah ke "Pembayaran QRIS diterima".

## Asisten AI

Menu **Asisten AI** di sidebar admin (`/admin/asisten`) dan tombol **Tutup Toko** di Dashboard.

| Fitur | Cara kerja |
|---|---|
| Laporan tutup toko | Dibuat otomatis tiap hari di jam `STORE_CLOSE_TIME` (WIB), atau lewat tombol **Tutup Toko**. Isinya omzet, Tunai vs QRIS, menu laris, stok menipis, saran masak besok. Dikirim ke Telegram owner. |
| Tanya AI | Owner bertanya pakai bahasa sehari-hari. Data yang dikirim ke AI: penjualan 90 hari terakhir, omzet 12 bulan, daftar menu dan stok. |
| Laporan mingguan / bulanan | Minggu/bulan ini atau minggu/bulan lalu, dibandingkan dengan periode sebelumnya. |
| Saran masak besok | Rata-rata jualan 14 hari terakhir digabung rata-rata hari yang sama 4 minggu terakhir, dikurangi sisa stok. |

Semua **angka dihitung di server** (`backend/lib/report.ts`), AI hanya merangkum dan memberi saran, jadi angka uang tidak dikarang AI. Kalau Gemini gagal (kuota habis / kunci salah), laporan tetap dibuat dari template angka.

Catatan: data belum punya modal (HPP) dan biaya, jadi **laba belum bisa dihitung**. Di paket gratis, Google boleh memakai data yang dikirim untuk memperbaiki produknya.

### Mengisi kunci (file `backend/.env`)

1. **Gemini**: buka https://aistudio.google.com/apikey → *Create API key* → tempel ke `GEMINI_API_KEY`. Nama model ada di `GEMINI_MODEL` (default `gemini-3.8-flash`), ganti kalau Google mengganti nama model.
2. **Telegram**:
   - Di Telegram, chat **@BotFather** → kirim `/newbot` → ikuti langkahnya → salin token ke `TELEGRAM_BOT_TOKEN`.
   - Owner buka bot yang baru dibuat lalu kirim `/start`.
   - Buka `https://api.telegram.org/bot<TOKEN>/getUpdates` di browser, cari `"chat":{"id":123456789` → salin angkanya ke `TELEGRAM_CHAT_ID`.
3. `STORE_CLOSE_TIME` = jam tutup toko, contoh `"21:00"`. Kosongkan kalau tidak mau laporan otomatis.
4. Restart backend, lalu di halaman Asisten AI klik **Kirim Pesan Uji**.

Laporan otomatis hanya jalan kalau backend menyala. Kalau backend baru dinyalakan setelah jam tutup, laporan hari itu tetap dikirim sekali.

### Endpoint AI (khusus admin)

| Method | Path | Keterangan |
|---|---|---|
| GET | `/api/ai/status` | kunci Gemini/Telegram sudah diisi atau belum, jam tutup |
| POST | `/api/ai/close-day` | buat laporan tutup toko + kirim Telegram |
| POST | `/api/ai/reports` | `{ type: "WEEKLY" \| "MONTHLY", period: "current" \| "previous", send }` atau `{ type: "COOK_PLAN", send }` |
| GET | `/api/ai/reports?type=` | riwayat laporan |
| GET | `/api/ai/reports/:id` | isi laporan |
| POST | `/api/ai/reports/:id/send` | kirim ulang ke Telegram |
| POST | `/api/ai/telegram/test` | kirim pesan uji |
| POST | `/api/ai/chat` | `{ messages: [{ role: "user" \| "model", text }] }` → `{ reply }` |

## Deploy (Vercel + Neon, gratis tanpa kartu)

Halaman web dan backend di **Vercel**, database Postgres di **Neon** (dibuat dari dalam Vercel). Dua-duanya gratis dan cukup login pakai GitHub.

Cara kerjanya (`vercel.json`):
- Frontend dibuild jadi file statis (`frontend/dist`) dan disajikan CDN Vercel.
- Semua request `/api/...` diarahkan ke `api/index.mjs`, yang memakai `backend/app.ts` (sudah dirakit esbuild jadi `backend/dist/app.mjs` waktu build).
- Waktu build (`npm run build:vercel` di backend): cek env var (`scripts/check-env.ts`) → `prisma generate` → `prisma migrate deploy` → isi data contoh **hanya kalau database masih kosong** → rakit backend.
- Vercel tidak punya server yang nyala terus, jadi laporan otomatis memakai **cron harian** `0 14 * * *` (UTC) = jam 21:00 WIB. Di paket gratis waktunya bisa meleset sampai 59 menit (dikirim antara 21:00 dan 21:59 WIB). Kalau jam tutup diganti, ubah juga jadwal di `vercel.json`.
- Pengecekan QRIS yang ditinggal kasir jalan waktu ada request masuk (paling sering 1 menit sekali).

Langkah:

1. Login ke [vercel.com](https://vercel.com) pakai GitHub → **Add New → Project** → pilih repo ini → **Deploy**. Pengaturan build biarkan apa adanya (sudah diatur `vercel.json`). Deploy pertama **memang gagal** karena database belum ada.
2. **Hubungkan database:** tab **Storage → Create Database → Neon**, paket **Free**, region **Singapore**, sambungkan ke project ini tanpa awalan (prefix) nama variabel. `DATABASE_URL` terisi otomatis.
3. **Isi nilai rahasia:** **Settings → Environment Variables**, lihat tabel di bawah.
4. **Redeploy:** tab **Deployments** → titik tiga di deploy terakhir → **Redeploy**. Env var baru hanya terbaca oleh deploy yang dibuat sesudahnya.

> **Jangan menyalin `DATABASE_URL` dari `backend/.env` ke Vercel.** Isinya `localhost`, yaitu database di laptop, dan Vercel tidak bisa menjangkaunya. Kalau terlanjur, hapus dulu variabelnya sebelum langkah 2.

| Env var | Wajib? | Keterangan |
|---|---|---|
| `DATABASE_URL` | Wajib, **otomatis** | Diisi oleh tab Storage, jangan diketik sendiri |
| `SEED_ADMIN_PASSWORD` | Wajib | Password admin di server online, `password123` ditolak. Dipakai sekali waktu database masih kosong |
| `JWT_SECRET` | Wajib | Teks acak yang panjang |
| `CRON_SECRET` | Wajib | Teks acak yang panjang, untuk laporan otomatis |
| `STORE_CLOSE_TIME` | Opsional | `21:00`. Kalau kosong, laporan otomatis mati |
| `GEMINI_API_KEY` | Opsional | Kalau kosong, fitur AI belum aktif |
| `MIDTRANS_SERVER_KEY` | Opsional | Kalau kosong, QRIS belum aktif |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Opsional | Kalau kosong, laporan tidak dikirim ke Telegram |
| `JWT_EXPIRES_IN`, `GEMINI_MODEL`, `MIDTRANS_IS_PRODUCTION` | Opsional | Sudah ada nilai bawaan |
| `PORT` | **Tidak perlu** | Cuma dipakai `index.ts` (laptop dan Render) |

Kalau ada env var wajib yang kosong atau `DATABASE_URL` masih `localhost`, build berhenti dan log menyebut nama variabelnya (nilainya tidak pernah dicetak).

Variabel database yang dibaca: migrate memakai koneksi langsung (`DATABASE_URL_UNPOOLED` → `POSTGRES_URL_NON_POOLING` → `DATABASE_URL`), aplikasi memakai koneksi pooler (`DATABASE_URL_POOLED` → `DATABASE_URL`). Jadi Neon dan Prisma Postgres sama-sama bisa dipakai.

Batasan paket gratis:
- Vercel Hobby untuk proyek pribadi/non-komersial (cocok untuk portofolio). Satu request maksimal 300 detik (cukup untuk jawaban AI).
- Neon Free: 0,5 GB data, database "tidur" kalau tidak dipakai dan bangun sendiri sekitar 1 detik saat dibuka.
- Setiap push ke branch `main` otomatis di-deploy ulang.

### Alternatif: Render (butuh kartu untuk verifikasi)

Resepnya ada di `render.yaml` (satu web service yang menjalankan `npm start` + satu database, paket gratis). Render sekarang meminta kartu kredit/debit untuk verifikasi akun walaupun paketnya gratis. Server gratis Render tidur setelah 15 menit dan database gratisnya kedaluwarsa setelah 30 hari.
