"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isPaymentWord,
  parseImmediateCashServiceText,
  isMalformedCashServiceText,
  formatCashServiceConfirmation
} = require("../src/cashCommand");

test("acepta todas las variantes de cobro en efectivo al final", () => {
  for (const command of ["P", "pag", "paga", "pagado", "pág", "pago", "pagar"]) {
    assert.deepEqual(
      parseImmediateCashServiceText("Juan Pérez 300 " + command),
      { name: "Juan Pérez", amount: 300 },
      "comando: " + command
    );
  }
});

test("acepta pesos enteros con signo y separador de miles", () => {
  assert.deepEqual(
    parseImmediateCashServiceText("Juan Pérez $1,300 P"),
    { name: "Juan Pérez", amount: 1300 }
  );
});

test("acepta importe primero, P después y nombre al final", () => {
  assert.deepEqual(
    parseImmediateCashServiceText("20 P Beto"),
    { name: "Beto", amount: 20 }
  );
  assert.deepEqual(
    parseImmediateCashServiceText("215 p tio rey"),
    { name: "tio rey", amount: 215 }
  );
});

test("acepta importe primero, nombre después y P al final", () => {
  assert.deepEqual(
    parseImmediateCashServiceText("215 tio rey p"),
    { name: "tio rey", amount: 215 }
  );
  assert.deepEqual(
    parseImmediateCashServiceText("$1,300 Juan Pérez P"),
    { name: "Juan Pérez", amount: 1300 }
  );
});

test("no interpreta conceptos ni palabras del nombre como comandos de pago", () => {
  assert.equal(isPaymentWord("Cuerda"), false);
  assert.equal(parseImmediateCashServiceText("Juan Pérez 300 Cuerda"), null);
  assert.equal(parseImmediateCashServiceText("Juan P 300"), null);
  assert.deepEqual(parseImmediateCashServiceText("300 Juan P"), { name: "Juan", amount: 300 });
});

test("rechaza importes con centavos o separadores de miles ambiguos", () => {
  assert.equal(parseImmediateCashServiceText("Juan Pérez 300.50 P"), null);
  assert.equal(parseImmediateCashServiceText("Juan Pérez 300,50 P"), null);
});

test("identifica formatos de alta mal escritos para no ejecutar otro cobro por accidente", () => {
  assert.equal(isMalformedCashServiceText("Juan P 300"), true);
  assert.equal(isMalformedCashServiceText("Juan 300 P extra"), true);
  assert.equal(isMalformedCashServiceText("Juan Paz 300"), false);
  assert.equal(isMalformedCashServiceText("Juan 300,50 P"), true);
  assert.equal(isMalformedCashServiceText("Juan 300.50 P"), true);
  assert.equal(isMalformedCashServiceText("Juan Pérez 300 P"), false);
  assert.equal(isMalformedCashServiceText("Pagar Juan 300"), false);
});

test("el acuse de servicio pagado usa el formato solicitado con numero, importe y total", () => {
  assert.equal(
    formatCashServiceConfirmation("gonzalo", 300, 32, 96099),
    "*✅ SERVICIO 32*\n" +
    "👤 gonzalo\n" +
    "💵 *PAGADO:* $300\n\n" +
    "💰 Total: *$96,099*\n\n" +
    "✅ Servicio registrado y pagado"
  );
});
