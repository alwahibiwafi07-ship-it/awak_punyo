import { prisma } from "../db.ts";
import type { AiReportType, Prisma } from "../generated/prisma/client.ts";
import { askGemini, type ChatTurn } from "./gemini.ts";
import { HttpError } from "./http-error.ts";
import {
    addDays, chatContext, cookPlanData, dailyData, dateText, longDateText, periodData, rupiah,
    type PeriodType, type PeriodWhich, type SalesSummary,
} from "./report.ts";
import { sendTelegram } from "./telegram.ts";
import { getBusinessDate } from "./ticket.ts";

//aturan yang sama untuk semua permintaan ke AI
const RULES = `Kamu adalah asisten bisnis untuk pemilik rumah makan Padang "Awak Punyo".
Aturan:
- Pakai bahasa Indonesia sehari-hari yang sopan dan mudah dimengerti. Sapa pemilik dengan "Bapak/Ibu".
- Semua angka uang di data adalah Rupiah (bilangan bulat). Tulis seperti Rp 66.550.
- Hanya pakai angka dari data. Jangan mengarang angka. Kalau datanya tidak ada, bilang terus terang.
- Data belum punya modal/HPP dan biaya operasional, jadi laba belum bisa dihitung. Omzet (revenue) = total uang masuk, sudah termasuk pajak.
- tax adalah pajak PB1 10% yang dititipkan pelanggan dan harus disetor, bukan keuntungan.
- Jangan pakai format markdown (tanpa **, #, atau tabel). Untuk daftar pakai tanda • atau angka 1. 2. 3.`;

const DAILY_PROMPT = `Buat isi laporan tutup toko untuk dikirim ke Telegram pemilik. Judul sudah ada, jangan tulis judul lagi.
Susunan:
1. Ringkasan: omzet, jumlah transaksi, rata-rata per transaksi, Tunai vs QRIS, Makan di Tempat vs Bungkus, dan pajak PB1 yang perlu disisihkan.
2. Perbandingan dengan kemarin dan hari yang sama minggu lalu (pakai persen yang sudah dihitung, null berarti tidak ada pembanding).
3. Menu terlaris dan menu yang tidak laku hari ini, jam paling ramai.
4. Stok habis/menipis, dan stok yang dibuang/dibawa pulang kalau ada.
5. Saran masak besok dari cookPlanTomorrow: sebut suggestedCook untuk menu yang dilacak stoknya, dan expectedSales untuk yang tidak dilacak. Lewati menu yang sarannya 0. Kalau enoughData false, beri catatan bahwa data masih sedikit jadi saran belum akurat.
6. 2-3 saran singkat yang bisa langsung dilakukan besok.
Kalau hari ini tidak ada transaksi, tulis singkat saja. Kalau pendingQris lebih dari 0, ingatkan ada pembayaran QRIS yang belum selesai.
Panjang maksimal sekitar 300 kata.`;

const PERIOD_PROMPT = `Buat isi laporan penjualan periode ini untuk pemilik. Judul sudah ada, jangan tulis judul lagi.
Susunan:
1. Ringkasan: omzet, jumlah transaksi, rata-rata per transaksi, jumlah hari buka, pajak PB1 yang perlu disetor.
2. Perbandingan dengan periode sebelumnya (pakai persen yang sudah dihitung, null berarti tidak ada pembanding).
3. Hari paling ramai dan paling sepi, jam paling ramai.
4. 5 menu terlaris, menu yang tidak laku, perbandingan Tunai vs QRIS dan Makan di Tempat vs Bungkus, penjualan per kasir.
5. Stok yang dibuang/dibawa pulang kalau ada.
6. 3 saran yang bisa dilakukan pemilik untuk periode berikutnya.
Panjang maksimal sekitar 400 kata.`;

const COOK_PROMPT = `Buat saran jumlah masak untuk besok berdasarkan data. Judul sudah ada, jangan tulis judul lagi.
- Kelompokkan per kategori. Untuk menu yang dilacak stoknya tulis: nama, stok sekarang, perkiraan laku, dan saran masak (suggestedCook) dalam porsi.
- Untuk menu yang tidak dilacak (contoh nasi, minuman) cukup tulis perkiraan laku.
- Jelaskan singkat cara hitungnya: rata-rata hari buka 14 hari terakhir digabung rata-rata hari yang sama, dikurangi sisa stok.
- Kalau enoughData false, tulis di awal bahwa data masih sedikit jadi saran belum akurat.
Panjang maksimal sekitar 250 kata.`;

