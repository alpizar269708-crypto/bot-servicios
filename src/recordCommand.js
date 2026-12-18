"use strict";

const RECORD_TIME_ZONE = "America/Mexico_City";
const weekdayNames = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const weekdayLookup = new Map(weekdayNames.map((name, index) => [normalize(name), index]));

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: RECORD_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23"
});

function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function zonedParts(value) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = Object.fromEntries(partsFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second)
  };
}

function zonedDateToUtc(parts) {
  const desired = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour || 0, parts.minute || 0, parts.second || 0);
  let guess = desired;
  for (let attempt = 0; attempt < 4; attempt++) {
    const actual = zonedParts(new Date(guess));
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const adjustment = desired - represented;
    guess += adjustment;
    if (adjustment === 0) break;
  }
  return new Date(guess);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function monthDate(anchor, monthsAfterAnchor) {
  const monthIndex = anchor.year * 12 + (anchor.month - 1) + monthsAfterAnchor;
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  return { year, month, day: Math.min(anchor.day, daysInMonth(year, month)) };
}

function dateAtTime(year, month, day, timeParts) {
  return zonedDateToUtc({
    year, month, day,
    hour: timeParts.hour,
    minute: timeParts.minute,
    second: 0
  });
}

function addCalendarPeriod(anchorDate, unit, amount) {
  const anchor = zonedParts(anchorDate);
  if (unit === "minutes") {
    return new Date(anchorDate.getTime() + amount * 60 * 1000);
  }
  if (unit === "months") {
    const target = monthDate(anchor, amount);
    return dateAtTime(target.year, target.month, target.day, anchor);
  }
  const days = amount * (unit === "weeks" ? 7 : 1);
  const localDate = new Date(Date.UTC(anchor.year, anchor.month - 1, anchor.day + days));
  return dateAtTime(localDate.getUTCFullYear(), localDate.getUTCMonth() + 1, localDate.getUTCDate(), anchor);
}

function localDayNumber(parts) {
  return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / 86400000);
}

function nextRecordOccurrence(record, afterDate = new Date()) {
  const schedule = record?.schedule || {};
  const createdAt = record?.createdAt instanceof Date ? record.createdAt : new Date(record?.createdAt);
  if (!Number.isFinite(createdAt.getTime())) return null;
  const anchor = zonedParts(createdAt);
  const after = afterDate instanceof Date ? afterDate : new Date(afterDate);
  if (!Number.isFinite(after.getTime())) return null;
  const afterParts = zonedParts(after);

  if (schedule.mode === "once") return null;

  if (schedule.mode === "interval") {
    const interval = Math.max(1, Number(schedule.interval) || 1);
    if (schedule.unit === "minutes") {
      const periodMs = interval * 60 * 1000;
      const elapsedMs = after.getTime() - createdAt.getTime();
      const steps = Math.max(1, Math.floor(Math.max(0, elapsedMs) / periodMs) + 1);
      return new Date(createdAt.getTime() + steps * periodMs);
    }
    if (schedule.unit === "months") {
      const monthDifference = (afterParts.year - anchor.year) * 12 + afterParts.month - anchor.month;
      let steps = Math.max(interval, Math.floor(Math.max(0, monthDifference) / interval) * interval);
      for (let attempt = 0; attempt < 240; attempt++, steps += interval) {
        const target = monthDate(anchor, steps);
        const candidate = dateAtTime(target.year, target.month, target.day, anchor);
        if (candidate.getTime() > after.getTime()) return candidate;
      }
      return null;
    }

    const periodDays = interval * (schedule.unit === "weeks" ? 7 : 1);
    const dayDifference = localDayNumber(afterParts) - localDayNumber(anchor);
    let steps = Math.max(1, Math.floor(Math.max(0, dayDifference) / periodDays) + 1);
    for (let attempt = 0; attempt < 1000; attempt++, steps++) {
      const targetDay = anchor.day + (steps * periodDays);
      const target = new Date(Date.UTC(anchor.year, anchor.month - 1, targetDay));
      const candidate = dateAtTime(target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate(), anchor);
      if (candidate.getTime() > after.getTime()) return candidate;
    }
    return null;
  }

  if (schedule.mode === "monthly_day") {
    let monthOffset = (afterParts.year - anchor.year) * 12 + afterParts.month - anchor.month;
    monthOffset = Math.max(0, monthOffset);
    for (let attempt = 0; attempt < 24; attempt++, monthOffset++) {
      const target = monthDate({ ...anchor, day: Number(schedule.day) }, monthOffset);
      const candidate = dateAtTime(target.year, target.month, target.day, anchor);
      if (candidate.getTime() > after.getTime()) return candidate;
    }
    return null;
  }

  if (schedule.mode === "weekday") {
    const targetWeekday = Number(schedule.weekday);
    const currentDay = new Date(Date.UTC(afterParts.year, afterParts.month - 1, afterParts.day)).getUTCDay();
    let daysAhead = (targetWeekday - currentDay + 7) % 7;
    let candidate = dateAtTime(
      afterParts.year,
      afterParts.month,
      afterParts.day + daysAhead,
      anchor
    );
    if (candidate.getTime() <= after.getTime()) {
      daysAhead += 7;
      candidate = dateAtTime(
        afterParts.year,
        afterParts.month,
        afterParts.day + daysAhead,
        anchor
      );
    }
    return candidate;
  }

  return null;
}

