"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmDelete, notifyError } from "@/lib/alerts";
import { getManagedHighlights, previewMedia, saveHighlights, updateMedia, type ManagedHighlight, type Slot } from "@/lib/api/homepage";
import { QK } from "@/lib/query-keys";

function PrivatePreview({ id, slot }: { id: number; slot: Slot }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    previewMedia(id, slot).then(blob => {
      if (active) {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, slot]);
  if (error) return <p role="alert">No se pudo cargar la vista previa.</p>;
  if (!url) return <p role="status">Cargando vista previaâ€¦</p>;
  return slot.endsWith("-video")
    ? <iframe key={url} src="/vista-previa-video-servicio.html" title="Vista previa de la animación"
        sandbox="allow-same-origin" style={{ width: "100%", height: 200, border: 0 }}
        onLoad={event => {
          const video = event.currentTarget.contentDocument?.querySelector("video");
          if (video) video.src = url;
        }} />
    : <Image src={url} alt="Vista previa del pÃ³ster" unoptimized width={240} height={160} style={{ objectFit: "contain", maxWidth: "100%" }} />;
}

function MediaEditor({ item }: { item: ManagedHighlight }) {
  const [preview, setPreview] = useState<Slot | null>(null);
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ slot, file }: { slot: Slot; file?: File }) => updateMedia(item.id, slot, file),
    onSuccess: updated => {
      setPreview(null);
      client.setQueryData<ManagedHighlight[]>(QK.managedHighlights(), rows => rows?.map(row => row.id === updated.id ? updated : row));
      void client.invalidateQueries({ queryKey: QK.highlights() });
    },
    onError: err => notifyError("No se pudo actualizar el medio", err.message),
  });
  return <div className="marketing-grid marketing-grid--two">
    {(["light", "dark"] as const).map(theme => <fieldset key={theme} disabled={mutation.isPending} className="panel page-stack">
      <legend>Tema {theme === "light" ? "claro" : "oscuro"}</legend>
      {(["image", "video"] as const).map(kind => {
        const video = kind === "video";
        const slot: Slot = `${theme}-${kind}`;
        const label = video ? "AnimaciÃ³n" : "PÃ³ster";
        const limit = video ? 12 : 4;
        return <div key={kind} className="page-stack">
          <label>{label} Â· {video ? "MP4 o WebM" : "PNG, JPEG o WebP"} Â· hasta {limit} MB
            <input type="file" accept={video ? "video/mp4,video/webm" : "image/jpeg,image/png,image/webp"}
              disabled={video && !item.media[`${theme}-image`]} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > limit * 1024 * 1024) {
                  notifyError("El archivo supera el lÃ­mite", `El mÃ¡ximo es de ${limit} MB.`);
                  return;
                }
                mutation.mutate({ slot, file });
              }} />
          </label>
          {item.media[slot] && <div className="hero-actions">
            <button type="button" className="button button-secondary" onClick={() => setPreview(preview === slot ? null : slot)}>
              {preview === slot ? "Cerrar vista previa" : "Vista previa"}
            </button>
            <button type="button" className="button button-ghost" disabled={!video && !!item.media[`${theme}-video`]} onClick={async () => {
              if (await confirmDelete({ title: `Â¿Retirar el medio de ${item.title}?`, text: `${label} del tema ${theme === "light" ? "claro" : "oscuro"}.` })) mutation.mutate({ slot });
            }}>Retirar medio</button>
          </div>}
          {preview === slot && item.media[slot] && <PrivatePreview key={slot} id={item.id} slot={slot} />}
        </div>;
      })}
    </fieldset>)}
  </div>;
}

export function HomepageManager() {
  const client = useQueryClient();
  const key = QK.managedHighlights();
  const { data = [], isPending, isError, refetch } = useQuery({ queryKey: key, queryFn: getManagedHighlights });
  const [editing, setEditing] = useState<number | null>(null);
  const selection = useMutation({
    mutationFn: saveHighlights,
    onSuccess: rows => {
      client.setQueryData(key, rows);
      void client.invalidateQueries({ queryKey: QK.highlights() });
    },
    onError: err => {
      notifyError("No se pudo actualizar la portada", err.message);
      void refetch();
    },
  });
  const selected = data.filter(row => row.position !== null).sort((a, b) => a.position! - b.position!);
  const available = data.filter(row => row.position === null && row.active && row.is_public);
  const ids = selected.map(row => row.id);
  const eligibleIds = selected.filter(row => row.active && row.is_public).map(row => row.id);
  const save = (next: number[]) => selection.mutate({ ids: next, expected: ids });
  const current = data.find(row => row.id === editing);
  function move(id: number, delta: number) {
    const ordered = [...ids];
    const index = ordered.indexOf(id);
    const neighbor = ordered.indexOf(eligibleIds[eligibleIds.indexOf(id) + delta]);
    [ordered[index], ordered[neighbor]] = [ordered[neighbor], ordered[index]];
    save(ordered);
  }
  return <section className="panel page-stack" aria-labelledby="homepage-manager">
    <h3 id="homepage-manager">Portada</h3>
    {isPending ? <p role="status">Cargando selecciÃ³nâ€¦</p> : isError ? <p role="alert">No se pudo cargar la portada. <button onClick={() => void refetch()}>Reintentar</button></p> : <>
      <label>AÃ±adir servicio a la portada
        <select value="" disabled={selection.isPending || !available.length || ids.length >= 50}
          onChange={event => save([...ids, Number(event.target.value)])}>
          <option value="">Seleccionar servicio pÃºblico y activo</option>
          {available.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
        </select>
      </label>
      {selected.length === 0 && <p>AÃºn no hay servicios seleccionados.</p>}
      <ol className="page-stack">
        {selected.map(row => <li key={row.id}>
          <strong>{row.title}</strong> {(!row.active || !row.is_public) && "Â· Fuera de publicaciÃ³n"}
          <div className="hero-actions">
            <button className="button button-secondary" disabled={selection.isPending || eligibleIds.indexOf(row.id) <= 0} onClick={() => move(row.id, -1)}>Subir</button>
            <button className="button button-secondary" disabled={selection.isPending || !eligibleIds.includes(row.id) || eligibleIds.at(-1) === row.id} onClick={() => move(row.id, 1)}>Bajar</button>
            <button className="button button-ghost" disabled={selection.isPending} onClick={() => {
              if (editing === row.id) setEditing(null);
              save(ids.filter(id => id !== row.id));
            }}>Retirar de portada</button>
          </div>
        </li>)}
      </ol>
      <label>Configurar medios del servicio
        <select value={editing ?? ""} onChange={event => setEditing(Number(event.target.value) || null)}>
          <option value="">Elegir servicio</option>
          {data.map(row => <option value={row.id} key={row.id}>{row.title}</option>)}
        </select>
      </label>
      {current && <MediaEditor key={current.id} item={current} />}
    </>}
  </section>;
}
