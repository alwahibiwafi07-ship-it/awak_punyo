import { api } from "./client";
import type { AiReport, AiReportResult, AiReportType, AiStatus, ChatMessage } from "@/lib/types";

//AI gratis kadang butuh waktu lama buat mikir, ditunggu sedikit lebih lama dari batas backend (150 detik)
const AI_TIMEOUT = 170000;

export type ReportRequest =
    | {type: "WEEKLY" | "MONTHLY"; period: "current" | "previous"; send: boolean}
    | {type: "COOK_PLAN"; send: boolean};

export async function getAiStatus() {
    const res = await api.get<AiStatus>("/ai/status");
    return res.data;
}

export async function closeDay() {
    const res = await api.post<AiReportResult>("/ai/close-day", null, {timeout: AI_TIMEOUT});
    return res.data;
}

export async function createReport(body: ReportRequest) {
    const res = await api.post<AiReportResult>("/ai/reports", body, {timeout: AI_TIMEOUT});
    return res.data;
}

export async function getReports(type?: AiReportType) {
    const res = await api.get<{data: AiReport[]; total: number}>("/ai/reports", {params: {type, pageSize: 50}});
    return res.data;
}

export async function getReport(id: string) {
    const res = await api.get<AiReport & {content: string}>(`/ai/reports/${id}`);
    return res.data;
}

export async function sendReport(id: string) {
    const res = await api.post<{report: AiReport; telegramError: string | null}>(`/ai/reports/${id}/send`);
    return res.data;
}

export async function testTelegram() {
    const res = await api.post<{message: string}>("/ai/telegram/test");
    return res.data;
}

export async function askAssistant(messages: ChatMessage[]) {
    const res = await api.post<{reply: string}>("/ai/chat", {messages}, {timeout: AI_TIMEOUT});
    return res.data.reply;
}
