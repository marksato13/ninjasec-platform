"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarDays, CalendarPlus, ExternalLink } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";

import { createProjectMessageTask, getProjectMessages, sendProjectMessage, type ProjectMessage } from "@/lib/api/tracking";
import { QK } from "@/lib/query-keys";

import { meetingCalendar, meetingSchema, meetingStart, meetingText, newMeetingSchema, readMeeting, type Meeting } from "./project-meeting";
import styles from "./project-inbox.module.css";

const formatDate = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });

const meetingDate = new Intl.DateTimeFormat("es-PE", { dateStyle: "full", timeZone: "America/Lima" });

function downloadMeeting(meeting: Meeting, message: ProjectMessage) {
  const file = new Blob([meetingCalendar(meeting, message)], { type: "text/calendar;charset=utf-8" });
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(file);
  anchor.download = `reunion-${meeting.day}.ics`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function MeetingCard({ meeting, message }: { meeting: Meeting; message?: ProjectMessage }) {
  const start = meetingStart(meeting);
  const link = meeting.link ? new URL(meeting.link) : null;
  return (
    <div className={styles.meeting}>
      <div className={styles.meetingTitle}>
        <CalendarDays aria-hidden="true" size={20} />
        <strong>{meeting.subject}</strong>
      </div>
      <time dateTime={start.toISOString()}>
        {meetingDate.format(start)} a las <b>{meeting.time}</b> (Lima)
      </time>
      <span>{meeting.duration} min · {meeting.medium}</span>
      {link && (message
        ? <a href={link.href} target="_blank" rel="noopener noreferrer">Unirse en {link.host} <ExternalLink aria-hidden="true" size={14} /></a>
        : <span>Enlace a {link.host}</span>)}
      {message && (
        <button type="button" className="button button-secondary" onClick={() => downloadMeeting(meeting, message)}>
          <CalendarPlus aria-hidden="true" size={16} /> Añadir al calendario (.ics)
        </button>
      )}
    </div>
  );
}

function MessageBody({ message }: { message: ProjectMessage }) {
  const meeting = readMeeting(message);
  return meeting
    ? <MeetingCard meeting={meeting} message={message} />
    : <p className={styles.body}>{message.body}</p>;
}

function MeetingForm({ audience, pending, onSend }: {
  audience: string; pending: boolean; onSend: (text: string) => void;
}) {
  const suggestions = useId();
  const hint = useId();
  const { register, control, handleSubmit, formState: { errors } } = useForm<Meeting>({
    resolver: zodResolver(newMeetingSchema),
    defaultValues: { subject: "", day: "", time: "", duration: "30", medium: "", link: "" },
  });
  const preview = meetingSchema.safeParse(useWatch({ control }));

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit((meeting) => onSend(meetingText(meeting)))}>
      <p id={hint} className={styles.hint}>
        {audience} El aviso se publica aquí, sin enviar invitaciones externas ni crear una sala.
      </p>
      <fieldset className={styles.fields} disabled={pending} aria-describedby={hint}>
        <label className={styles.wide}>
          Asunto
          <input {...register("subject")} required maxLength={120} placeholder="Revisión de entregables" aria-invalid={!!errors.subject} />
          {errors.subject && <span role="alert">{errors.subject.message}</span>}
        </label>
        <label>
          Fecha
          <input {...register("day")} type="date" required aria-invalid={!!errors.day} />
          {errors.day && <span role="alert">{errors.day.message}</span>}
        </label>
        <label>
          Hora de Lima
          <input {...register("time")} type="time" required aria-invalid={!!errors.time} />
          {errors.time && <span role="alert">{errors.time.message}</span>}
        </label>
        <label>
          Duración (min)
          <input {...register("duration")} type="number" required min={1} max={1440} aria-invalid={!!errors.duration} />
          {errors.duration && <span role="alert">{errors.duration.message}</span>}
        </label>
        <label className={styles.wide}>
          Medio o lugar
          <input {...register("medium")} list={suggestions} required maxLength={80} placeholder="Discord, Microsoft Teams u otro" aria-invalid={!!errors.medium} />
          {errors.medium && <span role="alert">{errors.medium.message}</span>}
        </label>
        <datalist id={suggestions}>
          <option value="Discord" /><option value="Microsoft Teams" /><option value="Google Meet" />
          <option value="Zoom" /><option value="Presencial" />
        </datalist>
        <label className={styles.wide}>
          Enlace HTTPS (opcional)
          <input {...register("link")} type="url" maxLength={2048} placeholder="https://" aria-invalid={!!errors.link} />
          {errors.link && <span role="alert">{errors.link.message}</span>}
        </label>
      </fieldset>
      {preview.success && (
        <>
          <strong>Vista previa</strong>
          <MeetingCard meeting={preview.data} />
        </>
      )}
      <button type="submit" className="button button-primary" disabled={pending}>
        {pending ? "Publicando…" : "Publicar aviso de reunión"}
      </button>
    </form>
  );
}

