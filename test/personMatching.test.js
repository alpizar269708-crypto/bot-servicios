"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { rankPersonNameMatches } = require("../src/personMatching");

const people = [
  { _id: "lali", name: "Lali", normalizedName: "lali" },
  { _id: "esther", name: "Esther la de René", normalizedName: "esther la de rene" },
  { _id: "mari", name: "mari la de Gustavo", normalizedName: "mari la de gustavo" }
];

test("una coincidencia exacta gana y no incluye nombres que solo contienen una partícula corta", () => {
  const matches = rankPersonNameMatches("Lali", people);
  assert.deepEqual(matches.map(person => person.name), ["Lali"]);
});

test("un nombre con un error tipográfico pequeño se selecciona cuando es la única coincidencia", () => {
  const matches = rankPersonNameMatches("ester", people);
  assert.deepEqual(matches.map(person => person.name), ["Esther la de René"]);
});

test("una referencia distintiva por varias palabras selecciona a la persona correcta", () => {
  const matches = rankPersonNameMatches("la de René", people);
  assert.deepEqual(matches.map(person => person.name), ["Esther la de René"]);
});

test("si una referencia corta coincide de forma similar con varias personas, conserva la desambiguación", () => {
  const matches = rankPersonNameMatches("rene", [
    people[1],
    { _id: "rene2", name: "Mario el de René", normalizedName: "mario el de rene" }
  ]);
  assert.deepEqual(matches.map(person => person.name), [
    "Esther la de René",
    "Mario el de René"
  ]);
});

test("un nombre completo exacto tiene prioridad sobre coincidencias parciales", () => {
  const matches = rankPersonNameMatches("Esther la de René", [
    people[1],
    { _id: "esther2", name: "Esther la de Raúl", normalizedName: "esther la de raul" }
  ]);
  assert.deepEqual(matches.map(person => person.name), ["Esther la de René"]);
});

test("no acepta una coincidencia basada únicamente en palabras de una o dos letras", () => {
  assert.deepEqual(rankPersonNameMatches("la", people), [
    people[1],
    people[2]
  ]);
});
