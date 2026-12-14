import { prisma } from "../db.ts";
import { getBusinessDate } from "./ticket.ts";

//semua angka laporan dihitung disini, AI cuma merangkum dan kasih saran
//jadi angka uang di laporan tidak mungkin dikarang AI

const DAY = 24 * 60 * 60 * 1000;
const WIB = 7 * 60 * 60 * 1000;
const LOW_STOCK_LIMIT = 6;
const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTH_NAMES = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

export function addDays(date: Date, days: number) {
    return new Date(date.getTime() + days * DAY);
}

//"2026-12-05"
export function dateText(date: Date) {
    return date.toISOString().slice(0, 10);
}

//"Sabtu, 5 Desember 2026"
export function longDateText(date: Date) {
    return `${DAY_NAMES[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function rupiah(value: number) {
    return `Rp ${new Intl.NumberFormat("id-ID").format(value)}`;
}

//jam transaksi menurut WIB, 0-23
function jakartaHour(date: Date) {
    return Number(new Intl.DateTimeFormat("en-GB", {hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Jakarta"}).format(date));
}

function percentChange(now: number, before: number) {
    if (!before) return null;
    return Math.round(((now - before) / before) * 1000) / 10;
}

type Row = {count: number; total: number};

function addTo<K>(map: Map<K, Row>, key: K, total: number) {
    const row = map.get(key) ?? {count: 0, total: 0};
    row.count += 1;
    row.total += total;
    map.set(key, row);
}

//ringkasan penjualan dari tanggal from sampai to (dua-duanya ikut)
export async function salesSummary(from: Date, to: Date) {
    const range = {gte: from, lte: to};
    const [transactions, failedQris, wasteLogs, activeMenus] = await Promise.all([
        prisma.transaction.findMany({
            where: {status: "PAID", businessDate: range},
            select: {
                businessDate: true, channel: true, paymentMethod: true,
                subtotal: true, takeoutFee: true, tax: true, rounding: true, total: true,
                paidAt: true, createdAt: true,
                cashier: {select: {name: true}},
                items: {select: {menuId: true, nameSnapshot: true, qty: true, lineTotal: true}},
            },
        }),
        prisma.transaction.count({where: {paymentMethod: "QRIS", status: {in: ["EXPIRED", "CANCELLED"]}, businessDate: range}}),
        //stok yang dikurangi manual (basi, dibawa pulang), createdAt dibandingkan pakai jam WIB
        prisma.stockLog.findMany({
            where: {type: "REDUCE", createdAt: {gte: new Date(from.getTime() - WIB), lt: new Date(addDays(to, 1).getTime() - WIB)}},
            select: {change: true, reason: true, menu: {select: {name: true}}},
        }),
        prisma.menu.findMany({where: {archivedAt: null}, select: {id: true, name: true}}),
    ]);

    const byMethod = new Map<string, Row>();
    const byChannel = new Map<string, Row>();
    const byCashier = new Map<string, Row>();
    const byHour = new Map<number, Row>();
    const byDay = new Map<string, Row>();
    const menuSales = new Map<string, {name: string; qty: number; total: number}>();
    let subtotal = 0, takeoutFee = 0, tax = 0, rounding = 0, revenue = 0;

    for (const trx of transactions) {
        subtotal += trx.subtotal;
        takeoutFee += trx.takeoutFee;
        tax += trx.tax;
        rounding += trx.rounding;
        revenue += trx.total;
        addTo(byMethod, trx.paymentMethod === "CASH" ? "Tunai" : "QRIS", trx.total);
        addTo(byChannel, trx.channel === "DINE_IN" ? "Makan di Tempat" : "Bungkus", trx.total);
        addTo(byCashier, trx.cashier.name, trx.total);
        addTo(byHour, jakartaHour(trx.paidAt ?? trx.createdAt), trx.total);
        addTo(byDay, dateText(trx.businessDate), trx.total);
        for (const item of trx.items) {
            const row = menuSales.get(item.menuId) ?? {name: item.nameSnapshot, qty: 0, total: 0};
            row.qty += item.qty;
            row.total += item.lineTotal;
            menuSales.set(item.menuId, row);
        }
    }

    const toList = (map: Map<string, Row>) => [...map].map(([name, row]) => ({name, ...row})).sort((a, b) => b.total - a.total);
    const menus = [...menuSales.values()].sort((a, b) => b.qty - a.qty);

    const waste = new Map<string, number>();
    for (const log of wasteLogs) {
        const key = `${log.menu.name} (${log.reason ?? "tanpa alasan"})`;
        waste.set(key, (waste.get(key) ?? 0) - log.change);
    }

    return {
        from: dateText(from),
        to: dateText(to),
        transactionCount: transactions.length,
        revenue,
        subtotal,
        takeoutFee,
        tax,
        rounding,
        averagePerTransaction: transactions.length ? Math.round(revenue / transactions.length) : 0,
        byMethod: toList(byMethod),
        byChannel: toList(byChannel),
        byCashier: toList(byCashier),
        busiestHours: [...byHour].map(([hour, row]) => ({hour: `${String(hour).padStart(2, "0")}:00-${String(hour + 1).padStart(2, "0")}:00`, ...row})).sort((a, b) => b.count - a.count).slice(0, 3),
        byDay: [...byDay].map(([date, row]) => ({date, day: DAY_NAMES[new Date(date).getUTCDay()], ...row})).sort((a, b) => a.date.localeCompare(b.date)),
        topMenus: menus.slice(0, 5),
        menuSales: menus,
        unsoldMenus: activeMenus.filter((menu) => !menuSales.has(menu.id)).map((menu) => menu.name),
        wasteOrTakenHome: [...waste].map(([menu, qty]) => ({menu, qty})),
        failedQris,
    };
}

export type SalesSummary = Awaited<ReturnType<typeof salesSummary>>;

function brief(summary: SalesSummary) {
    return {from: summary.from, to: summary.to, transactionCount: summary.transactionCount, revenue: summary.revenue};
}

export async function lowStockMenus() {
    const menus = await prisma.menu.findMany({
        where: {archivedAt: null, trackStock: true, stockQty: {lte: LOW_STOCK_LIMIT}},
        select: {name: true, stockQty: true},
        orderBy: {stockQty: "asc"},
    });
    return menus.map((menu) => ({name: menu.name, stockQty: menu.stockQty ?? 0, status: (menu.stockQty ?? 0) <= 0 ? "Habis" : "Menipis"}));
}

//perkiraan jualan besok per menu
//rata-rata 14 hari terakhir digabung rata-rata hari yang sama (contoh: senin) 4 minggu terakhir
//yang dihitung cuma hari toko buka (ada transaksi lunas), hari libur tidak bikin rata-rata turun
export async function cookPlanData(targetDate: Date) {
    const from = addDays(targetDate, -28);
    const to = addDays(targetDate, -1);
    const recentFrom = addDays(targetDate, -14);

    const [openDays, items, menus] = await Promise.all([
        prisma.transaction.findMany({
            where: {status: "PAID", businessDate: {gte: from, lte: to}},
            select: {businessDate: true},
            distinct: ["businessDate"],
        }),
        prisma.transactionItem.findMany({
            where: {transaction: {status: "PAID", businessDate: {gte: from, lte: to}}},
            select: {menuId: true, qty: true, transaction: {select: {businessDate: true}}},
        }),
        prisma.menu.findMany({
            where: {archivedAt: null},
            select: {id: true, name: true, trackStock: true, stockQty: true, category: {select: {name: true, sortOrder: true}}},
            orderBy: [{category: {sortOrder: "asc"}}, {code: "asc"}],
        }),
    ]);

    const recentDays = openDays.map((row) => row.businessDate).filter((date) => date >= recentFrom).map(dateText);
    const sameDays = openDays.map((row) => row.businessDate).filter((date) => date.getUTCDay() === targetDate.getUTCDay()).map(dateText);

    //qty per menu per tanggal
    const sold = new Map<string, Map<string, number>>();
    for (const item of items) {
        const perDay = sold.get(item.menuId) ?? new Map<string, number>();
        const key = dateText(item.transaction.businessDate);
        perDay.set(key, (perDay.get(key) ?? 0) + item.qty);
        sold.set(item.menuId, perDay);
    }

    const average = (perDay: Map<string, number> | undefined, days: string[]) => {
        if (!days.length) return null;
        const total = days.reduce((acc, day) => acc + (perDay?.get(day) ?? 0), 0);
        return Math.round((total / days.length) * 10) / 10;
    };

    return {
        targetDate: dateText(targetDate),
        targetDay: DAY_NAMES[targetDate.getUTCDay()],
        basedOn: {openDaysLast14: recentDays.length, sameWeekdayLast4Weeks: sameDays.length},
        enoughData: recentDays.length >= 3,
        menus: menus.map((menu) => {
            const perDay = sold.get(menu.id);
            const avgRecent = average(perDay, recentDays) ?? 0;
            const avgSameDay = average(perDay, sameDays);
            const expected = Math.ceil(avgSameDay === null ? avgRecent : (avgRecent + avgSameDay) / 2);
            return {
                name: menu.name,
                category: menu.category.name,
                trackStock: menu.trackStock,
                stockNow: menu.trackStock ? menu.stockQty ?? 0 : null,
                avgSoldPerDay: avgRecent,
                avgSoldSameWeekday: avgSameDay,
                expectedSales: expected,
                //sisa kemarin terbawa, jadi yang dimasak = perkiraan jualan - stok sekarang
                suggestedCook: menu.trackStock ? Math.max(0, expected - (menu.stockQty ?? 0)) : null,
            };
        }),
    };
}

//data laporan tutup toko
export async function dailyData(date: Date) {
    const [today, yesterday, lastWeek, lowStock, cookPlan, pendingQris] = await Promise.all([
        salesSummary(date, date),
        salesSummary(addDays(date, -1), addDays(date, -1)),
        salesSummary(addDays(date, -7), addDays(date, -7)),
        lowStockMenus(),
        cookPlanData(addDays(date, 1)),
        prisma.transaction.count({where: {businessDate: date, status: "PENDING"}}),
    ]);

    return {
        date: dateText(date),
        dateLabel: longDateText(date),
        today,
        yesterday: brief(yesterday),
        sameDayLastWeek: brief(lastWeek),
        revenueChangeVsYesterday: percentChange(today.revenue, yesterday.revenue),
        revenueChangeVsLastWeek: percentChange(today.revenue, lastWeek.revenue),
        lowStock,
        pendingQris,
        cookPlanTomorrow: cookPlan,
    };
}

export type PeriodType = "WEEKLY" | "MONTHLY";
export type PeriodWhich = "current" | "previous";

//rentang tanggal minggu/bulan ini atau minggu/bulan lalu, plus rentang pembanding
export function periodRange(type: PeriodType, which: PeriodWhich, today = getBusinessDate()) {
    if (type === "WEEKLY") {
        const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
        const from = which === "current" ? monday : addDays(monday, -7);
        const to = which === "current" ? today : addDays(monday, -1);
        return {from, to, compareFrom: addDays(from, -7), compareTo: addDays(to, -7)};
    }

    const year = today.getUTCFullYear();
    const month = today.getUTCMonth();
    if (which === "current") {
        const from = new Date(Date.UTC(year, month, 1));
        const prevLast = addDays(from, -1);
        //dibandingkan dengan tanggal yang sama bulan lalu (1-5 desember vs 1-5 november)
        const compareTo = new Date(Date.UTC(year, month - 1, Math.min(today.getUTCDate(), prevLast.getUTCDate())));
        return {from, to: today, compareFrom: new Date(Date.UTC(year, month - 1, 1)), compareTo};
    }
    const from = new Date(Date.UTC(year, month - 1, 1));
    const to = addDays(new Date(Date.UTC(year, month, 1)), -1);
    return {from, to, compareFrom: new Date(Date.UTC(year, month - 2, 1)), compareTo: addDays(from, -1)};
}

export function periodTitle(type: PeriodType, from: Date, to: Date) {
    if (type === "MONTHLY") return `Laporan Bulanan ${MONTH_NAMES[from.getUTCMonth()]} ${from.getUTCFullYear()}`;
    return `Laporan Mingguan ${from.getUTCDate()} ${MONTH_NAMES[from.getUTCMonth()]} - ${to.getUTCDate()} ${MONTH_NAMES[to.getUTCMonth()]} ${to.getUTCFullYear()}`;
}

export async function periodData(type: PeriodType, which: PeriodWhich) {
    const range = periodRange(type, which);
    const [current, previous, lowStock] = await Promise.all([
        salesSummary(range.from, range.to),
        salesSummary(range.compareFrom, range.compareTo),
        lowStockMenus(),
    ]);

    return {
        range,
        data: {
            period: {from: dateText(range.from), to: dateText(range.to), label: periodTitle(type, range.from, range.to)},
            current,
            previous: {...brief(previous), topMenus: previous.topMenus},
            revenueChange: percentChange(current.revenue, previous.revenue),
            transactionChange: percentChange(current.transactionCount, previous.transactionCount),
            lowStock,
        },
    };
}

//omzet per bulan 12 bulan terakhir, buat pertanyaan "bulan lalu" atau "tahun ini"
async function monthlyTotals(today: Date) {
    const from = new Date(Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth() + 1, 1));
    const rows = await prisma.transaction.findMany({
        where: {status: "PAID", businessDate: {gte: from, lte: today}},
        select: {businessDate: true, total: true},
    });
    const map = new Map<string, Row>();
    for (const row of rows) {
        const date = row.businessDate;
        addTo(map, `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`, row.total);
    }
    return [...map].map(([month, row]) => ({month, transactionCount: row.count, revenue: row.total}));
}

//data yang dikasih ke AI waktu owner bertanya di halaman asisten
export async function chatContext() {
    const today = getBusinessDate();
    const thisMonth = periodRange("MONTHLY", "current", today);
    const lastMonth = periodRange("MONTHLY", "previous", today);
    const [todaySummary, last7, thisMonthSummary, lastMonthSummary, last90, monthly, menus, lowStock, cookPlan] = await Promise.all([
        salesSummary(today, today),
        salesSummary(addDays(today, -6), today),
        //per bulan dipisah biar AI tidak mencampur angka bulan ini dan bulan lalu
        salesSummary(thisMonth.from, thisMonth.to),
        salesSummary(lastMonth.from, lastMonth.to),
        salesSummary(addDays(today, -89), today),
        monthlyTotals(today),
        prisma.menu.findMany({
            where: {archivedAt: null},
            select: {name: true, price: true, trackStock: true, stockQty: true, category: {select: {name: true}}},
            orderBy: {code: "asc"},
        }),
        lowStockMenus(),
        cookPlanData(addDays(today, 1)),
    ]);

    return {
        now: new Intl.DateTimeFormat("id-ID", {dateStyle: "full", timeStyle: "short", timeZone: "Asia/Jakarta"}).format(new Date()) + " WIB",
        today: todaySummary,
        last7Days: last7,
        thisMonth: thisMonthSummary,
        lastMonth: lastMonthSummary,
        last90Days: last90,
        monthlyLast12Months: monthly,
        menus: menus.map((menu) => ({
            name: menu.name,
            category: menu.category.name,
            price: menu.price,
            stock: menu.trackStock ? menu.stockQty : "tidak dilacak",
        })),
        lowStock,
        cookPlanTomorrow: cookPlan,
    };
}
