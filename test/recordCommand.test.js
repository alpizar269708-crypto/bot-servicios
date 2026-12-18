"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseRecordCommand,
  nextRecordOccurrence,
  formatRecordDate,
  formatRecordSchedule,
  formatRecordList,
  recordHelpText
} = require("../src/recordCommand");

const utc = value => new Date(value);
const local = value => formatRecordDate(value);

test("record 3 meses programa tres avisos mensuales a la misma hora de Ciudad de México", () => {
  const now = utc("2026-12-14T16:35:00.000Z"); // 10:35 en Ciudad de México
  const result = parseRecordCommand("record 3 meses: recarga a Miguel", now);

  assert.equal(result.type, "create");
  assert.equal(result.remaining, 3);
  assert.equal(result.schedule.mode, "interval");
  assert.equal(result.schedule.unit, "months");
  assert.equal(result.schedule.interval, 1);
  assert.equal(result.nextAt.toISOString(), "2027-01-14T16:35:00.000Z");
  assert.match(formatRecordSchedule(result.schedule, result.remaining), /cada mes.*3 avisos pendientes/);
});

test("record cada 24 permite el día 24 de cada mes", () => {
  const now = utc("2026-12-14T16:35:00.000Z");
  const result = parseRecordCommand("record cada 24: pagar recibo", now);

  assert.equal(result.type, "create");
  assert.equal(result.schedule.mode, "monthly_day");
  assert.equal(result.nextAt.toISOString(), "2026-12-24T16:35:00.000Z");
  assert.match(formatRecordSchedule(result.schedule), /día 24/);
});

test("record cada lunes calcula el próximo lunes en hora local", () => {
  const now = utc("2026-12-14T16:35:00.000Z"); // lunes, 10:35
  const result = parseRecordCommand("record cada lunes: revisar pendientes", now);

  assert.equal(result.type, "create");
  assert.equal(result.schedule.mode, "weekday");
  assert.equal(result.nextAt.toISOString(), "2026-12-21T16:35:00.000Z");
});

test("record cada 15 días conserva el intervalo y la hora", () => {
  const now = utc("2026-12-14T16:35:00.000Z");
  const result = parseRecordCommand("record cada 15 días: revisar inventario", now);

  assert.equal(result.schedule.interval, 15);
  assert.equal(result.nextAt.toISOString(), "2026-12-29T16:35:00.000Z");
});

test("record en 2 minutos crea un aviso único para probar el envío", () => {
  const now = utc("2026-12-18T16:35:30.000Z");
  const result = parseRecordCommand("record en 2 minutos: probar recordatorio", now);

  assert.equal(result.type, "create");
  assert.equal(result.schedule.mode, "once");
  assert.equal(result.schedule.unit, "minutes");
  assert.equal(result.nextAt.toISOString(), "2026-12-18T16:37:30.000Z");
  assert.equal(nextRecordOccurrence({ createdAt: now, schedule: result.schedule }, result.nextAt), null);
});

test("record cada 2 minutos programa recordatorios repetidos", () => {
  const now = utc("2026-12-18T16:35:30.000Z");
  const result = parseRecordCommand("record cada 2 minutos: probar repetición", now);

  assert.equal(result.type, "create");
  assert.equal(result.schedule.mode, "interval");
  assert.equal(result.schedule.interval, 2);
  assert.equal(result.schedule.unit, "minutes");
  assert.equal(result.nextAt.toISOString(), "2026-12-18T16:37:30.000Z");

  const next = nextRecordOccurrence(
    { createdAt: now, schedule: result.schedule },
    utc("2026-12-18T16:37:31.000Z")
  );
  assert.equal(next.toISOString(), "2026-12-18T16:39:30.000Z");
});

test("record 3 minutos crea tres avisos, uno por minuto", () => {
  const now = utc("2026-12-18T16:35:30.000Z");
  const result = parseRecordCommand("record 3 minutos: prueba corta", now);

  assert.equal(result.schedule.mode, "interval");
  assert.equal(result.schedule.interval, 1);
  assert.equal(result.schedule.unit, "minutes");
  assert.equal(result.remaining, 3);
  assert.equal(result.nextAt.toISOString(), "2026-12-18T16:36:30.000Z");
  assert.equal(formatRecordSchedule(result.schedule, result.remaining), "cada minuto · 3 avisos pendientes");
});

