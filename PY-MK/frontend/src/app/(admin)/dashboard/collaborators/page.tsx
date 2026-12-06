"use client";

import type { CSSProperties } from "react";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Users, X } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { ConMarca } from "@/components/ui/marca-icono";


import {
  CollaboratorProfile,
  DashboardUser,
  deleteCollaborator,
  getCollaborators,
  getUserCertifications,
  getUsers,
  updateCollaborator,
  uploadCollaboratorPhoto,
  UserCertificationItem,
} from "@/lib/api";
import { Award } from "lucide-react";
import { confirmDelete, notifyError, notifySuccess } from "@/lib/alerts";
import { getStoredUser } from "@/lib/auth";
import { QK } from "@/lib/query-keys";
import { CollaboratorForm } from "@/components/forms/collaborator-form";
import {
  formatDashboardRoleLabel,
  getAvatarHue,
  getInitials,
  getRoleBadgeClass,
} from "@/lib/role-utils";
import { Modal } from "@/components/ui/modal";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { ViewModeToggle } from "@/components/ui/view-mode-toggle";
import { useBulkSelection } from "@/lib/hooks/use-bulk-selection";

// ── Availability helpers ─────────────────────────────────────────────────────
const AVAIL_COLOR: Record<string, string> = {
  available: "var(--success)",
  busy:      "var(--danger)",
  partial:   "var(--warning)",
  off:       "var(--muted)",
};
const AVAIL_LABEL: Record<string, string> = {
  available: "Disponible",
  busy:      "Ocupado",
  partial:   "Parcial",
  off:       "No disponible",
};

function availColor(status?: string | null) {
  return AVAIL_COLOR[(status ?? "").toLowerCase()] ?? "var(--muted)";
}
function availLabel(status?: string | null) {
  return AVAIL_LABEL[(status ?? "").toLowerCase()] ?? (status || "Sin estado");
}

function parseSkills(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }
}

function resolvePhotoUrl(photoUrl?: string | null): string | null {
  if (!photoUrl) return null;
  if (photoUrl.startsWith("http://") || photoUrl.startsWith("https://")) return photoUrl;
  if (!photoUrl.startsWith("/")) return photoUrl;
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "";
  if (apiBase.startsWith("http://") || apiBase.startsWith("https://")) {
    try {
      const u = new URL(apiBase);
      return `${u.origin}${photoUrl}`;
    } catch {
      return photoUrl;
    }
  }
  return photoUrl;
}

// ── Component ────────────────────────────────────────────────────────────────
// Clave propia: aquí se guarda un objeto; QK.collaborators() guarda una lista (la usa el inicio).
const CLAVE = [...QK.collaborators(), "pagina"] as const;

