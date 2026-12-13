/* Each retained list item is a recipe step. Only the next computed result feeds the next step. */
(() => {
  "use strict";
  const root = document.getElementById("chain");
  if (!root) return;
  const ui = JSON.parse(document.getElementById("vc-data").textContent);
  const locale = document.documentElement.lang;
  const language = ["en", "es", "fr"].indexOf(locale);
  const local = labels => labels[language] ?? labels[0];
  const noResult = local(["(no result)", "(sin resultado)", "(aucun résultat)"]);
  const ticksPerBeat = 24;
  const beatFields = new Set(["landingTick", "meetingTick", "offbeat", "replyDurationTicks"]);
  const fieldScale = field => locale === "en" && beatFields.has(field.key) ? ticksPerBeat : 1;
  const beatText = (ticks, scale = ticksPerBeat) => scale === 1 ? String(ticks) : String(Number((ticks / scale).toFixed(4)));
  const ops = globalThis.VerseChainOps;
  if (!ops || Object.keys(ui.names).some(number => !ops[number])) return;
  const list = document.getElementById("vc-list");
  const select = document.getElementById("vc-method");
  const form = document.getElementById("vc-form");
  const status = document.getElementById("vc-status");
  const storeKey = "muse-atlas.verse-workshop.chain.v1";
  const limit = 30;
  let source;
  let sequence = 0;
  let recipe = [];
  const views = new Map();

  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function action(text, handler) {
    const button = element("button",text,"vc-action");
    button.type = "button";
    button.addEventListener("click",handler);
    return button;
  }
  function newStep(type, starter = false, params = {}) {
    return { key: ++sequence, type, params, starter };
  }
  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storeKey));
      if (Array.isArray(saved) && saved.length <= limit && saved.every(step =>
        step && Number.isInteger(step.type) && ui.names[step.type] &&
        step.params && typeof step.params === "object" && !Array.isArray(step.params))) {
        return saved.map(step => {
          const params = {};
          for (const field of ops[step.type].fields) {
            const value = step.params[field.key];
            if (typeof value === "string" && value.length <= 4000 || typeof value === "number" && Number.isFinite(value)) params[field.key] = value;
          }
          return newStep(step.type, step.starter === true, params);
        });
      }
    } catch { /* Recipes still work where tab storage is unavailable. */ }
    return [newStep(1,true),newStep(5,true)];
  }
  function persist() {
    try { sessionStorage.setItem(storeKey, JSON.stringify(recipe.map(({type,params,starter}) => ({type,params,starter})))); } catch {}
  }
  function proof(container, id) {
    container.replaceChildren();
    const figure = element("figure",undefined,"vc-figure");
    const link = element("a");
    const img = element("img");
    [img.width,img.height]=ui.proofSizes[id];
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = ui.names[id]+" · "+ui.photocap;
    link.href = "/assets/verse-workshop/treatment-" + String(id).padStart(2,"0") + ".png";
    img.src = link.href;
    link.append(img);
    const caption = locale === "en" ? ui.photocap : ui.englishNames[id]+" · "+ui.photocap;
    figure.append(link,element("figcaption",caption));
    container.append(figure);
  }
  function soundHelp(){
    const ids=new Set([3,4,12,18,19,26,28,29,30]);
    const help=document.getElementById("vc-sound-help");
    help.hidden=!ids.has(Number(select.value)) && !recipe.some(step=>ids.has(step.type));
    help.firstElementChild.textContent=source?.sound==="en" ? ui.englishHint : ui.soundnote;
  }
  function chooseMethod() {
    soundHelp();
    const id = Number(select.value);
    document.getElementById("vc-hint").textContent = local(ops[id].hint);
    const node = document.getElementById("vc-proof");
    node.replaceChildren();
    if (node.parentElement.open) proof(node,id);
  }
  root.querySelector(".vc-selected-proof").addEventListener("toggle",chooseMethod);
  select.addEventListener("change",chooseMethod);

  function move(key,delta) {
    const index = recipe.findIndex(s => s.key === key);
    const dest = index + delta;
    if (dest < 0 || dest >= recipe.length) return;
    const focused = document.activeElement;
    [recipe[index],recipe[dest]] = [recipe[dest],recipe[index]];
    render();
    (focused.disabled ? views.get(key).title : focused).focus();
    status.textContent = ui.step+" "+(dest+1)+" · "+ui.names[recipe[dest].type];
  }
  function remove(key) {
    const index = recipe.findIndex(s => s.key === key);
    recipe.splice(index,1);
    views.get(key).node.remove();
    views.delete(key);
    render();
    const next = recipe[Math.min(index,recipe.length-1)];
    (next ? views.get(next.key).title : select).focus();
    status.textContent = ui.moved;
  }
  function panel(title,textClass) {
    const node = element("div");
    const label = element("h4",title);
    const text = element("p",undefined,textClass);
    text.dir = "auto";
    node.append(label,text);
    return {node,text};
  }
  async function copy(view) {
    const value = view.output.text.textContent;
    try {
      await navigator.clipboard.writeText(value);
      status.textContent = ui.copied;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(view.output.text);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = ui.copyFail;
    }
  }
  function createView(step) {
    const node = element("li",undefined,"vc-step");
    node.dataset.vcType = step.type;
    const heading = element("header");
    const title = element("h3");
    title.tabIndex=-1;
    const tools = element("div",undefined,"vc-tools");
    const up = action(ui.up,()=>move(step.key,-1));
    const down = action(ui.down,()=>move(step.key,1));
    tools.append(up,down,action(ui.remove,()=>remove(step.key)));
    heading.append(title,tools);
    const work = panel(ui.input,"vc-in");
    const orig = panel(ui.originalLine,"vc-text");
    const output = panel(ui.result,"vc-text vc-out");
    const pair = element("div",undefined,"vc-pair");
    pair.append(orig.node,output.node);
    const fact = element("p",undefined,"vc-detail");
    const err = element("p",undefined,"vc-error");
    err.id = "vc-error-"+step.key;
    const timing = element("details",undefined,"vc-timing");
    timing.append(element("summary",ui.timing),element("div"));
    const settings = element("details",undefined,"vc-settings");
    const fields = element("div",undefined,"vc-fields");
    settings.append(element("summary",ui.settings),element("p",local(ops[step.type].hint)),fields);
    const pic = element("details",undefined,"vc-selected-proof");
    const picture = element("div");
    pic.append(element("summary",ui.picture),picture);
    pic.addEventListener("toggle",()=>{if(pic.open && !picture.firstChild) proof(picture,step.type);});
    const feedback = action(ui.copy,()=>copy(view));
    node.append(heading,work.node,pair,fact,err,timing,settings,pic,feedback);
    const view = {node,title,tools,up,down,work,orig,output,pair,fact,err,timing,settings,fields,controls:new Map(),feedback,result:null};
    timing.addEventListener("toggle",()=>{if(timing.open && view.result) fillScore(view);});
    for (const field of ops[step.type].fields) {
      const scale = fieldScale(field);
      const label = element("label",local(field.label));
      const control = element(field.type==="select"?"select":"input");
      control.dataset.vcField = field.key;
      if (field.type === "select") {
        for (const option of field.options) control.add(new Option(local(option.label),String(option.value)));
      } else {
        control.type = field.type || "text";
        if (field.min !== undefined) control.min=beatText(field.min, scale);
        if (field.max !== undefined) control.max=beatText(field.max, scale);
        if (field.type === "number") control.step=scale === 1 ? 1 : "any";
        else control.maxLength=4000;
      }
      control.addEventListener("input",()=>{
        const previousError = view.err.textContent;
        step.params[field.key] = field.type === "number" && control.value !== ""
          ? (scale === 1 ? Number(control.value) : Math.round(Number(control.value) * scale)) : control.value;
        render();
        if (view.err.textContent || (previousError && status.textContent === previousError)) {
          if (status.textContent !== view.err.textContent) status.textContent = view.err.textContent;
        }
      });
      control.addEventListener("change",()=>{
        const message = view.err.hidden ? ui.moved : view.err.textContent;
        if (status.textContent !== message) status.textContent = message;
      });
      view.controls.set(field.key,control);
      label.append(control); fields.append(label);
    }
    return view;
  }
  function fillScore(view) {
    const r=view.result;
    const table=element("table");
    const scale = locale === "en" ? r.ticksPerBeat || ticksPerBeat : 1;
    table.createCaption().textContent=locale === "en" ? ui.tb : (r.ticksPerBeat || ticksPerBeat)+" "+ui.tb;
    const head=table.createTHead().insertRow();
    for (const s of [ui.word,ui.voice,ui.tick,ui.duration]) {const th=element("th",s);th.scope="col";head.append(th);}
    const body=table.createTBody();
    for (const e of r.events || []) {
      const row=body.insertRow();
      for (const value of [r.words[e.tokenIndex],e.voice,beatText(e.startTick, scale),beatText(e.durationTicks, scale)]) {
        row.insertCell().textContent=String(value ?? "");
      }
    }
    view.timing.lastElementChild.replaceChildren(table);
  }
  // Compare word occurrences in order, preserving the exact punctuation in both readings.
  const tokenPattern=/\[[A-Z0-9]+(?: [A-Z0-9]+)*\]|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
  function tokens(text) {
    return Array.from(text.matchAll(tokenPattern),m=>({start:m.index,end:m.index+m[0].length,
      key:m[0].normalize("NFC").toLowerCase().replaceAll("’","'")}));
  }
  function paint(node,text,parts,keep,cls) {
    const fragment=document.createDocumentFragment();
    let end=0;
    for(const [i,part] of parts.entries()){
      if(keep.has(i)) continue;
      fragment.append(text.slice(end,part.start));
      fragment.append(element("span",text.slice(part.start,part.end),cls));
      end=part.end;
    }
    fragment.append(text.slice(end));
    node.replaceChildren(fragment);
  }
  function markChanges(view,before,after) {
    if(view.lastBefore===before && view.lastAfter===after) return;
    view.lastBefore=before;view.lastAfter=after;
    const left=tokens(before),right=tokens(after);
    // The editor bounds an original line to 128 words and a treatment output to 512 words.
    if(left.length>128 || right.length>512 || after===noResult){
      view.orig.text.textContent=before;view.output.text.textContent=after;
      return;
    }
    const common=Array.from({length:left.length+1},()=>new Uint16Array(right.length+1));
    for(let i=left.length-1;i>=0;i--) for(let j=right.length-1;j>=0;j--)
      common[i][j]=left[i].key===right[j].key ? common[i+1][j+1]+1 : Math.max(common[i+1][j],common[i][j+1]);
    const keepLeft=new Set(),keepRight=new Set();
    let i=0,j=0;
    while(i<left.length && j<right.length){
      if(left[i].key===right[j].key){keepLeft.add(i++);keepRight.add(j++);}
      else if(common[i+1][j]>=common[i][j+1]) i++;
      else j++;
    }
    paint(view.orig.text,before,left,keepLeft,"vc-removed");
    paint(view.output.text,after,right,keepRight,"vc-added");
  }
  function displayResult(view,error,result) {
    view.result=result;
    view.err.hidden=!error;
    view.err.textContent=error || "";
    const after = result ? (result.lines?.length ? result.lines.join("\n") : result.words.join(" ")) : noResult;
    markChanges(view,source.lineA,after);
    view.output.text.toggleAttribute("data-vc-result",!!result);
    view.fact.textContent = result?.detail ? local(result.detail) : "";
    view.fact.hidden=!view.fact.textContent;
    view.feedback.hidden=!result;
    view.timing.hidden=!result?.events?.length;
    if (view.timing.hidden) view.timing.lastElementChild.replaceChildren();
    else if (view.timing.open) fillScore(view);
  }
  function defaultValue(field,ctx,step) {
    if (step.starter && step.type===1 && source.seam && (field.key==="left" || field.key==="right")) {
      const words = field.key==="left" ? ctx.a : ctx.b;
      const index=words.findIndex(w=>w.toLowerCase()===source.seam);
      if(index>=0) return index+1;
    }
    return typeof field.default === "function" ? field.default(ctx) : field.default;
  }
  function render() {
    if (!source) return;
    soundHelp();
    const {a,b,lines,phones} = source;
    document.getElementById("vc-original").textContent=source.text || ui.fundamental;
    const note=document.getElementById("vc-source-note");
    note.textContent=source.same && a.length ? ui.one : "";
    note.hidden=!note.textContent;
    const {originalA,originalB,lineWitnesses}=source;
    let previous=null, failed=false;
    for (const [index,step] of recipe.entries()) {
      let view=views.get(step.key);
      if (!view) { view=createView(step);views.set(step.key,view); }
      if (list.children[index]!==view.node) list.insertBefore(view.node,list.children[index]||null);
      view.title.textContent=ui.step+" "+(index+1)+" · "+ui.names[step.type];
      view.up.disabled=index===0;view.down.disabled=index===recipe.length-1;
      view.up.title=view.up.disabled?ui.top:ui.up;
      view.down.title=view.down.disabled?ui.bottom:ui.down;
      view.work.node.hidden=index===0 || failed;
      view.work.text.textContent=previous?.lines?.join("\n") || previous?.words.join(" ") || "";
      const ctx={a:previous?.words || a,b,lines,locale,phones,previous,original:a,
        aWitnesses:previous?.witnesses || originalA,bWitnesses:originalB,lineWitnesses};
      let error="", result=null, invalidField;
      if (failed) error=ui.blocked;
      else if (!a.length || !b.length) error=ui.fundamental;
      else if (a.length>128 || b.length>128) error=ui.short;
      if (!error) {
        const options={};
        for (const field of ops[step.type].fields) {
          const value=step.params[field.key] ?? defaultValue(field,ctx,step);
          const control=view.controls.get(field.key);
          const displayValue = typeof value === "number" ? beatText(value, fieldScale(field)) : value ?? "";
          if(control.value!==displayValue && document.activeElement!==control) control.value=displayValue;
          options[field.key]=value;
        }
        const returned=ops[step.type].run(ctx,options);
        if(returned.error) {
          error=local(returned.error);
          invalidField=returned.invalidField;
        }
        else if(!Array.isArray(returned.words) || returned.words.length>512 || returned.words.join(" ").length>16000) error=ui.bounds;
        else {
          result=returned;
          // A word without a traced origin cannot be promoted to a verified source word.
          if(!Array.isArray(result.witnesses) || result.witnesses.length!==result.words.length)
            result.witnesses=result.words.map(()=>({kind:"added"}));
        }
      }
      failed=!!error;
      for(const [key,control] of view.controls) {
        if(error && (invalidField === undefined || key === invalidField)) control.setAttribute("aria-describedby",view.err.id);
        else control.removeAttribute("aria-describedby");
        if(key === invalidField) control.setAttribute("aria-invalid","true");
        else control.removeAttribute("aria-invalid");
      }
      displayResult(view,error,result);
      previous=result;
    }
    document.getElementById("vc-fresh").hidden=recipe.length===0;
    const full=recipe.length>=limit;
    const submit=form.querySelector("[type=submit]");
    const missing=!a.length;
    submit.disabled=full || missing;
    const hint=document.getElementById("vc-limit");
    hint.hidden=!full && !missing && recipe.length>0;
    hint.textContent=missing?ui.fundamental:full?ui.limit:ui.empty;
    persist();
  }
  const limitNote=element("p");limitNote.id="vc-limit";form.append(limitNote);
  form.querySelector("[type=submit]").setAttribute("aria-describedby","vc-limit");
  form.addEventListener("submit",e=>{
    e.preventDefault();
    if (!source?.a.length || recipe.length>=limit) return;
    const step=newStep(Number(select.value));
    recipe.push(step);
    render();
    const view=views.get(step.key);
    view.title.focus();
    status.textContent=view.err.hidden ? ui.moved : view.err.textContent;
  });
  const mark=document.getElementById("vc-mark");
  function highlight(){
    root.classList.toggle("vc-highlight",mark.checked);
    document.getElementById("vc-key").hidden=!mark.checked;
  }
  mark.addEventListener("change",highlight);
  highlight();
  const fresh=document.getElementById("vc-fresh");
  const undo=document.getElementById("vc-undo");
  let previousRecipe=null;
  fresh.addEventListener("click",()=>{
    if(!recipe.length) return;
    previousRecipe=recipe;
    recipe=[];
    for(const view of views.values()) view.node.remove();
    views.clear();
    undo.hidden=false; render(); select.focus(); status.textContent=ui.empty;
  });
  undo.addEventListener("click",()=>{
    if(!previousRecipe) return;
    const current=recipe;
    recipe=previousRecipe;
    previousRecipe=current.length?current:null;
    for(const view of views.values()) view.node.remove();
    views.clear();
    undo.hidden=!previousRecipe;
    render(); views.get(recipe[0].key).title.focus(); status.textContent=ui.moved;
  });
  recipe=restore();
  chooseMethod();
  globalThis.VerseChain=Object.freeze({update(next){
    const fromLine=(words,id)=>words.map((_,i)=>({kind:"word",key:id+":"+i}));
    const originalA=fromLine(next.a,"a"), originalB=next.same?originalA:fromLine(next.b,"b");
    const lineWitnesses=next.lines.map((line,i)=>i===next.aIndex?originalA:i===next.bIndex?originalB:
      fromLine(globalThis.BowlEngine.words(line),"verse:"+i));
    source={...next,originalA,originalB,lineWitnesses};
    root.querySelector(".vc-live").hidden=false;
    render();
  }});
})();
