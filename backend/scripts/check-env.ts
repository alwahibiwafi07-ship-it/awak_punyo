//dijalankan paling awal waktu build di vercel: berhenti kalau env var wajib belum benar
//yang dicetak cuma nama variabelnya, jangan pernah cetak nilainya karena log build bisa dibaca orang lain
import "dotenv/config";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"];
const problems: string[] = [];

function checkDatabaseUrl(name: string) {
    const value = process.env[name]?.trim();
    if (!value) return;

    let url: URL;
    try {
        url = new URL(value);
    } catch {
        problems.push(`${name}: formatnya salah, harus diawali postgresql:// dan tanpa tanda kutip`);
        return;
    }

    if (!["postgres:", "postgresql:"].includes(url.protocol)) {
        problems.push(`${name}: formatnya salah, harus diawali postgres:// atau postgresql://`);
    } else if (LOCAL_HOSTS.includes(url.hostname)) {
        problems.push(`${name}: masih mengarah ke database di laptop (localhost). Hapus variabel ini, lalu hubungkan database lewat tab Storage`);
    }
}

if (!process.env.DATABASE_URL?.trim()) {
    problems.push("DATABASE_URL: kosong. Hubungkan database lewat tab Storage, nanti terisi otomatis");
}
//yang dipakai migrate dan server ikut dicek, siapa tau ada yang diisi manual
for (const name of ["DATABASE_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING", "DATABASE_URL_POOLED"]) {
    checkDatabaseUrl(name);
}

for (const name of ["SEED_ADMIN_PASSWORD", "JWT_SECRET", "CRON_SECRET"]) {
    if (!process.env[name]?.trim()) problems.push(`${name}: kosong, isi di Settings > Environment Variables`);
}

if (problems.length > 0) {
    console.error("\nBuild dihentikan, Environment Variables di Vercel belum lengkap:");
    for (const problem of problems) console.error(`- ${problem}`);
    console.error("\nSesudah diperbaiki, buka Deployments lalu klik Redeploy. Langkahnya ada di README bagian Deploy.\n");
    process.exit(1);
}

console.log("Environment Variables lengkap.");
