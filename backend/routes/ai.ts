import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { chatWithAssistant, closeTime, createCookPlan, createDailyReport, createPeriodReport, sendReport } from "../lib/ai-report.ts";
import { geminiModel, geminiReady } from "../lib/gemini.ts";
import { sendTelegram, telegramReady } from "../lib/telegram.ts";
import { getBusinessDate } from "../lib/ticket.ts";
import { idParamSchema } from "../lib/validations.ts";
import { authenticateToken, requireRole } from "../middleware/auth.ts";

const router = Router();

//fitur AI cuma buat owner
router.use(authenticateToken, requireRole("ADMIN"));

const createSchema = z.discriminatedUnion("type", [
    z.object({
        type: z.enum(["WEEKLY", "MONTHLY"]),
        period: z.enum(["current", "previous"], "Periode harus current atau previous").default("current"),
        send: z.boolean().default(false),
    }),
    z.object({
        type: z.literal("COOK_PLAN"),
        send: z.boolean().default(false),
    }),
], "Jenis laporan harus WEEKLY, MONTHLY, atau COOK_PLAN");

const listSchema = z.object({
    type: z.enum(["DAILY", "WEEKLY", "MONTHLY", "COOK_PLAN"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

//riwayat chat dikirim frontend, server tidak menyimpan percakapan
const chatSchema = z.object({
    messages: z.array(z.object({
        role: z.enum(["user", "model"]),
        text: z.string().trim().min(1, "Pesan tidak boleh kosong").max(2000, "Pesan terlalu panjang, maksimal 2000 huruf"),
    })).min(1, "Pesan tidak boleh kosong").max(20, "Percakapan terlalu panjang, hapus percakapan dulu")
        .refine((messages) => messages[messages.length - 1].role === "user", "Pesan terakhir harus dari pemilik"),
});

const reportSelect = {
    id: true, type: true, periodStart: true, periodEnd: true, title: true,
    aiGenerated: true, telegramSentAt: true, telegramError: true, createdAt: true, updatedAt: true,
    createdBy: {select: {id: true, name: true}},
} as const;

//buat kartu status di halaman asisten: kunci sudah diisi atau belum
router.get("/status", async (_req, res) => {
    const todayReport = await prisma.aiReport.findUnique({
        where: {type_periodStart: {type: "DAILY", periodStart: getBusinessDate()}},
        select: {id: true, updatedAt: true, telegramSentAt: true},
    });

    res.json({
        geminiReady: geminiReady(),
        model: geminiModel(),
        telegramReady: telegramReady(),
        closeTime: closeTime(),
        todayReport,
    });
});

//tombol tutup toko: buat laporan hari ini lalu kirim ke telegram
router.post("/close-day", async (req, res) => {
    const result = await createDailyReport(req.user!.id, true);
    res.status(201).json(result);
});

router.post("/reports", async (req, res) => {
    const body = createSchema.parse(req.body);
    const result = body.type === "COOK_PLAN"
        ? await createCookPlan(req.user!.id, body.send)
        : await createPeriodReport(body.type, body.period, req.user!.id, body.send);
    res.status(201).json(result);
});

router.get("/reports", async (req, res) => {
    const q = listSchema.parse(req.query);
    const where = {type: q.type};

    const [total, reports] = await Promise.all([
        prisma.aiReport.count({where}),
        prisma.aiReport.findMany({
            where,
            select: reportSelect,
            orderBy: {updatedAt: "desc"},
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
        }),
    ]);

    res.json({data: reports, total, page: q.page, pageSize: q.pageSize});
});

router.get("/reports/:id", async (req, res) => {
    const {id} = idParamSchema.parse(req.params);
    const report = await prisma.aiReport.findUniqueOrThrow({
        where: {id},
        select: {...reportSelect, content: true},
    });
    res.json(report);
});

//kirim ulang laporan lama ke telegram
router.post("/reports/:id/send", async (req, res) => {
    const {id} = idParamSchema.parse(req.params);
    const result = await sendReport(id);
    res.json(result);
});

//tes apakah bot telegram sudah benar
router.post("/telegram/test", async (_req, res) => {
    await sendTelegram("Halo! Bot Awak Punyo sudah tersambung. Laporan tutup toko akan dikirim ke chat ini.");
    res.json({message: "Pesan uji terkirim ke Telegram"});
});

router.post("/chat", async (req, res) => {
    const {messages} = chatSchema.parse(req.body);
    const reply = await chatWithAssistant(messages);
    res.json({reply});
});

export default router;
