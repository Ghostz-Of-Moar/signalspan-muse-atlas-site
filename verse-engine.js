(function () {
  "use strict";

  const WORD = /\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*/gu;
  const VOWEL = /\d$/;
  const STRESSED = /[12]$/;

  function normalize(word) {
    return word.normalize("NFC").toLocaleLowerCase("en-US").replace(/’/g, "'");
  }

  function tokenize(text) {
    return String(text).split(/\r?\n/).map((source, line) => {
      const tokens = [];
      let match;
      WORD.lastIndex = 0;
      while ((match = WORD.exec(source)) !== null) {
        const wordIndex = tokens.length;
        tokens.push({
          text: match[0],
          start: match.index,
          end: match.index + match[0].length,
          id: line + "-" + wordIndex,
          key: normalize(match[0]),
          line
        });
      }
      return tokens;
    });
  }

  function parseDictionary(text) {
    const dictionary = new Map();
    for (const rawLine of String(text).split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(";;;")) continue;
      const fields = line.split(/\s+/);
      const spelling = fields.shift();
      // CMU-style numbered spellings are alternate, rather than primary, entries.
      if (!spelling || /\(\d+\)$/.test(spelling) || fields.length === 0) continue;
      const key = normalize(spelling);
      if (!dictionary.has(key)) dictionary.set(key, fields);
    }
    return dictionary;
  }

  function stressedEnding(phones) {
    for (let index = phones.length - 1; index >= 0; index -= 1) {
      if (STRESSED.test(phones[index])) return phones.slice(index).map(phone => phone.replace(/\d$/, ""));
    }
    return null;
  }

  function lastVowel(phones) {
    for (let index = phones.length - 1; index >= 0; index -= 1) {
      if (VOWEL.test(phones[index])) return phones[index].replace(/\d+$/, "");
    }
    return null;
  }

  function editDistanceOne(left, right) {
    if (Math.abs(left.length - right.length) > 1) return false;
    let a = left;
    let b = right;
    if (a.length > b.length) [a, b] = [b, a];
    let edits = 0;
    for (let i = 0, j = 0; j < b.length; i += 1, j += 1) {
      if (a[i] === b[j]) continue;
      edits += 1;
      if (edits > 1) return false;
      if (a.length !== b.length) i -= 1;
    }
    return edits === 1;
  }

  function choosePairs(candidates) {
    const chosen = [];
    const seen = new Set();
    const uses = new Map();
    for (const pair of candidates) {
      const words = [pair[0].key, pair[1].key].sort();
      const identity = words.join("\u0000");
      if (seen.has(identity)) continue;
      if (words.some(word => (uses.get(word) || 0) >= 2)) continue;
      seen.add(identity);
      for (const word of words) uses.set(word, (uses.get(word) || 0) + 1);
      chosen.push(pair);
      if (chosen.length === 10) break;
    }
    return chosen;
  }

  function compare(lines, method, dict) {
    const all = lines.flat();
    const unknown = [];
    const unknownKeys = new Set();
    const phonetic = method !== "opening";

    if (phonetic) {
      for (const token of all) {
        if (!dict.has(token.key) && !unknownKeys.has(token.key)) {
          unknownKeys.add(token.key);
          unknown.push(token.text);
        }
      }
    }

    let pool = all;
    if (method === "end") pool = lines.filter(line => line.length).map(line => line[line.length - 1]);
    if (method === "opening") pool = lines.filter(line => line.length).map(line => line[0]);

    // A repeated opening can continue across a stanza. Keep each return visible.
    if (method === "opening") {
      const last = new Map();
      const pairs = [];
      for (const token of pool) {
        if (last.has(token.key)) pairs.push([last.get(token.key), token]);
        last.set(token.key, token);
        if (pairs.length === 10) break;
      }
      return { pairs, unknown };
    }

    // Compute the sound of a spelling once, including in a long, repetitive verse.
    const sounds = new Map();
    for (const token of pool) {
      const phones = dict.get(token.key);
      if (!phones || sounds.has(token.key)) continue;
      const tail = stressedEnding(phones);
      sounds.set(token.key, {
        onset: VOWEL.test(phones[0]) ? null : phones[0],
        vowel: lastVowel(phones),
        exact: tail && tail.join(" "),
        tail
      });
    }

    const candidates = [];
    for (let i = 0; i < pool.length; i++) {
      const left = pool[i];
      const a = sounds.get(left.key);
      if (!a) continue;
      for (let j = i + 1; j < pool.length; j++) {
        const right = pool[j];
        if (method === "internal" && left.line !== right.line) break;
        if (left.key === right.key) continue;
        const b = sounds.get(right.key);
        if (!b) continue;
        let matches;
        if (method === "onset" || method === "vowel") {
          matches = a[method] && a[method] === b[method];
        } else if (method === "near") {
          matches = a.tail && b.tail && a.tail[0] === b.tail[0] && editDistanceOne(a.tail, b.tail);
        } else {
          matches = a.exact && a.exact === b.exact;
        }
        if (matches) candidates.push([left, right]);
      }
    }
    return { pairs: choosePairs(candidates), unknown };
  }

  globalThis.VerseEngine = { tokenize, parseDictionary, compare };
}());
