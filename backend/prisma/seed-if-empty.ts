//dijalankan tiap deploy online (render waktu server nyala, vercel waktu build): isi data contoh kalau database masih kosong
//kalau sudah ada isinya, tidak disentuh (seed.ts menghapus semua data, jadi jangan dijalankan dua kali)
import { prisma } from "../db.ts";

const users = await prisma.user.count();

//render otomatis mengisi RENDER, vercel mengisi VERCEL. di server online admin wajib punya password sendiri, bukan password demo
const online = process.env.RENDER || process.env.VERCEL || process.env.NODE_ENV === "production";
const adminPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
if (users === 0 && online && (!adminPassword || adminPassword === "password123")) {
    console.error("SEED_ADMIN_PASSWORD belum diisi atau masih password demo. Ganti di Environment Variables hosting lalu deploy ulang.");
    await prisma.$disconnect();
    process.exit(1);
}

if (users === 0) {
    console.log("Database masih kosong, isi data contoh...");
    await import("./seed.ts");
} else {
    console.log("Database sudah berisi data, seed dilewati.");
    await prisma.$disconnect();
}
