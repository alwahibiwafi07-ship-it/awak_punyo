import { Router } from "express";
import { autoCloseDay } from "../lib/ai-report.ts";
import { HttpError } from "../lib/http-error.ts";
import { settleStaleQris } from "./transactions.ts";

const router = Router();

//dipanggil cron vercel sekali sehari (jadwalnya di vercel.json), wajib bawa CRON_SECRET biar gak bisa dipanggil sembarang orang
router.get("/close-day", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
        throw new HttpError(401, "Tidak diizinkan");
    }

    await settleStaleQris().catch((err) => console.error("Cek QRIS gagal:", err));
    //laporan cuma dibuat kalau sudah lewat jam tutup dan hari ini belum ada laporan
    await autoCloseDay();
    res.json({ message: "Cek tutup toko selesai" });
});

export default router;