export default function DashboardCollaboratorsPage() {
  const currentUser    = getStoredUser();
  const isSuperAdmin   = currentUser?.role === "super_admin";
  const isAdmin        = currentUser?.role === "admin" || isSuperAdmin;
  const isCollaborator = currentUser?.role === "collaborator";
  const queryClient  = useQueryClient();

  // Filters + view mode
  const [filterAvail,    setFilterAvail]    = useState("");
  const [filterSeniority, setFilterSeniority] = useState("");
  const [filterArea, setFilterArea] = useState("");
  const [filterSkills, setFilterSkills] = useState<string[]>([]);
  const skillSelect = useRef<HTMLSelectElement>(null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [editProfile, setEditProfile] = useState<CollaboratorProfile | null>(null);
  const [editForm, setEditForm] = useState({ position_title: "", bio: "", seniority: "", availability_status: "", area: "", photo_url: "", skills_json: "" });
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Skills expand state (card id → expanded bool)
  const [expandedSkills, setExpandedSkills] = useState<Record<number, boolean>>({});

  const { data, isLoading, error } = useQuery({
    queryKey: CLAVE,
    queryFn: async () => {
      const [profiles, users] = await Promise.all([getCollaborators(), getUsers()]);
      return { profiles, users };
    },
  });

  // P-02: certificaciones por colaborador
  const { data: certifications = [] } = useQuery<UserCertificationItem[]>({
    queryKey: QK.userCertificationsAll(),
    queryFn: () => getUserCertifications(),
  });
  const certsByUser = useMemo(() => {
    const m: Record<number, UserCertificationItem[]> = {};
    for (const c of certifications) {
      if (!m[c.user_id]) m[c.user_id] = [];
      m[c.user_id].push(c);
    }
    // 21-P-02: las vigentes primero. Una certificación vencida no puede
    // ocupar uno de los 3 espacios visibles y desplazar a una válida.
    for (const list of Object.values(m)) {
      list.sort((a, b) => Number(a.is_expired) - Number(b.is_expired));
    }
    return m;
  }, [certifications]);

  // El contador solo cuenta vigentes: es lo que el cliente interpreta
  // como "este equipo está certificado".
  const validCertCount = (userId: number) =>
    (certsByUser[userId] ?? []).filter((c) => !c.is_expired).length;
  const expiredCertCount = (userId: number) =>
    (certsByUser[userId] ?? []).filter((c) => c.is_expired).length;

  const profiles    = useMemo(() => data?.profiles ?? [], [data?.profiles]);
  const usersById   = useMemo(() => {
    const map: Record<number, DashboardUser> = {};
    (data?.users ?? []).forEach((u) => { map[u.id] = u; });
    return map;
  }, [data?.users]);

  const seniorityOptions = useMemo(
    () => [...new Set(profiles.map((p) => p.seniority).filter(Boolean) as string[])].sort(),
    [profiles],
  );
  const areaOptions = useMemo(
    () => [...new Set(profiles.map((p) => p.area).filter(Boolean) as string[])].sort(),
    [profiles],
  );

  const skillOptions = useMemo(
    () => [...new Set(profiles.flatMap((p) => p.approved_skills ?? []))].sort((a, b) => a.localeCompare(b, "es")),
    [profiles],
  );
  const remainingSkills = skillOptions.filter((skill) => !filterSkills.includes(skill));

  const filtered = useMemo(() =>
    profiles.filter((p) => {
      if (filterAvail    && (p.availability_status ?? "").toLowerCase() !== filterAvail) return false;
      if (filterSeniority && p.seniority !== filterSeniority) return false;
      if (filterArea && p.area !== filterArea) return false;
      return filterSkills.every((skill) => p.approved_skills?.includes(skill));
    }),
  [profiles, filterAvail, filterSeniority, filterArea, filterSkills]);

  const bulk = useBulkSelection(filtered.map((p) => p.id));

  // KPIs
  const availableCount = profiles.filter((p) => (p.availability_status ?? "").toLowerCase() === "available").length;

  function clearFilters() {
    setFilterAvail("");
    setFilterSeniority("");
    setFilterArea("");
    setFilterSkills([]);
    skillSelect.current?.focus();
  }

  // El nombre y las skills aprobadas se completan en el listado.
  function updateCachedProfile(updated: CollaboratorProfile) {
    queryClient.setQueryData<typeof data>(CLAVE, (prev) => prev && {
      ...prev,
      profiles: prev.profiles.map((profile) => profile.id === updated.id
        ? { ...updated, full_name: profile.full_name, approved_skills: profile.approved_skills }
        : profile),
    });
  }

  async function handleDelete(profileId: number) {
    const ok = await confirmDelete({ title: "¿Eliminar carnalito?", text: "Se eliminará el perfil permanentemente." });
    if (!ok) return;
    try {
      await deleteCollaborator(profileId);
      queryClient.setQueryData<typeof data>(CLAVE, (prev) =>
        prev ? { ...prev, profiles: prev.profiles.filter((p) => p.id !== profileId) } : prev
      );
      notifySuccess("Carnalito eliminado");
    } catch (err) {
      notifyError("No se pudo eliminar", err instanceof Error ? err.message : undefined);
    }
  }

  async function handleBulkDelete() {
    const ids = [...bulk.selected];
    const ok = await confirmDelete({
      title: `¿Eliminar ${ids.length} carnalito${ids.length === 1 ? "" : "s"}?`,
      text: "Se eliminarán los perfiles seleccionados permanentemente.",
    });
    if (!ok) return;
    const results = await Promise.allSettled(ids.map((id) => deleteCollaborator(id)));
    const failed = results.filter((r) => r.status === "rejected").length;
    queryClient.setQueryData<typeof data>(CLAVE, (prev) =>
      prev ? { ...prev, profiles: prev.profiles.filter((p) => !ids.includes(p.id)) } : prev
    );
    bulk.clear();
    if (failed > 0) notifyError("Algunos carnalitos no se pudieron eliminar", `${failed} de ${ids.length} fallaron`);
    else notifySuccess("Carnalitos eliminados");
  }

  function openEdit(profile: CollaboratorProfile) {
    setEditProfile(profile);
    setEditForm({
      position_title:      profile.position_title    ?? "",
      bio:                 profile.bio               ?? "",
      seniority:           profile.seniority         ?? "",
      availability_status: (profile.availability_status ?? "").toLowerCase(),
      area:                profile.area              ?? "",
      photo_url:           profile.photo_url         ?? "",
      skills_json:         parseSkills(profile.skills_json).join(", "),
    });
  }

  async function saveEdit() {
    if (!editProfile) return;
    try {
      const skillsArray = editForm.skills_json.split(",").map((s) => s.trim()).filter(Boolean);
      const updated = await updateCollaborator(editProfile.id, {
        position_title:      editForm.position_title      || null,
        bio:                 editForm.bio                 || null,
        seniority:           editForm.seniority           || null,
        availability_status: editForm.availability_status || null,
        area:                editForm.area                || null,
        photo_url:           editForm.photo_url           || null,
        skills_json:         skillsArray.length ? JSON.stringify(skillsArray) : null,
      });
      updateCachedProfile(updated);
      notifySuccess("Perfil actualizado");
      setEditProfile(null);
    } catch (err) {
      notifyError("No se pudo actualizar", err instanceof Error ? err.message : undefined);
    }
  }

  async function handlePhotoUpload(file: File | null) {
    if (!file || !editProfile) return;
    try {
      setUploadingPhoto(true);
      const updated = await uploadCollaboratorPhoto(editProfile.id, file);
      setEditProfile(updated);
      setEditForm((f) => ({ ...f, photo_url: updated.photo_url ?? "" }));
      updateCachedProfile(updated);
      notifySuccess("Foto subida");
    } catch (err) {
      notifyError("No se pudo subir la foto", err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingPhoto(false);
    }
  }

  // ── Render helpers ───────────────────────────────────────────────────────
  function CollabAvatar({ profile, size = 40 }: { profile: CollaboratorProfile; size?: number }) {
    const user   = usersById[profile.user_id];
    const name   = user?.full_name || profile.full_name || user?.email || String(profile.user_id);
    const color  = availColor(profile.availability_status);
    return (
      <div style={{ position: "relative", flexShrink: 0 }}>
        {profile.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolvePhotoUrl(profile.photo_url) ?? ""}
            alt={name}
            style={{ width: size, height: size, borderRadius: 12, objectFit: "cover", display: "block" }}
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
          />
        ) : (
          <div
            className="avatar"
            style={{ "--avatar-hue": getAvatarHue(name), width: size, height: size, fontSize: size * 0.38 } as CSSProperties}
          >
            {getInitials(name)}
          </div>
        )}
        <span style={{
          position: "absolute", bottom: 0, right: 0,
          width: size * 0.28, height: size * 0.28,
          borderRadius: "50%", background: color,
          border: "2px solid var(--bg)",
        }} />
      </div>
    );
  }

  return (
    <section className="page-stack">

      {/* Header */}
      <div className="section-heading">
        <div>
          <p className="eyebrow">Admin</p>
          <h2>Carnalitos
            <span style={{ marginLeft: 10, fontSize: "1rem", fontWeight: 500, color: "var(--success)" }}>
              ● {availableCount} disponible{availableCount !== 1 ? "s" : ""}
            </span>
          </h2>
        </div>
        <div className="panel-actions">
          {/* View toggle */}
          <ViewModeToggle mode={viewMode} onChange={setViewMode} />
          {isAdmin && (
            <button className="button button-primary" type="button" onClick={() => setCreateOpen(true)}>
              Nuevo carnalito
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <article className="panel filters-panel">
        <div className="filters-grid [&_select]:min-h-[44px] [&_select]:min-w-0 [&_select]:touch-manipulation [&_select:focus-visible]:outline [&_select:focus-visible]:outline-2 [&_select:focus-visible]:outline-[var(--primary)]">
          <select aria-label="Todas las disponibilidades" value={filterAvail} onChange={(e) => setFilterAvail(e.target.value)}>
            <option value="">Todas las disponibilidades</option>
            <option value="available">● Disponible</option>
            <option value="busy">● Ocupado</option>
            <option value="partial">● Parcial</option>
            <option value="off">● No disponible</option>
          </select>
          <select aria-label="Todos los seniority" value={filterSeniority} onChange={(e) => setFilterSeniority(e.target.value)}>
            <option value="">Todos los seniority</option>
            {seniorityOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Todas las áreas" value={filterArea} onChange={(e) => setFilterArea(e.target.value)}>
            <option value="">Todas las áreas</option>
            {areaOptions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <div className="col-span-full min-w-0">
            <label className="mb-1 block text-sm font-semibold" htmlFor="collaborator-skill-filter">Skill</label>
            <select
              id="collaborator-skill-filter"
              name="skill"
              className="sm:max-w-xs"
              ref={skillSelect}
              value=""
              onChange={(e) => {
                const skill = e.target.value;
                if (skill) setFilterSkills((current) => [...current, skill]);
              }}
            >
              <option value="" disabled>{remainingSkills.length > 0 ? "Añadir skill…" : "Sin más skills disponibles"}</option>
              {remainingSkills.map((skill) => <option key={skill} value={skill}>{skill}</option>)}
            </select>
            {filterSkills.length > 0 && (
              <ul className="mt-2 flex list-none flex-wrap gap-2 p-0">
                {filterSkills.map((skill) => (
                  <li key={skill} className="min-w-0 max-w-full">
                    <button
                      className="button button-secondary !min-h-[44px] min-w-[44px] max-w-full !rounded-full !whitespace-normal touch-manipulation"
                      type="button"
                      aria-label={`Quitar skill ${skill}`}
                      onClick={() => {
                        setFilterSkills((current) => current.filter((selected) => selected !== skill));
                        skillSelect.current?.focus();
                      }}
                    >
                      <span className="min-w-0 [overflow-wrap:anywhere]" translate="no">{skill}</span>
                      <X size={16} className="shrink-0" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {(filterAvail || filterSeniority || filterArea || filterSkills.length > 0) && (
            <button className="button button-ghost !min-h-[44px] min-w-[44px] touch-manipulation" type="button" onClick={clearFilters}>
              Limpiar filtros
            </button>
          )}
        </div>
        <span className="muted-small" aria-live="polite">
          {filtered.length} de {profiles.length} {profiles.length === 1 ? "carnalito" : "carnalitos"}
        </span>
      </article>

      {/* Loading */}
      {error && <p className="form-error">Error al cargar carnalitos</p>}
      {isLoading && <div className="state-panel">Cargando carnalitos...</div>}

      {/* ── CARDS VIEW ── */}
      {!isLoading && viewMode === "cards" && (
        <div className="card-grid">
          {filtered.map((profile) => {
            const user      = usersById[profile.user_id];
            const name      = user?.full_name || profile.full_name || `Usuario #${profile.user_id}`;
            const skills    = parseSkills(profile.skills_json);
            const expanded  = expandedSkills[profile.id] ?? false;
            const visSkills = expanded ? skills : skills.slice(0, 4);
            const color     = availColor(profile.availability_status);

            return (
              <article
                className="card collaborator-card"
                key={profile.id}
                style={{ borderLeft: `3px solid ${color}` }}
              >
                <div className="card-header">
                  <CollabAvatar profile={profile} size={42} />
                  <div className="card-title">
                    <strong>{name}</strong>
                    <span className="card-subtitle">{user?.email || "Sin email"}</span>
                  </div>
                  <div className="card-badges">
                    <span className={`badge badge-role ${getRoleBadgeClass(user?.role_code || "collaborator")}`}>
                      {formatDashboardRoleLabel(user?.role_code || "collaborator")}
                    </span>
                    <span style={{ fontSize: "0.72rem", color, fontWeight: 600 }}>
                      ● {availLabel(profile.availability_status)}
                    </span>
                  </div>
                </div>

                <div className="card-meta">
                  <div><span className="card-label">Cargo</span><span>{profile.position_title || "Sin cargo"}</span></div>
                  <div><span className="card-label">Seniority</span><span>{profile.seniority || "—"}</span></div>
                  {profile.area && <div><span className="card-label">Área</span><span>{profile.area}</span></div>}
                  {(certsByUser[profile.user_id]?.length ?? 0) > 0 && (
                    <div>
                      <span className="card-label">Certificaciones</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--success)" }}>
                        <Award size={12} />
                        {validCertCount(profile.user_id)}
                        {expiredCertCount(profile.user_id) > 0 && (
                          <span style={{ color: "var(--muted)", fontWeight: 400 }}>
                            (+{expiredCertCount(profile.user_id)} vencida{expiredCertCount(profile.user_id) > 1 ? "s" : ""})
                          </span>
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {(certsByUser[profile.user_id]?.length ?? 0) > 0 && (
                  <div className="card-tags">
                    {certsByUser[profile.user_id].slice(0, 3).map((c) => (
                      <span
                        key={c.id}
                        className="tag"
                        title={c.is_expired ? `${c.issuer || ""} — vencida el ${c.expires_at?.slice(0, 10)}` : (c.issuer || "")}
                        style={c.is_expired
                          ? { background: "rgba(148,163,184,0.12)", color: "var(--muted)", border: "1px solid rgba(148,163,184,0.25)", textDecoration: "line-through" }
                          : { background: "rgba(52,211,153,0.16)", color: "var(--success)", border: "1px solid rgba(52,211,153,0.3)" }}
                      >
                        <Award size={10} style={{ marginRight: 4 }} />
                        {c.name.length > 22 ? c.name.slice(0, 22) + "…" : c.name}
                        {c.is_expired && " · vencida"}
                      </span>
                    ))}
                    {certsByUser[profile.user_id].length > 3 && (
                      <span className="tag" style={{ color: "var(--muted)" }}>
                        +{certsByUser[profile.user_id].length - 3} más
                      </span>
                    )}
                  </div>
                )}

                {skills.length > 0 && (
                  <div className="card-tags">
                    {visSkills.map((sk) => <span className="tag max-w-full whitespace-normal" key={sk}><ConMarca nombre={sk} size={13} /></span>)}
                    {skills.length > 4 && (
                      <button
                        type="button"
                        className="tag"
                        style={{ cursor: "pointer", background: "var(--primary)", color: "#fff", border: "none" }}
                        onClick={() => setExpandedSkills((prev) => ({ ...prev, [profile.id]: !expanded }))}
                      >
                        {expanded ? "Menos ▲" : `+${skills.length - 4} más`}
                      </button>
                    )}
                  </div>
                )}

                <div className="card-actions">
                  {(isAdmin || (isCollaborator && profile.user_id === currentUser?.id)) && (
                    <button className="button button-secondary" type="button" onClick={() => openEdit(profile)}>
                      Editar
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button className="button button-danger button-sm" type="button" onClick={() => handleDelete(profile.id)}>
                      Eliminar
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {filtered.length === 0 && (
            <EmptyState
              icon={Users}
              title="Ningún carnalito por aquí"
              description="Prueba con otros filtros o registra a alguien del equipo."
              action={isAdmin ? { label: "Nuevo carnalito", onClick: () => setCreateOpen(true) } : undefined}
            />
          )}
        </div>
      )}

      {/* ── TABLE VIEW ── */}
      {!isLoading && viewMode === "table" && (
        <article className="panel">
          {isSuperAdmin && (
            <BulkActionBar
              count={bulk.count}
              itemLabel="carnalito"
              onClear={bulk.clear}
              actions={[{ label: "Eliminar", variant: "danger", icon: <Trash2 size={14} />, onClick: handleBulkDelete }]}
            />
          )}
          <div className="table-like">
            <div className="table-row table-head !grid-cols-[24px_32px_minmax(0,1fr)_140px_100px_120px_100px_170px] max-[1100px]:!hidden">
              {isSuperAdmin ? (
                <input type="checkbox" checked={bulk.allSelected} onChange={bulk.toggleAll} aria-label="Seleccionar todos los carnalitos" />
              ) : <span />}
              <span></span>
              <span>Carnalito</span>
              <span>Cargo</span>
              <span>Seniority</span>
              <span>Skills</span>
              <span>Disponib.</span>
              <span>Acciones</span>
            </div>
            {filtered.map((profile) => {
              const user   = usersById[profile.user_id];
              const name   = user?.full_name || profile.full_name || `Usuario #${profile.user_id}`;
              const skills = parseSkills(profile.skills_json);
              const color  = availColor(profile.availability_status);
              return (
                <div className="table-row items-center [overflow-wrap:anywhere] !grid-cols-[24px_32px_minmax(0,1fr)_140px_100px_120px_100px_170px] max-[1100px]:!grid-cols-[24px_32px_minmax(0,1fr)] max-[1100px]:[&>:nth-child(n+4)]:!col-start-3" key={profile.id}>
                  {isSuperAdmin ? (
                    <input type="checkbox" checked={bulk.isSelected(profile.id)} onChange={() => bulk.toggle(profile.id)} aria-label={`Seleccionar ${name}`} />
                  ) : <span />}
                  <CollabAvatar profile={profile} size={28} />
                  <span>
                    <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>{name}</div>
                    <div style={{ color: "var(--muted)", fontSize: "0.73rem" }}>{user?.email}</div>
                  </span>
                  <span style={{ fontSize: "0.82rem" }}>{profile.position_title || "—"}</span>
                  <span className="muted-small">{profile.seniority || "—"}</span>
                  <span style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                    {skills.slice(0, 2).map((sk) => <span className="tag max-w-full whitespace-normal" key={sk} style={{ fontSize: "0.68rem" }}><ConMarca nombre={sk} size={11} /></span>)}
                    {skills.length > 2 && <span style={{ fontSize: "0.68rem", color: "var(--muted)" }}>+{skills.length - 2}</span>}
                  </span>
                  <span style={{ fontWeight: 600, fontSize: "0.75rem", color }}>{availLabel(profile.availability_status)}</span>
                  <span className="panel-actions">
                    {(isAdmin || (isCollaborator && profile.user_id === currentUser?.id)) && (
                      <button className="button button-secondary button-sm" type="button" onClick={() => openEdit(profile)}>Editar</button>
                    )}
                    {isSuperAdmin && <button className="button button-danger button-sm" type="button" onClick={() => handleDelete(profile.id)}>Eliminar</button>}
                  </span>
                </div>
              );
            })}
            {filtered.length === 0 && <div className="empty-state">Sin resultados.</div>}
          </div>
        </article>
      )}

      {/* ── CREATE MODAL ── */}
      <Modal isOpen={createOpen} title="Nuevo carnalito" onClose={() => setCreateOpen(false)}>
        <CollaboratorForm
          onCreated={(profile) => {
            queryClient.setQueryData<typeof data>(CLAVE, (prev) =>
              prev ? { ...prev, profiles: [...prev.profiles, profile] } : prev
            );
            void queryClient.invalidateQueries({ queryKey: CLAVE, exact: true });
            setCreateOpen(false);
          }}
        />
      </Modal>

      {/* ── EDIT MODAL ── */}
      <Modal isOpen={!!editProfile} title={`Editar — ${usersById[editProfile?.user_id ?? 0]?.full_name ?? "Carnalito"}`} onClose={() => setEditProfile(null)}>
        <div className="entity-form">
          <input aria-label="Cargo / posición" value={editForm.position_title} onChange={(e) => setEditForm((f) => ({ ...f, position_title: e.target.value }))} placeholder="Cargo / posición" />
          <select aria-label="Disponibilidad" value={editForm.availability_status} onChange={(e) => setEditForm((f) => ({ ...f, availability_status: e.target.value }))}>
            <option value="">Disponibilidad</option>
            <option value="available">● Disponible</option>
            <option value="busy">● Ocupado</option>
            <option value="partial">● Parcial</option>
            <option value="off">● No disponible</option>
          </select>
          <select aria-label="Seniority" value={editForm.seniority} onChange={(e) => setEditForm((f) => ({ ...f, seniority: e.target.value }))}>
            <option value="">Seniority</option>
            {["Junior", "Mid", "Senior", "Lead", "Principal"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Área sin asignar" value={editForm.area} onChange={(e) => setEditForm((f) => ({ ...f, area: e.target.value }))}>
            <option value="">Área — sin asignar</option>
            <option value="Operaciones">Operaciones</option>
            <option value="Comercial">Comercial</option>
            <option value="Administración">Administración</option>
            <option value="Tecnología">Tecnología</option>
            <option value="Seguridad">Seguridad</option>
          </select>
          <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 10 }}>
            <input aria-label="Foto de perfil"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => handlePhotoUpload(e.target.files?.[0] ?? null)}
              disabled={uploadingPhoto}
            />
            {uploadingPhoto && <span className="muted-small">Subiendo...</span>}
          </div>
          <input aria-label="URL de foto (https://...)" value={editForm.photo_url} onChange={(e) => setEditForm((f) => ({ ...f, photo_url: e.target.value }))} placeholder="URL de foto (https://...)" />
          <input aria-label="Skills (separadas por coma: Python, AWS, Cisco)" value={editForm.skills_json} onChange={(e) => setEditForm((f) => ({ ...f, skills_json: e.target.value }))} placeholder="Skills (separadas por coma: Python, AWS, Cisco)" />
          <textarea aria-label="Bio / descripción profesional" value={editForm.bio} onChange={(e) => setEditForm((f) => ({ ...f, bio: e.target.value }))} placeholder="Bio / descripción profesional" rows={3} />
          <button className="button button-primary" type="button" onClick={saveEdit}>Guardar cambios</button>
        </div>
      </Modal>

    </section>
  );
}
