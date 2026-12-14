import { zodResolver } from "@hookform/resolvers/zod";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Modal } from "@/components/ui/modal";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { getMisMenus } from "@/lib/api";
import {
  type AreaItem, type ProductInput, type ProductItem,
  createProduct, getAreas, getProductsForManagement, updateProduct,
} from "@/lib/api/projects";
import { QK } from "@/lib/query-keys";

const fields = z.object({
  name: z.string().trim().min(2, "Ingresa al menos 2 caracteres.").max(140, "Usa como máximo 140 caracteres."),
  area: z.string().regex(/^(?:[1-9]\d*)?$/, "Elige un área de la lista."),
  summary: z.string().trim().max(255, "Usa como máximo 255 caracteres."),
});

const columns = "!grid-cols-[minmax(0,2fr)_minmax(0,1fr)_90px_200px] max-[900px]:!grid-cols-1";
const settingsPath = "/dashboard/settings";
const productKey = QK.productsManagement();

type Props = {
  role: string;
  toggling: boolean;
  onToggle: (id: number, name: string, isActive: boolean) => void;
};

export function ProductSettings({ role, toggling, onToggle }: Props) {
  const [editor, setEditor] = useState<ProductItem | "new" | null>(null);
  const admin = role === "admin" || role === "super_admin";
  const menus = useQuery({ queryKey: QK.navMe(), queryFn: getMisMenus, enabled: admin, retry: false });
  const allowed = admin && menus.isSuccess && menus.data.role === role
    && menus.data.staff?.includes(settingsPath) === true && !menus.data.blocked.includes(settingsPath);
  const products = useQuery({
    queryKey: productKey, queryFn: getProductsForManagement, enabled: allowed, retry: false,
  });
  const areas = useQuery({ queryKey: QK.areas(), queryFn: getAreas, enabled: allowed, retry: false });
  const busy = useIsMutating({ mutationKey: productKey }) > 0 || toggling;

  if (admin && menus.isPending) return <p role="status">Verificando acceso a Productos…</p>;
  if (admin && menus.isError) return (
    <div className="state-panel" role="alert">
      No se pudo verificar el acceso a Productos.
      <button className="button button-ghost" type="button" onClick={() => void menus.refetch()}>Reintentar</button>
    </div>
  );
  if (!allowed) return <p role="alert">No tienes acceso a este catálogo.</p>;
  if (products.isPending) return <p role="status">Cargando productos…</p>;
  if (products.isError && !editor) return (
    <div className="state-panel" role="alert">
      No se pudieron cargar los productos.
      <button className="button button-ghost" type="button" onClick={() => void products.refetch()}>Reintentar</button>
    </div>
  );

  const activeAreas = areas.isSuccess ? areas.data.filter(area => area.is_active) : [];
  return (
    <>
      <div className="panel-head flex-wrap gap-2">
        <h3>Productos</h3>
        <button className="button button-primary" type="button" disabled={busy} onClick={() => setEditor("new")}>
          <Plus size={16} aria-hidden="true" /> Nuevo producto
        </button>
      </div>
      {areas.isError && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="alert">
          No se pudieron cargar las áreas.
          <button className="button button-ghost" type="button" onClick={() => void areas.refetch()}>Reintentar</button>
        </div>
      )}
      {products.isSuccess && (!products.data.length ? <div className="empty-state">Aún no hay productos.</div> : (
        <div className="table-like">
          <div className={"table-row table-head max-[900px]:!hidden " + columns}>
            <span>Producto</span><span>Área</span><span>Estado</span><span>Acciones</span>
          </div>
          {products.data.map(item => (
            <div key={item.id} className={"table-row items-center " + columns}>
              <div className="grid gap-1 [overflow-wrap:anywhere]">
                <strong>{item.name}</strong>
                {item.summary && <span className="muted-small">{item.summary}</span>}
              </div>
              <span>
                <span className="min-[901px]:hidden">Área · </span>
                {!item.area_id ? "Sin área" : areas.isPending ? "Cargando…" :
                  activeAreas.find(area => area.id === item.area_id)?.name ?? "Área no disponible"}
              </span>
              <span className={"badge justify-self-start " + (item.is_active ? "badge-active" : "badge-archived")}>
                {item.is_active ? "Activo" : "Inactivo"}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                <button className="button button-ghost button-sm" type="button" aria-label={"Editar " + item.name}
                  disabled={busy} onClick={() => setEditor(item)}>
                  <Pencil size={14} aria-hidden="true" /> Editar
                </button>
                <button
                  className={"button button-sm " + (item.is_active ? "button-ghost" : "button-success")}
                  type="button" aria-label={(item.is_active ? "Desactivar " : "Activar ") + item.name}
                  disabled={busy} onClick={() => onToggle(item.id, item.name, item.is_active)}
                >
                  {item.is_active ? "Desactivar" : "Activar"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ))}
      {editor && (
        <ProductEditor
          product={editor === "new" ? null : editor}
          areas={activeAreas} areaStatus={areas.status}
          retryAreas={() => void areas.refetch()}
          retryProducts={products.isError ? () => void products.refetch() : undefined}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}

type EditorProps = {
  product: ProductItem | null;
  areas: AreaItem[];
  areaStatus: "pending" | "success" | "error";
  retryAreas: () => void;
  retryProducts?: () => void;
  onClose: () => void;
};

function ProductEditor({ product, areas, areaStatus, retryAreas, retryProducts, onClose }: EditorProps) {
  const client = useQueryClient();
  const originalArea = product?.area_id?.toString() ?? "";
  const { control, register, handleSubmit, setError, formState: { errors, isDirty } } = useForm<z.infer<typeof fields>>({
    resolver: zodResolver(fields),
    defaultValues: { name: product?.name ?? "", area: originalArea, summary: product?.summary ?? "" },
  });
  // Mantener el valor visible aunque una recarga retire la opción elegida.
  const selectedArea = useWatch({ control, name: "area" });
  const missingArea = selectedArea !== "" && !areas.some(item => String(item.id) === selectedArea);
  const invalidSelection = missingArea && selectedArea !== originalArea;
  const areaError = invalidSelection && areaStatus === "success"
    ? "El área elegida ya no está disponible. Elige otra área o selecciona «Sin área»."
    : errors.area?.message;
  const save = useMutation({
    mutationKey: productKey,
    mutationFn: (input: { create: ProductInput } | { id: number; changes: Partial<ProductInput> }) =>
      "create" in input ? createProduct(input.create) : updateProduct(input.id, input.changes),
    onSuccess: async () => {
      // El prefijo incluye tanto los selectores de activos como /products/manage.
      await Promise.all([
        client.invalidateQueries({ queryKey: QK.products() }),
        client.invalidateQueries({ queryKey: QK.projectsPage() }),
      ]);
      onClose();
      notifySuccess(product ? "Producto actualizado" : "Producto creado");
    },
    onError: (error) => {
      const message = error.message && !error.message.includes("[object Object]")
        ? error.message : "Revisa los datos e inténtalo de nuevo.";
      notifyError("No se pudo guardar el producto", message);
    },
  });
  const saving = save.isPending;
  return (
    <Modal isOpen size="standard" title={product ? "Editar producto" : "Nuevo producto"}
      onClose={() => { if (!saving) onClose(); }}>
      <form className="entity-form" noValidate onSubmit={handleSubmit(({ name, area, summary }) => {
        if (retryProducts || client.isMutating({ mutationKey: productKey })) return;
        if (area !== originalArea && area && !areas.some(item => item.id === Number(area))) {
          setError("area", { message: "Elige un área activa." });
          return;
        }
        const areaId = area ? Number(area) : null;
        if (!product) {
          save.mutate({ create: { name, area_id: areaId, summary: summary || null } });
          return;
        }
        // Omitir datos sin cambios conserva el vínculo histórico con áreas retiradas.
        const changes: Partial<ProductInput> = {};
        if (name !== product.name) changes.name = name;
        if (areaId !== (product.area_id ?? null)) changes.area_id = areaId;
        if (summary !== (product.summary ?? "")) changes.summary = summary || null;
        if (!Object.keys(changes).length) {
          setError("root", { message: "No hay cambios para guardar." });
          return;
        }
        save.mutate({ id: product.id, changes });
      })}>
        {retryProducts && (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            No se pudo actualizar el catálogo. Vuelve a intentarlo antes de guardar.
            <button type="button" className="button button-ghost" onClick={retryProducts}>Reintentar productos</button>
          </div>
        )}
        <div className="form-field">
          <label htmlFor="product-name">Nombre del producto</label>
          <input id="product-name" type="text" autoFocus required maxLength={140} readOnly={saving}
            aria-invalid={!!errors.name} aria-describedby={errors.name ? "product-name-error" : undefined}
            {...register("name")} />
          {errors.name && <span className="form-error" role="alert" id="product-name-error">{errors.name.message}</span>}
          {product && <span className="muted-small [overflow-wrap:anywhere]">Identificador permanente · {product.slug}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="product-area">Área (opcional)</label>
          <select id="product-area" value={selectedArea} disabled={saving || areaStatus !== "success"} {...register("area")}
            aria-invalid={!!areaError} aria-describedby={areaError ? "product-area-error" : undefined}>
            <option value="">Sin área</option>
            {missingArea && (
              <option value={selectedArea} disabled>
                {invalidSelection ? "Área elegida no disponible" : "Área actual no disponible"}
              </option>
            )}
            {areas.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          {areaStatus === "pending" && <span role="status">Cargando áreas…</span>}
          {areaStatus === "error" && (
            <div role="alert" className="flex flex-wrap items-center gap-2">
              No se pudo cargar la lista de áreas.
              <button type="button" className="button button-ghost" disabled={saving} onClick={retryAreas}>Reintentar áreas</button>
            </div>
          )}
          {areaError && <span className="form-error" role="alert" id="product-area-error">{areaError}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="product-summary">Resumen (opcional)</label>
          <textarea id="product-summary" rows={3} maxLength={255} readOnly={saving} {...register("summary")}
            aria-invalid={!!errors.summary} aria-describedby={errors.summary ? "product-summary-error" : "product-summary-limit"} />
          <span className="muted-small" id="product-summary-limit">Máximo 255 caracteres.</span>
          {errors.summary && <span className="form-error" role="alert" id="product-summary-error">{errors.summary.message}</span>}
        </div>
        {errors.root && <span className="form-error" role="alert">{errors.root.message}</span>}
        <div className="form-actions flex flex-wrap justify-end gap-2">
          <button className="button button-ghost" type="button" disabled={saving} onClick={onClose}>Cancelar</button>
          <button className="button button-primary" type="submit"
            disabled={saving || !!retryProducts || invalidSelection || (!!product && !isDirty)} aria-busy={saving}>
            {saving ? "Guardando…" : product ? "Guardar cambios" : "Crear producto"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