function parseUnit(value) {
  const unit = normalize(value);
  if (/^minutos?$/.test(unit)) return "minutes";
  if (/^dias?$/.test(unit)) return "days";
  if (/^semanas?$/.test(unit)) return "weeks";
  if (/^mes(?:es)?$/.test(unit)) return "months";
  return null;
}

function parseRecordCommand(input, now = new Date()) {
  const raw = String(input || "").trim().replace(/^!/, "").trim();
  const normalized = normalize(raw);

  if (/^records?$/.test(normalized) || /^record\s+(?:lista|listar)$/.test(normalized)) {
    return { type: "list" };
  }
  if (/^record\s+ayuda$/.test(normalized) || normalized === "record") {
    return { type: "help" };
  }

  const control = normalized.match(/^record\s+(cancelar|pausar|reanudar|activar)\s+(\d+)$/);
  if (control) {
    const actionMap = { cancelar: "cancel", pausar: "pause", reanudar: "resume", activar: "resume" };
    const number = Number(control[2]);
    if (!Number.isSafeInteger(number) || number < 1) return { type: "invalid" };
    return { type: actionMap[control[1]], number };
  }

  const match = raw.match(/^record\s+([^:]+)\s*:\s*(.+)$/i);
  if (!match) return { type: "invalid" };

  const timing = normalize(match[1]);
  const description = match[2].trim();
  if (!description || description.length > 500) return { type: "invalid" };

  const createdAt = now instanceof Date ? new Date(now) : new Date(now);
  if (!Number.isFinite(createdAt.getTime())) return { type: "invalid" };

  let schedule;
  let remaining = null;
  let nextAt;

  let parsed = timing.match(/^(\d{1,3})\s+(minutos?|dias?|semanas?|mes(?:es)?)$/);
  if (parsed) {
    const count = Number(parsed[1]);
    const unit = parseUnit(parsed[2]);
    if (!count || count > 365 || !unit) return { type: "invalid" };
    schedule = { mode: "interval", interval: 1, unit };
    remaining = count;
    nextAt = nextRecordOccurrence({ createdAt, schedule }, createdAt);
  } else if ((parsed = timing.match(/^en\s+(\d{1,3})\s+(minutos?|dias?|semanas?|mes(?:es)?)$/))) {
    const amount = Number(parsed[1]);
    const unit = parseUnit(parsed[2]);
    if (!amount || amount > 365 || !unit) return { type: "invalid" };
    schedule = { mode: "once", interval: amount, unit };
    nextAt = addCalendarPeriod(createdAt, unit, amount);
  } else if ((parsed = timing.match(/^cada\s+(\d{1,3})\s+(minutos?|dias?|semanas?|mes(?:es)?)$/))) {
    const interval = Number(parsed[1]);
    const unit = parseUnit(parsed[2]);
    if (!interval || interval > 365 || !unit) return { type: "invalid" };
    schedule = { mode: "interval", interval, unit };
    nextAt = nextRecordOccurrence({ createdAt, schedule }, createdAt);
  } else if ((parsed = timing.match(/^cada\s+(\d{1,2})(?:\s+de\s+(?:cada\s+)?mes)?$/))) {
    const day = Number(parsed[1]);
    if (day < 1 || day > 31) return { type: "invalid" };
    schedule = { mode: "monthly_day", day };
    nextAt = nextRecordOccurrence({ createdAt, schedule }, createdAt);
  } else if ((parsed = timing.match(/^cada\s+(domingo|lunes|martes|miercoles|jueves|viernes|sabado)$/))) {
    const weekday = weekdayLookup.get(parsed[1]);
    schedule = { mode: "weekday", weekday };
    nextAt = nextRecordOccurrence({ createdAt, schedule }, createdAt);
  } else {
    return { type: "invalid" };
  }

  if (!nextAt || !Number.isFinite(nextAt.getTime())) return { type: "invalid" };
  return {
    type: "create",
    description,
    createdAt,
    schedule,
    remaining,
    nextAt,
    timezone: RECORD_TIME_ZONE
  };
}

