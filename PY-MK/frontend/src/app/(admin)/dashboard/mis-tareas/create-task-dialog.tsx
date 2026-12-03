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

const fields = z.object({
  title: z.string().trim().min(1, "Escribe un título.").max(160),
  description: z.string().trim().max(500),
});

export function CreateTaskDialog({ userId, onClose }: { userId: number; onClose: () => void }) {
  const [projectId, setProjectId] = useState(0);
  const [ownerId, setOwnerId] = useState(userId);
  const projects = useQuery({ queryKey: QK.projects(), queryFn: getProjects });
  const team = useQuery({ queryKey: QK.projectMembers(projectId), queryFn: () => getProjectMembers(projectId), enabled: projectId > 0 });
  const collaborators = team.data?.filter((member) => member.user_role_code === "collaborator") ?? [];
  const qc = useQueryClient();
  const form = useForm<z.infer<typeof fields>>({ resolver: zodResolver(fields) });
  const create = useMutation({
    mutationFn: createProjectTask,
    onSuccess: (task) => {
      for (const queryKey of [QK.myTasks(), QK.portalProjectTasks(task.project_id), QK.tracking(task.project_id)]) {
        void qc.invalidateQueries({ queryKey });
      }
      onClose();
      void notifySuccess("Tarea creada", task.assigned_user_name);
    },
    onError: (error) => notifyError("No se pudo crear la tarea", error.message),
  });

  return (
    <Modal isOpen title="Nueva tarea" onClose={() => { if (!create.isPending) onClose(); }}>
      <form className="grid gap-3" onSubmit={form.handleSubmit(({ title, description }) => {
        if (!projectId || create.isPending) return;
        create.mutate({ project_id: projectId, assigned_user_id: ownerId, title, description: description || null });
      })}>
        <fieldset className="grid gap-3" disabled={create.isPending}>
          <label className="form-field">Proyecto
            <select required className="input" value={projectId || ""} onChange={(e) => {
              setProjectId(Number(e.target.value));
              setOwnerId(userId);
            }}>
              <option value="">Selecciona un proyecto</option>
              {projects.data?.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>
          {projects.isError && <p role="alert">No se pudieron cargar los proyectos. <button type="button" onClick={() => void projects.refetch()}>Reintentar</button></p>}
          <label className="form-field">Responsable
            <select className="input" value={ownerId} onChange={(e) => setOwnerId(Number(e.target.value))}>
              <option value={userId}>Asignarme la tarea</option>
              {collaborators.map((member) => <option key={member.id} value={member.user_id}>{member.user_name || member.user_email}</option>)}
            </select>
          </label>
          {team.isFetching && <p role="status">Cargando colaboradores…</p>}
          {team.isError && <p role="alert">No se pudo cargar el equipo. <button type="button" onClick={() => void team.refetch()}>Reintentar</button></p>}
          <label className="form-field">Título
            <input className="input" required maxLength={160} {...form.register("title")} />
          </label>
          {form.formState.errors.title && <p role="alert">{form.formState.errors.title.message}</p>}
          <label className="form-field">Descripción opcional
            <textarea className="input" maxLength={500} {...form.register("description")} />
          </label>
          <button type="submit" disabled={!projectId} className="button button-primary">Crear tarea</button>
        </fieldset>
      </form>
    </Modal>
  );
}
