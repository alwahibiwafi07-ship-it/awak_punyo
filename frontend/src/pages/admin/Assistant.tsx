import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ChatCircleDotsIcon, CheckCircleIcon, ClockIcon, FileTextIcon, SparkleIcon, SpinnerIcon, TelegramLogoIcon, WarningCircleIcon, type Icon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CloseDayButton } from "@/components/shared/CloseDayButton";
import { ErrorState, PageHeader } from "@/components/shared/States";
import { getAiStatus, testTelegram } from "@/api/ai";
import { errorMessage } from "@/api/client";
import { clock } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { cn } from "@/lib/utils";
import { ChatPanel } from "./asisten/ChatPanel";
import { ReportsPanel } from "./asisten/ReportsPanel";

function StatusCard({icon: IconComp, title, ok, children}: {icon: Icon; title: string; ok: boolean; children: ReactNode}) {
    return (
        <div className="flex gap-4 rounded-xl border bg-card p-5">
            <div className={cn("grid size-11 shrink-0 place-items-center rounded-lg", ok ? "bg-daun/10 text-daun" : "bg-kunyit/15 text-[#8a6210]")}>
                <IconComp size={24} />
            </div>
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-semibold">
                    {title}
                    {ok ? <CheckCircleIcon className="text-daun" /> : <WarningCircleIcon className="text-[#8a6210]" />}
                </div>
                <div className="mt-0.5 text-sm text-muted-foreground">{children}</div>
            </div>
        </div>
    );
}

export default function Assistant() {
    const [searchParams, setSearchParams] = useSearchParams();
    const tab = searchParams.get("tab") === "laporan" ? "laporan" : "tanya";
    const status = useFetch(getAiStatus, []);
    const [testing, setTesting] = useState(false);

    async function handleTest() {
        setTesting(true);
        try {
            const result = await testTelegram();
            toast.success(result.message);
        } catch (err) {
            toast.error(errorMessage(err, "Gagal mengirim pesan uji"));
        } finally {
            setTesting(false);
        }
    }

    const header = (
        <PageHeader
            title="Asisten AI"
            description="Tanya soal penjualan, buat laporan, dan kirim ke Telegram. Angka dihitung dari transaksi lunas, AI yang merangkum."
            action={<CloseDayButton onDone={status.reload} />}
        />
    );

    if (status.loading && !status.data) {
        return <div>{header}<div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl border bg-card" />)}</div></div>;
    }
    if (status.error || !status.data) {
        return <div>{header}<ErrorState message={status.error ?? undefined} onRetry={status.reload} /></div>;
    }

    const info = status.data;

    return (
        <div>
            {header}
            <div className="mb-6 grid gap-4 md:grid-cols-3">
                <StatusCard icon={SparkleIcon} title="AI Gemini" ok={info.geminiReady}>
                    {info.geminiReady ? <>Siap dipakai · <span className="angka">{info.model}</span></> : "Belum diatur. Isi GEMINI_API_KEY di file .env backend."}
                </StatusCard>
                <StatusCard icon={TelegramLogoIcon} title="Telegram Owner" ok={info.telegramReady}>
                    {info.telegramReady ? (
                        <span className="flex flex-wrap items-center gap-2">
                            Tersambung
                            <Button size="sm" variant="outline" onClick={handleTest} disabled={testing}>
                                {testing && <SpinnerIcon className="animate-spin" />} Kirim Pesan Uji
                            </Button>
                        </span>
                    ) : "Belum diatur. Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID di .env."}
                </StatusCard>
                <StatusCard icon={ClockIcon} title="Laporan Otomatis" ok={Boolean(info.closeTime)}>
                    {info.closeTime ? <>Tiap hari pukul <span className="angka">{info.closeTime}</span> WIB. </> : "Mati. Isi STORE_CLOSE_TIME (contoh 21:00) di .env. "}
                    {info.todayReport?.telegramSentAt
                        ? <>Hari ini sudah terkirim <span className="angka">{clock(info.todayReport.telegramSentAt)}</span>.</>
                        : info.todayReport ? "Laporan hari ini sudah dibuat, belum terkirim." : "Laporan hari ini belum dibuat."}
                </StatusCard>
            </div>

            <Tabs value={tab} onValueChange={(value) => setSearchParams(value === "laporan" ? {tab: "laporan"} : {})}>
                <TabsList className="h-11! p-1">
                    <TabsTrigger value="tanya" className="px-4"><ChatCircleDotsIcon /> Tanya AI</TabsTrigger>
                    <TabsTrigger value="laporan" className="px-4"><FileTextIcon /> Laporan</TabsTrigger>
                </TabsList>
                <TabsContent value="tanya" className="mt-3">
                    <ChatPanel ready={info.geminiReady} />
                </TabsContent>
                <TabsContent value="laporan" className="mt-3">
                    <ReportsPanel ready={info.geminiReady} onChanged={status.reload} />
                </TabsContent>
            </Tabs>
        </div>
    );
}
