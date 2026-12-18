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
          breakBefore: wordIndex > 0 && !/^\s+$/.test(source.slice(tokens[wordIndex - 1].end, match.index)),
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

  // The two-syllable window follows Muse's sound search. Longer windows use the same distance.
  function multiReading(lines, dict, depth) {
    const eligible = [];
    const seen = new Set();
    for (const token of lines.flat()) {
      if (seen.has(token.key)) continue;
      seen.add(token.key);
      const phones = dict.get(token.key);
      if (!phones) continue;
      let vowels = 0;
      for (let i = phones.length - 1; i >= 0; i--) {
        if (!VOWEL.test(phones[i])) continue;
        if (++vowels === depth) {
          eligible.push({token, tail: phones.slice(i).map(phone => phone.replace(/\d$/, ""))});
          break;
        }
      }
    }
    /** Capped phoneme-level Levenshtein distance; 3 means "not a match". */
    const distance = (left, right) => {
      if (Math.abs(left.length - right.length) > 2) return 3;
      let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
      for (let i = 0; i < left.length; i += 1) {
        const current = [i + 1];
        let rowMinimum = current[0];
        for (let j = 0; j < right.length; j += 1) {
          current[j + 1] = Math.min(
            previous[j] + Number(left[i] !== right[j]),
            previous[j + 1] + 1,
            current[j] + 1,
          );
          rowMinimum = Math.min(rowMinimum, current[j + 1]);
        }
        if (rowMinimum > 2) return 3;
        previous = current;
      }
      return previous[right.length];
    };

    // Input order breaks ties. Each distinct word pair gets one place in a reading.
    const buckets = [[], [], []];
    for (let i = 0; i < eligible.length; i++) {
      for (let j = i + 1; j < eligible.length; j++) {
        const left = eligible[i], right = eligible[j];
        const edit = distance(left.tail, right.tail);
        if (edit <= 2 && buckets[edit].length < 10) {
          buckets[edit].push({a: left.token, b: right.token, distance: edit,
            leftTail: left.tail, rightTail: right.tail});
        }
      }
    }
    return buckets.flat().slice(0, 10);
  }

  // A bridge runs from a non-final word to a non-final word on the very next line.
  function chainReading(lines, dict) {
    const tails = new Map();
    function tailFor(token) {
      if (!tails.has(token.key)) {
        const phones = dict.get(token.key);
        const tail = phones && stressedEnding(phones);
        tails.set(token.key, tail ? tail.join(" ") : null);
      }
      return tails.get(token.key);
    }

    const routes = [];
    let continuations = [];
    // For each arrival position, retain the longest route that can continue
    // from there or later. This avoids expanding every combination of bridges.
    for (let i = lines.length - 2; i >= 0; i--) {
      const from = lines[i].slice(0, -1);
      const to = lines[i + 1].slice(0, -1);
      const arrivalsByTail = new Map();
      to.forEach((token, index) => {
        const tail = tailFor(token);
        if (!tail) return;
        if (!arrivalsByTail.has(tail)) arrivalsByTail.set(tail, []);
        arrivalsByTail.get(tail).push(index);
      });
      const starts = new Array(from.length);
      for (let j = from.length - 1; j >= 0; j--) {
        let best = null;
        const a = from[j];
        for (const k of arrivalsByTail.get(tailFor(a)) || []) {
          const b = to[k];
          if (a.key === b.key) continue;
          const next = continuations[k];
          const route = {a, b, next, length: 1 + (next ? next.length : 0)};
          routes.push(route);
          if (!best || route.length > best.length) best = route;
        }
        const later = starts[j + 1];
        starts[j] = later && (!best || later.length > best.length) ? later : best;
      }
      continuations = starts;
    }

    routes.sort((x, y) => y.length - x.length || x.a.line - y.a.line ||
      x.a.start - y.a.start || x.b.start - y.b.start);
    const selected = [];
    const covered = new Set();
    for (const route of routes) {
      const links = [];
      const keys = [];
      for (let step = route; step; step = step.next) {
        links.push({a: step.a, b: step.b});
        keys.push(step.a.id + ">" + step.b.id);
      }
      if (keys.every(key => covered.has(key))) continue;
      keys.forEach(key => covered.add(key));
      selected.push({links});
      if (selected.length === 6) break;
    }
    return selected;
  }

  function phraseSpan(tokens, start, size, dict, depth, order) {
    const chosen = tokens.slice(start, start + size);
    const words = [];

    for (let i = 0; i < chosen.length; i += 1) {
      if (i && chosen[i].breakBefore === true) return null;
      const pronunciation = dict.get(chosen[i].key);
      if (!Array.isArray(pronunciation) || pronunciation.length === 0) return null;
      words.push(pronunciation);
    }

    const phones = words.flat();
    let vowelsLeft = depth;
    let tailStart = -1;
    for (let i = phones.length - 1; i >= 0; i -= 1) {
      if (VOWEL.test(phones[i])) {
        vowelsLeft -= 1;
        if (vowelsLeft === 0) {
          tailStart = i;
          break;
        }
      }
    }
    if (tailStart < 0 || tailStart >= words[0].length) return null;

    const parts = [];
    let offset = 0;
    for (const word of words) {
      const from = Math.max(0, tailStart - offset);
      parts.push(word.slice(from).map(phone => phone.replace(/\d$/, "")));
      offset += word.length;
    }

    return {
      tokens: chosen,
      parts,
      tail: parts.flat(),
      line: chosen[0].line,
      size,
      order,
      finalSpelling: chosen[chosen.length - 1].key,
    };
  }


  function phraseReading(lines, dict, depth, includeNear) {
    const spans = [];
    for (const tokens of lines) {
      const seenOnLine = new Set();
      for (let start = 0; start < tokens.length; start++) {
        for (let size = 1; size <= 3 && start + size <= tokens.length; size++) {
          const span = phraseSpan(tokens, start, size, dict, depth, spans.length);
          if (!span) continue;
          span.words = span.tokens.map(token => token.key).join(" ");
          if (seenOnLine.has(span.words)) continue;
          seenOnLine.add(span.words);
          span.sound = span.tail.join(" ");
          spans.push(span);
        }
      }
    }

    const matches = [[], []];
    const seen = new Set();
    for (let i = 0; i < spans.length; i++) {
      const left = spans[i];
      for (let j = i + 1; j < spans.length; j++) {
        const right = spans[j];
        if (left.line === right.line || (left.size === 1 && right.size === 1) ||
            left.finalSpelling === right.finalSpelling) continue;
        const distance = left.sound === right.sound ? 0 : 1;
        if (distance && (!includeNear || !editDistanceOne(left.tail, right.tail))) continue;
        const identity = [left.words, right.words].sort().join("|");
        if (seen.has(identity)) continue;
        seen.add(identity);
        matches[distance].push({left, right, distance});
      }
    }
    // Prefer the longer matching sound sequence within each distance, then verse order.
    for (const bucket of matches) bucket.sort((a, b) =>
      Math.min(b.left.tail.length, b.right.tail.length) - Math.min(a.left.tail.length, a.right.tail.length) ||
      a.left.order - b.left.order || a.right.order - b.right.order);
    const [exact, near] = matches;
    const exactSlots = 10 - Math.min(near.length, 5);
    return exact.slice(0, exactSlots).concat(near).slice(0, 10).map(({left, right, distance}) => ({
      left: left.tokens, right: right.tokens, leftParts: left.parts, rightParts: right.parts, distance
    }));
  }

  function compare(lines, method, dict, depth = 2, includeNear = false) {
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

    if (method === "phrase") return {pairs: [], matches: phraseReading(lines, dict, depth, includeNear), unknown};
    if (method === "multi") return {pairs: [], matches: multiReading(lines, dict, depth), unknown};
    if (method === "chain") return {pairs: [], chains: chainReading(lines, dict), unknown};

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

  // Both views use the same local pronunciation data. No input is sent.
  let pending;
  function dictionary() {
    if (!pending) {
      pending = fetch("/assets/identity/chant-pronunciations.txt", {credentials:"omit"})
        .then(response => {
          if (!response.ok) throw new Error("Dictionary unavailable");
          return response.text();
        })
        .then(text => {
          const data = parseDictionary(text);
          if (!data.has("brass") || !data.has("glass")) throw new Error("Incomplete dictionary");
          return data;
        }).catch(error => { pending = null; throw error; });
    }
    return pending;
  }
  globalThis.VerseEngine = { tokenize, parseDictionary, compare, dictionary, stressedEnding };
}());
