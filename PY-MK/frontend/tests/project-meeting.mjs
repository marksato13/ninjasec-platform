import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const { meetingCalendar, meetingText, newMeetingSchema, readMeeting } = require("../src/components/tracking/project-meeting.ts");

const meeting = {
  subject: "Revisión de entregables", day: "2099-12-31", time: "23:45",
  duration: "45", medium: "Discord", link: "https://example.org/sala?reunion=1",
};
const message = { id: 15, created_at: "2026-12-14T15:00:00Z", from_team: true };

test("el aviso cabe en el mensaje original y se lee como texto aun sin tarjeta", () => {
  for (const variant of [meeting, { ...meeting, medium: "Sala 2", link: "" },
    { ...meeting, medium: "Microsoft Teams", subject: "á".repeat(120), link: "https://example.org/" + "a".repeat(2028) }]) {
    const body = meetingText(newMeetingSchema.parse(variant));
    assert.ok(body.length <= 4000);
    assert.match(body, /2099-12-31 a las 23:45 \(Lima, UTC-5\)/);
    assert.ok(body.includes(variant.subject));
    assert.ok(body.includes(variant.medium));
    assert.deepEqual(readMeeting({ ...message, body }), variant);
  }
});

test("los mensajes del cliente y los avisos incompletos o alterados siguen siendo texto", () => {
  const body = meetingText(meeting);
  assert.equal(readMeeting({ ...message, from_team: false, body }), null);
  for (const text of ["Hola", "Reunión de proyecto\n", body + "\nOtro detalle", body.replace("Lima", "Bogotá")]) {
    assert.equal(readMeeting({ ...message, body: text }), null);
  }
});

test("se valida el horario en Lima al enviar y se conserva el aviso pasado para consulta", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2100-01-01T04:44:59Z") });
  assert.equal(newMeetingSchema.safeParse(meeting).success, true);
  t.mock.timers.tick(1000);
  assert.equal(newMeetingSchema.safeParse(meeting).success, false);
  assert.deepEqual(readMeeting({ ...message, body: meetingText(meeting) }), meeting);
});

test("fecha imposible, duración fuera de rango, campos vacíos o saltos de línea invalidan el aviso", () => {
  for (const fields of [
    { subject: " " }, { medium: "" }, { day: "2099-02-29" }, { time: "24:00" },
    { duration: "0" }, { duration: "1441" }, { duration: "12.5" },
    { subject: "Prueba\r\nEND:VEVENT" }, { medium: "Sala\nEnlace" },
  ]) {
    const bad = { ...meeting, ...fields };
    assert.equal(newMeetingSchema.safeParse(bad).success, false, JSON.stringify(fields));
    assert.equal(readMeeting({ ...message, body: meetingText(bad) }), null);
  }
});

test("un enlace inválido o con credenciales no se activa al enviar ni al leer", () => {
  for (const link of [
    "javascript:alert(1)", "http://example.org/", "//example.org", "https://", "https:///a",
    "https://equipo@example.org", "https://example.org\\@otro.example", "https://example.org/\nSala",
  ]) {
    const bad = { ...meeting, link };
    assert.equal(newMeetingSchema.safeParse(bad).success, false, link);
    assert.equal(readMeeting({ ...message, body: meetingText(bad) }), null, link);
  }
});

test("el calendario cruza medianoche en Lima, escapa texto y pliega líneas UTF-8 sin agregar invitados", () => {
  const input = { ...meeting, subject: "Coordinación, QA; " + "🗓".repeat(40), medium: "Sala A\\B" };
  const calendar = meetingCalendar(input, message);
  assert.ok(calendar.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n"));
  assert.ok(calendar.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  assert.equal(calendar, meetingCalendar(input, message));
  assert.doesNotMatch(calendar, /ATTENDEE|ORGANIZER|METHOD:REQUEST/);
  const lines = calendar.replaceAll("\r\n ", "").split("\r\n");
  assert.ok(lines.includes("DTSTAMP:20261214T150000Z"));
  assert.ok(lines.includes("DTSTART:21000101T044500Z"));
  assert.ok(lines.includes("DTEND:21000101T053000Z"));
  assert.ok(lines.includes("LOCATION:Sala A\\\\B"));
  assert.ok(lines.includes("SUMMARY:Coordinación\\, QA\\; " + "🗓".repeat(40)));
  assert.ok(lines.includes("URL:" + meeting.link));
  assert.doesNotMatch(meetingCalendar({ ...meeting, link: "" }, message), /URL:/);
});
