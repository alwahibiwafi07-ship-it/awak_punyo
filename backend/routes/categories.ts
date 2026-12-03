import { Router } from "express";
import {z} from "zod" ;
import {prisma} from "../db.ts";
import { HttpError } from "../lib/http-error.ts";
import { idParamSchema } from "../lib/validations.ts";
import { authenticateToken, requireRole } from "../middleware/auth.ts";

const router = Router();

router.use(authenticateToken);

const nameRule = z.string().trim().min(1, "Nama wajib diisi").max(50, "Nama maksimal 50 karakter");
//urutan tidak diisi manual lagi, kategori baru otomatis paling akhir
const createCategorySchema = z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, "Kode harus 2–4 huruf, contoh: LK"),
    name: nameRule,
});


const updateCategorySchema = z.strictObject({
    name: nameRule.optional(),
});


router.get("/", async (_req, res) => {
    const categories = await prisma.category.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: { _count: { select: { menus: { where: { archivedAt: null } } } } },
    });
    res.json(categories);
});


//nama tidak boleh kembar, huruf besar/kecil dianggap sama (Lauk Utama = lauk utama)
//exceptId dipakai waktu ubah, biar tidak bentrok dengan dirinya sendiri
async function checkNameAvailable(name: string, exceptId?: string) {
    const same = await prisma.category.findFirst({
        where: { name: { equals: name, mode: "insensitive" }, id: { not: exceptId } },
    });
    if (same) {
        throw new HttpError(409, `Nama ${name} sudah dipakai kategori lain (kode ${same.code})`);
    }
}

router.post("/", requireRole("ADMIN"), async (req, res) => {
    const data = createCategorySchema.parse(req.body);
    const existing = await prisma.category.findUnique({ where: { code: data.code} });

    if (existing) {
        throw new HttpError(409, `Kode ${data.code} sudah dipakai kategori lain`);
    }

    await checkNameAvailable(data.name);

    //kategori baru selalu ditaruh paling akhir
    const result = await prisma.category.aggregate({ _max: {sortOrder: true } });
    const sortOrder = (result._max.sortOrder ?? 0) + 1;

    const category = await prisma.category.create({ data: { ...data, sortOrder} });

    res.status(201).json(category);
});

router.patch("/:id", requireRole("ADMIN"), async (req, res) => {
    const {id} = idParamSchema.parse(req.params);
    const data = updateCategorySchema.parse(req.body);

    if (data.name) {
        await checkNameAvailable(data.name, id);
    }

    const category = await prisma.category.update({ where: {id}, data });
    res.json(category);
});
const moveMenusSchema = z.strictObject({
    targetCategoryId: z.uuid("ID kategori tujuan tidak valid"),
});

//pindahkan SEMUA menu (termasuk yang diarsip) ke kategori lain
//dipakai sebelum hapus kategori, jadi menunya tidak perlu diedit satu per satu
//kode menu tidak berubah, sama seperti waktu ganti kategori lewat ubah menu
router.post("/:id/move-menus", requireRole("ADMIN"), async (req, res) => {
    const {id} = idParamSchema.parse(req.params);
    const {targetCategoryId} = moveMenusSchema.parse(req.body);

    if (targetCategoryId === id) {
        throw new HttpError(400, "Kategori tujuan harus berbeda");
    }

    const [from, target] = await Promise.all([
        prisma.category.findUnique({ where: {id} }),
        prisma.category.findUnique({ where: {id: targetCategoryId} }),
    ]);
    if (!from || !target) {
        throw new HttpError(404, "Kategori tidak ditemukan");
    }

    const result = await prisma.menu.updateMany({
        where: {categoryId: id},
        data: {categoryId: targetCategoryId},
    });
    res.json({message: `${result.count} menu dipindahkan dari ${from.name} ke ${target.name}`, count: result.count});
});

router.delete("/:id", requireRole("ADMIN"), async (req, res) => {
    const {id} = idParamSchema.parse(req.params);


    //menu yang diarsip juga masih nyambung ke kategori ini (riwayat transaksinya butuh),
    //jadi semua menu harus dipindah dulu lewat /:id/move-menus
    const menuCount = await prisma.menu.count({ where: { categoryId: id } });
    if (menuCount > 0) {
        throw new HttpError(409, `Kategori masih dipakai ${menuCount} menu (termasuk yang diarsipkan). Pindahkan menunya ke kategori lain dulu.`);
    }

    await prisma.category.delete({ where: { id } });
    res.json({ message: "Kategori berhasil dihapus"})
});

// router.get("/posts", middleware, deletePost());

export default router;



// router > controller > service (bisnis logic)

// service / controller 