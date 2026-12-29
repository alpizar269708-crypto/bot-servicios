"use strict";

function normalizeName(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\\s+/g, " ");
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

function tokenMatchCost(queryToken, nameToken) {
  if (queryToken === nameToken) return 0;

  // Se permite escribir solo una parte de una palabra significativa.
  // Evitamos que "Lali" coincida por accidente con la partícula "la".
  if (
    Math.min(queryToken.length, nameToken.length) >= 4 &&
    (queryToken.includes(nameToken) || nameToken.includes(queryToken))
  ) {
    return 0.8 + Math.abs(queryToken.length - nameToken.length) * 0.15;
  }

  // Tolera errores tipográficos pequeños, pero no aproxima palabras cortas.
  const maxDistance = queryToken.length >= 8 ? 2 : queryToken.length >= 4 ? 1 : 0;
  if (!maxDistance) return null;

  const distance = editDistance(queryToken, nameToken);
  return distance > 0 && distance <= maxDistance ? distance * 1.2 : null;
}

function rankPersonNameMatches(query, people) {
  const normalizedQuery = normalizeName(query);
  const queryWords = normalizedQuery.split(/\\s+/).filter(Boolean);
  if (!queryWords.length) return [];

  const ranked = [];

  for (const person of people || []) {
    const normalizedName = normalizeName(person.normalizedName || person.name);
    const nameWords = normalizedName.split(/\\s+/).filter(Boolean);
    if (!nameWords.length) continue;

    if (normalizedName === normalizedQuery) {
      ranked.push({ person, score: -10, exactName: true });
      continue;
    }

    // Se asigna primero la palabra consultada más específica a una palabra
    // distinta del nombre para evitar falsos positivos por tokens cortos.
    const orderedQueryWords = [...queryWords].sort((a, b) => b.length - a.length);
    const unusedIndexes = new Set(nameWords.map((_, index) => index));
    let score = 0;
    let matched = true;

    for (const queryWord of orderedQueryWords) {
      let best = null;
      for (const index of unusedIndexes) {
        const cost = tokenMatchCost(queryWord, nameWords[index]);
        if (cost === null) continue;
        if (!best || cost < best.cost) best = { index, cost };
      }
      if (!best) {
        matched = false;
        break;
      }
      unusedIndexes.delete(best.index);
      score += best.cost;
    }

    if (!matched) continue;

    const extraWords = Math.max(0, nameWords.length - queryWords.length);
    score += extraWords * 0.12;

    // La frase completa y en el mismo orden es una señal fuerte.
    const phraseMatch = (" " + normalizedName + " ").includes(" " + normalizedQuery + " ");
    if (phraseMatch) score -= 0.65;

    ranked.push({ person, score, exactName: false, phraseMatch });
  }

  ranked.sort((a, b) =>
    a.score - b.score ||
    normalizeName(a.person.name).localeCompare(normalizeName(b.person.name), "es")
  );

  if (!ranked.length) return [];
  if (ranked[0].exactName || ranked.length === 1) return [ranked[0].person];

  // Si el primer resultado aventaja claramente al siguiente, se elige solo.
  // Si están próximos, se conserva la pregunta con la lista numerada.
  const margin = ranked[1].score - ranked[0].score;
  if (margin >= 0.9) return [ranked[0].person];

  return ranked
    .filter(item => item.score - ranked[0].score < 0.9)
    .slice(0, 20)
    .map(item => item.person);
}

module.exports = { rankPersonNameMatches };
