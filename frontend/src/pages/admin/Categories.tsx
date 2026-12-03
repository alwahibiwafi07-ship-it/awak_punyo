import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  InfoIcon,
  PencilSimpleIcon,
  PlusIcon,
  SpinnerIcon,
  TagIcon,
  TrashIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Field, FormAlert } from "@/components/shared/Field";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  SkeletonRows,
} from "@/components/shared/States";
import {
  createCategory,
  deleteCategory,
  getCategories,
  moveCategoryMenus,
  updateCategory,
} from "@/api/categories";
import { getMenus, updateMenu } from "@/api/menus";
import { errorMessage, fieldErrors, statusCode } from "@/api/client";
import { useFetch } from "@/lib/useFetch";
import type { Category, Menu } from "@/lib/types";

export default function Categories() {
  const { data, loading, error, reload } = useFetch(getCategories, []);
  const [form, setForm] = useState<{
    mode: "create" | "edit";
    category?: Category;
  } | null>(null);
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [blocked, setBlocked] = useState<{
    category: Category;
    menus: Menu[];
  } | null>(null);
  const [targetId, setTargetId] = useState("");

  //menu yang diarsip juga ikut dihitung, karena masih nyambung ke kategori ini
  //kalau masih ada menu, tawarkan pindahkan semua menunya lalu hapus
  async function askDelete(category: Category) {
    try {
      const menus = await getMenus({
        categoryId: category.id,
        includeArchived: true,
      });
      if (menus.length === 0) {
        setToDelete(category);
        return;
      }
      setTargetId("");
      setBlocked({ category, menus });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function moveAndDelete() {
    if (!blocked || !targetId) return;
    setDeleting(true);
    try {
      const moved = await moveCategoryMenus(blocked.category.id, targetId);
      await deleteCategory(blocked.category.id);
      toast.success(`${moved.message}. Kategori ${blocked.category.name} dihapus`);
      setBlocked(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
      reload();
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteCategory(toDelete.id);
      toast.success(`Kategori ${toDelete.name} dihapus`);
      setToDelete(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Kategori"
        description="Pengelompokan menu di layar kasir. Urutan pertama menjadi tab awal kasir."
        action={
          <Button
            className="h-11 px-5 text-base"
            onClick={() => setForm({ mode: "create" })}
          >
            <PlusIcon /> Tambah Kategori
          </Button>
        }
      />

      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader className="bg-lembut">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-24 px-5 text-xs tracking-widest uppercase">
                Urutan
              </TableHead>
              <TableHead className="text-xs tracking-widest uppercase">
                Nama kategori
              </TableHead>
              <TableHead className="text-xs tracking-widest uppercase">
                Kode
              </TableHead>
              <TableHead className="text-right text-xs tracking-widest uppercase">
                Jumlah menu
              </TableHead>
              <TableHead className="w-32 text-center text-xs tracking-widest uppercase">
                Aksi
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && <SkeletonRows rows={5} cols={5} />}
            {!loading &&
              data?.map((category, index) => (
                <TableRow key={category.id} className="h-16">
                  {/* nomor urut dari posisi, jadi selalu 1, 2, 3 tanpa kembar */}
                  <TableCell className="angka px-5 font-semibold">
                    {index + 1}
                  </TableCell>
                  <TableCell className="text-base">
                    {category.name}
                    {index === 0 && (
                      <span className="ml-3 rounded-full bg-daun/10 px-2.5 py-0.5 text-xs font-semibold text-daun">
                        ● Tab awal kasir
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <span className="angka rounded bg-lembut px-2 py-1 text-xs font-semibold">
                      {category.code}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="angka font-semibold">
                      {category._count?.menus ?? 0}
                    </span>{" "}
                    menu
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Ubah ${category.name}`}
                        onClick={() => setForm({ mode: "edit", category })}
                      >
                        <PencilSimpleIcon size={20} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Hapus ${category.name}`}
                        className="hover:text-cabai"
                        onClick={() => askDelete(category)}
                      >
                        <TrashIcon size={20} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
        {!loading && error && <ErrorState message={error} onRetry={reload} />}
        {!loading && !error && data?.length === 0 && (
          <EmptyState
            icon={TagIcon}
            title="Belum ada kategori"
            description="Buat kategori dulu sebelum menambah menu."
          />
        )}
        {!loading && !error && !!data?.length && (
          <div className="flex justify-end border-t bg-lembut px-5 py-3 text-sm">
            <span className="angka">
              Total: <b>{data.length}</b> kategori
            </span>
          </div>
        )}
      </div>

      <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
        <InfoIcon size={18} /> Kode dipakai untuk membuat kode menu otomatis,
        contoh{" "}
        <code className="angka rounded bg-lembut px-1.5 py-0.5 text-foreground">
          LK-001
        </code>
        .
      </p>

      {form && (
        <CategoryFormDialog
          mode={form.mode}
          category={form.category}
          onClose={() => setForm(null)}
          categories={data ?? []}
          onMenusMoved={reload}
          onSaved={() => {
            setForm(null);
            reload();
          }}
        />
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        icon={TrashIcon}
        title={`Hapus kategori ${toDelete?.name ?? ""}?`}
        description="Kategori ini tidak punya menu, jadi aman untuk dihapus."
        confirmLabel="Ya, Hapus"
        onConfirm={confirmDelete}
        loading={deleting}
      />

      <Dialog
        open={!!blocked}
        onOpenChange={(open) => !open && setBlocked(null)}
      >
        <DialogContent
          showCloseButton={false}
          className="max-w-md p-7 text-center"
        >
          <div className="mx-auto grid size-16 place-items-center rounded-xl bg-kunyit/15 text-[#8a6210]">
            <WarningIcon size={30} />
          </div>
          <DialogTitle className="text-2xl">
            Pindahkan menunya dulu
          </DialogTitle>
          <DialogDescription className="text-base">
            <b className="text-foreground">{blocked?.category.name}</b> masih
            dipakai {blocked?.menus.length} menu. Pilih kategori tujuan, semua
            menu dipindahkan ke sana lalu kategori ini dihapus.
          </DialogDescription>
          {!!blocked?.menus.length && (
            <div className="rounded-lg bg-lembut p-4 text-left">
              <div className="mb-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
                Menu terhubung
              </div>
              <div className="flex flex-wrap gap-2">
                {blocked.menus.map((menu) => (
                  <span
                    key={menu.id}
                    className="rounded bg-card px-2 py-1 text-sm"
                  >
                    ● {menu.name}
                    {menu.archivedAt && (
                      <span className="text-muted-foreground"> (diarsipkan)</span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}
          <Select value={targetId} onValueChange={setTargetId}>
            <SelectTrigger className="h-11! w-full" aria-label="Kategori tujuan">
              <SelectValue placeholder="Pilih kategori tujuan" />
            </SelectTrigger>
            <SelectContent>
              {data
                ?.filter((category) => category.id !== blocked?.category.id)
                .map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name} ({category.code})
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <Button
              variant="secondary"
              className="h-11 text-base"
              onClick={() => setBlocked(null)}
              disabled={deleting}
            >
              Batal
            </Button>
            <Button
              className="h-11 bg-cabai text-base hover:bg-cabai/90"
              disabled={!targetId || deleting}
              onClick={moveAndDelete}
            >
              {deleting && <SpinnerIcon className="animate-spin" />} Pindahkan
              & Hapus
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CategoryFormDialog({
  mode,
  category,
  categories,
  onClose,
  onSaved,
  onMenusMoved,
}: {
  mode: "create" | "edit";
  category?: Category;
  categories: Category[];
  onClose: () => void;
  onSaved: () => void;
  onMenusMoved: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [code, setCode] = useState(category?.code ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState("");
  const [saving, setSaving] = useState(false);

  //aturan sama dengan schema zod di backend/routes/categories.ts
  function validate() {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Nama kategori wajib diisi";
    else if (name.trim().length > 50) next.name = "Nama maksimal 50 karakter";
    if (mode === "create" && !/^[A-Z]{2,4}$/.test(code))
      next.code = "Kode harus 2–4 huruf, contoh: LK";
    return next;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setAlert("");
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) {
      setAlert(`Ada ${Object.keys(next).length} isian yang perlu diperbaiki.`);
      return;
    }

    setSaving(true);
    try {
      //urutan diatur server, kategori baru otomatis paling akhir
      if (mode === "create") {
        await createCategory({ code, name: name.trim() });
        toast.success(`Kategori ${name.trim()} ditambahkan`);
      } else if (category) {
        await updateCategory(category.id, { name: name.trim() });
        toast.success("Perubahan kategori disimpan");
      }
      onSaved();
    } catch (err) {
      //kode atau nama dobel dari server dibalas 409
      if (statusCode(err) === 409) {
        const message = errorMessage(err);
        setErrors(message.startsWith("Kode") ? { code: message } : { name: message });
      } else setErrors(fieldErrors(err));
      setAlert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg p-0">
        <form onSubmit={handleSubmit} noValidate>
          <DialogHeader className="p-6 pb-2">
            <DialogTitle className="text-2xl">
              {mode === "create" ? "Tambah Kategori" : "Ubah Kategori"}
            </DialogTitle>
            <DialogDescription>
              Kelompok menu untuk tab di layar kasir.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 p-6">
            <FormAlert message={alert} />
            <Field
              id="cat-name"
              label="Nama kategori"
              required
              error={errors.name}
              aside={
                <span className="angka text-xs text-muted-foreground">
                  {name.length}/50
                </span>
              }
            >
              <Input
                id="cat-name"
                value={name}
                maxLength={50}
                placeholder="Contoh: Camilan"
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!errors.name}
                className="h-11"
              />
            </Field>
            <Field
              id="cat-code"
              label="Kode kategori"
              required={mode === "create"}
              error={errors.code}
              hint={
                mode === "create"
                  ? "2 sampai 4 huruf kapital, tidak boleh sama dengan kategori lain. Tidak bisa diubah setelah disimpan."
                  : "Kode tidak bisa diubah karena dipakai di kode menu."
              }
            >
              <Input
                id="cat-code"
                value={code}
                maxLength={4}
                placeholder="Contoh: CM"
                disabled={mode === "edit"}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))
                }
                aria-invalid={!!errors.code}
                className="angka h-11 tracking-widest"
              />
            </Field>
            {mode === "edit" && category && (
              <LinkedMenus
                category={category}
                categories={categories}
                onMoved={onMenusMoved}
              />
            )}
          </div>
          {/* mx-0 mb-0: bawaan DialogFooter -mx-4 -mb-4, padahal DialogContent di sini p-0, jadi melebar keluar */}
          <DialogFooter className="mx-0 mb-0 border-t bg-lembut p-5">
            <Button
              type="button"
              variant="outline"
              className="h-11 px-5"
              onClick={onClose}
            >
              Batal
            </Button>
            <Button type="submit" className="h-11 px-5" disabled={saving}>
              {saving && <SpinnerIcon className="animate-spin" />} Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

//daftar menu di kategori ini, bisa langsung dipindah ke kategori lain satu per satu
//jadi kalau mau hapus kategori, menunya tidak perlu diedit dari halaman Menu
function LinkedMenus({
  category,
  categories,
  onMoved,
}: {
  category: Category;
  categories: Category[];
  onMoved: () => void;
}) {
  const menus = useFetch(
    () => getMenus({ categoryId: category.id, includeArchived: true }),
    [category.id],
  );
  const [moving, setMoving] = useState<string | null>(null);
  const others = categories.filter((item) => item.id !== category.id);

  async function move(menu: Menu, targetId: string) {
    const target = others.find((item) => item.id === targetId);
    setMoving(menu.id);
    try {
      await updateMenu(menu.id, { categoryId: targetId });
      toast.success(`${menu.name} dipindah ke ${target?.name ?? "kategori lain"}`);
      menus.reload();
      onMoved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMoving(null);
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">Menu di kategori ini</span>
        <span className="angka text-xs text-muted-foreground">
          {menus.data?.length ?? 0} menu
        </span>
      </div>
      {menus.loading && !menus.data && (
        <p className="text-sm text-muted-foreground">Memuat menu...</p>
      )}
      {menus.error && <p className="text-sm text-cabai">{menus.error}</p>}
      {menus.data?.length === 0 && (
        <p className="rounded-lg bg-lembut px-4 py-3 text-sm text-muted-foreground">
          Belum ada menu. Kategori ini bisa langsung dihapus.
        </p>
      )}
      {!!menus.data?.length && (
        <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
          {menus.data.map((menu) => (
            <div key={menu.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{menu.name}</div>
                <div className="angka text-xs text-muted-foreground">
                  {menu.code}
                  {menu.archivedAt && " · diarsipkan"}
                </div>
              </div>
              <Select
                value=""
                onValueChange={(value) => move(menu, value)}
                disabled={!!moving || others.length === 0}
              >
                <SelectTrigger
                  className="h-9! w-40"
                  aria-label={`Pindahkan ${menu.name}`}
                >
                  <SelectValue
                    placeholder={moving === menu.id ? "Memindah..." : "Pindah ke..."}
                  />
                </SelectTrigger>
                <SelectContent>
                  {others.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Kode menu tidak ikut berubah walaupun kategorinya dipindah.
      </p>
    </div>
  );
}
