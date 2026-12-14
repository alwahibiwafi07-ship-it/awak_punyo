//dijalankan tiap server online nyala: isi data contoh kalau database masih kosong
//kalau sudah ada isinya, tidak disentuh (seed.ts menghapus semua data, jadi jangan dijalankan dua kali)
import { prisma } from "../db.ts";

const users = await prisma.user.count();

//render otomatis mengisi RENDER=true, di server online admin wajib punya password sendiri
if (users === 0 && process.env.RENDER && !process.env.SEED_ADMIN_PASSWORD) {
    console.error("SEED_ADMIN_PASSWORD belum diisi di Render (Environment). Isi dulu lalu deploy ulang.");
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
