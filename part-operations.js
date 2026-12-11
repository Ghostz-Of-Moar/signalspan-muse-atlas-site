/* Build a written comparison from the user's section and the current lesson's settings. */
(() => {
  "use strict";
  const format = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key]));
  const row = text => ({text});
  const splitLines = text => text.replace(/\r\n?/g, "\n").split("\n");
  const tooLong = text => text.length > 8000 || splitLines(text).length > 100;
  const numbered = (items, label) => items.map((item, i) => [i, (i + 1) + " · " + label(item)]);
  const short = text => text.length <= 84 ? text : text.slice(0, 81) + "…";

  function opening(p) {
    const at = p.line("opening", "moveLine", p.indices[1]);
    const edit = p.text("alternative", "newOpening");
    const result = p.original.slice();
    const first = result.splice(at, 1)[0];
    result.unshift(edit.trim() && edit !== first.text ? row(edit) : first);
    return result;
  }

  function phrasing(p) {
    const at = p.line("target", "target");
    const words = [...p.lines[at].matchAll(/\S+/gu)]
      .map(match => match[0])
      .filter(token => /[\p{L}\p{N}]/u.test(token))
      .map(token => token.replace(/^[¡¿«“"(]+/u, "").replace(/[.,:;!?…»”")]+$/u, ""));
    if (words.length < 2) return p.fail("needPhrase", "target");
    const options = words.map((word,i) => [i,format(p.ui.position,{n:i+1})+" · "+short(word)]).slice(1);
    const place = Number(p.select("before", "before", options, words.length - 1));
    const rests = Number(p.select("rest", "rest", [[1, p.ui.oneRest], [2, p.ui.twoRests]], 1));
    const values = {word: words[place], position: place + 1, rests, slot: 5 + rests};
    const result = p.original.map(item => ({...item}));
    p.original[at].cue = format(p.ui.noRestCue, values);
    result[at].cue = format(p.ui.timingCue, values);
    p.score = {at, rests};
    return result;
  }

  function chorus(p) {
    const lineA = p.line("lineA", "lineA");
    const others = p.indices.filter(i => i !== lineA);
    const lineB = others.length ? p.line("lineB", "lineB", others[0], others) : -1;
    const a = BowlEngine.words(p.lines[lineA]);
    const b = lineB < 0 ? [] : BowlEngine.words(p.lines[lineB]);
    if (a.length > 128) return p.fail("wordLimit", "lineA");
    if (!a.length) return p.fail("needWords", "lineA");
    const folded = w => w.toLowerCase();
    const donors = new Set(b.length > 128 ? [] : b.map(folded));
    const positions = a.flatMap((w, i) => donors.has(folded(w)) ? [[i, (i + 1) + " · " + short(w)]] : []);
    const longest = positions.reduce((best, item) => best < 0 || a[item[0]].length > a[best].length ? item[0] : best, -1);
    const left = Number(p.select("seamA", p.ui.shared + " · A", [[-1, p.ui.joinOff], ...positions], longest, true));
    let words = a;
    if (left >= 0) {
      const matches = numbered(b, short).filter(([i]) => folded(b[i]) === folded(a[left]));
      const right = Number(p.select("seamB", p.ui.shared + " · B", matches, matches[0][0], true));
      const joined = VerseChainOps[1].run({a, b}, {left: left + 1, right: right + 1, letterCase: "fold"});
      if (!joined.words) return p.fail("wordLimit", "seamA");
      words = joined.words;
    } else if (!positions.length) {
      p.hints.push(b.length > 128 ? p.ui.longDonor : p.ui.noSeam);
    }
    // A rule applies to each exact spelling, even if the writer used it twice.
    const distinct = [...new Set(words)];
    const echo = p.select("echo", "echo", [["", p.ui.echoOff], ...distinct.map(w => [w, short(w)])], words[words.length - 1]);
    p.hints.push(p.ui.jointHint);
    if (echo) {
      const result = BowlEngine.runTokens("grow", words, words, {match:echo, replacement:echo + " " + echo, passes:1});
      if (!result.ok) return p.fail("wordLimit", "echo");
      words = result.words;
    } else if (left < 0) {
      return p.fail("needEcho", "echo");
    }
    return p.lines.flatMap((text, i) => i === lineA ? [row(words.join(" "))] : (left >= 0 && i === lineB ? [] : [p.original[i]]));
  }

  function secondVerse(p) {
    const at = p.line("refrain", "refrain", p.indices[p.indices.length - 1]);
    const scene = p.text("scene", "newScene", "", true);
    if (!scene.trim()) return p.fail("needScene", "scene");
    return [...splitLines(scene).map(row), p.original[at]];
  }

  function bridge(p) {
    const keys = ["call1", "call2", "reply1", "reply2"];
    const voices = keys.map((key,i) => p.text(key, key, p.lines[p.indices[i]] || ""));
    const order = p.select("order", "order", [["alternate", p.ui.alternate], ["grouped", p.ui.grouped]], "alternate");
    const missing = voices.findIndex(line => !line.trim());
    if (missing >= 0) return p.fail("needBridge", keys[missing]);
    const assigned = voices.map((text,i) => text === p.lines[p.indices[i]] ? p.original[p.indices[i]] : row(text));
    const sorted = order === "alternate" ? [assigned[0],assigned[2],assigned[1],assigned[3]] : assigned;
    // Replace the first four lyric positions in order; keep stanza breaks and any tail.
    let index = 0;
    const result = p.original.map(item => item.text.trim() && index < 4 ? sorted[index++] : item);
    if (index < 4) result.push(...sorted.slice(index));
    return result;
  }

  function outro(p) {
    const stop = p.line("stop", "stop", p.indices[p.indices.length - 1]);
    const mode = p.select("ending", "returnMode", [["stop",p.ui.stopHere],["return",p.ui.returnLine]], "return");
    const result = p.original.slice(0,stop + 1);
    if (mode === "return") {
      const sung = p.indices.filter(i => i <= stop);
      result.push(p.original[p.line("return", "whichReturn", sung[0], sung)]);
    }
    return result;
  }

  const operations = {"first-verse":opening, "pre-chorus":phrasing, chorus, "second-verse":secondVerse, bridge, outro};
  function plan(slug, source, choices, ui) {
    const lines = splitLines(source);
    const p = {
      lines, ui, original:[], revised:[], fields:[], hints:[],
      indices:[], error:null, score:null,
      fail(label, key) { this.error = {label, key}; return []; },
      select(key, label, options, fallback, literal=false) {
        const selected = String(choices[key] ?? fallback);
        const value = options.some(([v]) => String(v) === selected) ? selected : String(fallback);
        this.fields.push({key, label:literal ? label : ui[label], type:"select", options, value});
        return value;
      },
      line(key, label, fallback=this.indices[0], indices=this.indices) {
        return Number(this.select(key, label, indices.map(i=>[i, (i+1)+" · "+short(lines[i])]), fallback));
      },
      text(key, label, fallback="", multi=false) {
        const value = typeof choices[key] === "string" ? choices[key] : fallback;
        this.fields.push({key, label:ui[label], type:multi ? "textarea" : "text", value});
        return value;
      }
    };
    if (tooLong(source)) { p.fail("tooLong", "source"); return p; }
    p.indices = lines.flatMap((text,i) => text.trim() ? [i] : []);
    if (!p.indices.length) { p.fail("needWords", "source"); return p; }
    p.original = lines.map((text,origin) => ({text,origin}));
    p.revised = operations[slug](p);
    if (!p.error && tooLong(p.revised.map(r=>r.text).join("\n"))) p.fail("tooLong", p.fields.find(f=>f.type==="textarea" || f.type==="text")?.key || "source");
    return p;
  }
  globalThis.SongPartPractice = Object.freeze({plan, format});
})();