function formatRecordDate(value) {
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: RECORD_TIME_ZONE,
    dateStyle: "medium",
    timeStyle: "short"
  }).format(value instanceof Date ? value : new Date(value));
}

function formatRecordSchedule(schedule, remaining = null) {
  if (schedule?.mode === "once") {
    return "una sola vez";
  }
  if (schedule?.mode === "monthly_day") {
    return "cada día " + schedule.day + " del mes";
  }
  if (schedule?.mode === "weekday") {
    return "cada " + weekdayNames[schedule.weekday];
  }
  const unitLabel = schedule?.unit === "minutes"
    ? (schedule.interval === 1 ? "minuto" : "minutos")
    : schedule?.unit === "months"
      ? (schedule.interval === 1 ? "mes" : "meses")
      : schedule?.unit === "weeks"
        ? (schedule.interval === 1 ? "semana" : "semanas")
        : (schedule.interval === 1 ? "día" : "días");
  const cadence = schedule?.interval === 1
    ? (schedule?.unit === "minutes" ? "cada minuto" : schedule?.unit === "months" ? "cada mes" : schedule?.unit === "weeks" ? "cada semana" : "cada día")
    : "cada " + schedule.interval + " " + unitLabel;
  return remaining == null ? cadence : cadence + " · " + remaining + (remaining === 1 ? " aviso pendiente" : " avisos pendientes");
}

function formatRecordList(rows = []) {
  if (!rows.length) {
    return [
      "Tu agenda está vacía.",
      "",
      "Para crear un recordatorio, escribe:",
      "*record 3 meses: recarga a Miguel*"
    ].join("\n");
  }

  return rows.map((record, index) => {
    const status = record.status === "paused" ? "⏸️ En pausa" : "🟢 Activo";
    const next = record.nextAt ? formatRecordDate(record.nextAt) : "por definir";
    const frequency = formatRecordSchedule(record.schedule, record.remaining);
    return [
      (index + 1) + ". *" + record.text + "*",
      "   " + status + " · " + frequency,
      "   Próximo aviso: " + next,
      ...(record.lastError ? ["   ⚠️ Último error: " + String(record.lastError).slice(0, 250)] : [])
    ].join("\n");
  }).join("\n\n");
}

function recordHelpText() {
  return [
    "⏰ *Recordatorios*",
    "Crea un aviso con *record*, el periodo, dos puntos y la descripción.",
    "",
    "*Repetir durante un tiempo limitado*",
    "Se envía un aviso por periodo y termina automáticamente.",
    "*record 3 meses: recarga a Miguel*",
    "*record 4 semanas: llamar al proveedor*",
    "*record 5 días: revisar pagos*",
    "*record 3 minutos: probar recordatorio (tres avisos, uno por minuto)*",
    "",
    "*Repetir sin fecha de fin*",
    "*record cada 24: pagar recibo*",
    "*record cada lunes: revisar pendientes*",
    "*record cada 15 días: revisar inventario*",
    "*record cada 2 meses: renovar servicio*",
    "",
    "*Una sola vez*",
    "*record en 3 meses: renovar contrato*",
    "*record en 1 minuto: probar aviso único*",
    "",
    "*Administrar*",
    "*records* — consultar la agenda",
    "*record pausar 2* — pausar un aviso",
    "*record reanudar 2* — reanudarlo",
    "*record cancelar 2* — cancelarlo",
    "*record probar* — prueba inmediata de envío a este chat.",
    "*record estado* — muestra el estado del programador y los últimos errores.",
    "",
    "Los avisos se envían a la misma hora en que se creó el recordatorio.",
    "Horario: Ciudad de México. Solo disponible en el chat privado del propietario."
  ].join("\n");
}

module.exports = {
  RECORD_TIME_ZONE,
  parseRecordCommand,
  nextRecordOccurrence,
  formatRecordDate,
  formatRecordSchedule,
  formatRecordList,
  recordHelpText
};
