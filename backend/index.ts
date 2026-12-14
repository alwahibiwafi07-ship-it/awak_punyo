import "dotenv/config"
import express from 'express';
import cors from 'cors';
import { z } from "zod";
import { errorHandler, notFound } from "./middleware/error.ts";
import authRouter from "./routes/auth.ts";
import categoryRouter from "./routes/categories.ts";
import menuRouter from "./routes/menus.ts";
import userRouter from "./routes/users.ts";
import transactionRouter, { settleStaleQris } from "./routes/transactions.ts";
import dashboardRouter from "./routes/dashboard.ts";
import aiRouter from "./routes/ai.ts";
import { autoCloseDay } from "./lib/ai-report.ts";

//pesan error zod pakai bahasa indonesia
z.config(z.locales.id());

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors({ origin: "http://localhost:5173"}));
app.use(express.json());

app.get("/api/health", (_req, res) => {
    res.json({ message: "Backend Awak punyo aktif"});
});

app.use("/api/auth", authRouter);
app.use("/api/categories", categoryRouter);
app.use("/api/menus", menuRouter);
app.use("/api/users", userRouter);
app.use("/api/transactions", transactionRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/ai", aiRouter);

app.use(notFound);
app.use(errorHandler);

app.listen(PORT, () => {
    console.log(`Server backend berjalan di http://localhost:${PORT}`);
});

//tiap 1 menit cek qris yang ditinggal kasir, sekali juga waktu server baru nyala
const runQrisCleanup = () => settleStaleQris().catch((err) => console.error("Cek QRIS gagal:", err));
runQrisCleanup();
setInterval(runQrisCleanup, 60 * 1000);

//tiap 1 menit cek jam tutup, laporan harian dikirim otomatis ke telegram
const runAutoCloseDay = () => autoCloseDay().catch((err) => console.error("Laporan otomatis gagal:", err));
setInterval(runAutoCloseDay, 60 * 1000);
