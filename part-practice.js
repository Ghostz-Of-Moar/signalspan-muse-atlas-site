/* The working draft belongs to its tab. Kept lines use one local key per selection. */
(() => {
  "use strict";
  const studio = document.getElementById("song-part-studio");
  if (!studio || !globalThis.SongPartPractice || !globalThis.BowlEngine || !globalThis.VerseChainOps?.[1]) return;
  const el = id => document.getElementById("sp-" + id);
  const ui = JSON.parse(el("data").textContent);
  const lessons = new Map(ui.lesson.map((lesson, i) => [lesson.slug, {...lesson, label:ui.labels[i]}]));
  const {format, plan} = SongPartPractice;
  const prefix = "signalspan.song-parts.v1.";
  const keptPrefix = prefix + "kept.";
  const drafts = new Map();
  const kept = new Map();
  const volatile = new Set();
  const choices = ["opening","alternative","target","before","rest","lineA","lineB","seamA","seamB","echo","refrain","scene","call1","call2","reply1","reply2","order","stop","ending","return"];
  let active, draft, current = null;
  const sideNames = {original:ui.original,revision:ui.revision};
  const create = (tag, text, css) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (css) node.className = css;
    return node;
  };
  function storageWarning() { el("storage").textContent = ui.noStore; }
  function tabGet(key) {
    try { return sessionStorage.getItem(prefix+key); } catch { storageWarning(); return null; }
  }
  function tabSet(key, value) {
    try { sessionStorage.setItem(prefix+key,value); } catch { storageWarning(); }
  }
  const idPattern = /^[a-zA-Z0-9-]{8,100}$/;
  const validId = id => typeof id === "string" && idPattern.test(id);
  function getDraft(slug, seed) {
    if (drafts.has(slug)) {
      const cached=drafts.get(slug);
      if (!cached.source && !cached.touched) cached.source=seed;
      return cached;
    }
    let data;
    try { data = JSON.parse(tabGet("draft."+slug)); } catch { /* A prior draft can be replaced by new input. */ }
    const take = validId(data?.take) ? data.take : "";
    const options = Object.create(null);
    for (const key of choices) if (typeof data?.options?.[key] === "string") options[key] = data.options[key];
    const touched=data?.touched===true;
    const source=typeof data?.source==="string" && (data.source || touched) ? data.source : seed;
    const result = {source, touched,
      note: typeof data?.note === "string" ? data.note : "", options, take};
    drafts.set(slug,result);
    return result;
  }
  function persistDraft() { tabSet("draft."+active, JSON.stringify(draft)); }
  function newId() {
    return globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
  }
  function readEntry(id,value) {
    if (!validId(id) || !value) return null;
    try {
      const item = JSON.parse(value);
      if (item.id===id && lessons.has(item.slug) && Object.hasOwn(sideNames,item.side) &&
          typeof item.text==="string" && typeof item.cue==="string" && Number.isFinite(item.time)) return item;
    } catch { /* Unsupported local entry. */ }
    return null;
  }
  function readNotebook() {
    try {
      const loaded=new Map();
      for (let i=0; i<localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(keptPrefix)) continue;
        const id = key.slice(keptPrefix.length);
        const item = readEntry(id,localStorage.getItem(key));
        if (item) loaded.set(id,item);
      }
      for (const id of kept.keys()) if (!volatile.has(id)) kept.delete(id);
      for (const [id,item] of loaded) if (!volatile.has(id)) kept.set(id,item);
    } catch { storageWarning(); }
  }
  const orderEntries = () => [...kept.values()].sort((a,b) => a.time-b.time || a.id.localeCompare(b.id));
  const selectionId = (side,i) => draft.take+"-"+side+"-"+i;
  function status(message) { el("status").textContent=message; }
  function setKeepButton(button) {
    const {side, index} = button.dataset;
    const pressed = kept.has(selectionId(side,index));
    button.setAttribute("aria-pressed",String(pressed));
    button.textContent=pressed?ui.kept:ui.keep;
    button.setAttribute("aria-label",format(pressed?ui.keptLabel:ui.keepLabel,{n:Number(index)+1,side:sideNames[side]}));
  }
  const arrangement = globalThis.startSongArrangement?.();
  function renderNotebook() {
    const list=el("kept"), entries=orderEntries();
    arrangement?.update(entries);
    list.replaceChildren();
    for (const [index,item] of entries.entries()) {
      const li=create("li"), words=create("span",undefined,"sp-line");
      words.dir="auto";words.append(document.createTextNode(item.text));
      if (item.cue) words.append(create("small",item.cue));
      const remove=create("button",ui.remove,"sp-remove");
      remove.type="button";remove.dataset.remove=item.id;
      remove.setAttribute("aria-label",format(ui.removeLabel,{n:index+1})+" · "+item.text);
      li.append(words,remove);list.append(li);
    }
    el("sheet-jump").hidden=!entries.length;
    el("sheet-jump").textContent=ui.notebook+" ("+entries.length+")";
    el("empty").hidden=Boolean(entries.length);el("export").hidden=!entries.length;
    el("manual-copy").hidden=true;
    el("takes").querySelectorAll(".sp-keep").forEach(setKeepButton);
  }
  function removeKept(id) {
    try { localStorage.removeItem(keptPrefix+id); } catch { storageWarning(); }
    kept.delete(id);volatile.delete(id);renderNotebook();status(ui.removed);
  }
  function keepLine(button) {
    if (!current || !draft.take) return;
    const side=button.dataset.side, i=Number(button.dataset.index),id=selectionId(side,i);
    if (kept.has(id)) { removeKept(id); return; }
    const line=(side==="original"?current.original:current.revised)[i];
    const entries=orderEntries();
    const time=Math.max(Date.now(),(entries[entries.length-1]?.time || 0)+1);
    const item={id,slug:active,side,text:line.text,cue:line.cue||"",time};
    kept.set(id,item);
    try { localStorage.setItem(keptPrefix+id,JSON.stringify(item)); }
    catch { volatile.add(id);storageWarning(); }
    renderNotebook();status(ui.added);
  }
  function freshPlan() { return plan(active,draft.source,draft.options,ui); }
  function clearError() {
    el("error").textContent="";
    for (const input of el("form").querySelectorAll('[aria-invalid="true"]')) {
      input.removeAttribute("aria-invalid");
      if (input===el("source")) input.setAttribute("aria-describedby","sp-source-help");
      else input.removeAttribute("aria-describedby");
    }
  }
  function invalidate() {
    const compared=Boolean(draft.take);
    draft.take="";current=null;el("comparison").hidden=true;
    if (compared) el("stale").hidden=false;
    el("takes").replaceChildren();clearError();status("");
  }
  function renderControls(focusKey) {
    const model=freshPlan(), wrap=el("controls");
    wrap.replaceChildren();
    for (const field of model.fields) {
      const label=create("label",field.label);
      const input=create(field.type==="select"?"select":field.type==="textarea"?"textarea":"input");
      input.id="sp-field-"+field.key;input.dataset.field=field.key;label.htmlFor=input.id;
      if(field.type==="select"){
        for(const [value,title] of field.options) input.add(new Option(title,String(value)));
      } else {
        input.dir="auto";input.spellcheck=false;
        if(field.type==="text") input.type="text";
        else input.rows=3;
      }
      input.value=field.value;wrap.append(label,input);
    }
    for(const hint of model.hints)wrap.append(create("p",hint,"sp-hint"));
    if (focusKey) document.getElementById("sp-field-"+focusKey)?.focus({preventScroll:true});
  }
  function scoreGrid(rests) {
    const figure=create("div",undefined,"sp-score");
    figure.setAttribute("role","group");figure.setAttribute("aria-label",ui.timingView);
    figure.append(create("small",ui.eighths));
    const count=create("div",undefined,"sp-count");
    count.setAttribute("aria-hidden","true");
    for(let i=1;i<=8;i++) {
      const rest=i>=5 && i<5+rests, entrance=i===5+rests;
      count.append(create("span",String(i)+(rest?" ·":entrance?" ↓":""),rest?"sp-rest":entrance?"sp-entry":""));
    }
    figure.append(count);return figure;
  }
  function takePanel(side,model) {
    const rows=side==="original"?model.original:model.revised;
    const panel=create("section",undefined,"sp-take");
    const title=create("h4",sideNames[side]);title.id="sp-take-"+side;
    panel.setAttribute("aria-labelledby",title.id);panel.append(title);
    const list=create("ol");
    for(const [i,item] of rows.entries()) {
      const li=create("li");
      if (!item.text.trim()){li.className="sp-stanza";li.setAttribute("aria-hidden","true");list.append(li);continue;}
      li.className="sp-row";
      const words=create("span",undefined,"sp-line");
      const lyric=create("span",item.text,"sp-lyric");lyric.dir="auto";words.append(lyric);
      if (side==="revision") {
        if (item.origin === i && !item.cue) words.title=ui.noChange;
        if (item.origin === undefined) words.append(create("small",ui.comparisonChanged));
        else if (item.origin !== i) words.append(create("small",ui.original+" · "+format(ui.line,{n:item.origin+1})));
      }
      if(item.cue) {
        words.append(create("small",ui.cue+" · "+item.cue));
        if(model.score?.at===i) words.append(scoreGrid(side==="original"?0:model.score.rests));
      }
      const button=create("button",undefined,"sp-keep");button.type="button";
      button.dataset.side=side;button.dataset.index=String(i);setKeepButton(button);
      li.append(words,button);list.append(li);
    }
    panel.append(list);return panel;
  }
  function compare(moveFocus) {
    const model=freshPlan();clearError();
    if (model.error) {
      el("error").textContent=ui[model.error.label];
      const input=model.error.key==="source"?el("source"):document.getElementById("sp-field-"+model.error.key) || el("source");
      input.setAttribute("aria-invalid","true");input.setAttribute("aria-describedby",input===el("source")?"sp-source-help sp-error":"sp-error");
      if(moveFocus) input.focus();
      return false;
    }
    draft.take ||= newId();current=model;
    el("takes").replaceChildren(takePanel("original",model),takePanel("revision",model));
    el("comparison").hidden=false;el("stale").hidden=true;
    el("listen").textContent=lessons.get(active).listen;persistDraft();
    if (moveFocus) { el("compare-title").focus();status(ui.ready); }
    return true;
  }
  function selectLesson(slug,focus=false) {
    if (!lessons.has(slug)) return;
    const previous=draft?.source || "";
    active=slug;draft=getDraft(slug,previous);
    // Save the inherited original even when the writer changes lessons before editing.
    persistDraft();tabSet("active",slug);
    const lesson=lessons.get(slug);
    for(const a of studio.querySelectorAll("[data-sp-part]")) {
      if(a.dataset.spPart===slug)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current");
    }
    el("question").textContent=lesson.question;el("direction").textContent=lesson.direction;
    el("source").value=draft.source;el("note").value=draft.note;el("sample").hidden=Boolean(draft.source);
    el("photo").replaceChildren(document.getElementById("sp-picture-"+slug).content.cloneNode(true));
    el("read").setAttribute("href","#part-"+slug);
    el("takes").replaceChildren();el("comparison").hidden=true;el("stale").hidden=true;current=null;
    renderControls();clearError();status("");
    if (draft.take && !compare(false)) { draft.take="";persistDraft(); }
    if(focus)el("question").focus();
  }
  function routeLesson() {
    const id=location.hash.slice(1);
    if (id.startsWith("try-") && lessons.has(id.slice(4))) selectLesson(id.slice(4));
  }
  document.addEventListener("click",event=>{
    const a=event.target.closest?.("[data-sp-part],[data-sp-launch]");
    if (!a || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const slug=a.dataset.spPart || a.dataset.spLaunch;
    if(!lessons.has(slug))return;
    event.preventDefault();
    if(location.hash!=="#try-"+slug)history.pushState(null,"","#try-"+slug);
    selectLesson(slug,true);
  });
  window.addEventListener("hashchange",routeLesson);
  function updateSource() {
    invalidate();draft.touched=true;draft.source=el("source").value;el("sample").hidden=Boolean(draft.source);
    renderControls();persistDraft();
  }
  el("source").addEventListener("input",updateSource);
  el("sample").addEventListener("click",()=>{
    if(draft.source)return;el("source").value=ui.sampleVerse;updateSource();el("source").focus();
  });
  el("controls").addEventListener("input",e=>{
    const field=e.target.dataset.field;
    if(!field || e.target.tagName==="SELECT")return;
    invalidate();draft.options[field]=e.target.value;persistDraft();
  });
  el("controls").addEventListener("change",e=>{
    const field=e.target.dataset.field;
    if(!field || e.target.tagName!=="SELECT")return;
    invalidate();draft.options[field]=e.target.value;renderControls(field);persistDraft();
  });
  el("note").addEventListener("input",()=>{draft.note=el("note").value;persistDraft();});
  el("form").addEventListener("submit",e=>{e.preventDefault();compare(true);});
  el("takes").addEventListener("click",e=>{const b=e.target.closest(".sp-keep");if(b)keepLine(b);});
  el("kept").addEventListener("click",e=>{
    const b=e.target.closest("[data-remove]");if(!b)return;
    const pos=Array.from(el("kept").querySelectorAll("button")).indexOf(b);
    removeKept(b.dataset.remove);
    const rest=el("kept").querySelectorAll("button");
    if(rest.length)rest[Math.min(pos,rest.length-1)].focus();
    else {el("sheet-title").tabIndex=-1;el("sheet-title").focus();}
  });
  function sheetText() {return orderEntries().map(e=>e.text+(e.cue?"\n["+e.cue+"]":"")).join("\n");}
  el("copy").addEventListener("click",async()=>{
    const text=sheetText();if(!text)return;
    try {await navigator.clipboard.writeText(text);status(ui.copied);}
    catch {el("manual-copy").hidden=false;el("copy-text").value=text;el("copy-text").focus();el("copy-text").select();}
  });
  el("download").addEventListener("click",()=>{
    const text=sheetText();if(!text)return;
    const url=URL.createObjectURL(new Blob([text+"\n"],{type:"text/plain;charset=utf-8"}));
    const a=create("a");a.href=url;a.download="muse-atlas-lyrics.txt";
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  window.addEventListener("storage",e=>{
    if(e.key!==null && !e.key.startsWith(keptPrefix))return;
    readNotebook();renderNotebook();
  });
  readNotebook();renderNotebook();
  const target=location.hash.startsWith("#try-")?location.hash.slice(5):"";
  const last=tabGet("active");
  if(lessons.has(last))draft=getDraft(last,"");
  selectLesson(lessons.has(target)?target:lessons.has(last)?last:"first-verse");
  el("live").hidden=false;
})();
