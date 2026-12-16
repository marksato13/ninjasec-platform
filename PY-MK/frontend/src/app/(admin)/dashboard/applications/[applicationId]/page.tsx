"use client";

import { ConMarca, ListaMarcas } from "@/components/ui/marca-icono";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  ApplicationAssignmentItem,
  ApplicationAttachmentItem,
  ApplicationEventItem,
  ApplicationNoteItem,
  ApplicationReviewItem,
  assignJobApplicationReviewer,
  createJobApplicationAttachment,
  createJobApplicationNote,
  createJobApplicationReview,
  DashboardUser,
  getJobApplicationAssignments,
  getJobApplicationAttachments,
  getJobApplication,
  getJobApplicationNotes,
  getJobApplicationReviews,
  getJobApplicationTimeline,
  getUsers,
  JobApplicationItem,
  updateJobApplicationStatus,
} from "@/lib/api";
import styles from "./candidate-notice.module.css";
import { confirmAction, notifyError, notifyInfo, notifySuccess, notifyWarning } from "@/lib/alerts";
import { getStoredUser, isAdminRole } from "@/lib/auth";
import { QK } from "@/lib/query-keys";
import { getDocVisibilityLabel, getStatusBadgeClass } from "@/lib/role-utils";
import { Modal } from "@/components/ui/modal";

type TabKey = "summary" | "reviews" | "notes" | "attachments" | "timeline";

const tabs: { key: TabKey; label: string }[] = [
  { key: "summary", label: "Resumen" },
  { key: "reviews", label: "Revisiones" },
  { key: "notes", label: "Notas" },
  { key: "attachments", label: "Adjuntos" },
  { key: "timeline", label: "Historial" },
];

const statusOptions = [
  { value: "new", label: "Nuevo" },
  { value: "screening", label: "Preselección" },
  { value: "interview", label: "Entrevista" },
  { value: "offer", label: "Oferta" },
  { value: "hired", label: "Contratado" },
  { value: "rejected", label: "Rechazado" },
  { value: "withdrawn", label: "Retirado" },
  { value: "on_hold", label: "En espera" },
];

const ROL_LABEL: Record<string, string> = { reviewer: "Revisor", interviewer: "Entrevistador" };
const EVENTO_LABEL: Record<string, string> = {
  candidate_notification: "Aviso al postulante", status_change: "Cambio de estado", assignment: "Asignación", review: "Revisión", note: "Nota", attachment: "Adjunto",
};

const statusLabelMap = new Map(statusOptions.map((option) => [option.value, option.label]));

const recommendationOptions = [
  { value: "approve", label: "Aprobar" },
  { value: "reject", label: "Rechazar" },
  { value: "hold", label: "En espera" },
];

const recommendationLabelMap = new Map(
  recommendationOptions.map((option) => [option.value, option.label]),
);

function formatStatus(value?: string | null) {
  if (!value) return "Sin estado";
  return statusLabelMap.get(value) || value.replaceAll("_", " ");
}