test("record en 3 meses crea un único aviso", () => {
  const now = utc("2026-12-14T16:35:00.000Z");
  const result = parseRecordCommand("record en 3 meses: renovar contrato", now);

  assert.equal(result.schedule.mode, "once");
  assert.equal(result.nextAt.toISOString(), "2027-03-14T16:35:00.000Z");
  assert.equal(nextRecordOccurrence({ createdAt: now, schedule: result.schedule }, result.nextAt), null);
});

test("el día ancla 31 se ajusta al fin de febrero y vuelve a 31 en marzo", () => {
  const createdAt = utc("2027-01-31T16:35:00.000Z");
  const created = parseRecordCommand("record 3 meses: revisar cuenta", createdAt);

  assert.equal(created.nextAt.toISOString(), "2027-02-28T16:35:00.000Z");
  const next = nextRecordOccurrence(
    { createdAt, schedule: created.schedule },
    created.nextAt
  );
  assert.equal(next.toISOString(), "2027-03-31T16:35:00.000Z");
});

test("las operaciones de administración reconocen el número del recordatorio", () => {
  assert.deepEqual(parseRecordCommand("record cancelar 2"), { type: "cancel", number: 2 });
  assert.deepEqual(parseRecordCommand("record pausar 3"), { type: "pause", number: 3 });
  assert.deepEqual(parseRecordCommand("record reanudar 3"), { type: "resume", number: 3 });
  assert.equal(parseRecordCommand("records").type, "list");
});

test("rechaza periodos ambiguos, cero, ausencia de dos puntos y mensajes vacíos", () => {
  assert.equal(parseRecordCommand("record 0 días: revisar").type, "invalid");
  assert.equal(parseRecordCommand("record cada 32: pagar").type, "invalid");
  assert.equal(parseRecordCommand("record 3 meses recarga Miguel").type, "invalid");
  assert.equal(parseRecordCommand("record 3 meses: ").type, "invalid");
});


test("la frecuencia se presenta con texto natural y contador pendiente", () => {
  assert.equal(
    formatRecordSchedule({ mode: "interval", interval: 1, unit: "months" }, 3),
    "cada mes · 3 avisos pendientes"
  );
  assert.equal(
    formatRecordSchedule({ mode: "interval", interval: 1, unit: "weeks" }, 1),
    "cada semana · 1 aviso pendiente"
  );
});

test("la ayuda de recordatorios es clara y no usa separadores recargados", () => {
  const help = recordHelpText();
  assert.match(help, /Recordatorios/);
  assert.match(help, /record cada 24: pagar recibo/);
  assert.match(help, /record en 1 minuto: probar aviso único/);
  assert.match(help, /record probar/);
  assert.match(help, /record estado/);
  assert.match(help, /record pausar 2/);
  assert.match(help, /Horario: Ciudad de México/i);
  assert.doesNotMatch(help, /━━━━━━━━|╭─|╰─/);
});

test("la agenda presenta errores de envío cuando un recordatorio no pudo entregarse", () => {
  const message = formatRecordList([{
    status: "active",
    text: "prueba de envío",
    schedule: { mode: "once", interval: 1, unit: "minutes" },
    remaining: null,
    nextAt: new Date("2026-12-18T16:37:00.000Z"),
    lastError: "No pude resolver el chat privado del propietario."
  }]);

  assert.match(message, /Último error: No pude resolver el chat privado del propietario/);
});

test("la agenda presenta cada recordatorio en texto simple y compacto", () => {
  const message = formatRecordList([{
    status: "active",
    text: "recarga a Miguel",
    schedule: { mode: "interval", interval: 1, unit: "months" },
    remaining: 2,
    nextAt: new Date("2027-01-14T16:35:00.000Z")
  }]);

  assert.match(message, /1\. \*recarga a Miguel\*/);
  assert.match(message, /🟢 Activo · cada mes · 2 avisos pendientes/);
  assert.match(message, /Próximo aviso:/);
  assert.doesNotMatch(message, /━━━━━━━━|╭─|╰─|│/);
});
