import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowClockwiseIcon, PaperPlaneRightIcon, SparkleIcon, SpinnerIcon, TrashIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askAssistant } from "@/api/ai";
import { errorMessage } from "@/api/client";
import type { ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "awak_ai_chat";
//backend nerima maksimal 20 pesan, yang dikirim cuma yang terakhir
const MAX_SENT = 20;

const suggestions = [
    "Menu apa yang paling laku minggu ini?",
    "Bandingkan omzet bulan ini dengan bulan lalu",
    "Jam berapa toko paling ramai?",
    "Berapa porsi yang perlu dimasak besok?",
    "Menu apa yang sebaiknya dikurangi?",
];

function loadHistory(): ChatMessage[] {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

//pesan pertama yang dikirim ke AI harus dari owner
function lastMessages(messages: ChatMessage[]) {
    const recent = messages.slice(-MAX_SENT);
    while (recent.length && recent[0].role !== "user") recent.shift();
    return recent;
}

export function ChatPanel({ready}: {ready: boolean}) {
    const [messages, setMessages] = useState<ChatMessage[]>(loadHistory);
    const [text, setText] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const bottomRef = useRef<HTMLDivElement>(null);

    //percakapan disimpan di browser biar tidak hilang waktu pindah halaman
    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
        bottomRef.current?.scrollIntoView({behavior: "smooth", block: "end"});
    }, [messages, loading]);

    async function send(list: ChatMessage[]) {
        setLoading(true);
        setError(null);
        try {
            const reply = await askAssistant(lastMessages(list));
            setMessages([...list, {role: "model", text: reply}]);
        } catch (err) {
            setError(errorMessage(err, "AI gagal menjawab"));
        } finally {
            setLoading(false);
        }
    }

    function ask(question: string) {
        const value = question.trim();
        if (!value || loading) return;
        const list = [...messages, {role: "user" as const, text: value}];
        setMessages(list);
        setText("");
        send(list);
    }

    function handleSubmit(e: FormEvent) {
        e.preventDefault();
        ask(text);
    }

    //enter = kirim, shift+enter = baris baru
    function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            ask(text);
        }
    }

    function clearChat() {
        setMessages([]);
        setError(null);
    }

    return (
        <section className="flex h-[calc(100vh-420px)] min-h-[420px] flex-col overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center justify-between border-b px-6 py-3">
                <div>
                    <h2 className="font-sans font-semibold">Tanya Asisten</h2>
                    <p className="text-sm text-muted-foreground">Jawaban diambil dari data penjualan 90 hari terakhir dan stok sekarang.</p>
                </div>
                <Button variant="ghost" onClick={clearChat} disabled={loading || messages.length === 0}>
                    <TrashIcon /> Hapus Percakapan
                </Button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
                {messages.length === 0 ? (
                    <div className="mx-auto flex max-w-xl flex-col items-center py-8 text-center">
                        <div className="grid size-16 place-items-center rounded-xl bg-kunyit/15 text-[#8a6210]">
                            <SparkleIcon size={32} />
                        </div>
                        <h3 className="mt-5 text-xl font-bold">Mau tanya apa hari ini?</h3>
                        <p className="mt-1 text-muted-foreground">Tanya pakai bahasa sehari-hari. Contohnya:</p>
                        <div className="mt-5 flex flex-wrap justify-center gap-2">
                            {suggestions.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => ask(item)}
                                    disabled={!ready || loading}
                                    className="rounded-full border bg-background px-4 py-2 text-sm hover:border-pinus hover:text-pinus disabled:opacity-50"
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <div className="grid gap-4">
                        {messages.map((message, index) => (
                            <div key={index} className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}>
                                <div className={cn(
                                    "max-w-[80%] rounded-2xl px-4 py-3 whitespace-pre-wrap",
                                    message.role === "user" ? "rounded-br-sm bg-pinus text-white" : "rounded-bl-sm border bg-background",
                                )}>
                                    {message.text}
                                </div>
                            </div>
                        ))}
                        {loading && (
                            <div className="flex items-center gap-2 text-muted-foreground">
                                <SpinnerIcon className="animate-spin" /> Asisten sedang membaca data...
                            </div>
                        )}
                        {error && (
                            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-cabai/20 bg-cabai/5 px-4 py-3 text-cabai">
                                <span className="flex-1">{error}</span>
                                <Button size="sm" variant="outline" onClick={() => send(messages)}>
                                    <ArrowClockwiseIcon /> Coba Lagi
                                </Button>
                            </div>
                        )}
                        {/* pertanyaan terakhir belum dijawab, contoh halaman keburu dimuat ulang */}
                        {!loading && !error && ready && messages[messages.length - 1].role === "user" && (
                            <div className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-muted-foreground">
                                <span className="flex-1">Pertanyaan terakhir belum dijawab.</span>
                                <Button size="sm" variant="outline" onClick={() => send(messages)}>
                                    <ArrowClockwiseIcon /> Kirim Ulang
                                </Button>
                            </div>
                        )}
                    </div>
                )}
                <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSubmit} className="flex items-end gap-3 border-t p-4">
                <Textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    maxLength={2000}
                    rows={1}
                    disabled={!ready}
                    placeholder={ready ? "Tulis pertanyaan, tekan Enter untuk kirim" : "Isi GEMINI_API_KEY di .env backend dulu"}
                    className="max-h-40 min-h-11 resize-none text-base"
                    aria-label="Pertanyaan untuk asisten"
                />
                <Button type="submit" className="h-11 px-5" disabled={!ready || loading || !text.trim()}>
                    {loading ? <SpinnerIcon className="animate-spin" /> : <PaperPlaneRightIcon />} Kirim
                </Button>
            </form>
        </section>
    );
}
