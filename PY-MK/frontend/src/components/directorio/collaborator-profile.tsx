import type { CollaboratorProfile, UserCertificationItem } from "@/lib/api";
import { estadoCertificacion } from "@/components/formacion/utils";
import { Modal } from "@/components/ui/modal";
import d from "./directorio.module.css";

type ProfileProps = {
  profile: CollaboratorProfile;
  name: string;
  availability: string;
  skills: string[];
  certificates: UserCertificationItem[];
  certificationStatus: "pending" | "error" | "success";
  onClose: () => void;
};

// Estas fechas representan días del calendario. Convertirlas a la zona local
// podría mostrar el día anterior en Perú.
function calendarDate(value: string) {
  return value.slice(0, 10).split("-").reverse().join("/");
}

export function CollaboratorProfileDialog({
  profile, name, availability, skills, certificates, certificationStatus, onClose,
}: ProfileProps) {
  const approved = new Set((profile.approved_skills ?? []).map((skill) => skill.trim()).filter(Boolean));
  const normalize = (skill: string) => skill.toLocaleLowerCase("es");
  const known = new Set(Array.from(approved, normalize));
  const other = skills.map((skill) => skill.trim()).filter((skill) => {
    const key = normalize(skill);
    if (!key || known.has(key)) return false;
    known.add(key);
    return true;
  });

  return (
    <Modal isOpen focusTitle title={name} onClose={onClose} backdropClassName={d.profileBackdrop}>
      <div className={d.profile}>
        <dl className={d.profileFacts}>
          <div><dt>Cargo</dt><dd>{profile.position_title || "Sin cargo"}</dd></div>
          <div><dt>Disponibilidad</dt><dd>{availability}</dd></div>
          <div><dt>Área</dt><dd>{profile.area || "Sin asignar"}</dd></div>
          <div><dt>Nivel de experiencia</dt><dd>{profile.seniority || "Sin indicar"}</dd></div>
        </dl>
        {profile.bio?.trim() && <p className={d.bio}>{profile.bio}</p>}
        <section>
          <h4>Habilidades</h4>
          {approved.size || other.length ? (
            <ul className={d.skillList}>
              {[...approved, ...other].map((skill) => (
                <li key={skill} translate="no">
                  {skill}{approved.has(skill) && <span translate="yes"> · Aprobada</span>}
                </li>
              ))}
            </ul>
          ) : <p>Sin habilidades registradas.</p>}
        </section>
        <section>
          <h4>Certificaciones</h4>
          {certificationStatus === "pending" ? <p role="status">Cargando certificaciones…</p>
            : certificationStatus === "error" ? <p role="status">No se pudieron cargar las certificaciones.</p>
            : certificates.length === 0 ? <p>Sin certificaciones visibles.</p>
            : (
              <ul className={d.certificates}>
                {certificates.map((cert) => {
                  const state = estadoCertificacion(cert);
                  return (
                    <li key={cert.id}>
                      <div>
                        <strong>{cert.name}</strong>
                        {cert.issuer && <span>{cert.issuer}</span>}
                        {cert.issued_at && <span>Emitida el {calendarDate(cert.issued_at)}</span>}
                        <span>{cert.expires_at
                          ? `${cert.is_expired ? "Venció" : "Vence"} el ${calendarDate(cert.expires_at)}`
                          : "Sin fecha de vencimiento"}</span>
                      </div>
                      <span data-status={state.tono}>{state.texto}</span>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      </div>
    </Modal>
  );
}