function refreshTasks(cache: QueryClient, projectId: number) {
  return Promise.all([
    cache.invalidateQueries({ queryKey: QK.tracking(projectId) }),
    cache.invalidateQueries({ queryKey: QK.myTasks() }),
    cache.invalidateQueries({ queryKey: QK.portalProjectTasks(projectId) }),
  ]);
}

type InboxProps = { projectId: number; team: boolean; hasClient?: boolean; readOnly?: boolean };

export function ProjectInbox(props: InboxProps) {
  return <Inbox key={`${props.projectId}-${props.team}`} {...props} />;
}

function Inbox({ projectId, team, hasClient = true, readOnly = false }: InboxProps) {
  const heading = useId();
  const field = useId();
  const hint = useId();
  const audience = hasClient
    ? "El equipo y el cliente comparten este buzón."
    : "Por ahora, solo el equipo ve este buzón. Si se asigna un cliente, también podrá leer el historial.";
  const cache = useQueryClient();
  const key = QK.projectInbox(projectId, team);
  const [meetingMode, setMeetingMode] = useState(false);
  const [body, setBody] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const unconfirmed = useRef(new Set<number>());

  const query = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => getProjectMessages(projectId, pageParam, signal),
    getNextPageParam: (page) => page.length === 50 ? page[0].id : undefined,
    refetchInterval: 15_000,
  });
  const send = useMutation({
    mutationFn: (message: string) => sendProjectMessage(projectId, message),
    onSuccess: async () => {
      if (meetingMode) setMeetingMode(false);
      else setBody("");
      setNotice(meetingMode ? "Aviso de reunión publicado en el buzón." : "Mensaje enviado al buzón.");
      await cache.invalidateQueries({ queryKey: key });
    },
    onError: () => setError(meetingMode
      ? "No pudimos publicar el aviso. Vuelve a intentarlo."
      : "No pudimos enviar el mensaje. Vuelve a intentarlo."),
  });
  const makeTask = useMutation({
    retry: false,
    mutationFn: (messageId: number) => createProjectMessageTask(projectId, messageId),
    onMutate: (messageId) => { unconfirmed.current.delete(messageId); },
    onSuccess: async ({ task_id }, messageId) => {
      // Conservar el vínculo confirmado aunque falle la siguiente lectura del hilo.
      await cache.cancelQueries({ queryKey: key, exact: true });
      cache.setQueryData<InfiniteData<ProjectMessage[], number | null>>(key, (current) =>
        current && {
          ...current,
          pages: current.pages.map((page) => page.map((message) =>
            message.id === messageId ? { ...message, task_id } : message,
          )),
        },
      );
      setNotice(`Tarea #${task_id} vinculada al mensaje.`);
      await Promise.all([
        cache.invalidateQueries({ queryKey: key }),
        refreshTasks(cache, projectId),
      ]);
    },
    onError: (_, messageId) => { unconfirmed.current.add(messageId); },
  });

  const failedId = makeTask.isError ? makeTask.variables : null;
  useEffect(() => {
    // El sondeo puede confirmar un POST cuya respuesta se perdió, incluso antes del error.
    if (!team || !query.data || !unconfirmed.current.size) return;
    let recovered = false;
    for (const page of query.data.pages) {
      for (const message of page) {
        if (message.task_id != null && unconfirmed.current.delete(message.id)) recovered = true;
      }
    }
    if (recovered) void refreshTasks(cache, projectId);
  }, [cache, projectId, team, query.data, failedId]);

  function sendMeeting(message: string) {
    if (!team || readOnly || send.isPending) return;
    setError("");
    setNotice("");
    send.mutate(message);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || send.isPending) return;
    setError("");
    setNotice("");
    if (!body.trim()) {
      setError("Escribe un mensaje antes de enviarlo.");
      document.getElementById(field)?.focus();
      return;
    }
    send.mutate(body.trim());
  }

  const messages = query.data?.pages.slice().reverse().flat() ?? [];
  const recoveredTask = failedId === null ? null : messages.find((message) => message.id === failedId)?.task_id;
  return (
    <section className={styles.inbox} aria-labelledby={heading}>
      <h3 id={heading}>Mensajes del proyecto</h3>
      {query.isPending && <p role="status">Cargando mensajes…</p>}
      {query.isError && (
        <p role="alert">
          No pudimos cargar los mensajes.{" "}
          <button type="button" className="button button-ghost" onClick={() => void query.refetch()}>
            Reintentar
          </button>
        </p>
      )}
      {query.isSuccess && messages.length === 0 && <p>Aún no hay mensajes en este proyecto.</p>}
      {query.hasNextPage && (
        <button type="button" className="button button-ghost" disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? "Cargando…" : "Ver mensajes anteriores"}
        </button>
      )}
      {messages.length > 0 && (
        <ol className={styles.thread}>
          {messages.map((message) => (
            <li key={message.id} data-team={message.from_team}>
              <div className={styles.meta}>
                <strong>{message.from_team ? "Equipo" : "Cliente"}</strong>
                <time dateTime={message.created_at}>{formatDate.format(new Date(message.created_at))}</time>
              </div>
              <MessageBody message={message} />
              {team && (message.task_id !== null
                ? <span className={styles.linked}>Tarea #{message.task_id} vinculada</span>
                : !readOnly && <button type="button" className="button button-ghost"
                    aria-label={`Crear tarea para mí desde el mensaje ${message.id}`}
                    disabled={makeTask.isPending}
                    onClick={() => { setNotice(""); makeTask.mutate(message.id); }}>
                    {makeTask.isPending && makeTask.variables === message.id ? "Creando tarea…" : "Crear tarea para mí"}
                  </button>)}
            </li>
          ))}
        </ol>
      )}
      {team && !readOnly && (
        <div className={styles.mode} role="group" aria-label="Tipo de mensaje">
          <button type="button" className="button button-ghost" aria-pressed={!meetingMode}
            disabled={send.isPending} onClick={() => { setMeetingMode(false); setError(""); setNotice(""); }}>
            Mensaje
          </button>
          <button type="button" className="button button-ghost" aria-pressed={meetingMode}
            disabled={send.isPending} onClick={() => { setMeetingMode(true); setError(""); setNotice(""); }}>
            <CalendarPlus aria-hidden="true" size={16} /> Aviso de reunión
          </button>
        </div>
      )}
      {readOnly ? null : team && meetingMode ? <MeetingForm audience={audience} pending={send.isPending} onSend={sendMeeting} /> : (
        <form className={styles.form} onSubmit={submit}>
          <label htmlFor={field}>{team && hasClient ? "Responder al cliente" : "Escribir al equipo"}</label>
          <p id={hint} className={styles.hint}>{audience}</p>
          <textarea id={field} aria-describedby={hint} name="message" autoComplete="off" required rows={3}
            maxLength={4000} value={body} onChange={(event) => setBody(event.target.value)}
            readOnly={send.isPending} />
          <button type="submit" className="button button-primary" disabled={send.isPending}>
            {send.isPending ? "Enviando…" : "Enviar mensaje"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {failedId !== null && recoveredTask == null && <p role="alert">No pudimos crear la tarea. Vuelve a intentarlo.</p>}
      <p className={styles.feedback} role="status">
        {notice || (recoveredTask != null && `Tarea #${recoveredTask} vinculada al mensaje.`)}
      </p>
    </section>
  );
}
