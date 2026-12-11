/* A single-stage browser reader for the seven written Cracked Bowl treatments. */
(() => {
  "use strict";

  const defaults = {
    melt: { amount: 25 },
    route: { keepStart: 2, keepEnd: 3, routeAt: 2, width: 2 },
    weave: { chunkA: 3, chunkB: 3, start: "A" },
    windows: { position: 0, separation: 2, width: 2 },
    grow: { match: "bowl", replacement: "chipped bowl", passes: 2 },
    swap: { word: 2, candidate: 3 },
    clocks: { cycleA: 72, cycleB: 96, initialGridTicks: 12, phaseTicks: 0 }
  };
  const encoder = new TextEncoder();
  const byteLength = text => encoder.encode(text).length;
  const phoneSymbol = /^(?:B|CH|D|DH|F|G|HH|JH|K|L|M|N|NG|P|R|S|SH|T|TH|V|W|Y|Z|ZH|(?:AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)[012])$/;

  class Refusal extends Error {
    constructor(code, details = {}) {
      super(code);
      this.result = { ok: false, code, ...details };
    }
  }
  function refuse(code, details) {
    throw new Refusal(code, details);
  }

  // Source word spans include digits and internal apostrophes. Compose equivalent
  // accents before scanning, so a keyboard's accent representation cannot split a word.
  function words(text) {
    return text.normalize("NFC").match(/[\p{Alphabetic}\p{N}]+(?:['’]+[\p{Alphabetic}\p{N}]+)*/gu) || [];
  }
  function source(line, field) {
    if (typeof line !== "string") refuse("emptyLine", { field });
    if (line.length > 8000 || byteLength(line) > 8000) refuse("lineLimit", { field });
    const tokens = words(line);
    if (!tokens.length) refuse("emptyLine", { field });
    if (tokens.length > 128 || tokens.some(word => byteLength(word) > 1024)) {
      refuse("lineLimit", { field });
    }
    return tokens;
  }
  function integer(settings, field, min, max) {
    const value = settings[field];
    if (!Number.isInteger(value) || value < min || value > max) {
      refuse("invalidSetting", { field, min, max });
    }
    return value;
  }
  function windowOf(tokens, start, width, field) {
    if (start < 0 || start + width > tokens.length) {
      refuse("windowRange", { field, length: tokens.length });
    }
    return tokens.slice(start, start + width);
  }
  function route(a, b, settings) {
    const start = integer(settings, "keepStart", 1, 32);
    const end = integer(settings, "keepEnd", 1, 32);
    const at = integer(settings, "routeAt", 0, 127);
    const width = integer(settings, "width", 1, 16);
    if (start + end >= a.length) refuse("routeLength", { field: "a", length: a.length });
    return { words: [...a.slice(0, start), ...windowOf(b, at, width, "b"), ...a.slice(-end)] };
  }
  function weave(a, b, settings) {
    const sizeA = integer(settings, "chunkA", 1, 16);
    const sizeB = integer(settings, "chunkB", 1, 16);
    if (!["A", "B"].includes(settings.start)) refuse("invalidSetting", { field: "start" });
    let turnA = settings.start === "A";
    let i = 0;
    let j = 0;
    const result = [];
    while (i < a.length && j < b.length) {
      if (turnA) {
        result.push(...a.slice(i, i + sizeA));
        i += sizeA;
      } else {
        result.push(...b.slice(j, j + sizeB));
        j += sizeB;
      }
      turnA = !turnA;
    }
    return { words: [...result, ...a.slice(i), ...b.slice(j)] };
  }
  function windows(a, b, settings) {
    const start = integer(settings, "position", 0, 127);
    const separation = integer(settings, "separation", -32, 32);
    const width = integer(settings, "width", 1, 16);
    const left = windowOf(a, start, width, "a");
    const right = windowOf(b, start + separation, width, "b");
    return { words: left.flatMap((word, i) => [word, right[i]]) };
  }
  function swap(a, b, settings) {
    const index = integer(settings, "word", 0, 511);
    const donor = integer(settings, "candidate", 0, 511);
    if (index >= a.length) refuse("wordRange", { field: "a", length: a.length });
    if (donor >= b.length) refuse("wordRange", { field: "b", length: b.length });
    const result = a.slice();
    result[index] = b[donor];
    return { words: result };
  }
  function grow(a, _b, settings) {
    const passes = integer(settings, "passes", 0, 8);
    const { match, replacement } = settings;
    if (typeof match !== "string" || !match || byteLength(match) > 128) refuse("growRule", { field: "match" });
    if (typeof replacement !== "string" || replacement.length > 1032 || !replacement.trim()) {
      refuse("growRule", { field: "replacement" });
    }
    const chunks = replacement.trim().normalize("NFC").split(/\s+/u);
    if (chunks.length > 8 || chunks.some(chunk => byteLength(chunk) > 128)) {
      refuse("growRule", { field: "replacement" });
    }
    let previous = a;
    let changes = 0;
    for (let pass = 0; pass < passes; pass++) {
      const next = [];
      for (const word of previous) {
        if (word === match.normalize("NFC")) {
          next.push(...chunks);
          changes++;
        } else {
          next.push(word);
        }
        // The native preset allows 128 tokens and 32 rewrite records in total.
        if (next.length > 128 || changes > 32) refuse("growBudget");
      }
      previous = next;
    }
    return { words: previous, changes };
  }

  function pronunciation(word, resources) {
    const key = word.toLowerCase().replace(/’/g, "'");
    const custom = resources.pronunciations;
    const override = custom instanceof Map ? custom.get(key) :
      (custom && Object.prototype.hasOwnProperty.call(custom, key) ? custom[key] : undefined);
    const raw = override === undefined ? resources.dictionary?.get(key) : override;
    if (raw == null) return { key, phones: [] };
    let phones;
    if (typeof raw === "string" && raw.length <= 1024 && raw.trim()) {
      phones = raw.trim().toUpperCase().split(/\s+/u);
    } else if (Array.isArray(raw)) {
      phones = raw;
    }
    if (!phones || !phones.length || phones.length > 80 || !phones.every(p => typeof p === "string" && phoneSymbol.test(p))) {
      refuse("invalidPhones", { field: key });
    }
    return { key, phones };
  }
  function readSounds(tokens, resources, unknown, field) {
    const stream = [];
    for (const word of tokens) {
      const { key, phones } = pronunciation(word, resources);
      if (!phones.length) unknown.add(key);
      if (stream.length + phones.length > 256) refuse("phoneLimit", { field });
      // Owner identity distinguishes repetitions of the same written word.
      const owner = { word, size: phones.length };
      phones.forEach((sound, index) => stream.push({ sound, owner, index }));
    }
    return stream;
  }
  // Bounded Levenshtein suffix distances. When there is a tie, the packaged
  // engine chooses a replacement before a deletion and a deletion before an insertion.
  function align(a, b) {
    const costs = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length; i >= 0; i--) {
      for (let j = b.length; j >= 0; j--) {
        if (i === a.length) costs[i][j] = b.length - j;
        else if (j === b.length) costs[i][j] = a.length - i;
        else if (a[i].sound === b[j].sound) costs[i][j] = costs[i + 1][j + 1];
        else costs[i][j] = 1 + Math.min(costs[i + 1][j + 1], costs[i + 1][j], costs[i][j + 1]);
      }
    }
    const path = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i].sound === b[j].sound) {
        path.push({ keep: a[i++] });
        j++;
      } else if (i < a.length && j < b.length && costs[i][j] === 1 + costs[i + 1][j + 1]) {
        path.push({ from: a[i++], to: b[j++] });
      } else if (i < a.length && (j === b.length || costs[i][j] === 1 + costs[i + 1][j])) {
        path.push({ from: a[i++] });
      } else {
        path.push({ to: b[j++] });
      }
    }
    return { path, count: costs[0][0] };
  }
  function melt(a, b, settings, resources) {
    const amount = integer(settings, "amount", 0, 100);
    const unknown = new Set();
    const left = readSounds(a, resources, unknown, "a");
    const right = readSounds(b, resources, unknown, "b");
    if (unknown.size) refuse("missingPhones", { unknown: [...unknown] });
    const { path, count } = align(left, right);
    const edit = Math.floor(amount * count / 100);
    let result;
    if (amount === 100) result = b;
    else if (edit === 0) result = a;
    else {
      const groups = [];
      let applied = 0;
      for (const step of path) {
        const phone = step.keep || (applied++ < edit ? step.to : step.from);
        if (!phone) continue;
        const last = groups[groups.length - 1];
        if (last && last[0].owner === phone.owner) last.push(phone);
        else groups.push([phone]);
      }
      result = groups.map(group => {
        const owner = group[0].owner;
        if (group.length === owner.size && group.every((phone, i) => phone.index === i)) return owner.word;
        return "[" + group.map(phone => phone.sound).join(" ") + "]";
      });
    }
    return { words: result, edit, totalEdits: count };
  }

  function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }
  function clocks(a, b, settings) {
    const cycleA = integer(settings, "cycleA", 1, 1536);
    const cycleB = integer(settings, "cycleB", 1, 1536);
    const spacing = integer(settings, "initialGridTicks", 1, 1536);
    const phase = integer(settings, "phaseTicks", 0, 65535);
    if (a.length * spacing > cycleA) refuse("clockCycle", { field: "a", min: a.length * spacing });
    if (b.length * spacing > cycleB) refuse("clockCycle", { field: "b", min: b.length * spacing });
    const horizon = cycleA / gcd(cycleA, cycleB) * cycleB;
    if (horizon > 65535 || a.length * horizon / cycleA + b.length * horizon / cycleB > 1024) refuse("clockBudget");
    const events = [];
    function repeat(tokens, cycle, shift, offset, voice) {
      for (let base = 0; base < horizon; base += cycle) {
        tokens.forEach((word, i) => events.push({
          word, voice, tokenIndex: i + offset,
          startTick: base + (i * spacing + shift) % cycle, durationTicks: spacing
        }));
      }
    }
    repeat(a, cycleA, 0, 0, "A:written");
    repeat(b, cycleB, phase, a.length, "B:written");
    events.sort((x, y) => x.startTick - y.startTick || x.voice.localeCompare(y.voice) || x.tokenIndex - y.tokenIndex);
    const coincident = [];
    for (let i = 1; i < events.length; i++) {
      if (events[i].startTick === events[i - 1].startTick) {
        coincident.push({ tick: events[i].startTick, a: events[i - 1].word, b: events[i].word });
      }
    }
    return { words: [...a, ...b], events, horizon, coincident, ticksPerBeat: 24 };
  }

  const operations = { melt, route, weave, windows, grow, swap, clocks };
  function run(id, lineA, lineB, options = {}, resources = {}) {
    try {
      if (!Object.prototype.hasOwnProperty.call(operations, id)) refuse("unknownTreatment");
      const a = source(lineA, "a");
      const b = id === "grow" ? [] : source(lineB, "b");
      const settings = { ...defaults[id] };
      for (const [field, value] of Object.entries(options)) {
        if (!Object.prototype.hasOwnProperty.call(settings, field)) refuse("invalidSetting", { field });
        settings[field] = value;
      }
      const result = operations[id](a, b, settings, resources);
      const text = result.words.join(" ");
      if (!result.words.length || result.words.length > 512 || byteLength(text) > 16000) refuse("outputLimit");
      return { ok: true, text, settings, ...result };
    } catch (error) {
      if (error instanceof Refusal) return error.result;
      throw error;
    }
  }
  globalThis.BowlEngine = Object.freeze({ run, words });
})();