const CHAT_PROMPT = `Tugasmu menjawab pertanyaan pemilik tentang tokonya berdasarkan DATA TOKO di bawah.
- Pilih data sesuai periode yang ditanya: today, last7Days, thisMonth, lastMonth, last90Days (gabungan 90 hari), monthlyLast12Months. Jangan memakai angka dari periode lain.
- Jawab langsung ke intinya, singkat (maksimal sekitar 150 kata) kecuali pemilik minta rinci.
- Kalau pertanyaannya di luar data (contoh laba, gaji, resep), jelaskan data apa yang belum ada, lalu beri saran umum yang masuk akal.
- Kalau pemilik minta ubah data (harga, stok, menu), jelaskan bahwa itu dilakukan sendiri lewat halaman Menu, kamu hanya bisa membaca data.`;

function withData(prompt: string, data: unknown) {
    return `${RULES}\n\n${prompt}\n\nDATA (JSON):\n${JSON.stringify(data)}`;
}

//template angka kalau AI gagal, biar owner tetap dapat laporan
function summaryLines(summary: SalesSummary) {
    const lines = [
        `Omzet: ${rupiah(summary.revenue)} dari ${summary.transactionCount} transaksi`,
        `Rata-rata: ${rupiah(summary.averagePerTransaction)} per transaksi`,
        `Pajak PB1 (disetor): ${rupiah(summary.tax)}`,
    ];
    for (const row of summary.byMethod) lines.push(`${row.name}: ${row.count} transaksi, ${rupiah(row.total)}`);
    for (const row of summary.byChannel) lines.push(`${row.name}: ${row.count} transaksi`);
    if (summary.topMenus.length) {
        lines.push("", "Menu terlaris:");
        summary.topMenus.forEach((menu, i) => lines.push(`${i + 1}. ${menu.name} - ${menu.qty} porsi`));
    }
    if (summary.transactionCount && summary.unsoldMenus.length) lines.push("", `Tidak laku: ${summary.unsoldMenus.join(", ")}`);
    return lines;
}

function cookLines(plan: Awaited<ReturnType<typeof cookPlanData>>) {
    const lines = plan.enoughData ? [] : ["Catatan: data penjualan masih sedikit, saran belum akurat."];
    for (const menu of plan.menus) {
        if (menu.trackStock && menu.suggestedCook) lines.push(`• ${menu.name}: masak ${menu.suggestedCook} porsi (stok ${menu.stockNow}, perkiraan laku ${menu.expectedSales})`);
        if (!menu.trackStock && menu.expectedSales) lines.push(`• ${menu.name}: perkiraan laku ${menu.expectedSales}`);
    }
    return lines.length ? lines : ["Belum ada saran, stok masih cukup atau belum ada data penjualan."];
}

type ReportInput = {
    type: AiReportType;
    periodStart: Date;
    periodEnd: Date;
    title: string;
    data: unknown;
    prompt: string;
    fallback: () => string[];
};

export type ReportResult = Awaited<ReturnType<typeof saveReport>>;

//minta AI menulis laporan, simpan, lalu kirim ke telegram kalau diminta
async function saveReport(input: ReportInput, userId: string | null, send: boolean) {
    let content: string;
    let aiGenerated = true;
    let aiError: string | null = null;
    try {
        content = await askGemini(withData(input.prompt, input.data), [{role: "user", text: "Buatkan laporannya."}]);
    } catch (err) {
        content = input.fallback().join("\n");
        aiGenerated = false;
        aiError = err instanceof HttpError ? err.message : "AI gagal membuat laporan";
        if (!(err instanceof HttpError)) console.error("AI gagal:", err);
    }

    const values = {
        periodEnd: input.periodEnd,
        title: input.title,
        content,
        data: input.data as Prisma.InputJsonValue,
        aiGenerated,
        telegramSentAt: null,
        telegramError: null,
        createdById: userId,
    };
    //dibuat ulang di periode yang sama = isinya ditimpa
    let report = await prisma.aiReport.upsert({
        where: {type_periodStart: {type: input.type, periodStart: input.periodStart}},
        create: {type: input.type, periodStart: input.periodStart, ...values},
        update: values,
    });

    let telegramError: string | null = null;
    if (send) {
        const result = await sendReport(report.id);
        report = result.report;
        telegramError = result.telegramError;
    }

    return {report, aiError, telegramError};
}

