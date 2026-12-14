import { z } from "zod";

const singleLine = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, message).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u, message);

function isMeetingLink(value: string) {
  if (!value) return true;
  if (!/^https:\/\/[^/]/i.test(value) || /[\s\\\p{Cc}]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

// Los avisos anteriores siguen siendo legibles. Solo el envío exige una fecha futura.
export const meetingSchema = z.object({
  subject: singleLine(120, "Escribe el asunto de la reunión en una línea."),
  day: z.iso.date("Elige una fecha válida."),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Elige la hora de inicio en Lima."),
  duration: z.string().regex(/^[1-9]\d{0,3}$/, "Indica la duración en minutos enteros.")
    .refine((value) => Number(value) <= 1440, "La duración máxima es de 24 horas."),
  medium: singleLine(80, "Indica el medio o lugar de la reunión."),
  link: z.string().trim().max(2048, "Usa un enlace de hasta 2048 caracteres.")
    .refine(isMeetingLink, "Usa un enlace HTTPS sin usuario ni contraseña o deja el campo vacío."),
});

export type Meeting = z.infer<typeof meetingSchema>;

export function meetingStart({ day, time }: Meeting) {
  return new Date(`${day}T${time}:00-05:00`);
}

export const newMeetingSchema = meetingSchema.refine(
  (meeting) => meetingStart(meeting).getTime() > Date.now(),
  { path: ["time"], message: "Elige una fecha y hora futuras en Lima." },
);

// El cuerpo se entiende también en clientes que solo muestran texto y al crear una tarea.
export function meetingText(meeting: Meeting) {
  const { subject, day, time, duration, medium, link } = meeting;
  return [
    "Reunión de proyecto",
    subject,
    `${day} a las ${time} (Lima, UTC-5)`,
    `${duration} min · ${medium}`,
    ...(link ? [link] : []),
  ].join("\n");
}

export function readMeeting({ body, from_team }: { body: string; from_team: boolean }): Meeting | null {
  if (!from_team || !body.startsWith("Reunión de proyecto\n")) return null;
  const [, subject, when, where, link = ""] = body.split("\n");
  const [day, time] = when?.split(" a las ") ?? [];
  const result = meetingSchema.safeParse({
    subject, day, time: time?.slice(0, 5),
    duration: where?.split(" ")[0], medium: where?.slice(where.indexOf(" · ") + 3), link,
  });
  return result.success && meetingText(result.data) === body ? result.data : null;
}

function calendarDate(date: Date) {
  return date.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
}

function calendarText(value: string) {
  return value.replace(/[\\;,]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");
}

// iCalendar limita cada línea a 75 octetos, incluido el espacio de continuación.
function foldLine(line: string) {
  const encoder = new TextEncoder();
  let size = 0;
  let result = "";
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (size + bytes > 75) {
      result += "\r\n ";
      size = 1;
    }
    size += bytes;
    result += character;
  }
  return result;
}

export function meetingCalendar(meeting: Meeting, message: { id: number; created_at: string }) {
  const start = meetingStart(meeting);
  const end = new Date(start.getTime() + Number(meeting.duration) * 60_000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ninja Tech//Proyectos//ES",
    "BEGIN:VEVENT",
    `UID:proyecto-mensaje-${message.id}@ninjatech`,
    `DTSTAMP:${calendarDate(new Date(message.created_at))}`,
    `DTSTART:${calendarDate(start)}`,
    `DTEND:${calendarDate(end)}`,
    `SUMMARY:${calendarText(meeting.subject)}`,
    `LOCATION:${calendarText(meeting.medium)}`,
    ...(meeting.link ? [`URL:${new URL(meeting.link).href}`] : []),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(foldLine).join("\r\n");
}
