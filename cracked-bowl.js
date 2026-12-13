(() => {
  "use strict";
  const editor = document.getElementById("bowl-editor");
  if (!editor || !globalThis.BowlEngine || !globalThis.BowlSounds || !globalThis.VerseEngine) return;
  const ui = JSON.parse(document.getElementById("bowl-strings").textContent);
  const locale = document.documentElement.lang;
  const verse = document.getElementById("bowl-verse");
  const selectA = document.getElementById("bowl-line-a");
  const selectB = document.getElementById("bowl-line-b");
  const restore = document.getElementById("bowl-restore");
  const status = document.getElementById("bowl-status");
  const original = verse.value;
  const engine = globalThis.BowlEngine;
  const storeKey = "muse-atlas.cracked-bowl.tab.v1";
  const cards = new Map([...document.querySelectorAll("[data-method]")].map(card => [card.dataset.method, card]));
  const bookCues = new Map([...cards].map(([id,card]) => [id,card.querySelector(".bowl-genre").textContent]));
  const fixedDictionary = new Map(Object.entries({
    pass:"P AE1 S",the:"DH AH0",bowl:"B OW1 L",to:"T UW1",left:"L EH1 F T",
    leave:"L IY1 V",cracked:"K R AE1 K T",one:"W AH1 N",for:"F AO1 R",me:"M IY1"
  }).map(([word, phones]) => [word, phones.split(" ")]));
  let dictionary = fixedDictionary;
  let dictionaryStatus = "small";
  let state = fresh(original, locale);
  let backup = null;
  let previousSources = null;
  let sourceLines = [];
  let aWords = [], bWords = [];
  let timer;

  function fresh(text, sound) {
    return {text, a:0, b:1, sound, sample:true, pinned:false, settings:{}, phoneEdits:{}};
  }
  function validSaved(value) {
    return value && typeof value.text === "string" && value.text.length <= 8000 &&
      ["en","es","fr"].includes(value.sound) && Number.isInteger(value.a) && Number.isInteger(value.b) &&
      value.settings && typeof value.settings === "object" && value.phoneEdits && typeof value.phoneEdits === "object";
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(storeKey));
    if (validSaved(saved?.current) && (!saved.current.sample || saved.current.text === original)) state = saved.current;
    if (validSaved(saved?.backup)) backup = saved.backup;
  } catch { /* The editor also works with storage turned off. */ }
  function save() {
    try { sessionStorage.setItem(storeKey, JSON.stringify({current:state, backup})); } catch { /* Tab-only work can continue. */ }
  }
  function el(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }
  const norm = word => word.normalize("NFC").toLowerCase().replaceAll("’","'");
  const num = n => new Intl.NumberFormat(locale, {maximumFractionDigits:3}).format(n);
  function changeSample(text, language) {
    clearTimeout(timer);
    if(state.text!==verse.value) refresh();
    if (state.text === text) return;
    if (!state.sample) backup = state;
    state = fresh(text, language);
    verse.value = text;
    previousSources = null;
    refresh();
    status.textContent = ui.resultStatus;
  }
  function loadDictionary() {
    if (dictionaryStatus === "loading" || dictionaryStatus === "ready") return;
    dictionaryStatus = "loading";
    fetch("/assets/identity/chant-pronunciations.txt", {credentials:"omit"})
      .then(response => {
        if (!response.ok) throw new Error("dictionary");
        return response.text();
      }).then(text => {
        const result = globalThis.VerseEngine.parseDictionary(text);
        if (!result.has("bowl")) throw new Error("dictionary");
        dictionary = result;
        dictionaryStatus = "ready";
      }).catch(() => { dictionaryStatus = "failed"; })
      .finally(() => {
        if (state.sound === "en") {
          refreshPhoneText();
          draw();
        }
      });
  }

  function field(label, control, wide=false) {
    const wrapper = el("label", label, wide ? "bowl-wide" : "");
    wrapper.append(control);
    return wrapper;
  }
  function settingsFor(id) { return state.settings[id] || (state.settings[id] = {}); }
  function settingValue(id, key, fallback) {
    return settingsFor(id)[key] ?? fallback;
  }
  function choices(id, key, label, choices, initial) {
    const select = el("select");
    select.dataset.setting = key;
    for (const [value, caption] of choices) select.add(new Option(caption, String(value)));
    const saved = settingValue(id, key, initial);
    select.value = String(saved);
    if (select.selectedIndex < 0) select.value = String(initial);
    const read = () => typeof initial === "number" ? Number(select.value) : select.value;
    delete settingsFor(id)[key];
    if (read() !== initial) settingsFor(id)[key] = read();
    select.addEventListener("change", () => {
      settingsFor(id)[key] = read();
      save(); draw();
    });
    return field(label, select);
  }
  function textSetting(id, key, label, initial) {
    const input = el("input");
    input.type = "text"; input.maxLength = 128; input.dataset.setting = key;
    input.value = settingValue(id,key,initial);
    input.addEventListener("input", () => {
      settingsFor(id)[key] = input.value;
      save(); draw();
    });
    return field(label, input);
  }
  function steps(n, offset=1) {
    return Array.from({length:n}, (_, i) => [i+offset, String(i+offset)]);
  }
  function optionsForWords(words) {
    return words.map((word,i) => [i, (i+1) + " · " + word]);
  }
  function defaults() {
    const n = aWords.length, m = bWords.length;
    const keepStart = Math.max(1,Math.min(2,n-2));
    const width = Math.max(1,Math.min(2,m));
    const routeAt = Math.max(0,Math.min(2,m-width));
    const windowWidth = Math.max(1,Math.min(width,n));
    const match = aWords[Math.min(2,n-1)] || "";
    const modifier = bWords[Math.min(2,m-1)] || "";
    const values = {
      melt:{amount:25}, route:{keepStart,keepEnd:Math.max(1,Math.min(3,n-keepStart-1)),routeAt,width},
      weave:{chunkA:Math.max(1,Math.min(3,n)),chunkB:Math.max(1,Math.min(3,m)),start:"A"},
      windows:{position:0,separation:Math.max(0,Math.min(2,m-windowWidth)),width:windowWidth},
      grow:{match,replacement:[modifier,match].filter(Boolean).join(" "),passes:2},
      swap:{word:Math.max(0,Math.min(2,n-1)),candidate:Math.max(0,Math.min(3,m-1))}
    };
    return state.text===original && state.a===0 && state.b===1 ? {...values,...ui.presets} : values;
  }
  function guidePhone(word) {
    if (state.sound === "en") return dictionary.get(word)?.join(" ") || "";
    return globalThis.BowlSounds.suggest(word,state.sound) || "";
  }
  function suppliedWords(){
    return new Set(sourceLines.flatMap(line=>engine.words(line).map(norm)));
  }
  function phoneMap() {
    const words = suppliedWords();
    const overrides = state.phoneEdits[state.sound] || {};
    const result = new Map();
    for (const word of words) {
      const value = Object.hasOwn(overrides,word) ? overrides[word] : guidePhone(word);
      if (value) result.set(word,value);
    }
    return result;
  }
  let invalidPhones = false;
  function refreshPhoneText() {
    const box = document.getElementById("bowl-phones");
    if (!box || box === document.activeElement) return;
    const phones = phoneMap();
    box.value = [...suppliedWords()]
      .map(word => word + " = " + (phones.get(word) || "")).join("\n");
  }
  function phoneFields() {
    const source = el("select");
    source.id="bowl-sound-language";
    for (const [code,label] of [["en",ui.enSounds],["es",ui.esSounds],["fr",ui.frSounds]]) source.add(new Option(label,code));
    source.value = state.sound;
    source.addEventListener("change", () => {
      state.sound=source.value; state.pinned=true; invalidPhones=false;
      refreshPhoneText(); save(); draw();
    });
    const box = el("textarea"); box.id="bowl-phones"; box.rows=5; box.spellcheck=false; box.maxLength=16000;
    box.addEventListener("blur",()=>requestAnimationFrame(()=>{
      if(!invalidPhones)refreshPhoneText();
    }));
    box.addEventListener("input", () => {
      const edits = Object.assign(Object.create(null), state.phoneEdits[state.sound]);
      invalidPhones=false;
      const sourceWords = suppliedWords();
      for (const word of sourceWords) delete edits[word];
      for (const line of box.value.split("\n").filter(s=>s.trim())) {
        const row = line.match(/^\s*([^=\s]+)\s*=\s*(.*?)\s*$/);
        if (!row || !sourceWords.has(norm(row[1]))) { invalidPhones=true; continue; }
        const word = norm(row[1]);
        const value = row[2].trim().toUpperCase();
        if (value && value !== guidePhone(word)) edits[word] = value;
      }
      state.phoneEdits[state.sound] = edits;
      save(); draw();
    });
    const detail = el("details",undefined,"bowl-wide");
    detail.append(el("summary",ui.phonesLabel),el("p",ui.phonesHelp),field(ui.phonesLabel,box));
    detail.append(el("p",ui.key+" · AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW · B CH D DH F G HH JH K L M N NG P R S SH T TH V W Y Z ZH"));
    const retry=el("button",ui.retry,"bowl-text-button");retry.id="bowl-retry";retry.type="button";retry.hidden=true;
    retry.addEventListener("click",()=>{loadDictionary();draw();});
    return [field(ui.sounds,source),el("p",ui.approx,"bowl-wide"),detail,retry];
  }
  function buildFields() {
    const d = defaults(), n=aWords.length, m=bWords.length;
    const wordA=optionsForWords(aWords),wordB=optionsForWords(bWords);
    const fields = {
      melt:()=>[choices("melt","amount",ui.percent,[0,25,50,75,100].map(x=>[x,x+"%"]),25),...phoneFields()],
      route:()=>[choices("route","keepStart",ui.keepStart,steps(Math.min(32,Math.max(1,n-2))),d.route.keepStart),
        choices("route","keepEnd",ui.keepEnd,steps(Math.min(32,Math.max(1,n-2))),d.route.keepEnd),
        choices("route","routeAt",ui.position,wordB,d.route.routeAt),choices("route","width",ui.width,steps(Math.min(16,m)),d.route.width)],
      weave:()=>[choices("weave","chunkA",ui.chunkA,steps(Math.min(16,n)),d.weave.chunkA),
        choices("weave","chunkB",ui.chunkB,steps(Math.min(16,m)),d.weave.chunkB),choices("weave","start",ui.first,[["A","A"],["B","B"]],"A")],
      windows:()=>[choices("windows","position",ui.shared,wordA,d.windows.position),choices("windows","separation",ui.offset,steps(Math.min(32,m-1)+Math.min(32,n-1)+1,-Math.min(32,n-1)),d.windows.separation),choices("windows","width",ui.width,steps(Math.min(16,n,m)),d.windows.width)],
      grow:()=>[textSetting("grow","match",ui.match,d.grow.match),textSetting("grow","replacement",ui.replacement,d.grow.replacement),choices("grow","passes",ui.passes,steps(9,0),d.grow.passes)],
      swap:()=>[choices("swap","word",ui.word,wordA,d.swap.word),choices("swap","candidate",ui.donor,wordB,d.swap.candidate)],
      clocks:()=>[choices("clocks","ratio",ui.cycles,[["3/4","3 ∶ 4"],["4/3","4 ∶ 3"],["2/3","2 ∶ 3"],["3/2","3 ∶ 2"]],"3/4"),
        choices("clocks","phaseTicks",ui.phase,[[0,ui.none],[6,ui.quarter],[12,ui.half]],0)]
    };
    for(const [id,card] of cards) {
      card.querySelector("[data-fields]").replaceChildren(...fields[id]());
      card.querySelector("[data-settings]").hidden=false;
    }
    invalidPhones=false;
    refreshPhoneText();
  }
  function timedOptions() {
    const opt=settingsFor("clocks");
    const [ra,rb]=(opt.ratio || "3/4").split("/").map(Number);
    let space=12;
    const factor = () => Math.max(1,Math.ceil(aWords.length*space/(ra*24)),Math.ceil(bWords.length*space/(rb*24)));
    if (factor()*Math.max(ra,rb)*24>1536) space=6;
    const k=factor()*24;
    return {initialGridTicks:space,cycleA:k*ra,cycleB:k*rb,phaseTicks:opt.phaseTicks||0};
  }
  function clockView(result, output, facts) {
    const opt=result.settings;
    const wasOpen=facts.querySelector("details")?.open || false;
    const pairs=result.coincident.slice(0,6);
    output.textContent=pairs.length ? pairs.map(p=>p.a+" / "+p.b).join("  ·  ") : ui.closed;
    const meta=el("p",ui.clockA+" "+num(opt.cycleA/24)+" · "+ui.clockB+" "+num(opt.cycleB/24)+" "+ui.beats+" · "+num(opt.initialGridTicks/24)+" "+ui.spacing);
    const counts=el("p",result.events.length+" "+ui.starts+" · "+result.coincident.length+" "+ui.together+" · "+ui.phaseLabel+" "+num(opt.phaseTicks/24)+" "+ui.beats);
    const score=el("details");
    score.append(el("summary",ui.score)); score.open=wasOpen;
    function fill() {
      if (!score.open || score.querySelector("table")) return;
      const scroll=el("div",undefined,"bowl-score-scroll"); scroll.tabIndex=0; scroll.setAttribute("role","region");scroll.setAttribute("aria-label",ui.score);
      const table=el("table",undefined,"bowl-table"), headings=table.createTHead().insertRow();
      for(const label of [ui.beat,"A","B"]) { const th=el("th",label);th.scope="col";headings.append(th); }
      const rows=new Map();
      for(const event of result.events) {
        const tick=event.startTick;
        if(!rows.has(tick)) rows.set(tick,["",""]);
        rows.get(tick)[event.voice==="A:written"?0:1]=event.word;
      }
      const body=table.createTBody();
      const noWord={en:"(no word)",es:"(sin palabra)",fr:"(aucun mot)"}[locale];
      for(const [tick,words] of rows) {
        const row=body.insertRow();
        for(const cell of [num(1+tick/24),...words]) row.insertCell().textContent=cell || noWord;
      }
      scroll.append(table); score.append(scroll);
    }
    score.addEventListener("toggle",fill); fill();
    facts.replaceChildren(meta,counts,score);
  }
  function draw() {
    const a=sourceLines[state.a]||"",b=sourceLines[state.b]||"";
    const common = sourceLines.length<2 ? ui.two : state.a===state.b ? ui.different : "";
    const d=defaults();
    const mapped=phoneMap();
    let loading=false;
    if (state.sound==="en" && suppliedWords().size && dictionaryStatus!=="ready") {
      if(dictionaryStatus==="small") loadDictionary();
      loading=dictionaryStatus==="loading";
    }
    const retry=document.getElementById("bowl-retry");
    if(retry) retry.hidden=state.sound!=="en" || dictionaryStatus!=="failed";
    const errors={emptyLine:ui.two,lineLimit:ui.limit,phoneLimit:ui.long,growBudget:ui.long,clockBudget:ui.long,outputLimit:ui.long,growRule:ui.needText,invalidPhones:ui.phoneError};
    for(const [id,card] of cards) {
      const out=card.querySelector("[data-reading]"),facts=card.querySelector("[data-facts]");
      const cfg=id==="clocks"?timedOptions():{...d[id],...settingsFor(id)};
      const result=common ? null : engine.run(id,a,b,cfg,{dictionary:state.sound==="en"?dictionary:null,pronunciations:mapped});
      let error=common;
      if (!error && id==="melt" && invalidPhones) error=ui.phoneError;
      if (!error && !result.ok) {
        if(result.code==="missingPhones") error=loading?ui.lookup:((dictionaryStatus==="failed"&&state.sound==="en"?ui.dictionaryFail+" ":"")+ui.missing+" · "+result.unknown.join(", "));
        else if(result.code==="routeLength"&&aWords.length<3) error=ui.routeShort;
        else error=errors[result.code]||ui.badSetting;
      }
      if(error) {
        out.toggleAttribute("data-error",true);out.lang=locale;out.textContent=error;facts.replaceChildren();
        card.querySelector(".bowl-genre").hidden=true;
        continue;
      }
      out.removeAttribute("data-error");out.removeAttribute("lang");out.dir="auto";
      if(state.text===original)out.lang=locale;
      const genre=card.querySelector(".bowl-genre");
      genre.hidden=false;
      const originalOptions=id==="clocks"?{...timedOptions(),phaseTicks:0}:d[id];
      const originalReading=(id!=="clocks" || !settingsFor("clocks").ratio || settingsFor("clocks").ratio==="3/4") && state.text===original && state.a===0 && state.b===1 &&
        (id!=="melt" || (state.sound===locale && !Object.keys(state.phoneEdits[locale]||{}).length)) &&
        Object.keys(originalOptions).every(key=>cfg[key]===originalOptions[key]);
      if(originalReading) genre.textContent=bookCues.get(id);
      else {
        const firstA=aWords.slice(0,cfg.chunkA).join(" "),firstB=bWords.slice(0,cfg.chunkB).join(" ");
        const terms={a:aWords[0],b:bWords[0],insert:bWords.slice(cfg.routeAt,cfg.routeAt+cfg.width).join(" "),
          pair:result.words.slice(0,2).join(" "),old:aWords[cfg.word],new:bWords[cfg.candidate],
          match:cfg.match,replacement:cfg.replacement,turn1:cfg.start==="A"?firstA:firstB,turn2:cfg.start==="A"?firstB:firstA};
        genre.textContent=ui.genreCues[id].replace(/\{(\w+)\}/g,(_,word)=>terms[word]??"");
      }
      if(id==="clocks") {clockView(result,out,facts);continue;}
      out.textContent=result.text;
      facts.replaceChildren();
      if(id==="melt") {
        let note=result.edit+" / "+result.totalEdits+" "+ui.edits;
        if(state.sound!=="en") note+=" · "+(state.sound==="es"?ui.esSounds:ui.frSounds)+" · "+ui.approxLabel;
        facts.append(el("p",note));
      }
      if(id==="grow" && cfg.passes>0 && result.changes===0) facts.append(el("p",ui.growNo));
    }
    const edits=state.phoneEdits[state.sound] || {};
    const phones=word=>{
      const key=norm(word);
      const reading=Object.hasOwn(edits,key)?edits[key]:guidePhone(key);
      return reading?reading.trim().split(/\s+/u):[];
    };
    const sampleWord={en:"laugh",es:"risa",fr:"rire"};
    globalThis.VerseChain?.update({text:verse.value,lines:sourceLines,lineA:a,aIndex:state.a,bIndex:state.b,
      a:aWords,b:bWords.length?bWords:aWords,phones,sound:state.sound,same:state.a===state.b,
      seam:state.text===original && state.a===0 && state.b===1 ? sampleWord[locale] : null});
  }
  function refresh() {
    state.text=verse.value;
    const lines=state.text.split(/\r\n?|\n/).map(line=>line.trim()).filter(line=>engine.words(line).length);
    const signature=JSON.stringify(lines);
    if(signature!==JSON.stringify(sourceLines) || !selectA.options.length) {
      if(sourceLines.length<2 && lines.length>=2 && state.a===state.b) state.b=state.a===0?1:0;
      sourceLines=lines;
      for(const menu of [selectA,selectB]) {
        const options=lines.map((line,i)=>new Option((i+1)+" · "+line,String(i)));
        menu.replaceChildren(...options);
      }
    }
    state.a=Math.min(Math.max(0,state.a),Math.max(0,lines.length-1));
    state.b=Math.min(Math.max(0,state.b),Math.max(0,lines.length-1));
    selectA.value=String(state.a);selectB.value=String(state.b);
    const pair=JSON.stringify([lines[state.a],lines[state.b],state.sound]);
    aWords=engine.words(lines[state.a]||"");bWords=engine.words(lines[state.b]||"");
    if(pair!==previousSources) {
      previousSources=pair;
      if(aWords.length<=128 && bWords.length<=128 && aWords.length && bWords.length) buildFields();
      else for(const card of cards.values()) card.querySelector("[data-settings]").hidden=true;
    }
    restore.hidden=!backup;
    draw();save();
  }
  verse.value=state.text;
  verse.addEventListener("input",()=>{
    state.sample=false;
    if(!state.pinned)state.sound=verse.value===ui.englishVerse?"en":locale;
    if(state.text===original || state.text===ui.localVerse) state.settings={};
    clearTimeout(timer);timer=setTimeout(refresh,90);
  });
  // The next action must read the line the writer just left, including an empty edit.
  verse.addEventListener("blur",()=>{
    if(state.text!==verse.value){clearTimeout(timer);refresh();}
  });
  for(const [menu,key] of [[selectA,"a"],[selectB,"b"]]) menu.addEventListener("change",()=>{
    state[key]=Number(menu.value);refresh();status.textContent=ui.resultStatus;
  });
  document.getElementById("bowl-original").addEventListener("click",()=>changeSample(original,locale));
  document.getElementById("bowl-local")?.addEventListener("click",()=>changeSample(ui.englishVerse,"en"));
  restore.addEventListener("click",()=>{
    if(!backup) return;
    clearTimeout(timer);
    if(state.text!==verse.value)refresh();
    const current=state;
    state=backup;
    backup=current.sample?null:current;
    verse.value=state.text;previousSources=null;
    refresh();verse.focus();status.textContent=ui.resultStatus;
  });
  document.getElementById("bowl-compare").addEventListener("click",()=>{
    clearTimeout(timer);refresh();
    const enough=sourceLines.length>1 && state.a!==state.b;
    status.textContent=enough?ui.resultStatus:(sourceLines.length<2?ui.two:ui.different);
    if(enough)document.getElementById("readings").focus();
    else if(sourceLines.length<2)verse.focus();else selectB.focus();
  });
  function revealFragment(){
    const target=document.getElementById(location.hash.slice(1));
    if(!target) return;
    let parent=target;let changed=false;
    while(parent){
      if(parent.tagName==="DETAILS" && !parent.open){parent.open=true;changed=true;}
      parent=parent.parentElement;
    }
    if(changed)target.scrollIntoView();
    if(target.id==="bowl-phones")target.focus();
  }
  document.querySelector('#vc-sound-help a')?.addEventListener('click',()=>requestAnimationFrame(revealFragment));
  window.addEventListener("hashchange",revealFragment);
  window.addEventListener("pagehide",()=>{clearTimeout(timer);state.text=verse.value;save();});
  editor.hidden=false;refresh();revealFragment();
})();