//kirim laporan yang sudah tersimpan ke telegram, hasilnya dicatat di laporan
export async function sendReport(id: string) {
    const report = await prisma.aiReport.findUniqueOrThrow({where: {id}});
    const note = report.aiGenerated ? "" : "\n\n(Dibuat tanpa AI karena layanan AI sedang tidak bisa dipakai.)";
    try {
        await sendTelegram(`${report.title}\n\n${report.content}${note}`);
        const updated = await prisma.aiReport.update({where: {id}, data: {telegramSentAt: new Date(), telegramError: null}});
        return {report: updated, telegramError: null};
    } catch (err) {
        const message = err instanceof HttpError ? err.message : "Gagal mengirim ke Telegram";
        if (!(err instanceof HttpError)) console.error("Telegram gagal:", err);
        const updated = await prisma.aiReport.update({where: {id}, data: {telegramError: message}});
        return {report: updated, telegramError: message};
    }
}

export async function createDailyReport(userId: string | null, send: boolean) {
    const date = getBusinessDate();
    const data = await dailyData(date);
    return saveReport({
        type: "DAILY",
        periodStart: date,
        periodEnd: date,
        title: `Laporan Tutup Toko - ${longDateText(date)}`,
        data,
        prompt: DAILY_PROMPT,
        fallback: () => [
            ...summaryLines(data.today),
            "",
            `Kemarin: ${rupiah(data.yesterday.revenue)} (${data.yesterday.transactionCount} transaksi)`,
            ...(data.lowStock.length ? ["", "Stok perlu perhatian:", ...data.lowStock.map((menu) => `• ${menu.name}: ${menu.status} (sisa ${menu.stockQty})`)] : []),
            ...(data.pendingQris ? ["", `Ada ${data.pendingQris} pembayaran QRIS yang belum selesai.`] : []),
            "",
            "Saran masak besok:",
            ...cookLines(data.cookPlanTomorrow),
        ],
    }, userId, send);
}

export async function createPeriodReport(type: PeriodType, which: PeriodWhich, userId: string, send: boolean) {
    const {range, data} = await periodData(type, which);
    return saveReport({
        type,
        periodStart: range.from,
        periodEnd: range.to,
        title: data.period.label,
        data,
        prompt: PERIOD_PROMPT,
        fallback: () => [
            ...summaryLines(data.current),
            "",
            `Periode sebelumnya: ${rupiah(data.previous.revenue)} (${data.previous.transactionCount} transaksi)`,
        ],
    }, userId, send);
}

export async function createCookPlan(userId: string, send: boolean) {
    const tomorrow = addDays(getBusinessDate(), 1);
    const data = await cookPlanData(tomorrow);
    return saveReport({
        type: "COOK_PLAN",
        periodStart: tomorrow,
        periodEnd: tomorrow,
        title: `Saran Masak - ${longDateText(tomorrow)}`,
        data,
        prompt: COOK_PROMPT,
        fallback: () => cookLines(data),
    }, userId, send);
}

export async function chatWithAssistant(turns: ChatTurn[]) {
    const context = await chatContext();
    return askGemini(withData(CHAT_PROMPT, context), turns);
}

//jam tutup dari .env, contoh "21:00"
export function closeTime() {
    const value = process.env.STORE_CLOSE_TIME ?? "";
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

let autoRunning = false;

//dicek tiap menit: kalau sudah lewat jam tutup dan laporan hari ini belum ada, buat dan kirim
//kalau server baru dinyalakan setelah jam tutup, laporan tetap dikirim sekali
export async function autoCloseDay() {
    const close = closeTime();
    if (!close || autoRunning) return;

    const now = new Intl.DateTimeFormat("en-GB", {hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta"}).format(new Date());
    if (now < close) return;

    const today = getBusinessDate();
    const existing = await prisma.aiReport.findUnique({where: {type_periodStart: {type: "DAILY", periodStart: today}}, select: {id: true}});
    if (existing) return;

    autoRunning = true;
    try {
        const result = await createDailyReport(null, true);
        console.log(`Laporan tutup toko ${dateText(today)} dibuat otomatis.`, result.telegramError ?? "Terkirim ke Telegram.");
    } finally {
        autoRunning = false;
    }
}
