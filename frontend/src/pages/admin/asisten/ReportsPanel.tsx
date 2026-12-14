import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircleIcon, CopyIcon, FileTextIcon, PaperPlaneRightIcon, SparkleIcon, SpinnerIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { createReport, getReport, getReports, sendReport, type ReportRequest } from "@/api/ai";
import { errorMessage } from "@/api/client";
import { clock, shortDate } from "@/lib/format";
import type { AiReport, AiReportType } from "@/lib/types";
import { useFetch } from "@/lib/useFetch";
import { cn } from "@/lib/utils";

const reportTypeLabel: Record<AiReportType, string> = {
    DAILY: "Tutup Toko",
    WEEKLY: "Mingguan",
    MONTHLY: "Bulanan",
    COOK_PLAN: "Saran Masak",
};

//pilihan di tombol "buat laporan"
type ReportBody = {type: "WEEKLY" | "MONTHLY"; period: "current" | "previous"} | {type: "COOK_PLAN"};

const options: {value: string; label: string; body: ReportBody}[] = [
    {value: "week-now", label: "Laporan minggu ini", body: {type: "WEEKLY", period: "current"}},
    {value: "week-last", label: "Laporan minggu lalu", body: {type: "WEEKLY", period: "previous"}},
    {value: "month-now", label: "Laporan bulan ini", body: {type: "MONTHLY", period: "current"}},
    {value: "month-last", label: "Laporan bulan lalu", body: {type: "MONTHLY", period: "previous"}},
    {value: "cook", label: "Saran masak besok", body: {type: "COOK_PLAN"}},
];

function TypeBadge({type}: {type: AiReportType}) {
    const style = {
        DAILY: "bg-lembut text-pinus",
        WEEKLY: "bg-kunyit/20 text-[#8a6210]",
        MONTHLY: "bg-pinus text-white",
        COOK_PLAN: "bg-daun/10 text-daun",
    }[type];
    return <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap", style)}>{reportTypeLabel[type]}</span>;
}

function TelegramInfo({report}: {report: AiReport}) {
    if (report.telegramSentAt) {
        return <span className="flex items-center gap-1 text-sm text-daun"><CheckCircleIcon /> Terkirim ke Telegram {clock(report.telegramSentAt)}</span>;
    }
    if (report.telegramError) {
        return <span className="flex items-center gap-1 text-sm text-cabai"><WarningCircleIcon /> Gagal kirim Telegram</span>;
    }
    return <span className="text-sm text-muted-foreground">Belum dikirim ke Telegram</span>;
}

