/* Build a song from the lesson notebook. A frozen take owns its words and cues. */
window.startSongArrangement = function startSongArrangement() {
  "use strict";
  const root = document.getElementById("song-arrangement");
  if (!root) return;
  const el = id => document.getElementById("sa-" + id);
  const ui = JSON.parse(el("data").textContent);
  const slugs = Object.keys(ui.labels);
  const aside = "aside";
  const sectionName = slug => slug === aside ? ui.aside : ui.labels[slug];
  const format = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const newKey = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  const prefix = "signalspan.arrangement.v1.";
  const savedPrefix = prefix + "saved.";
  const maxOrder = 48;
  const node = (tag, text, css) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (css) item.className = css;
    return item;
  };
  const button = (text, action, css = "sp-text-button") => {
    const item = node("button", text, css);
    item.type = "button";
    item.dataset.action = action;
    return item;
  };
  const status = message => { el("status").textContent = message; };
  const warn = () => { el("storage").textContent = ui.storageError; };
  const baseOrder = song => song.sections.map(({slug}) => ({slug, key:slug}));
  const sameSlots = (a, b) => a.length === b.length && a.every((slot, i) => slot.slug === b[i].slug);
  const validSlug = slug => slugs.includes(slug);
  const validKey = key => typeof key === "string" && /^[\w-]{1,160}$/.test(key);
  const groupOrder = value => Array.isArray(value) && value.length === slugs.length &&
    value.every(validSlug) && new Set(value).size === slugs.length ? value.slice() : slugs.slice();
  function readTake(value) {
    const song = value?.song;
    if (typeof song?.title !== "string" || !Array.isArray(song.sections) ||
        !song.sections.length || song.sections.length > slugs.length) return null;
    const sections = new Set();
    for (const section of song.sections) {
      if (!validSlug(section?.slug) || sections.has(section.slug) || !Array.isArray(section.lines) ||
          !section.lines.length || !section.lines.every(line => typeof line?.text === "string" && typeof line.cue === "string")) return null;
      sections.add(section.slug);
    }
    const order = value.order;
    if (!Array.isArray(order) || order.length > maxOrder ||
        !order.every(slot => slot && sections.has(slot.slug) && validKey(slot.key) &&
          (!validSlug(slot.key) || slot.key === slot.slug)) ||
        new Set(order.map(slot => slot.key)).size !== order.length ||
        ![...sections].every(slug => order.some(slot => slot.key === slug))) return null;
    return {song, order};
  }

  let stored = {};
  try { stored = JSON.parse(sessionStorage.getItem(prefix + "draft")) || {}; }
  catch { warn(); }
  let sections = groupOrder(stored.sections);
  let placements = Array.isArray(stored.placements) ? stored.placements.filter(p =>
    validKey(p?.id) && (validSlug(p.slug) || p.slug === aside)) : [];
  let title = typeof stored.title === "string" ? stored.title : "";
  let take = readTake(stored.take);
  let entries = new Map();
  let library = new Map();
  let lastSong = null;
  let refreshDesktop;
  const lineRows = new Map();
  el("name").value = title;
  function persist() {
    try { sessionStorage.setItem(prefix + "draft", JSON.stringify({sections, placements, title, take})); }
    catch { warn(); }
  }
  function readSaved() {
    try {
      const next = new Map();
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(savedPrefix)) continue;
        try {
          const record = JSON.parse(localStorage.getItem(key));
          const pair = readTake(record);
          if (pair && Number.isFinite(record.time)) next.set(key, {...pair, time:record.time});
        } catch { /* Continue past a single unreadable saved copy. */ }
      }
      library = next;
    } catch { warn(); }
    const select = el("saved-list"), selected = select.value;
    select.replaceChildren();
    const named = new Map(), options = [];
    const byTime = [...library].sort((a, b) => a[1].time - b[1].time || a[0].localeCompare(b[0]));
    for (const [key, record] of byTime) {
      const order = record.order.map(slot => sectionName(slot.slug)).join(" → ");
      const name = format(ui.savedChoice, {title:record.song.title || ui.untitled, order});
      const n = (named.get(name) || 0) + 1;
      named.set(name, n);
      options.push({key, name, n, record});
    }
    for (const {key, name, n, record} of options.reverse()) {
      let label = name;
      if (named.get(name) > 1) {
        const opening = record.song.sections.find(section => section.slug === record.order[0].slug);
        const letters = Array.from(opening.lines[0].text);
        const line = letters.slice(0, 64).join("") + (letters.length > 64 ? "…" : "");
        label += " · " + format(ui.savedVersion, {n, line});
      }
      select.add(new Option(label, key));
    }
    if (library.has(selected)) select.value = selected;
    el("shelf").hidden = !library.size;
  }

  // Preserve the actual list nodes, including their native selects, as the order changes.
  function reconcile(parent, items) {
    const wanted = new Set(items);
    for (const child of Array.from(parent.children)) if (!wanted.has(child)) child.remove();
    items.forEach((item, i) => {
      const before = parent.children[i] || null;
      if (item === before) return;
      if (parent.moveBefore && parent.isConnected && item.isConnected) parent.moveBefore(item, before);
      else parent.insertBefore(item, before);
    });
  }
  function bounded(control, unavailable, label) {
    control.setAttribute("aria-disabled", String(unavailable));
    control.title = label;
    control.setAttribute("aria-label", label);
  }
  function arrows(stem) {
    const group = node("div", undefined, "sa-actions");
    group.append(button("↑", stem + "-up"), button("↓", stem + "-down"));
    return group;
  }
  function setArrows(group, i, total, first, last, detail) {
    bounded(group.children[0], i === 0, first + " · " + detail);
    bounded(group.children[1], i === total - 1, last + " · " + detail);
  }
  function createLine(item) {
    const row = node("li", undefined, "sa-line");
    row.dataset.line = item.id;
    const words = node("div", item.text, "sa-words");
    words.dir = "auto";
    if (item.cue) words.append(node("small", item.cue));
    const select = node("select");
    select.dataset.place = item.id;
    select.setAttribute("aria-label", ui.place + " · " + item.text);
    for (const slug of [...slugs, aside]) select.add(new Option(sectionName(slug), slug));
    const controls = arrows("line");
    row.append(words, select, controls);
    return row;
  }
  const groupRows = new Map();
  function groupRow(slug) {
    if (groupRows.has(slug)) return groupRows.get(slug);
    const row = node("li", undefined, "sa-group"), header = node("div", undefined, "sa-group-head");
    row.dataset.group = slug;
    header.append(node("h4", sectionName(slug)));
    if (slug !== aside) header.append(arrows("group"));
    row.append(header, node("ol", undefined, "sa-lines"));
    groupRows.set(slug, row);
    return row;
  }
  function visibleGroups() { return sections.filter(slug => placements.some(p => p.slug === slug)); }
  function drawBuilder() {
    const focused = document.activeElement;
    const visible = visibleGroups();
    const groups = placements.some(p => p.slug === aside) ? [...visible, aside] : visible;
    const rows = groups.map(groupRow);
    reconcile(el("groups"), rows);
    groups.forEach((slug, index) => {
      const row = rows[index];
      if (slug !== aside) setArrows(row.firstChild.lastChild, index, visible.length, ui.sectionUp, ui.sectionDown, sectionName(slug));
      const placed = placements.filter(p => p.slug === slug);
      const lines = placed.map((p, i) => {
        const item = entries.get(p.id);
        if (!lineRows.has(p.id)) lineRows.set(p.id, createLine(item));
        const line = lineRows.get(p.id);
        line.children[1].value = slug;
        setArrows(line.lastChild, i, placed.length, ui.lineUp, ui.lineDown, item.text);
        return line;
      });
      reconcile(row.lastChild, lines);
    });
    if (focused !== document.body && focused?.isConnected && document.activeElement !== focused) focused.focus({preventScroll:true});
    el("draft-fields").hidden = !entries.size;
    el("empty").hidden = Boolean(entries.size);
    el("freeze").disabled = !visible.length;
    el("freeze").textContent = take ? ui.replace : ui.freeze;
  }
  function update(kept) {
    entries = new Map(kept.map(item => [item.id, item]));
    const previous = JSON.stringify(placements);
    const seen = new Set();
    placements = placements.filter(p => {
      if (!entries.has(p.id) || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
    for (const item of kept) if (!seen.has(item.id)) placements.push({id:item.id, slug:item.slug});
    for (const id of lineRows.keys()) if (!entries.has(id)) lineRows.delete(id);
    if (previous !== JSON.stringify(placements)) persist();
    drawBuilder();
  }
  function swap(list, from, to) {
    if (from < 0 || to < 0 || from >= list.length || to >= list.length) return false;
    [list[from], list[to]] = [list[to], list[from]];
    return true;
  }
  el("groups").addEventListener("change", e => {
    const id = e.target.dataset.place, slug = e.target.value;
    if (!entries.has(id) || !(validSlug(slug) || slug === aside)) return;
    placements = placements.filter(p => p.id !== id);
    placements.push({id, slug});
    drawBuilder();
    e.target.focus({preventScroll:true});
    persist();
    status(format(ui.lineMoved, {section:sectionName(slug), n:placements.filter(p => p.slug === slug).length}));
  });
  el("groups").addEventListener("click", e => {
    const control = e.target.closest("[data-action]");
    if (!control || control.getAttribute("aria-disabled") === "true") return;
    const slug = control.closest("[data-group]").dataset.group;
    const direction = control.dataset.action.endsWith("-up") ? -1 : 1;
    const row = control.closest("[data-line]");
    if (row) {
      const lines = placements.filter(p => p.slug === slug);
      const from = lines.findIndex(p => p.id === row.dataset.line), to = from + direction;
      if (!lines[to] || !swap(placements, placements.indexOf(lines[from]), placements.indexOf(lines[to]))) return;
      status(format(ui.lineMoved, {section:sectionName(slug), n:to + 1}));
    } else {
      const visible = visibleGroups(), from = visible.indexOf(slug), to = from + direction;
      if (!swap(sections, sections.indexOf(slug), sections.indexOf(visible[to]))) return;
      status(format(ui.moved, {section:sectionName(slug), n:to + 1}));
    }
    drawBuilder();
    persist();
  });
  el("name").addEventListener("input", () => { title = el("name").value; persist(); });

  const orderRows = new Map();
  function drawOrder() {
    const focused = document.activeElement;
    const rows = take.order.map((slot, i) => {
      const label = slot.key === slot.slug ? sectionName(slot.slug) : format(ui.copyOf, {section:sectionName(slot.slug)});
      let row = orderRows.get(slot.key);
      if (!row) {
        row = node("li");
        row.dataset.slot = slot.key;
        const controls = arrows("slot");
        controls.append(button(ui.repeat, "repeat"));
        if (slot.key !== slot.slug) controls.append(button(ui.removeRepeat, "remove"));
        row.append(node("span", label), controls);
        orderRows.set(slot.key, row);
      }
      setArrows(row.lastChild, i, take.order.length, ui.sectionUp, ui.sectionDown, label);
      bounded(row.lastChild.children[2], take.order.length >= maxOrder, ui.repeat + " · " + label);
      return row;
    });
    reconcile(el("order"), rows);
    const wanted = new Set(take.order.map(s => s.key));
    for (const key of orderRows.keys()) if (!wanted.has(key)) orderRows.delete(key);
    if (focused !== document.body && focused?.isConnected && document.activeElement !== focused) focused.focus({preventScroll:true});
    el("limit").hidden = take.order.length < maxOrder;
  }
  function songLines(slug) { return take.song.sections.find(s => s.slug === slug).lines; }
  const labelOf = slug => sectionName(slug);
  function takeText(order) {
    const blocks = order.map(({slug}) => "[" + labelOf(slug) + "]\n" +
      songLines(slug).map(line => line.text + (line.cue ? "\n[" + line.cue + "]" : "")).join("\n"));
    if (take.song.title) blocks.unshift(take.song.title);
    return blocks.join("\n\n");
  }
  function panel(side, order) {
    const article = node("article", undefined, "sp-take sa-take");
    article.id = "sa-" + side;
    article.append(node("h4", ui[side]));
    if (take.song.title) { const name = node("p", take.song.title, "sa-song-name"); name.dir = "auto"; article.append(name); }
    const list = node("ol");
    for (const {slug} of order) {
      const section = node("li");
      section.dataset.section = slug;
      section.append(node("h5", labelOf(slug)));
      for (const line of songLines(slug)) {
        const p = node("p", line.text, "sa-words");
        p.dir = "auto";
        if (line.cue) p.append(node("small", line.cue));
        section.append(p);
      }
      list.append(section);
    }
    const actions = node("div", undefined, "sa-actions");
    for (const action of ["copy", "download"]) {
      const control = button(ui[action], action);
      control.dataset.side = side;
      control.setAttribute("aria-label", ui[action] + " · " + ui[side]);
      actions.append(control);
    }
    article.append(list, actions);
    return article;
  }
  function drawTrial() {
    refreshDesktop?.();
    el("experiment").hidden = !take;
    if (!take) return;
    el("copy-fallback").hidden = true;
    const base = baseOrder(take.song);
    const chorus = base.findIndex(s => s.slug === "chorus");
    const second = base.findIndex(s => s.slug === "second-verse");
    el("first").disabled = chorus < 0;
    el("return").disabled = chorus < 0 || second <= chorus;
    for (const id of ["first","return"]) el(id).setAttribute("aria-describedby","sa-presets-help");
    el("restore").disabled = sameSlots(base, take.order);
    const firstChange = Math.min(base.length, take.order.length);
    const index = base.slice(0, firstChange).findIndex((s, i) => s.slug !== take.order[i].slug);
    el("difference").textContent = sameSlots(base, take.order) ? ui.same : format(ui.different, {n:(index < 0 ? firstChange : index) + 1});
    drawOrder();
    if (lastSong !== take.song) {
      el("comparison").replaceChildren(panel("original", base), panel("trial", take.order));
      lastSong = take.song;
    } else el("trial").replaceWith(panel("trial", take.order));
  }
  function activate(pair) {
    take = pair;
    el("replace").hidden = true;
    el("builder").open = false;
    drawBuilder();
    drawTrial();
    persist();
    el("trial-title").focus();
  }
  function freeze() {
    const built = visibleGroups().map(slug => ({slug, lines:placements.filter(p => p.slug === slug)
      .map(({id}) => { const {text, cue} = entries.get(id); return {text, cue}; })}));
    if (!built.length) return;
    const song = {title:title.trim(), sections:built};
    activate({song, order:baseOrder(song)});
    status(ui.fixed);
  }
  el("freeze").addEventListener("click", () => {
    if (!take) freeze();
    else { el("replace").hidden = false; el("cancel").focus(); }
  });
  el("cancel").addEventListener("click", () => { el("replace").hidden = true; el("freeze").focus(); });
  el("confirm").addEventListener("click", freeze);
  function changed(message) { drawTrial(); persist(); status(message); }
  el("first").addEventListener("click", () => {
    const base = baseOrder(take.song);
    const chorus = base.find(s => s.slug === "chorus");
    if (!chorus) return;
    take.order = [chorus, ...base.filter(s => s !== chorus)];
    changed(format(ui.moved, {section:sectionName("chorus"), n:1}));
  });
  el("return").addEventListener("click", () => {
    if (el("return").disabled) return;
    const base = baseOrder(take.song), index = base.findIndex(s => s.slug === "second-verse") + 1;
    base.splice(index, 0, {slug:"chorus", key:newKey()});
    take.order = base;
    changed(format(ui.moved, {section:format(ui.copyOf, {section:sectionName("chorus")}), n:index+1}));
  });
  el("restore").addEventListener("click", () => { take.order = baseOrder(take.song); changed(ui.restored); });
  el("order").addEventListener("click", e => {
    const control = e.target.closest("[data-action]");
    if (!control || control.getAttribute("aria-disabled") === "true") return;
    const key = control.closest("[data-slot]").dataset.slot;
    const order = take.order, i = order.findIndex(s => s.key === key), slot = order[i];
    const action = control.dataset.action;
    let to = i, message;
    if (action === "remove") {
      if (slot.key === slot.slug) return;
      order.splice(i, 1);
      message = ui.removeRepeat + " · " + sectionName(slot.slug);
    } else if (action === "repeat") {
      if (order.length >= maxOrder) return;
      to = i + 1;
      order.splice(to, 0, {slug:slot.slug, key:newKey()});
    } else {
      to = i + (action === "slot-up" ? -1 : 1);
      if (!swap(order, i, to)) return;
    }
    changed(message || format(ui.moved, {section:sectionName(slot.slug), n:to+1}));
    if (action === "remove") el("order").children[Math.min(i, order.length-1)]?.querySelector("button")?.focus();
  });
  el("comparison").addEventListener("click", async e => {
    const b = e.target.closest("[data-side]");
    if (!b) return;
    const side = b.dataset.side, text = takeText(side === "original" ? baseOrder(take.song) : take.order);
    if (b.dataset.action === "copy") {
      try { await navigator.clipboard.writeText(text); status(ui.copied); }
      catch {
        el("copy-fallback").hidden = false;
        el("copy-text").value = text;
        el("copy-text").focus(); el("copy-text").select();
      }
    } else {
      const url = URL.createObjectURL(new Blob([text + "\n"], {type:"text/plain;charset=utf-8"}));
      const a = node("a");
      a.href = url; a.download = "muse-atlas-" + side + ".txt";
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
  el("save").addEventListener("click", () => {
    readSaved();
    const original = JSON.stringify(take.song);
    let key;
    for (const [id, saved] of library) {
      if (JSON.stringify(saved.song) === original && sameSlots(saved.order, take.order)) {
        key = id;
        break;
      }
    }
    if (!key) {
      key = savedPrefix + newKey();
      try { localStorage.setItem(key, JSON.stringify({...take, time:Date.now()})); }
      catch { warn(); return; }
      readSaved();
    }
    el("saved-list").value = key;
    status(ui.saved);
  });
  el("open").addEventListener("click", () => {
    const saved = library.get(el("saved-list").value);
    if (!saved) return;
    activate({song:saved.song, order:saved.order.map(s => ({...s}))});
    status(ui.loaded);
  });
  el("forget").addEventListener("click", () => {
    const key = el("saved-list").value;
    if (!library.has(key)) return;
    try { localStorage.removeItem(key); } catch { warn(); return; }
    readSaved(); status(ui.forgotten);
    if (el("shelf").hidden) (take ? el("save") : el("builder").querySelector("summary")).focus();
  });
  window.addEventListener("storage", e => { if (e.key === null || e.key.startsWith(savedPrefix)) readSaved(); });
  readSaved();
  drawTrial();
  el("builder").open = !take;
  el("live").hidden = false;
  if (ui.desktop && document.getElementById("ds-controls")) {
    import("/desktop-song-client.js").then(({mountDesktopSong}) => {
      refreshDesktop = mountDesktopSong({copy:ui.desktop, locale:document.documentElement.lang,
        selectedTake:() => take});
    }).catch(() => {
      document.getElementById("ds-controls").hidden = false;
      document.getElementById("ds-check").hidden = true;
      document.getElementById("ds-status").textContent = ui.desktop.unknown;
    });
  }
  return {update};
};
