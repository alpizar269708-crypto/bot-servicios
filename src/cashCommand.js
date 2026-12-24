"use strict";

function normalizeWord(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function editDistance(a, b) {
  const left = String(a || "");
  const right = String(b || "");
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let i = 1; i <= left.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const previous = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
      );
      diagonal = previous;
    }
  }
  return row[right.length];
}

function isPaymentWord(word) {
  const normalized = normalizeWord(word);
  if (!/[a-zñ]/i.test(normalized)) return false;
  if (normalized === "p" || normalized === "pa") return true;
  if (normalized.length < 3) return false;

  return ["pag", "pago", "pagado", "pagar", "paf"]
    .some(candidate => editDistance(normalized, candidate) <= 1);
}

function parseImmediateCashServiceText(text, prefix = "!") {
  let raw = String(text || "").trim();
  if (prefix && raw.startsWith(prefix)) raw = raw.slice(prefix.length).trim();

  const words = raw.split(/\\s+/).filter(Boolean);
  if (words.length < 3) return null;

  const amountPattern = /^\\$?(?:\\d+|\\d{1,3}(?:,\\d{3})+)$/;
  let amountToken;
  let name;

  // Formas aceptadas:
  // "Nombre Importe P", "Importe Nombre P" e "Importe P Nombre".
  if (amountPattern.test(words[0]) && normalizeWord(words[1]) === "p") {
    amountToken = words[0];
    name = words.slice(2).join(" ").replace(/[,;:]+$/g, "").trim();
  } else if (isPaymentWord(words[words.length - 1])) {
    if (amountPattern.test(words[0])) {
      amountToken = words[0];
      name = words.slice(1, -1).join(" ").replace(/[,;:]+$/g, "").trim();
    } else {
      amountToken = words[words.length - 2];
      name = words.slice(0, -2).join(" ").replace(/[,;:]+$/g, "").trim();
      if (!amountPattern.test(amountToken)) return null;
    }
  } else {
    return null;
  }

  if (!name || !/[\\p{L}]/u.test(name)) return null;

  const amount = Number(amountToken.replace(/[$,]/g, ""));
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;

  return { name, amount };
}

function isMalformedCashServiceText(text, prefix = "!") {
  let raw = String(text || "").trim();
  if (prefix && raw.startsWith(prefix)) raw = raw.slice(prefix.length).trim();

  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;

  // Para detectar un comando mal colocado usamos alias explícitos, no
  // coincidencia difusa: apellidos como "Paz" nunca deben convertirse en "pag".
  const explicitPaymentAliases = new Set([
    "p", "pa", "pag", "paga", "pago", "pagado", "pagar"
  ]);
  const paymentIndexes = words
    .map((word, index) => explicitPaymentAliases.has(normalizeWord(word)) ? index : -1)
    .filter(index => index >= 0);
  if (!paymentIndexes.length) return false;

  // "Pagar Juan ..." sigue siendo un comando de pago anterior, no un alta.
  if (paymentIndexes[0] === 0) return false;

  const hasAmount = words.some(word =>
    /^\$?\d[\d,.]*$/.test(word)
  );
  if (!hasAmount) return false;

  // Si hay una marca de pago junto a un importe, debe estar después del importe
  // y ser el último token. Nunca la tomamos de una palabra intermedia del nombre.
  return !parseImmediateCashServiceText(raw, "");
}

function formatCashServiceConfirmation(name, amount, serviceNumber, accountTotal) {
  const value = "$" + Math.round(Number(amount || 0)).toLocaleString("es-MX");
  const total = "$" + Math.round(Number(accountTotal || 0)).toLocaleString("es-MX");
  return [
    "*✅ SERVICIO " + serviceNumber + "*",
    "👤 " + name,
    "💵 *PAGADO:* " + value,
    "",
    "💰 Total: *" + total + "*",
    "",
    "✅ Servicio registrado y pagado"
  ].join("\n");
}

module.exports = {
  isPaymentWord,
  parseImmediateCashServiceText,
  isMalformedCashServiceText,
  formatCashServiceConfirmation
};
