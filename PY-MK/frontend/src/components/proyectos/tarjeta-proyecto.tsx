import Image from "next/image";
import Link from "next/link";
import { Building2, CalendarDays, Eye, FolderKanban, LockKeyhole, Pencil, Trash2, Users, Wallet } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";

import { ChipLinea } from "@/components/dashboard/chip-linea";
import type { ProjectItem, ProjectMemberItem } from "@/lib/api";
import { getProjectStatusLabel } from "@/lib/labels";
import type { Linea } from "@/lib/modo";
import { getStatusBadgeClass } from "@/lib/role-utils";

import styles from "./tarjeta-proyecto.module.css";

export const ESTADOS_PROYECTO = [
  { value: "planning", label: "Planificación" },
  { value: "active", label: "Activo" },
  { value: "paused", label: "En pausa" },
  { value: "completed", label: "Completado" },
] as const;

export function fechaCorta(valor?: string | null) {
  return valor ? valor.slice(0, 10).split("-").reverse().join("/") : null;
}

export function Iniciales({ persona }: { persona: ProjectMemberItem }) {
  const nombre = persona.user_name || `U${persona.user_id}`;
  return <Avatar name={nombre} size="sm" />;
}

type Props = {
  proyecto: ProjectItem;
  cliente: string;
  familia: Linea | null;
  etiquetas: string[];
  equipo?: ProjectMemberItem[];
  /** Admin: edita y cambia el estado. */
  edita: boolean;
  /** Lleva su línea: además gestiona el equipo. */
  gestiona: boolean;
  elimina: boolean;
  onVer: () => void;
  onEditar: () => void;
  onEquipo: () => void;
  onEliminar: () => void;
  onEstado: (estado: string) => void;
};

export function TarjetaProyecto({
  proyecto: p, cliente, familia, etiquetas, equipo, edita, gestiona, elimina, onVer, onEditar, onEquipo, onEliminar, onEstado,
}: Props) {
  const estado = (p.status ?? "").toLowerCase();
  const inicio = fechaCorta(p.start_date);
  const fin = fechaCorta(p.end_date);
  return (
    <article className={styles.tarjeta} data-estado={estado}>
      <div className={styles.cabecera}>
        <span className={styles.icono} aria-hidden="true"><FolderKanban size={20} /></span>
        <div style={{ minWidth: 0 }}>
          <h4 className={styles.titulo}><Link href={`/dashboard/projects/${p.id}`}>{p.name}</Link></h4>
          <p className={styles.cliente}><Building2 size={14} aria-hidden="true" />{cliente}</p>
        </div>
        {/* Decorativo: que el proyecto es de Ninja Tech ya lo dice estar en
            esta pantalla, así que leerlo en voz alta en cada tarjeta sería
            repetir lo mismo una vez por proyecto. */}
        <span className={styles.marca} aria-hidden="true">
          <Image src="/brand/icono-cabeza.webp" alt="" width={24} height={24} />
        </span>
      </div>
      <div className={styles.chips}>
        {edita && p.admin_summary != null && <span className={styles.privateTeam}><LockKeyhole size={13} aria-hidden="true" /> Solo equipo</span>}
        {edita ? null : <span className={`badge ${getStatusBadgeClass(p.status)}`}>{getProjectStatusLabel(p.status)}</span>}
        {p.line_name ? <span className="tag">{p.line_name}</span> : <ChipLinea linea={familia} />}
      </div>
      {etiquetas.length > 0 && <details className={styles.specs}>
        <summary>Ficha técnica</summary>
        <ul>{etiquetas.map((x) => <li key={x}>{x}</li>)}</ul>
      </details>}
      <p className={styles.descripcion}>{p.description || "Sin descripción"}</p>
      <div className={styles.datos}>
        <span className={styles.dato}>
          <CalendarDays size={14} aria-hidden="true" />
          {inicio || fin ? `${inicio ?? "Inicio por completar"} a ${fin ?? "fin por completar"}` : "Fechas por completar"}
        </span>
        {p.budget_label && <span className={styles.dato}><Wallet size={14} aria-hidden="true" />{p.budget_label}</span>}
      </div>
      {equipo?.length ? (
        <div className={styles.equipo}>
          {equipo.slice(0, 4).map((m) => <Iniciales key={m.id} persona={m} />)}
          <span className={styles.cuantos}>{equipo.length === 1 ? "1 persona" : `${equipo.length} personas`}</span>
        </div>
      ) : edita && equipo ? <p className={styles.dato}><Users size={14} aria-hidden="true" />Sin equipo asignado</p> : null}
      <div className={styles.pie}>
        {edita ? (
          <select className={styles.estado} aria-label={`Estado de ${p.name}`} value={estado} onChange={(e) => onEstado(e.target.value)}>
            {ESTADOS_PROYECTO.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
        ) : <span />}
        <div className={styles.acciones}>
          <button type="button" className={styles.accion} onClick={onVer} title="Ver" aria-label={`Ver ${p.name}`}>
            <Eye size={18} aria-hidden="true" />
          </button>
          {edita ? (
            <button type="button" className={styles.accion} onClick={onEditar} title="Editar" aria-label={`Editar ${p.name}`}>
              <Pencil size={18} aria-hidden="true" />
            </button>
          ) : null}
          {gestiona ? (
            <button type="button" className={styles.accion} onClick={onEquipo} title="Equipo" aria-label={`Equipo de ${p.name}`}>
              <Users size={18} aria-hidden="true" />
            </button>
          ) : null}
          {elimina ? (
            <button type="button" className={`${styles.accion} ${styles.peligro}`} onClick={onEliminar} title="Eliminar" aria-label={`Eliminar ${p.name}`}>
              <Trash2 size={18} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
