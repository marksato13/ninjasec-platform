"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { Modal } from "@/components/ui/modal";
import { createProjectTask, getProjectMembers, getProjects } from "@/lib/api";
import { notifyError, notifySuccess } from "@/lib/alerts";
import { QK } from "@/lib/query-keys";
import { assigneeLabel, taskAssignees } from "@/lib/task-assignees";

const fields = z.object({
  title: z.string().trim().min(1, "Escribe un título.").max(160),
  description: z.string().trim().max(500),
});

export function CreateTaskDialog({ userId, onClose }: { userId: number; onClose: () => void }) {
  const [projectId, setProjectId] = useState(0);
  const [ownerId, setOwnerId] = useState(userId);
  const projects = useQuery({ queryKey: QK.projects(), queryFn: getProjects });
  const team = useQuery({ queryKey: QK.projectMembers(projectId), queryFn: () => getProjectMembers(projectId), enabled: projectId > 0 });
  const collaborators = taskAssignees(team.data ?? [], projectId, userId);
  const selectedProject = projects.data?.some((project) => project.id === projectId);
  const delegated = ownerId !== userId;
  const available = collaborators.some((member) => member.userId === ownerId);
  // Si desaparece el responsable, el navegador no debe aparentar una autoasignación.
  if (delegated && ownerId && team.isSuccess && !available) setOwnerId(0);
  const canAssign = projects.isSuccess && selectedProject &&
    (!delegated || (team.isSuccess && !team.isFetching && available));
  const qc = useQueryClient();
  const form = useForm<z.infer<typeof fields>>({ resolver: zodResolver(fields) });
  const create = useMutation({
    mutationFn: async (input: Parameters<typeof createProjectTask>[0]) => {
      if (input.assigned_user_id !== userId) {
        // El equipo puede haber cambiado mientras se redactaba la tarea.
        const latest = await team.refetch();
        if (!latest.isSuccess) throw new Error("No se pudo verificar el equipo. Vuelve a intentarlo.");
        const member = latest.data.find((row) => row.project_id === input.project_id &&
          row.user_id === input.assigned_user_id && row.user_role_code === "collaborator");
        if (!member) {
          throw new Error("El responsable ya no está disponible. Elige otra persona.");
        }
        return createProjectTask({ ...input, expected_member_id: member.id });
      }
      return createProjectTask(input);
    },
    onSuccess: (task) => {
      for (const queryKey of [QK.myTasks(), QK.portalProjectTasks(task.project_id), QK.tracking(task.project_id)]) {
        void qc.invalidateQueries({ queryKey });
      }
      onClose();
      void notifySuccess("Tarea creada", assigneeLabel(task.assigned_user_id, task.assigned_user_name));
    },
    onError: (error) => notifyError("No se pudo crear la tarea", error.message),
  });

  return (
    <Modal isOpen title="Nueva tarea" onClose={() => { if (!create.isPending) onClose(); }}>
      <form className="grid gap-3" onSubmit={form.handleSubmit(({ title, description }) => {
        if (!canAssign || create.isPending) return;
        create.mutate({ project_id: projectId, assigned_user_id: ownerId, title, description: description || null });
      })}>
        <fieldset className="grid gap-3" disabled={create.isPending}>
          <label className="form-field">Proyecto
            <select required className="input" value={selectedProject ? projectId : ""} onChange={(e) => {
              setProjectId(Number(e.target.value));
              setOwnerId(userId);
            }}>
              <option value="">Selecciona un proyecto</option>
              {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>
          {projects.isError && <p role="alert">No se pudieron cargar los proyectos. <button type="button" onClick={() => void projects.refetch()}>Reintentar</button></p>}
          <label className="form-field">Responsable
            <select required className="input" value={ownerId || ""} onChange={(e) => setOwnerId(Number(e.target.value))}>
              {!ownerId && <option value="" disabled>Elige un responsable</option>}
              <option value={userId}>Asignarme la tarea</option>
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
          <button type="submit" disabled={!canAssign} className="button button-primary">Crear tarea</button>
        </fieldset>
      </form>
    </Modal>
  );
}
