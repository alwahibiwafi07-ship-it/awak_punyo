import "dotenv/config"
import express from 'express';
import cors from 'cors';
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { errorHandler, notFound } from "./middleware/error.ts";
import authRouter from "./routes/auth.ts";
import categoryRouter from "./routes/categories.ts";
import menuRouter from "./routes/menus.ts";
import userRouter from "./routes/users.ts";
import transactionRouter, { settleStaleQris } from "./routes/transactions.ts";
import dashboardRouter from "./routes/dashboard.ts";
import aiRouter from "./routes/ai.ts";
import cronRouter from "./routes/cron.ts";

//pesan error zod pakai bahasa indonesia
z.config(z.locales.id());

const app = express();

//waktu online frontend disajikan server ini juga (satu alamat), cors cuma kepakai waktu ngoding di laptop
const allowedOrigins = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(",") : ["http://localhost:5173"];
app.use(cors({ origin: allowedOrigins}));
app.use(express.json());

//di vercel server gak nyala terus jadi gak ada setInterval, qris yang ditinggal kasir dicek waktu ada request masuk (paling sering 1 menit sekali)
if (process.env.VERCEL) {
    let lastQrisCheck = 0;
    app.use(async (_req, _res, next) => {
        if (Date.now() - lastQrisCheck > 60 * 1000) {
            lastQrisCheck = Date.now();
            await settleStaleQris().catch((err) => console.error("Cek QRIS gagal:", err));
        }
        next();
    });
}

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
app.use("/api/cron", cronRouter);

//hasil build frontend (npm run build), cuma ada kalau sudah dibuild, contohnya di server render
const frontendDist = path.resolve(import.meta.dirname, "../frontend/dist");
if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    //alamat seperti /admin/menu dibuka langsung, kirim index.html biar react router yang urus
    app.use((req, res, next) => {
        if (req.method !== "GET" || req.path.startsWith("/api")) return next();
        res.sendFile(path.join(frontendDist, "index.html"));
    });
}

app.use(notFound);
app.use(errorHandler);

export default app;