export function ReportsPanel({ready, onChanged}: {ready: boolean; onChanged: () => void}) {
    const [searchParams, setSearchParams] = useSearchParams();
    const [filter, setFilter] = useState<AiReportType | "ALL">("ALL");
    const [choice, setChoice] = useState("week-now");
    const [sendNow, setSendNow] = useState(false);
    const [creating, setCreating] = useState(false);
    const [sending, setSending] = useState(false);

    const selectedId = searchParams.get("laporan");
    const list = useFetch(() => getReports(filter === "ALL" ? undefined : filter), [filter]);
    const detail = useFetch(() => (selectedId ? getReport(selectedId) : Promise.resolve(null)), [selectedId]);

    function select(id: string) {
        setSearchParams({tab: "laporan", laporan: id});
    }

    async function handleCreate() {
        const option = options.find((item) => item.value === choice)!;
        setCreating(true);
        try {
            const result = await createReport({...option.body, send: sendNow} as ReportRequest);
            if (result.aiError) toast.info("AI sedang tidak bisa dipakai, laporan dibuat dari angka saja", {description: result.aiError});
            if (sendNow && result.telegramError) toast.warning("Laporan dibuat, tapi gagal dikirim ke Telegram", {description: result.telegramError});
            else toast.success(sendNow ? "Laporan dibuat dan terkirim ke Telegram" : "Laporan berhasil dibuat");
            setFilter("ALL");
            list.reload();
            select(result.report.id);
            onChanged();
        } catch (err) {
            toast.error(errorMessage(err, "Gagal membuat laporan"));
        } finally {
            setCreating(false);
        }
    }

    async function handleSend(id: string) {
        setSending(true);
        try {
            const result = await sendReport(id);
            if (result.telegramError) toast.error(result.telegramError);
            else toast.success("Laporan terkirim ke Telegram");
            list.reload();
            detail.reload();
            onChanged();
        } catch (err) {
            toast.error(errorMessage(err, "Gagal mengirim laporan"));
        } finally {
            setSending(false);
        }
    }

    async function handleCopy(report: AiReport & {content: string}) {
        try {
            await navigator.clipboard.writeText(`${report.title}\n\n${report.content}`);
            toast.success("Teks laporan disalin");
        } catch {
            toast.error("Gagal menyalin teks");
        }
    }

    const report = detail.data;

    return (
        <div className="grid gap-5">
            <section className="flex flex-wrap items-end gap-4 rounded-xl border bg-card p-5">
                <div className="grid min-w-64 flex-1 gap-1.5">
                    <label htmlFor="report-choice" className="text-sm font-medium">Buat laporan baru</label>
                    <Select value={choice} onValueChange={setChoice}>
                        <SelectTrigger id="report-choice" className="h-11! w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {options.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <label className="flex h-11 items-center gap-2 text-sm">
                    <Switch checked={sendNow} onCheckedChange={setSendNow} /> Langsung kirim ke Telegram
                </label>
                <Button className="h-11 px-5" onClick={handleCreate} disabled={creating}>
                    {creating ? <SpinnerIcon className="animate-spin" /> : <SparkleIcon />}
                    {creating ? "AI sedang menulis..." : "Buat Laporan"}
                </Button>
                {!ready && <p className="w-full text-sm text-muted-foreground">Kunci Gemini belum diisi, jadi laporan dibuat dari angka saja tanpa ringkasan AI.</p>}
            </section>

            <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
                <section className="overflow-hidden rounded-xl border bg-card">
                    <div className="flex items-center justify-between gap-3 border-b p-4">
                        <h2 className="font-sans font-semibold">Riwayat laporan</h2>
                        <Select value={filter} onValueChange={(value) => setFilter(value as AiReportType | "ALL")}>
                            <SelectTrigger className="h-9! w-40" aria-label="Filter jenis laporan"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Semua jenis</SelectItem>
                                {(Object.keys(reportTypeLabel) as AiReportType[]).map((type) => <SelectItem key={type} value={type}>{reportTypeLabel[type]}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>
                    {list.loading && !list.data ? (
                        <div className="grid gap-3 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />)}</div>
                    ) : list.error ? (
                        <ErrorState message={list.error} onRetry={list.reload} className="mx-4 border-0" />
                    ) : !list.data?.data.length ? (
                        <EmptyState icon={FileTextIcon} title="Belum ada laporan" description="Laporan tutup toko dibuat otomatis di jam tutup, atau buat sendiri lewat tombol di atas." className="py-10" />
                    ) : (
                        <ul className="max-h-[560px] divide-y overflow-y-auto">
                            {list.data.data.map((item) => (
                                <li key={item.id}>
                                    <button
                                        type="button"
                                        onClick={() => select(item.id)}
                                        className={cn("grid w-full gap-1 px-4 py-3 text-left hover:bg-muted/60", item.id === selectedId && "bg-lembut")}
                                    >
                                        <div className="flex items-center gap-2">
                                            <TypeBadge type={item.type} />
                                            <span className="angka text-xs text-muted-foreground">{shortDate(item.updatedAt)} {clock(item.updatedAt)}</span>
                                        </div>
                                        <span className="font-medium">{item.title}</span>
                                        <TelegramInfo report={item} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="min-h-80 rounded-xl border bg-card">
                    {!selectedId ? (
                        <EmptyState icon={FileTextIcon} title="Pilih laporan" description="Klik salah satu laporan di sebelah kiri untuk membaca isinya." className="py-20" />
                    ) : detail.loading && !report ? (
                        <div className="grid gap-3 p-7">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-4 animate-pulse rounded bg-muted" style={{width: `${90 - i * 12}%`}} />)}</div>
                    ) : detail.error || !report ? (
                        <ErrorState message={detail.error ?? undefined} onRetry={detail.reload} className="border-0" />
                    ) : (
                        <div className="p-7">
                            <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <TypeBadge type={report.type} />
                                        {report.aiGenerated ? (
                                            <span className="flex items-center gap-1 text-xs font-semibold text-[#8a6210]"><SparkleIcon /> Ditulis AI</span>
                                        ) : (
                                            <span className="text-xs font-semibold text-muted-foreground">Tanpa AI (angka saja)</span>
                                        )}
                                    </div>
                                    <h2 className="mt-2 text-2xl font-bold">{report.title}</h2>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        Dibuat {shortDate(report.updatedAt)} {clock(report.updatedAt)} oleh {report.createdBy?.name ?? "sistem (otomatis jam tutup)"}
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    <Button variant="outline" onClick={() => handleCopy(report)}><CopyIcon /> Salin</Button>
                                    <Button onClick={() => handleSend(report.id)} disabled={sending}>
                                        {sending ? <SpinnerIcon className="animate-spin" /> : <PaperPlaneRightIcon />}
                                        {report.telegramSentAt ? "Kirim Ulang" : "Kirim ke Telegram"}
                                    </Button>
                                </div>
                            </div>
                            <div className="mt-3"><TelegramInfo report={report} /></div>
                            {report.telegramError && !report.telegramSentAt && <p className="mt-1 text-sm text-cabai">{report.telegramError}</p>}
                            <div className="mt-5 leading-relaxed whitespace-pre-wrap">{report.content}</div>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
