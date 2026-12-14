//pintu masuk backend di vercel: semua request /api/... diarahkan ke sini (lihat vercel.json)
//dist/app.mjs dibuat waktu build (npm run build:vercel di folder backend)
import app from "../backend/dist/app.mjs";

export default app;
