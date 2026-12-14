"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";

import { createProjectMessageTask, getProjectMessages, sendProjectMessage, type ProjectMessage } from "@/lib/api/tracking";
import { QK } from "@/lib/query-keys";

import styles from "./project-inbox.module.css";

const formatDate = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeStyle: "short" });

function refreshTasks(cache: QueryClient, projectId: number) {
  return Promise.all([
    cache.invalidateQueries({ queryKey: QK.tracking(projectId) }),
    cache.invalidateQueries({ queryKey: QK.myTasks() }),
    cache.invalidateQueries({ queryKey: QK.portalProjectTasks(projectId) }),
  ]);
}

type InboxProps = { projectId: number; team: boolean };

export function ProjectInbox(props: InboxProps) {
  return <Inbox key={`${props.projectId}-${props.team}`} {...props} />;
}

function Inbox({ projectId, team }: InboxProps) {
  const heading = useId();
  const field = useId();
  const cache = useQueryClient();
  const key = QK.projectInbox(projectId, team);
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
      setBody("");
      setNotice("Mensaje enviado.");
      await cache.invalidateQueries({ queryKey: key });
    },
    onError: () => setError("No pudimos enviar el mensaje. Vuelve a intentarlo."),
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (send.isPending) return;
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
              <p className={styles.body}>{message.body}</p>
              {team && (message.task_id !== null
                ? <span className={styles.linked}>Tarea #{message.task_id} vinculada</span>
                : <button type="button" className="button button-ghost"
                    aria-label={`Crear tarea para mí desde el mensaje ${message.id}`}
                    disabled={makeTask.isPending}
                    onClick={() => { setNotice(""); makeTask.mutate(message.id); }}>
                    {makeTask.isPending && makeTask.variables === message.id ? "Creando tarea…" : "Crear tarea para mí"}
                  </button>)}
            </li>
          ))}
        </ol>
      )}
      <form className={styles.form} onSubmit={submit}>
        <label htmlFor={field}>{team ? "Responder al cliente" : "Escribir al equipo"}</label>
        <textarea id={field} name="message" autoComplete="off" required rows={3}
          maxLength={4000} value={body} onChange={(event) => setBody(event.target.value)}
          readOnly={send.isPending} />
        <button type="submit" className="button button-primary" disabled={send.isPending}>
          {send.isPending ? "Enviando…" : "Enviar mensaje"}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {failedId !== null && recoveredTask == null && <p role="alert">No pudimos crear la tarea. Vuelve a intentarlo.</p>}
      <p className={styles.feedback} role="status">
        {notice || (recoveredTask != null && `Tarea #${recoveredTask} vinculada al mensaje.`)}
      </p>
    </section>
  );
}
