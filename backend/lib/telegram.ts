import { HttpError } from "./http-error.ts";

//batas telegram 4096 huruf per pesan, diambil aman 4000
const MAX_LENGTH = 4000;

export function telegramReady() {
    return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

//pesan panjang dipotong per baris biar tidak putus di tengah kalimat
function splitMessage(text: string) {
    const chunks: string[] = [];
    let current = "";
    for (const line of text.split("\n")) {
        if ((current + "\n" + line).length > MAX_LENGTH && current) {
            chunks.push(current);
            current = line;
        } else {
            current = current ? current + "\n" + line : line;
        }
    }
    if (current) chunks.push(current);
    return chunks.map((chunk) => chunk.slice(0, MAX_LENGTH));
}

//kirim teks biasa ke chat telegram owner
export async function sendTelegram(text: string) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) {
        throw new HttpError(503, "Telegram belum diatur. Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID di file .env backend.");
    }

    for (const chunk of splitMessage(text)) {
        let res: Response;
        try {
            res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({chat_id: chatId, text: chunk}),
                signal: AbortSignal.timeout(20 * 1000),
            });
        } catch {
            throw new HttpError(502, "Tidak bisa terhubung ke Telegram. Periksa koneksi internet.");
        }

        if (!res.ok) {
            const json = await res.json().catch(() => ({})) as {description?: string};
            console.error("Telegram menolak:", json.description);
            if (res.status === 401 || res.status === 404) {
                throw new HttpError(502, "Token bot Telegram salah. Periksa TELEGRAM_BOT_TOKEN di .env.");
            }
            if (res.status === 400 || res.status === 403) {
                throw new HttpError(502, "Chat Telegram tidak ditemukan. Pastikan owner sudah kirim /start ke bot dan TELEGRAM_CHAT_ID benar.");
            }
            throw new HttpError(502, "Gagal mengirim pesan Telegram.");
        }
    }
}
