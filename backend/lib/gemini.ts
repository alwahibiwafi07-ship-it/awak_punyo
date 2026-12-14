import { HttpError } from "./http-error.ts";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export type ChatTurn = {role: "user" | "model"; text: string};

type GeminiPart = {text?: string; thought?: boolean};
type GeminiResponse = {
    candidates?: {content?: {parts?: GeminiPart[]}; finishReason?: string}[];
    promptFeedback?: {blockReason?: string};
    error?: {message?: string};
};

export function geminiModel() {
    return process.env.GEMINI_MODEL || "gemini-3.8-flash";
}

export function geminiReady() {
    return Boolean(process.env.GEMINI_API_KEY);
}

//gemini kadang tetap pakai markdown, dibersihkan biar enak dibaca di telegram
export function plainText(text: string) {
    return text
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/^#{1,6}\s*/gm, "")
        .replace(/^\s*[*-]\s+/gm, "• ")
        .trim();
}

//kirim pertanyaan ke gemini, system = aturan + data toko, turns = isi percakapan
export async function askGemini(system: string, turns: ChatTurn[]) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new HttpError(503, "Kunci Gemini belum diisi. Tambahkan GEMINI_API_KEY di file .env backend.");
    }

    const body = {
        systemInstruction: {parts: [{text: system}]},
        contents: turns.map((turn) => ({role: turn.role, parts: [{text: turn.text}]})),
    };

    let res: Response;
    try {
        res = await fetch(`${BASE_URL}/${geminiModel()}:generateContent?key=${apiKey}`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify(body),
            //model gratis kadang lambat sekali, ditunggu sampai 2,5 menit
            signal: AbortSignal.timeout(150 * 1000),
        });
    } catch (err) {
        if (err instanceof DOMException && err.name === "TimeoutError") {
            throw new HttpError(504, "AI terlalu lama menjawab. Server AI gratis sedang sibuk, coba lagi sebentar lagi.");
        }
        throw new HttpError(502, "Tidak bisa terhubung ke layanan AI. Periksa koneksi internet lalu coba lagi.");
    }

    const json = await res.json().catch(() => ({})) as GeminiResponse;

    if (res.status === 429) {
        throw new HttpError(429, "Kuota AI gratis sedang habis. Tunggu sebentar atau coba lagi besok.");
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
        //pesan asli google dicatat di terminal, jangan dikirim ke frontend
        console.error("Gemini menolak:", json.error?.message);
        throw new HttpError(502, "Kunci Gemini tidak valid atau nama model salah. Periksa GEMINI_API_KEY dan GEMINI_MODEL di .env.");
    }
    if (res.status === 404) {
        throw new HttpError(502, `Model ${geminiModel()} tidak ditemukan. Ganti GEMINI_MODEL di .env.`);
    }
    if (!res.ok) {
        console.error("Gemini error:", res.status, json.error?.message);
        throw new HttpError(502, "Layanan AI sedang bermasalah, coba lagi nanti.");
    }

    //bagian "thought" itu proses berpikir model, tidak ikut ditampilkan
    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const text = parts.filter((part) => !part.thought && part.text).map((part) => part.text).join("");

    if (!text.trim()) {
        throw new HttpError(502, "AI tidak memberi jawaban, coba ubah pertanyaannya.");
    }
    return plainText(text);
}
