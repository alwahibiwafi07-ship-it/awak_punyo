import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { StorefrontIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { closeDay } from "@/api/ai";
import { errorMessage } from "@/api/client";
import type { AiReportResult } from "@/lib/types";

//tombol tutup toko: AI rangkum penjualan hari ini lalu kirim ke telegram owner
//kasir tetap bisa jualan, tombol ini cuma bikin laporan
export function CloseDayButton({onDone}: {onDone?: (result: AiReportResult) => void}) {
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);

    async function handleConfirm() {
        setLoading(true);
        try {
            const result = await closeDay();
            const view = {label: "Lihat", onClick: () => navigate(`/admin/asisten?tab=laporan&laporan=${result.report.id}`)};
            if (result.telegramError) {
                toast.warning("Laporan dibuat, tapi belum terkirim ke Telegram", {description: result.telegramError, action: view});
            } else {
                toast.success("Laporan tutup toko terkirim ke Telegram", {action: view});
            }
            if (result.aiError) {
                toast.info("AI sedang tidak bisa dipakai, laporan dibuat dari angka saja", {description: result.aiError});
            }
            setOpen(false);
            onDone?.(result);
        } catch (err) {
            toast.error(errorMessage(err, "Gagal membuat laporan tutup toko"));
        } finally {
            setLoading(false);
        }
    }

    return (
        <>
            <Button className="h-11" onClick={() => setOpen(true)}>
                <StorefrontIcon /> Tutup Toko
            </Button>
            <ConfirmDialog
                open={open}
                onOpenChange={(value) => !loading && setOpen(value)}
                icon={StorefrontIcon}
                tone="warning"
                title="Tutup toko hari ini?"
                description="AI akan merangkum penjualan hari ini, menyarankan jumlah masak besok, lalu mengirim laporannya ke Telegram owner. Kalau ditekan lagi, laporan dibuat ulang dan dikirim ulang."
                confirmLabel={loading ? "AI sedang menulis..." : "Buat & Kirim"}
                onConfirm={handleConfirm}
                loading={loading}
            />
        </>
    );
}
