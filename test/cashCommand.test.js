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

test("no interpreta conceptos ni palabras del nombre como comandos de pago", () => {
  assert.equal(isPaymentWord("Cuerda"), false);
  assert.equal(parseImmediateCashServiceText("Juan Pérez 300 Cuerda"), null);
  assert.equal(parseImmediateCashServiceText("Juan P 300"), null);
  assert.equal(parseImmediateCashServiceText("300 Juan P"), null);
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

test("el acuse de servicio pagado incluye el numero, el importe y el total de la cuenta", () => {
  assert.equal(
    formatCashServiceConfirmation("Lena", 365, 23, 95074),
    "*✅ SERVICIO 23 PAGADO*\n" +
    "*👤 Lena*\n" +
    "💵 *PAGADO:* $365\n\n" +
    "💰 Total: *$95,074*\n\n" +
    "✅ Servicio y pago registrados"
  );
});
