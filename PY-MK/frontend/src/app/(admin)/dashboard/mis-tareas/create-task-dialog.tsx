"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { Modal } from "@/components/ui/modal";
import { createProjectTask, getProjectMembers, getProjects, getTaskEvidence, updateProjectTask, type ProjectTaskItem } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { evidenceKey, evidenceLabel, evidencePatch } from "@/lib/task-evidence";
import { QK } from "@/lib/query-keys";
import { assigneeLabel, taskAssignees } from "@/lib/task-assignees";

const fields = z.object({
  title: z.string().trim().min(1, "Escribe un título.").max(160),
  description: z.string().trim().max(500),
});

export function CreateTaskDialog({ userId, task, onClose }: {
  userId: number; task?: ProjectTaskItem; onClose: () => void;
}) {
  const [projectId, setProjectId] = useState(task?.project_id ?? 0);
  const [ownerId, setOwnerId] = useState(task?.assigned_user_id ?? userId);
  const [selection, setSelection] = useState(evidenceKey(task?.evidence));
  const projects = useQuery({ queryKey: QK.projects(), queryFn: getProjects, enabled: !task });
  const evidence = useQuery({
    queryKey: QK.taskEvidence(projectId), queryFn: () => getTaskEvidence(projectId),
    enabled: projectId > 0, retry: false,
  });
  const options = evidence.isSuccess ? evidence.data : [];
  const changed = selection !== evidenceKey(task?.evidence);
  const selected = options.find(option => evidenceKey(option) === selection);
  const unavailable = changed && selection && (!selected || evidence.isFetching);
  const team = useQuery({ queryKey: QK.projectMembers(projectId), queryFn: () => getProjectMembers(projectId), enabled: projectId > 0 });
  const collaborators = taskAssignees(team.data ?? [], projectId, userId);
  const selectedProject = projects.data?.some((project) => project.id === projectId);
  const unchangedOwner = ownerId === task?.assigned_user_id;
  const delegated = ownerId !== userId && !unchangedOwner;
  const available = collaborators.some((member) => member.userId === ownerId);
  // Si desaparece el responsable, el navegador no debe aparentar una autoasignación.
  if (delegated && ownerId && team.isSuccess && !available) setOwnerId(0);
  const canAssign = !unavailable && (task || (projects.isSuccess && selectedProject)) &&
    (!delegated || (team.isSuccess && !team.isFetching && available));
  const qc = useQueryClient();
  const form = useForm<z.infer<typeof fields>>({
    resolver: zodResolver(fields),
    defaultValues: { title: task?.title ?? "", description: task?.description ?? "" },
  });
  const save = useMutation({
    mutationFn: async (input: Parameters<typeof createProjectTask>[0]) => {
      if (input.assigned_user_id !== userId && input.assigned_user_id !== task?.assigned_user_id) {
        // El equipo puede haber cambiado mientras se redactaba la tarea.
        const latest = await team.refetch();
        if (!latest.isSuccess) throw new Error("No se pudo verificar el equipo. Vuelve a intentarlo.");
        const member = latest.data.find((row) => row.project_id === input.project_id &&
          row.user_id === input.assigned_user_id && row.user_role_code === "collaborator");
        if (!member) {
          throw new Error("El responsable ya no está disponible. Elige otra persona.");
        }
        input = { ...input, expected_member_id: member.id };
      }
      if (!task) return createProjectTask(input);

      const { assigned_user_id, expected_member_id, title, description, ...rest } = input;
      return updateProjectTask(task.id, {
        ...(assigned_user_id !== task.assigned_user_id && { assigned_user_id, expected_member_id }),
        ...(title !== task.title && { title }),
        ...(description !== (task.description || null) && { description: description ?? "" }),
        ...(rest.ticket_id !== undefined && { ticket_id: rest.ticket_id, finding_id: rest.finding_id }),
      });
    },
    onSuccess: (saved) => {
      for (const queryKey of [QK.myTasks(), QK.portalProjectTasks(saved.project_id), QK.tracking(saved.project_id)]) {
        void qc.invalidateQueries({ queryKey });
      }
      onClose();
      void notifySuccess(task ? "Tarea actualizada" : "Tarea creada", assigneeLabel(saved.assigned_user_id, saved.assigned_user_name));
    },
    onError: (error) => notifyError(task ? "No se pudo actualizar la tarea" : "No se pudo crear la tarea", error.message),
  });

  return (
    <Modal isOpen title={task ? `Editar tarea #${task.id}` : "Nueva tarea"} onClose={() => { if (!save.isPending) onClose(); }}>
      <form className="grid gap-3" onSubmit={form.handleSubmit(({ title, description }) => {
        if (!canAssign || save.isPending) return;
        save.mutate({
          project_id: projectId, assigned_user_id: ownerId, title, description: description || null,
          ...(changed && evidencePatch(task?.evidence, selected ?? null)),
        });
      })}>
        <fieldset className="grid gap-3" disabled={save.isPending}>
          {task ? <p><strong>Proyecto</strong> {task.project_name}</p> : <label className="form-field">Proyecto
            <select required className="input" value={selectedProject ? projectId : ""} onChange={(e) => {
              setProjectId(Number(e.target.value));
              setOwnerId(userId);
              setSelection("");
            }}>
              <option value="">Selecciona un proyecto</option>
              {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>}
          {!task && projects.isError && <p role="alert">No se pudieron cargar los proyectos. <button type="button" onClick={() => void projects.refetch()}>Reintentar</button></p>}
          <label className="form-field">Responsable
            <select required className="input" value={ownerId || ""} onChange={(e) => setOwnerId(Number(e.target.value))}>
              {!ownerId && <option value="" disabled>Elige un responsable</option>}
              <option value={userId}>Asignarme la tarea</option>
              {task && task.assigned_user_id !== userId &&
                !collaborators.some(member => member.userId === task.assigned_user_id) && (
                <option value={task.assigned_user_id}>{assigneeLabel(task.assigned_user_id, task.assigned_user_name)} (actual)</option>
              )}
              {collaborators.map((member) => <option key={member.userId} value={member.userId}>{member.label}</option>)}
            </select>
          </label>
          {!ownerId && <p role="alert">El responsable ya no está disponible. Elige otra persona.</p>}
          {team.isFetching && <p role="status">Cargando carnalitos…</p>}
          {team.isError && <p role="alert">No se pudo cargar el equipo. <button type="button" onClick={() => void team.refetch()}>Reintentar</button></p>}
          <label className="form-field">Título
            <input className="input" required maxLength={160} {...form.register("title")} />
          </label>
          {form.formState.errors.title && <p role="alert">{form.formState.errors.title.message}</p>}
          <label className="form-field">Descripción opcional
            <textarea className="input" maxLength={500} {...form.register("description")} />
          </label>
          {projectId > 0 && <>
            <label className="form-field">Ticket o hallazgo (opcional)
              <select className="input" value={selection} onChange={event => setSelection(event.target.value)}
                disabled={!evidence.isSuccess || evidence.isFetching}>
                <option value="">Sin vínculo</option>
                {selection && !selected && <option value={selection} disabled>
                  {changed ? "Vínculo no disponible" : "Conservar vínculo actual"}
                </option>}
                {options.map(option => (
                  <option key={evidenceKey(option)} value={evidenceKey(option)}>{evidenceLabel(option)}</option>
                ))}
              </select>
            </label>
            {evidence.isFetching && <p role="status">Buscando vínculos del proyecto…</p>}
            {evidence.isError && <p role="alert">No se pudieron cargar los vínculos.{" "}
              <button type="button" onClick={() => void evidence.refetch()}>Reintentar</button>
            </p>}
            {evidence.isSuccess && !options.length && !selection && (
              <p className="muted-small">No hay tickets ni hallazgos disponibles para este proyecto.</p>
            )}
            {unavailable && !evidence.isFetching && <p role="alert">El vínculo elegido ya no está disponible. Elige otro o déjalo sin vínculo.</p>}
          </>}
          <button type="submit" disabled={!canAssign} className="button button-primary">
            {task ? "Guardar cambios" : "Crear tarea"}
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}
