import app from "./app.ts";
import { settleStaleQris } from "./routes/transactions.ts";
import { autoCloseDay } from "./lib/ai-report.ts";

//file ini buat server yang nyala terus (laptop, render), kalau di vercel yang dipakai app.ts lewat api/index.mjs
const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, () => {
    console.log(`Server backend berjalan di port ${PORT}`);
});

//tiap 1 menit cek qris yang ditinggal kasir, sekali juga waktu server baru nyala
const runQrisCleanup = () => settleStaleQris().catch((err) => console.error("Cek QRIS gagal:", err));
runQrisCleanup();
setInterval(runQrisCleanup, 60 * 1000);

//tiap 1 menit cek jam tutup, laporan harian dikirim otomatis ke telegram
const runAutoCloseDay = () => autoCloseDay().catch((err) => console.error("Laporan otomatis gagal:", err));
setInterval(runAutoCloseDay, 60 * 1000);