function formatRecommendation(value?: string | null) {
  if (!value) return "Sin recomendación";
  return recommendationLabelMap.get(value) || value.replaceAll("_", " ");
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return value;
  return parsed.toLocaleString("es-PE", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function parsePayload(payload?: string | null): Record<string, unknown> | null {
  if (!payload) return null;
  try {
    return JSON.parse(payload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

type Detalle = {
  application: JobApplicationItem | null;
  timeline: ApplicationEventItem[];
  assignments: ApplicationAssignmentItem[];
  reviews: ApplicationReviewItem[];
  notes: ApplicationNoteItem[];
  attachments: ApplicationAttachmentItem[];
  users: DashboardUser[];
};

const VACIO: Detalle = { application: null, timeline: [], assignments: [], reviews: [], notes: [], attachments: [], users: [] };

async function cargarDetalle(id: number, conUsuarios: boolean): Promise<Detalle> {
  const [application, timeline, assignments, reviews, notes, attachments, users] = await Promise.all([
    getJobApplication(id),
    getJobApplicationTimeline(id),
    getJobApplicationAssignments(id),
    getJobApplicationReviews(id),
    getJobApplicationNotes(id),
    getJobApplicationAttachments(id),
    conUsuarios ? getUsers() : Promise.resolve<DashboardUser[]>([]),
  ]);
  return { application, timeline, assignments, reviews, notes, attachments, users };
}

export default function ApplicationDetailPage() {
  const params = useParams();
  const applicationId = Number(params?.applicationId);

  const [activeTab, setActiveTab] = useState<TabKey>("summary");
  const [desactualizado, setDesactualizado] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignReviewerId, setAssignReviewerId] = useState("");
  const [assignRole, setAssignRole] = useState("reviewer");
  const [assignSaving, setAssignSaving] = useState(false);

  const [estadoElegido, setStatusValue] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [noticeFor, setNoticeFor] = useState<string | null>(null);

  const [reviewScore, setReviewScore] = useState("3");
  const [reviewRecommendation, setReviewRecommendation] = useState("approve");
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewSaving, setReviewSaving] = useState(false);

  const [noteText, setNoteText] = useState("");
  const [noteVisibility, setNoteVisibility] = useState("internal");
  const [noteSaving, setNoteSaving] = useState(false);

  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [attachmentType, setAttachmentType] = useState("");
  const [attachmentSaving, setAttachmentSaving] = useState(false);

  const sessionUser = useMemo(() => getStoredUser(), []);
  const isAdmin = sessionUser ? isAdminRole(sessionUser.role) : false;

  const queryClient = useQueryClient();
  const valida = Number.isInteger(applicationId) && applicationId > 0;
  const clave = QK.jobApplication(applicationId);
  const detalle = useQuery({
    queryKey: clave,
    queryFn: () => cargarDetalle(applicationId, isAdmin),
    retry: false,
    enabled: valida,
  });
  const { application, timeline, assignments, reviews, notes, attachments, users } = detalle.data ?? VACIO;
  const loading = detalle.isLoading;
  // Si falla una recarga se conserva lo que ya estaba en pantalla.
  const error = !valida
    ? "Postulación no encontrada"
    : detalle.error && !detalle.data
      ? detalle.error instanceof Error ? detalle.error.message : "No se pudo cargar la postulación"
      : "";
  const statusValue = estadoElegido ?? (application?.status || "new");
  const changeKey = `${applicationId}/${application?.status}/${statusValue}`;
  const changed = !!application && application.status !== statusValue;
  const notifyCandidate = changed && isAdmin && noticeFor === changeKey;

  const reviewerOptions = useMemo(
    () => users.filter((user) => user.role_code !== "client"),
    [users],
  );
  const userMap = useMemo(() => {
    const map = new Map<number, string>();
    users.forEach((user) => map.set(user.id, user.full_name || user.email));
    return map;
  }, [users]);

  // El cambio ya se guardó: si falla la recarga se avisa, pero no se da por fallido.
  async function refrescar() {
    const r = await detalle.refetch();
    setDesactualizado(r.isError);
  }

  function resolveUserName(raw: unknown) {
    const parsed = typeof raw === "number" ? raw : Number(raw);
    if (!parsed || Number.isNaN(parsed)) return null;
    return userMap.get(parsed) || `Usuario #${parsed}`;
  }

  function buildEventDetail(event: ApplicationEventItem) {
    const payload = parsePayload(event.payload_json);
    const actorName = resolveUserName(payload?.actor_id);
    if (event.event_type === "candidate_notification") {
      const sent = payload?.result === "sent";
      const status = typeof payload?.status === "string" ? formatStatus(payload.status) : "";
      return [status, sent ? "Aceptado por el servidor de correo" : "Envío no confirmado", actorName]
        .filter(Boolean).join(" · ");
    }
    if (event.event_type === "status_change") {
      const from = typeof payload?.from === "string" ? payload?.from : null;
      const to = typeof payload?.to === "string" ? payload?.to : null;
      const actor = actorName ? ` por ${actorName}` : "";
      return `Estado: de ${formatStatus(from)} a ${formatStatus(to)}${actor}`;
    }
    if (event.event_type === "assignment") {
      const reviewerName = resolveUserName(payload?.reviewer_user_id);
      const role = typeof payload?.role === "string" ? payload?.role : null;
      const actor = actorName ? ` por ${actorName}` : "";
      return `Asignado a ${reviewerName || "Revisor"}${role ? ` (${ROL_LABEL[role] ?? role})` : ""}${actor}`;
    }
    if (event.event_type === "review") {
      const rawScore = payload?.score;
      const score =
        typeof rawScore === "number" || typeof rawScore === "string" ? rawScore : "-";
      const recommendation = typeof payload?.recommendation === "string" ? payload?.recommendation : null;
      const actor = actorName ? ` por ${actorName}` : "";
      return `Revisión ${score}/5 · ${formatRecommendation(recommendation)}${actor}`;
    }
    if (event.event_type === "note") {
      const actor = actorName ? ` por ${actorName}` : "";
      return `Nota interna${actor}`;
    }
    if (event.event_type === "attachment") {
      const fileType = typeof payload?.file_type === "string" ? payload?.file_type : null;
      const actor = actorName ? ` por ${actorName}` : "";
      return `Adjunto${fileType ? `: ${fileType}` : ""}${actor}`;
    }
    return "Evento registrado";
  }

  async function handleAssignReviewer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) return;
    const parsedReviewer = Number(assignReviewerId);
    if (!parsedReviewer) {
      notifyError("Selecciona un revisor");
      return;
    }
    setAssignSaving(true);
    try {
      await assignJobApplicationReviewer(application.id, {
        reviewer_user_id: parsedReviewer,
        role: assignRole || "reviewer",
      });
      await refrescar();
      setAssignReviewerId("");
      setAssignRole("reviewer");
      setAssignOpen(false);
      notifySuccess("Revisor asignado", "La asignación quedó en el historial.");
    } catch (err) {
      notifyError("No se pudo asignar", err instanceof Error ? err.message : undefined);
    } finally {
      setAssignSaving(false);
    }
  }

  async function handleStatusUpdate() {
    if (!application) return;
    if (!statusValue) {
      notifyError("Selecciona un estado");
      return;
    }
    if (!changed || statusSaving || !isAdmin) return;
    const confirmed = await confirmAction({
      title: "Cambiar estado",
      text: notifyCandidate
        ? `¿Mover la postulación a «${formatStatus(statusValue)}» y avisar a ${application.email}? El mensaje solo informa el nuevo estado.`
        : `¿Mover la postulación a «${formatStatus(statusValue)}» sin enviar correo?`,
      confirmText: notifyCandidate ? "Actualizar y avisar" : "Actualizar",
    });
    if (!confirmed) return;
    setStatusSaving(true);
    try {
      const updated = await updateJobApplicationStatus(
        application.id, statusValue, application.status, notifyCandidate,
      );
      queryClient.setQueryData<Detalle>(clave, (d) => (d ? { ...d, application: updated } : d));
      setStatusValue(null);
      await refrescar();
      if (updated.notification_status === "unchanged") {
        notifyInfo("Sin cambios", "La postulación ya tenía ese estado. No se envió ningún aviso.");
      } else if (notifyCandidate && updated.notification_status !== "sent") {
        notifyWarning("Estado actualizado", "No se confirmó el envío. Revisa el historial antes de contactar al postulante.");
      } else {
        notifySuccess("Estado actualizado", notifyCandidate
          ? "El servidor de correo aceptó el aviso." : "El cambio quedó registrado.");
      }
    } catch (err) {
      await refrescar();
      notifyError("No se pudo confirmar el cambio", err instanceof Error ? err.message : undefined);
    } finally {
      setNoticeFor(null);
      setStatusSaving(false);
    }
  }

  async function handleCreateReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) return;
    const scoreValue = Number(reviewScore);
    if (!scoreValue || scoreValue < 1 || scoreValue > 5) {
      notifyError("Puntuación inválida", "Usa un valor entre 1 y 5.");
      return;
    }
    setReviewSaving(true);
    try {
      await createJobApplicationReview(application.id, {
        score: scoreValue,
        recommendation: reviewRecommendation,
        notes: reviewNotes || null,
      });
      void queryClient.invalidateQueries({
        queryKey: [QK.jobApplications()[0]],
        predicate: ({ queryKey }) => typeof queryKey[1] === "object",
      });
      await refrescar();
      setReviewNotes("");
      notifySuccess("Revisión registrada", "Quedó en el historial.");
    } catch (err) {
      notifyError("No se pudo registrar", err instanceof Error ? err.message : undefined);
    } finally {
      setReviewSaving(false);
    }
  }

  async function handleCreateNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) return;
    if (!noteText.trim()) {
      notifyError("Escribe una nota");
      return;
    }
    setNoteSaving(true);
    try {
      await createJobApplicationNote(application.id, {
        note: noteText.trim(),
        visibility: noteVisibility,
      });
      await refrescar();
      setNoteText("");
      notifySuccess("Nota agregada", "Quedó en el historial.");
    } catch (err) {
      notifyError("No se pudo agregar", err instanceof Error ? err.message : undefined);
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleCreateAttachment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!application) return;
    if (!attachmentUrl.trim()) {
      notifyError("Ingresa la URL del adjunto");
      return;
    }
    setAttachmentSaving(true);
    try {
      await createJobApplicationAttachment(application.id, {
        file_url: attachmentUrl.trim(),
        file_type: attachmentType.trim() || null,
      });
      await refrescar();
      setAttachmentUrl("");
      setAttachmentType("");
      notifySuccess("Adjunto agregado", "Quedó en el historial.");
    } catch (err) {
      notifyError("No se pudo agregar", err instanceof Error ? err.message : undefined);
    } finally {
      setAttachmentSaving(false);
    }
  }

  if (loading) {
    return <div className="state-panel">Cargando postulación...</div>;
  }

  if (error || !application) {
    return <div className="state-panel state-error" role="alert">{error || "Postulación no encontrada"}</div>;
  }

  return (
    <section className="page-stack">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Postulación</p>
          <h2>{application.full_name}</h2>
        </div>
        <div className="panel-actions">
          <Link className="button button-ghost" href="/dashboard/applications">
            Volver
          </Link>
          <span className={`badge ${getStatusBadgeClass(application.status)}`}>
            {formatStatus(application.status)}
          </span>
        </div>
      </div>

      {desactualizado ? <p className="form-error" role="alert">El cambio se guardó, pero no se pudieron recargar los datos. Recarga la página para verlos.</p> : null}

      <div className="tab-list">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            className={`tab ${activeTab === tab.key ? "tab-active" : ""}`}
            type="button"
            aria-pressed={activeTab === tab.key}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "summary" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Resumen</p>
              <h3>Datos del postulante</h3>
            </div>
            <div className="panel-actions">
              {isAdmin ? (
                <button className="button button-secondary" type="button" onClick={() => setAssignOpen(true)}>
                  Asignar revisor
                </button>
              ) : null}
            </div>
          </div>
          <div className="card-meta">
            <div>
              <span className="card-label">Email</span>
              <span>{application.email}</span>
            </div>
            <div>
              <span className="card-label">Teléfono</span>
              <span>{application.phone || "-"}</span>
            </div>
            <div>
              <span className="card-label">Rol deseado</span>
              <span>{application.desired_role || "Sin rol"}</span>
            </div>
            <div>
              <span className="card-label">Origen</span>
              <span>{application.source || "-"}</span>
            </div>
            <div>
              <span className="card-label">Fecha</span>
              <span>{formatDateTime(application.created_at)}</span>
            </div>
            <div>
              <span className="card-label">Skills</span>
              <span><ListaMarcas texto={application.skills_summary || "-"} /></span>
            </div>
          </div>
          <div className="panel-actions panel-head-spaced">
            {application.cv_url ? (
              <a className="button button-ghost" href={application.cv_url} target="_blank" rel="noreferrer">
                Ver CV
              </a>
            ) : null}
            {application.portfolio_url ? (
              <a className="button button-ghost" href={application.portfolio_url} target="_blank" rel="noreferrer">
                <ConMarca nombre="Ver portafolio" url={application.portfolio_url} />
              </a>
            ) : null}
          </div>

          <div className="panel-head panel-head-spaced">
            <div>
              <p className="eyebrow">Revisores</p>
              <h3>Asignaciones activas</h3>
            </div>
          </div>
          {assignments.length === 0 ? (
            <div className="empty-state">No hay revisores asignados.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head">
                <span>Revisor</span>
                <span>Rol</span>
                <span>Asignado</span>
              </div>
              {assignments.map((assignment) => (
                <div className="table-row" key={assignment.id}>
                  <span>
                    {resolveUserName(assignment.reviewer_user_id) ||
                      `Usuario #${assignment.reviewer_user_id}`}
                  </span>
                  <span>{assignment.role ? ROL_LABEL[assignment.role] ?? assignment.role : "—"}</span>
                  <span>{formatDateTime(assignment.assigned_at)}</span>
                </div>
              ))}
            </div>
          )}

          {isAdmin ? (
            <div className="panel-head panel-head-spaced">
              <div>
                <p className="eyebrow">Estado</p>
                <h3>Cambiar estado</h3>
              </div>
            </div>
          ) : null}

          {isAdmin ? (
            <form className="entity-form" onSubmit={(event) => event.preventDefault()}>
              <select aria-label="Estado" value={statusValue} disabled={statusSaving} onChange={(event) => {
                setNoticeFor(null);
                setStatusValue(event.target.value);
              }}>
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {changed && (
                <label className={styles.notice}>
                  <input type="checkbox" checked={notifyCandidate} disabled={statusSaving}
                    onChange={(event) => setNoticeFor(event.target.checked ? changeKey : null)} />
                  <span>Avisar al postulante por correo
                    <small>Solo se enviará el nuevo estado a {application.email}.</small>
                  </span>
                </label>
              )}
              <button className="button button-primary" type="button" onClick={handleStatusUpdate}
                disabled={statusSaving || !changed}>
                {statusSaving ? "Actualizando..." : notifyCandidate ? "Actualizar y avisar" : "Actualizar estado"}
              </button>
            </form>
          ) : (
            <p className="form-status">Solo administradores pueden cambiar estado.</p>
          )}
        </article>
      ) : null}

      {activeTab === "reviews" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Revisiones</p>
              <h3>Agregar revisión interna</h3>
            </div>
          </div>
          <form className="entity-form" onSubmit={handleCreateReview}>
            <select aria-label="Puntuación" value={reviewScore} onChange={(event) => setReviewScore(event.target.value)}>
              {[1, 2, 3, 4, 5].map((score) => (
                <option key={score} value={score}>
                  Puntuación {score}
                </option>
              ))}
            </select>
            <select aria-label="Recomendación" value={reviewRecommendation} onChange={(event) => setReviewRecommendation(event.target.value)}>
              {recommendationOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <textarea
              aria-label="Notas internas"
              placeholder="Notas internas"
              rows={4}
              value={reviewNotes}
              onChange={(event) => setReviewNotes(event.target.value)}
            />
            <button className="button button-primary" type="submit" disabled={reviewSaving}>
              {reviewSaving ? "Guardando..." : "Registrar revisión"}
            </button>
          </form>
          <p className="form-status">Las revisiones quedan en el historial.</p>

          <div className="panel-head panel-head-spaced">
            <div>
              <p className="eyebrow">Historial</p>
              <h3>Revisiones registradas</h3>
            </div>
          </div>
          {reviews.length === 0 ? (
            <div className="empty-state">No hay revisiones registradas.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head">
                <span>Revisor</span>
                <span>Detalle</span>
                <span>Fecha</span>
              </div>
              {reviews.map((review) => (
                <div className="table-row" key={review.id}>
                  <span>
                    {resolveUserName(review.reviewer_user_id) ||
                      `Usuario #${review.reviewer_user_id}`}
                  </span>
                  <div>
                    <strong>
                      {review.score}/5 · {formatRecommendation(review.recommendation)}
                    </strong>
                    <span className="card-subtitle">{review.notes || "Sin notas"}</span>
                  </div>
                  <span>{formatDateTime(review.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : null}

      {activeTab === "notes" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Notas</p>
              <h3>Comentarios internos</h3>
            </div>
          </div>
          <form className="entity-form" onSubmit={handleCreateNote}>
            <textarea
              aria-label="Nota interna"
              placeholder="Escribe una nota interna"
              rows={4}
              value={noteText}
              onChange={(event) => setNoteText(event.target.value)}
            />
            <select aria-label="Visibilidad" value={noteVisibility} onChange={(event) => setNoteVisibility(event.target.value)}>
              <option value="internal">Interno</option>
            </select>
            <button className="button button-primary" type="submit" disabled={noteSaving}>
              {noteSaving ? "Guardando..." : "Agregar nota"}
            </button>
          </form>
          <p className="form-status">Las notas internas solo se muestran en administración.</p>

          <div className="panel-head panel-head-spaced">
            <div>
              <p className="eyebrow">Historial</p>
              <h3>Notas registradas</h3>
            </div>
          </div>
          {notes.length === 0 ? (
            <div className="empty-state">No hay notas registradas.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head">
                <span>Autor</span>
                <span>Nota</span>
                <span>Fecha</span>
              </div>
              {notes.map((note) => (
                <div className="table-row" key={note.id}>
                  <span>
                    {resolveUserName(note.author_user_id) || `Usuario #${note.author_user_id}`}
                  </span>
                  <div>
                    <span>{note.note}</span>
                    <span className="card-subtitle">Visibilidad: {getDocVisibilityLabel(note.visibility)}</span>
                  </div>
                  <span>{formatDateTime(note.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : null}

      {activeTab === "attachments" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Adjuntos</p>
              <h3>Agregar archivos de soporte</h3>
            </div>
          </div>
          <form className="entity-form" onSubmit={handleCreateAttachment}>
            <input
              aria-label="URL del archivo"
              placeholder="URL del archivo"
              value={attachmentUrl}
              onChange={(event) => setAttachmentUrl(event.target.value)}
            />
            <input
              aria-label="Tipo de archivo"
              placeholder="Tipo de archivo (opcional)"
              value={attachmentType}
              onChange={(event) => setAttachmentType(event.target.value)}
            />
            <button className="button button-primary" type="submit" disabled={attachmentSaving}>
              {attachmentSaving ? "Guardando..." : "Agregar adjunto"}
            </button>
          </form>
          <p className="form-status">Los adjuntos quedan en el historial.</p>

          <div className="panel-head panel-head-spaced">
            <div>
              <p className="eyebrow">Historial</p>
              <h3>Adjuntos registrados</h3>
            </div>
          </div>
          {attachments.length === 0 ? (
            <div className="empty-state">No hay adjuntos registrados.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head table-row-wide">
                <span>Archivo</span>
                <span>Tipo</span>
                <span>Subido por</span>
                <span>Fecha</span>
              </div>
              {attachments.map((attachment) => (
                <div className="table-row table-row-wide" key={attachment.id}>
                  <span>
                    <a className="link-inline" href={attachment.file_url} target="_blank" rel="noreferrer">
                      Ver archivo
                    </a>
                  </span>
                  <span>{attachment.file_type || "-"}</span>
                  <span>
                    {resolveUserName(attachment.uploaded_by_user_id) ||
                      `Usuario #${attachment.uploaded_by_user_id}`}
                  </span>
                  <span>{formatDateTime(attachment.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : null}

      {activeTab === "timeline" ? (
        <article className="panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Historial</p>
              <h3>Eventos</h3>
            </div>
          </div>
          {timeline.length === 0 ? (
            <div className="empty-state">No hay eventos registrados.</div>
          ) : (
            <div className="table-like">
              <div className="table-row table-head">
                <span>Evento</span>
                <span>Detalle</span>
                <span>Fecha</span>
              </div>
              {timeline.map((event) => (
                <div className="table-row" key={event.id}>
                  <span>{EVENTO_LABEL[event.event_type] ?? event.event_type.replaceAll("_", " ")}</span>
                  <span>{buildEventDetail(event)}</span>
                  <span>{formatDateTime(event.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : null}

      <Modal isOpen={assignOpen} title="Asignar revisor" onClose={() => setAssignOpen(false)}>
        <form className="entity-form" onSubmit={handleAssignReviewer}>
          <select aria-label="Revisor" value={assignReviewerId} onChange={(event) => setAssignReviewerId(event.target.value)}>
            <option value="">Selecciona un revisor</option>
            {reviewerOptions.map((reviewer) => (
              <option key={reviewer.id} value={reviewer.id}>
                {reviewer.full_name}
              </option>
            ))}
          </select>
          <select aria-label="Rol" value={assignRole} onChange={(event) => setAssignRole(event.target.value)}>
            <option value="reviewer">Revisor</option>
            <option value="interviewer">Entrevistador</option>
          </select>
          <button className="button button-primary" type="submit" disabled={assignSaving}>
            {assignSaving ? "Asignando..." : "Asignar"}
          </button>
        </form>
      </Modal>
    </section>
  );
}
