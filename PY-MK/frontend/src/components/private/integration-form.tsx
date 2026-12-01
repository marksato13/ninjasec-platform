"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

import { createIntegration, DashboardClient } from "@/lib/api";
import { getStoredUser } from "@/lib/auth";

type ConnectorType = "pfSense" | "FortiGate" | "Wazuh";

type IntegrationFormProps = {
  clients: DashboardClient[];
  onCreated: () => void;
};

export function IntegrationForm({ clients, onCreated }: IntegrationFormProps) {
  const currentUser = getStoredUser();
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [connectorType, setConnectorType] = useState<ConnectorType>("pfSense");
  const [clientId, setClientId] = useState("");
  const [inventoryConfirmed, setInventoryConfirmed] = useState(false);
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inventoryConfirmed) {
      setStatus("Confirma primero que el cliente ya tiene equipos en Inventario.");
      return;
    }
    if (!clientId) {
      setStatus("Selecciona un cliente para registrar la consola.");
      return;
    }
    if (!currentUser?.organization_id) {
      setStatus("No se pudo detectar la organización de tu sesión.");
      return;
    }

    try {
      setIsSubmitting(true);
      await createIntegration({
        organization_id: currentUser.organization_id,
        client_id: Number(clientId),
        connector_type: connectorType,
        name,
        base_url: baseUrl,
      });

      setStatus("Consola registrada.");
      setName("");
      setBaseUrl("");
      setClientId("");
      setInventoryConfirmed(false);
      onCreated();
    } catch (err) {
      setStatus(`No se pudo registrar la consola${err instanceof Error ? `: ${err.message}` : "."}`);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="entity-form" onSubmit={handleSubmit}>
      <h3>Nueva consola</h3>
      <p className="form-status">
        Registra primero los equipos en <Link href="/dashboard/devices">Inventario</Link> y después su consola.
      </p>
      <select aria-label="Cliente" value={clientId} onChange={(event) => setClientId(event.target.value)} required>
        <option value="">Seleccionar cliente</option>
        {clients.map((client) => (
          <option key={client.id} value={String(client.id)}>{client.company_name}</option>
        ))}
      </select>
      <input aria-label="Nombre de la consola" maxLength={120} placeholder="Nombre" value={name} onChange={(event) => setName(event.target.value)} required />
      <input aria-label="Dirección de la consola" maxLength={255} placeholder="Dirección (https://…)" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} required />
      <select aria-label="Tipo de conector" value={connectorType} onChange={(event) => setConnectorType(event.target.value as ConnectorType)}>
        <option value="pfSense">pfSense</option>
        <option value="FortiGate">FortiGate</option>
        <option value="Wazuh">Wazuh</option>
      </select>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={inventoryConfirmed}
          onChange={(event) => setInventoryConfirmed(event.target.checked)}
        />
        El inventario del cliente ya está cargado.
      </label>
      {status ? <p className="form-status" role="status">{status}</p> : null}
      <button className="button button-primary" type="submit" disabled={isSubmitting || !inventoryConfirmed}>
        {isSubmitting ? "Registrando…" : "Registrar consola"}
      </button>
    </form>
  );
}
