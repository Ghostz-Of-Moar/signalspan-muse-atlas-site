/* Seven sound treatments for a single writer-supplied pair or a marked verse. */
(() => {
  "use strict";
  const ops = globalThis.VerseChainOps ||= {};
  const tri = (en, es, fr) => [en, es, fr];
  const number = (key,label,min,max,value) => ({key,label,type:"number",min,max,default:value});
  const choice = (key,label,value,options) => ({key,label,type:"select",default:value,
    options:options.map(([value,...label]) => ({value,label}))});
  const txt = (key,label,value) => ({key,label,type:"text",default:value});
  const part = choice("part",tri("Sound to borrow","Sonido que se toma","Son à emprunter"),"onset",[
    ["onset","Opening consonants","Consonantes iniciales","Consonnes initiales"],
    ["nucleus","Vowels","Vocales","Voyelles"], ["coda","Final consonants","Consonantes finales","Consonnes finales"]]);
  const vowel = sound => /[012]$/.test(sound?.p ?? sound);
  const base = sound => sound.slice(0,-1);
  const lead = ps => ps.find(p=>p.endsWith("1")) || ps.find(p=>p.endsWith("2")) || ps.find(vowel);
  const tile = /^\[([A-Z012 ]+)\]$/;
  const valid = /^(?:B|CH|D|DH|F|G|HH|JH|K|L|M|N|NG|P|R|S|SH|T|TH|V|W|Y|Z|ZH|(?:AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)[012])$/;
  const cmuVowels = new Set("AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW".split(" "));
  const same = (a,b) => a.length === b.length && a.every((p,i)=>p===b[i]);
  // Native single-stage seed for request 17 and stage "step-1". This only
  // chooses between otherwise equally good donor words for a vowel route.
  const seed = [..."step-1"].reduce((n,c)=>(n*33+c.charCodeAt(0))%2147483647,17);
  class Refusal extends Error {
    constructor(messages) { super(messages[0]); this.messages = messages; }
  }
  function fail(en,es,fr) { throw new Refusal(tri(en,es,fr)); }
  function origin(ctx,side,i) {
    const given=ctx[side+"Witnesses"] ?? (side==="a"?ctx.previous?.witnesses:null);
    if(given)return given[i] || {kind:"unknown"};
    return {kind:"word",key:side+":"+i};
  }
  function sources(ctx,side) {
    return ctx[side].map((_,i)=>origin(ctx,side,i));
  }
  function lockError() {
    fail("This change would move or replace a locked word.","Este cambio movería o sustituiría una palabra bloqueada.","Ce changement déplacerait ou remplacerait un mot verrouillé.");
  }
  function fullWord(w) {
    return w.kind==="word" || (w.kind==="fragment" && w.origins?.length>=2 && w.origins.every(o=>o.kind==="word"));
  }
  function sounds(ctx,word,required=true,witness) {
    if(witness && ["added","absent","unknown"].includes(witness.kind)){
      if(required)fail("“"+word+"” has no checked sounds from the source. Move this step before the word was added.",
        "«"+word+"» no tiene sonidos comprobados de la fuente. Coloca este paso antes de añadir la palabra.",
        "«"+word+"» n’a pas de sons vérifiés dans la source. Place cette étape avant l’ajout du mot.");
      return [];
    }
    const match=word.match(tile);
    const ps=witness?.phones ?? (match ? match[1].split(" ") : ctx.phones(word));
    if(Array.isArray(ps) && ps.length && ps.length<=256 && ps.every(p=>valid.test(p))) return ps;
    if(required) fail("Add sounds for “"+word+"”.","Añade los sonidos de «"+word+"».","Ajoute les sons de «"+word+"».");
    return [];
  }
  function syllables(ctx,word,witness) {
    const n=sounds(ctx,word,true,witness).filter(vowel).length;
    if(!n) fail("Mark a vowel in “"+word+"”.","Marca una vocal en «"+word+"».","Indique une voyelle dans «"+word+"».");
    return n;
  }
  function requireUntimed(ctx) {
    if(ctx.previous?.events?.length) fail("Place this word edit before the timing step.","Coloca este cambio antes del paso de ritmo.","Place cette modification avant l’étape de rythme.");
  }
  function carry(ctx,detail) {
    const result={words:ctx.a.slice(),witnesses:sources(ctx,"a"),detail};
    for(const key of ["lines","events","ticksPerBeat"]) if(ctx.previous?.[key]!=null) result[key]=ctx.previous[key];
    return result;
  }
  function unchanged() { return tri("The words stay the same.","Las palabras se mantienen.","Les mots restent les mêmes."); }
  function register(id,hint,fields,run) {
    ops[id]={hint,fields,run(ctx,options={}) {
      try {
        const cfg={};
        for(const f of fields) {
          const value=options[f.key] ?? (typeof f.default==="function" ? f.default(ctx) : f.default);
          if(f.type==="number") {
            const n=Number(value);
            if(value==="" || !Number.isInteger(n) || n<f.min || n>f.max) {
              const range=f.min+"–"+f.max;
              fail("Choose "+range+" for "+f.label[0]+".","Elige "+range+" para "+f.label[1]+".","Choisis "+range+" pour "+f.label[2]+".");
            }
            cfg[f.key]=n;
          } else {
            if(typeof value!=="string" || value.length>256 || (f.type==="select" && !f.options.some(o=>o.value===value)))
              fail("Check this setting.","Revisa este ajuste.","Vérifie ce réglage.");
            cfg[f.key]=value;
          }
        }
        return run(ctx,cfg);
      } catch(e) { if(e instanceof Refusal)return {error:e.messages};throw e; }
    }};
  }
  function rangeError() { fail("Choose a position within the line.","Elige una posición dentro del verso.","Choisis une position dans le vers."); }
  function token(ctx,side,i) {
    return {word:ctx[side][i],witness:origin(ctx,side,i)};
  }
  function units(ctx,t) {
    const w=t.witness;
    return sounds(ctx,t.word,true,w).map((p,i)=>({p,key:w.phoneKeys?.[i] ?? w.key,at:w.positions?.[i] ?? i}));
  }
  function sameUnits(a,b) {
    return a.length===b.length && a.every((u,i)=>u.p===b[i].p && u.key===b[i].key && u.at===b[i].at);
  }
  function spelled(ctx,items,evidence) {
    const phones=items.map(x=>x.p),phoneKeys=items.map(x=>x.key),positions=items.map(x=>x.at);
    const found=evidence.find(t=>t.witness.kind==="word" && same(sounds(ctx,t.word,false,t.witness),phones));
    if(found && sameUnits(items,units(ctx,found)))return found;
    const keys=[...new Set(phoneKeys)];
    const key=keys.length===1?keys[0]:"mixed:"+JSON.stringify(keys);
    return {word:found?.word ?? "["+phones.join(" ")+"]",witness:{kind:"phonetic",key,phoneKeys,positions,phones}};
  }
  function sourceLabels(ctx) {
    return ["a","b"].flatMap(side=>ctx[side].map((_,i)=>token(ctx,side,i)));
  }
  function divide(ps) {
    const first=ps.findIndex(vowel);
    if(first<0) fail("Each selected word needs a vowel.","Cada palabra elegida necesita una vocal.","Chaque mot choisi doit avoir une voyelle.");
    let last=ps.length-1;
    while(!vowel(ps[last])) last--;
    return {first,last,onset:ps.slice(0,first),nucleus:ps.filter(vowel),coda:ps.slice(last+1)};
  }
  function exchange(source,donor,part) {
    const a=divide(source), b=divide(donor);
    if(part==="onset")return b.onset.concat(source.slice(a.first));
    if(part==="coda")return source.slice(0,a.last+1).concat(b.coda);
    let next=0;
    return source.map(p=>vowel(p)?b.nucleus[next++%b.nucleus.length]:p);
  }
  register(4,tri("Move the break between two neighboring words without changing their sound order.",
    "Desplaza el corte entre dos palabras contiguas sin cambiar el orden de los sonidos.",
    "Déplace la coupure entre deux mots voisins en gardant les sons dans le même ordre."),[
    number("boundary",tri("Move the break after word","Mover el corte tras la palabra","Déplacer la coupure après le mot"),1,127,1),
    number("shift",tri("Sounds to move (negative = left)","Sonidos que se desplazan (negativo = izquierda)","Décalage en sons (négatif = gauche)"),-16,16,1)
  ],(ctx,o)=>{
    const i=o.boundary-1;
    if(!ctx.a[i+1])rangeError();
    const left=units(ctx,token(ctx,"a",i)),right=units(ctx,token(ctx,"a",i+1));
    if(o.shift===0)return carry(ctx,unchanged());
    requireUntimed(ctx);
    if(origin(ctx,"a",i).locked || origin(ctx,"a",i+1).locked)lockError();
    const cut=left.length+o.shift, all=left.concat(right);
    if(cut<1 || cut>=all.length)fail("Leave at least one sound on each side.","Deja al menos un sonido a cada lado.","Laisse au moins un son de chaque côté.");
    const words=ctx.a.slice(), witnesses=sources(ctx,"a"), labels=sourceLabels(ctx);
    const parts=[all.slice(0,cut),all.slice(cut)].map(piece=>spelled(ctx,piece,labels));
    words.splice(i,2,...parts.map(t=>t.word));witnesses.splice(i,2,...parts.map(t=>t.witness));
    return {words,witnesses,detail:tri("Brackets show sounds that have no matching word in A or B.","Los corchetes muestran sonidos sin palabra equivalente en A o B.","Les crochets indiquent les sons sans mot correspondant dans A ou B.")};
  });
  register(12,tri("Starting at the end of A, borrow a sound from the word at the same position in B. Repeat B if needed.",
    "Desde el final de A, toma un sonido de la palabra en la misma posición de B. Repite B si hace falta.",
    "En partant de la fin de A, emprunte un son au mot à la même position dans B. Reprends B au début si nécessaire."),[
    part, number("amount",tri("Words to change (%)","Palabras que se cambian (%)","Mots à modifier (%)"),0,100,100)
  ],(ctx,o)=>{
    const eligible=ctx.a.map((_,i)=>i).filter(i=>!origin(ctx,"a",i).locked);
    const selected=new Set(eligible.slice(eligible.length-Math.floor(eligible.length*o.amount/100)));
    if(!selected.size)return carry(ctx,unchanged());
    if(!ctx.b.length)rangeError();
    const labels=sourceLabels(ctx),witnesses=sources(ctx,"a");
    let changed=false;
    const words=ctx.a.map((w,i)=>{
      if(!selected.has(i))return w;
      if(origin(ctx,"b",i%ctx.b.length).locked)lockError();
      const source=units(ctx,token(ctx,"a",i)),donor=units(ctx,token(ctx,"b",i%ctx.b.length));
      const next=exchange(source,donor,o.part);
      if(sameUnits(source,next))return w;
      changed=true;
      const result=spelled(ctx,next,labels);
      witnesses[i]=result.witness;
      return result.word;
    });
    if(!changed)return carry(ctx,unchanged());
    requireUntimed(ctx);
    return {words,witnesses};
  });
  function defaultRoute(ctx) {
    const vowels=ctx.b.slice(0,Math.min(ctx.a.length,2)).map(word=>lead(sounds(ctx,word,false)));
    return vowels.length===2 && vowels.every(Boolean)?vowels.map(base).join(" "):"IY AE";
  }
  register(19,tri("Replace consecutive words of A with distinct words from B, one for each vowel you list. Use the main stressed vowel.",
    "Sustituye palabras consecutivas de A por palabras distintas de B, una por cada vocal indicada. Usa la vocal tónica principal.",
    "Remplace des mots successifs de A par des mots distincts de B, un par voyelle indiquée. Utilise la voyelle qui porte l’accent principal."),[
    number("first",tri("First word to replace","Primera palabra que se sustituye","Premier mot à remplacer"),1,128,1),
    txt("route",tri("Vowels in order (2–16)","Vocales en orden (2–16)","Voyelles dans l’ordre (2–16)"),defaultRoute),
    number("maxSyllables",tri("Maximum syllables per donor","Máximo de sílabas por palabra de B","Syllabes maximum par mot de B"),1,8,4)
  ],(ctx,o)=>{
    requireUntimed(ctx);
    const route=o.route.trim().toUpperCase().split(/\s+/);
    if(route.length<2 || route.length>16 || route.some(p=>!cmuVowels.has(p)))
      fail("Enter 2–16 vowel codes, such as IY AE OW.","Escribe entre 2 y 16 vocales, por ejemplo IY AE OW.","Saisis de 2 à 16 codes voyelles, par exemple IY AE OW.");
    const first=o.first-1;
    if(first+route.length>ctx.a.length)rangeError();
    if(sources(ctx,"a").slice(first,first+route.length).some(w=>w.locked))lockError();
    const donors=ctx.b.map((w,i)=>({w,i,witness:token(ctx,"b",i).witness})).filter(d=>fullWord(d.witness) && !d.witness.locked).map(d=>({...d,ps:sounds(ctx,d.w,false,d.witness)}));
    const choices=route.map(p=>{
      const candidates=donors.filter(d=>lead(d.ps)?.slice(0,-1)===p && d.ps.filter(vowel).length<=o.maxSyllables);
      if(!candidates.length)fail("B needs a word with vowel "+p+".","B necesita una palabra con la vocal "+p+".","Il faut un mot de B avec la voyelle "+p+".");
      const offset=seed%candidates.length;
      return candidates.slice(offset).concat(candidates.slice(0,offset));
    });
    let visits=0;
    function path(i,used) {
      if(++visits>20000)fail("Narrow the route or B to reduce the search.","Acorta el recorrido o B para reducir la búsqueda.","Raccourcis le parcours ou B pour réduire la recherche.");
      if(i===choices.length)return [];
      for(const word of choices[i]){
        const key=word.w.toLowerCase();
        if(used.has(key))continue;
        used.add(key);
        const tail=path(i+1,used);
        if(tail)return [word,...tail];
        used.delete(key);
      }
      return null;
    }
    const answer=path(0,new Set());
    if(!answer)fail("Supply a different word for each vowel.","Aporta una palabra distinta por vocal.","Fournis un mot distinct pour chaque voyelle.");
    const words=ctx.a.slice();
    const replacements=answer.map(d=>d.w), witnesses=sources(ctx,"a");
    words.splice(first,route.length,...replacements);witnesses.splice(first,route.length,...answer.map(d=>d.witness));
    return {words,witnesses,detail:tri(...[0,1,2].map(()=>route.join(" → ")+" · "+replacements.join(" → ")))};
  });

  function soundChanges(a,b) {
    const cells=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
    for(let i=a.length;i>=0;i--) for(let j=b.length;j>=0;j--) {
      if(i===a.length)cells[i][j]=b.length-j;
      else if(j===b.length)cells[i][j]=a.length-i;
      else if(a[i].p===b[j].p)cells[i][j]=cells[i+1][j+1];
      else cells[i][j]=1+Math.min(cells[i+1][j+1],cells[i+1][j],cells[i][j+1]);
    }
    const changes=[];
    let i=0,j=0;
    while(i<a.length || j<b.length) {
      if(i<a.length && j<b.length && a[i].p===b[j].p){i++;j++;continue;}
      if(i<a.length && j<b.length && cells[i][j]===cells[i+1][j+1]+1)changes.push([a[i++],b[j++]]);
      else if(i<a.length && (j===b.length || cells[i][j]===cells[i+1][j]+1))changes.push([a[i++],null]);
      else changes.push([null,b[j++]]);
    }
    return changes;
  }
  function rhymeKey(ps) {
    let idx=ps.length-1;
    while(idx>=0 && !/[12]$/.test(ps[idx]))idx--;
    return idx<0?[]:ps.slice(idx);
  }
  function changedGroups(changes) {
    const groups=[];
    for(const [a,b] of changes){
      let group=groups.at(-1);
      if(!group || !((a && a.i===group.lastA) || (b && b.i===group.lastB))){
        group={steps:[]};groups.push(group);
      }
      if(a){group.firstA??=a.i;group.lastA=a.i;}
      if(b){group.firstB??=b.i;group.lastB=b.i;}
      group.steps.push([a,b]);
    }
    return groups;
  }
  function neighborEffects(ws,phones) {
    return ws.slice(1).flatMap((word,i)=>{
      function signatures(ps){
        const main=ps.find(p=>p.endsWith("1")) || ps.find(vowel);
        return [vowel(ps[0])?null:ps[0],main?base(main):null,vowel(ps.at(-1))?null:ps.at(-1)];
      }
      const left=signatures(phones[i]),right=signatures(phones[i+1]);
      return left.map((p,k)=>p && p===right[k]?JSON.stringify([p,ws[i],word]):"");
    });
  }
  register(26,tri("Compare A with B. Read the first eight groups of sound edits and see which words changed. The result keeps A.",
    "Compara A con B. Lee los primeros ocho grupos de cambios de sonido y observa qué palabras cambiaron. El resultado conserva A.",
    "Compare A avec B. Lis les huit premiers groupes de modifications sonores et repère les mots remplacés. Le résultat conserve A."),[
    choice("report",tri("Also compare","Comparar también","Comparer aussi"),"count",[
      ["count","Syllable counts","Número de sílabas","Nombre de syllabes"],["ending","Rhyme endings","Terminaciones de rima","Fins de rime"]])
  ],(ctx,o)=>{
    const left=ctx.a.map((word,i)=>sounds(ctx,word,true,token(ctx,"a",i).witness)),right=ctx.b.map((word,i)=>sounds(ctx,word,true,token(ctx,"b",i).witness));
    const flat=arr=>arr.flatMap((ps,i)=>ps.map(p=>({p,i})));
    const a=flat(left),b=flat(right);
    if(Math.max(a.length,b.length)>256)fail("Compare at most 256 sounds per line.","Compara como máximo 256 sonidos por verso.","Compare au maximum 256 sons par vers.");
    const changes=soundChanges(a,b);
    const groups=changedGroups(changes);
    const stressIndex=ps=>ps.filter(vowel).findIndex(p=>p.endsWith("1"));
    const shifted=groups.filter(g=>g.firstA!==undefined && g.firstB!==undefined &&
      stressIndex(left[g.firstA])!==stressIndex(right[g.firstB]));
    let effectCount=1;
    if(left.length===right.length){
      const oldPairs=neighborEffects(ctx.a,left),newPairs=neighborEffects(ctx.b,right);
      effectCount=oldPairs.filter((old,i)=>old!==newPairs[i]).length;
    }
    if(groups.length && groups.length+Math.max(1,shifted.length)+effectCount+1>32)
      fail("Compare shorter lines. This comparison exceeds 32 notes.","Compara versos más cortos. Esta comparación supera las 32 notas.","Compare des vers plus courts. Cette comparaison dépasse 32 notes.");
    const whole=tri("word change","cambio de palabra","changement de mot");
    const shown=groups.slice(0,8).map(group=>{
      const ai=group.firstA, bi=group.firstB;
      const where=(ctx.a[ai]||"∅")+" → "+(ctx.b[bi]||"∅");
      if(ai!==undefined && bi!==undefined && 2*group.steps.length>Math.min(left[ai].length,right[bi].length))
        return whole.map(label=>where+" ("+label+")");
      const edits=group.steps.map(([p,q])=>(p?.p||"∅")+" → "+(q?.p||"∅")).join(", ");
      return tri(...[0,1,2].map(()=>where+" ["+edits+"]"));
    });
    const none=tri("none","ninguno","aucun");
    const ending=(ps,i)=>rhymeKey(ps.at(-1)||[]).join(" ")||"("+none[i]+")";
    const titles=o.report==="count"?tri("Syllables","Sílabas","Syllabes"):tri("Rhyme endings","Terminaciones de rima","Fins de rime");
    const stress=tri("Stress position","Posición del acento","Position de l’accent");
    const details=tri("Sound edits","Cambios de sonido","Modifications de sons").map((label,i)=>{
      const notes=[label+" · "+changes.length,...shown.map(row=>row[i])];
      if(groups.length>shown.length)notes.push("…");
      for(const g of shifted.slice(0,2)){
        const old=stressIndex(left[g.firstA])+1,newStress=stressIndex(right[g.firstB])+1;
        notes.push(stress[i]+" · "+ctx.a[g.firstA]+" ("+(old||none[i])+") → "+ctx.b[g.firstB]+" ("+(newStress||none[i])+")");
      }
      const comparison=o.report==="count"
        ? left.flat().filter(vowel).length+" → "+right.flat().filter(vowel).length
        : ending(left,i)+" → "+ending(right,i);
      notes.push(titles[i]+" · "+comparison);
      return notes.join(". ")+".";
    });
    return carry(ctx,details);
  });

  function defaultTarget(ctx) {
    const counts=ctx.a.map(w=>sounds(ctx,w,false).filter(vowel).length);
    if(counts.some(n=>!n))return 6;
    return Math.min(256,Math.max(1,(counts.length>1?counts.slice(0,-1):counts).reduce((s,n)=>s+n,0)));
  }
  register(28,tri("Fit A to an exact syllable count. Trim one end or offer words from B for one position. The first fit keeps as many words as possible.",
    "Ajusta A a un número exacto de sílabas. Recorta un extremo u ofrece palabras de B para una posición. La primera solución conserva el mayor número de palabras.",
    "Donne à A un nombre précis de syllabes. Coupe à une extrémité ou propose des mots de B à un emplacement. La première solution garde le plus de mots possible."),[
    number("target",tri("Target syllables","Total de sílabas","Nombre de syllabes visé"),1,256,defaultTarget),
    choice("drop",tri("Where to trim","Dónde recortar","Où couper"),"fromEnd",[
      ["fromEnd","End","Final","Fin"],["fromStart","Start","Inicio","Début"],["none","Keep every position","Conservar todas las posiciones","Garder toutes les positions"]]),
    number("offer",tri("Offer B at word (0 = off)","Ofrecer B en la palabra (0 = no)","Proposer B au mot (0 = désactivé)"),0,128,0)
  ],(ctx,o)=>{
    if(o.offer>ctx.a.length)rangeError();
    const wa=sources(ctx,"a"),wb=sources(ctx,"b");
    const counts=ctx.a.map((w,i)=>syllables(ctx,w,wa[i]));
    const total=counts.reduce((s,n)=>s+n,0);
    if(o.offer && wb.some(w=>w.locked))lockError();
    const donors=o.offer?ctx.b.map((w,i)=>({w,n:syllables(ctx,w,wb[i]),witness:wb[i]})):[];
    // There is one nominated alternative slot. Enumerating that slot in B
    // order gives the native suffix solver's first acceptable choice.
    let count=total;
    const reachable=new Set();
    for(let dropped=0;dropped<ctx.a.length;dropped++){
      const first=o.drop==="fromStart"?dropped:0, end=o.drop==="fromEnd"?ctx.a.length-dropped:ctx.a.length;
      const slot=o.offer-1;
      let answer=null;
      const witnesses=wa.slice(first,end);
      reachable.add(count);
      if(count===o.target)answer=ctx.a.slice(first,end);
      if(!answer && slot>=first && slot<end && !wa[slot].locked){
        for(const donor of donors){
          const resultCount=count-counts[slot]+donor.n;
          reachable.add(resultCount);
          if(resultCount===o.target){answer=ctx.a.slice(first,end);answer[slot-first]=donor.w;witnesses[slot-first]=donor.witness;break;}
        }
      }
      if(answer){
        const detail=tri("Syllables","Sílabas","Syllabes").map(label=>label+" · "+total+" → "+o.target+".");
        if(same(witnesses,wa))return carry(ctx,detail);
        requireUntimed(ctx);
        return {words:answer,witnesses,detail};
      }
      if(o.drop==="none" || (o.drop==="fromEnd" && wa[end-1].locked) || (o.drop==="fromStart" && wa.some(w=>w.locked)))break;
      count-=counts[o.drop==="fromStart"?first:end-1];
    }
    const possibilities=[...reachable].sort((a,b)=>Math.abs(a-o.target)-Math.abs(b-o.target)||a-b).slice(0,4).join(", ");
    fail("I can’t get this line to "+o.target+" syllables with the words you gave me. Try one of these counts: "+possibilities+".","Este verso no puede llegar a "+o.target+". Totales posibles: "+possibilities+".","Ce vers ne peut pas atteindre "+o.target+". Nombres possibles : "+possibilities+".");
  });
  function groups(keys) {
    const found=new Map();
    keys.forEach((key,i)=>{if(!found.has(key))found.set(key,[]);found.get(key).push(i);});
    return [...found.values()];
  }
  const schemes=["AA","AAA","AAAA","AABA","AABB","ABAB","ABBA"];
  const readLine = line => String(line).split(/(\[[A-Z012 ]+\])/).flatMap(s=>tile.test(s)?[s]:globalThis.BowlEngine.words(s));
  register(29,tri("Arrange whole lines by their final stressed sounds. Each letter needs one rhyme group. Different letters need different endings.",
    "Ordena versos completos por su rima desde la última vocal tónica. Cada letra necesita un grupo de rima distinto.",
    "Classe les vers entiers selon les sons qui suivent leur dernière voyelle accentuée, voyelle comprise. Chaque lettre demande un groupe de rime différent."),[
    choice("scope",tri("Lines to arrange","Versos que se ordenan","Vers à ordonner"),"pair",[
      ["pair","Current A and B","A y B actuales","A et B actuels"],["verse","All lines of the entered verse","Todos los versos del texto inicial","Tous les vers du texte saisi"],
      ["prior","Lines from the previous result","Versos del resultado anterior","Vers du résultat précédent"]]),
    choice("scheme",tri("Rhyme pattern","Esquema de rima","Schéma de rimes"),"AA",schemes.map(s=>[s,s,s,s])),
    choice("closeness",tri("If exact rhyme fails","Si no hay rima exacta","Si la rime exacte échoue"),"exact",[
      ["exact","Require exact rhyme","Exigir rima exacta","Exiger la rime exacte"],["vowel","Match the stressed vowel","Igualar la vocal tónica","Accepter la même voyelle accentuée"],
      ["ending","Match sounds after the stressed vowel","Igualar sonidos tras la vocal tónica","Accepter les sons après la voyelle accentuée"]])
  ],(ctx,o)=>{
    if(o.scope!=="verse")requireUntimed(ctx);
    const chunks=o.scope==="pair"?[ctx.a,ctx.b]:(o.scope==="verse"?ctx.lines:(ctx.previous?.lines||[])).map(readLine).filter(l=>l.length);
    if(chunks.length!==o.scheme.length || chunks.some(l=>!l.length || l.length>64)){
      const n=o.scheme.length;
      fail("Use "+n+" lines of 1–64 words for "+o.scheme+".","Usa "+n+" versos de 1 a 64 palabras para "+o.scheme+".","Utilise "+n+" vers de 1 à 64 mots pour "+o.scheme+".");
    }
    const ends=chunks.map(l=>l.at(-1));
    let cursor=0;
    const prior=sources(ctx,"a");
    if(o.scope==="prior" && !same(chunks.flat(),ctx.a))fail("Use the lines from the preceding result.","Usa los versos del resultado anterior.","Utilise les vers du résultat précédent.");
    const paths=chunks.map((line,i)=>{
      if(o.scope==="pair")return sources(ctx,i?"b":"a");
      if(o.scope==="prior") {const row=prior.slice(cursor,cursor+line.length);cursor+=line.length;return row;}
      return line.map((_,j)=>ctx.lineWitnesses?.[i]?.[j] ?? {kind:"word",key:"verse:"+i+":"+j});
    });
    const keys=ends.map((word,i)=>{
      const r=rhymeKey(sounds(ctx,word,true,paths[i].at(-1)));
      if(!r.length)fail("Mark the stressed vowel in “"+word+"”.","Marca la vocal tónica en «"+word+"».","Indique la voyelle accentuée de «"+word+"».");
      return r;
    });
    const positions=groups([...o.scheme]);
    const levels=o.closeness==="exact"?["exact"]:["exact",o.closeness];
    for(const level of levels){
      const available=groups(keys.map(k=>level==="exact"?k.join(" "):level==="vowel"?base(k[0]):k.slice(1).join(" ")));
      const order=Array(chunks.length);
      for(const slots of positions){
        const at=available.findIndex(g=>g.length===slots.length);
        if(at<0)break;
        const members=available.splice(at,1)[0];
        slots.forEach((slot,i)=>order[slot]=members[i]);
      }
      if(available.length)continue;
      const lines=order.map(index=>chunks[index]);
      const orderedPaths=order.flatMap(i=>paths[i]);
      if(paths.flat().some((w,i)=>w.locked && w.key!==orderedPaths[i].key))lockError();
      const rhymeType={exact:tri("exact endings","terminaciones exactas","fins exactes"),vowel:tri("stressed vowels","vocales tónicas","voyelles accentuées"),ending:tri("sounds after the vowel","sonidos tras la vocal","sons après la voyelle")}[level];
      return {words:lines.flat(),witnesses:orderedPaths,lines:lines.map(line=>line.join(" ")),detail:rhymeType.map(s=>o.scheme+" · "+s+" · "+order.map(i=>ends[i]).join(" / "))};
    }
    const endList=ends.join(" / ");
    fail("I can’t make these endings fit "+o.scheme+" without changing the words. Try another pattern or change one ending: "+endList,"Estas terminaciones no forman "+o.scheme+" · "+endList,"Ces fins de vers ne forment pas "+o.scheme+" · "+endList);
  });
  register(30,tri("Carry one sound from a chosen word in B to words in A. Choose the part, the percentage and where to start.",
    "Lleva un sonido de una palabra de B a varias palabras de A. Elige la parte, el porcentaje y dónde empezar.",
    "Reprends un son d’un mot de B dans plusieurs mots de A. Choisis la partie, le pourcentage et le point de départ."),[
    part, number("donor",tri("Donor word in B","Palabra donante en B","Mot donneur de B"),1,128,1),
    number("density",tri("Eligible words to reach (%)","Palabras que se alcanzan (%)","Mots à atteindre (%)"),0,100,50),
    choice("placement",tri("Placement","Distribución","Répartition"),"spread",[
      ["spread","Spread along A","Repartir a lo largo de A","Répartir dans A"],["start","From the start","Desde el inicio","Depuis le début"],["end","From the end","Desde el final","Depuis la fin"]])
  ],(ctx,o)=>{
    const donor=ctx.b[o.donor-1];
    if(!donor)rangeError();
    const donorToken=token(ctx,"b",o.donor-1);
    if(donorToken.witness.locked)lockError();
    const ds=units(ctx,donorToken);
    if(!divide(ds)[o.part].length)fail("Choose a donor with the selected sound part.","Elige una palabra donante que tenga la parte elegida.","Choisis un mot donneur qui a la partie demandée.");
    const ps=ctx.a.map((_,i)=>{
      const t=token(ctx,"a",i);return t.witness.locked || t.witness.kind==="absent"?[]:units(ctx,t);
    });
    const eligible=ps.map((p,i)=>p.some(vowel)?i:-1).filter(i=>i>=0);
    if(!eligible.length)fail("A needs a word with a vowel.","A necesita una palabra con vocal.","Il faut un mot avec une voyelle dans A.");
    if(!o.density)return carry(ctx,unchanged());
    const total=eligible.length,take=Math.max(1,Math.floor(total*o.density/100)),words=ctx.a.slice();
    const witnesses=sources(ctx,"a");
    let changes=0;
    for(let k=0;k<take;k++){
      const slot=o.placement==="start"?k:o.placement==="end"?total-take+k:(seed%total+Math.floor((k*total+Math.floor(take/2))/take))%total;
      const i=eligible[slot], changed=exchange(ps[i],ds,o.part);
      if(!same(changed.map(u=>u.p),ps[i].map(u=>u.p))){
        const made=spelled(ctx,changed,[token(ctx,"a",i),donorToken]);
        words[i]=made.word;witnesses[i]=made.witness;
        changes++;
      }
    }
    if(!changes)fail("The selected words already carry this sound. Change the donor, part or density.","Las palabras elegidas ya tienen ese sonido. Cambia la palabra donante, la parte o el porcentaje.","Les mots choisis portent déjà ce son. Change de mot donneur, de partie ou de pourcentage.");
    requireUntimed(ctx);
    const summary=changes+" / "+ctx.a.length+" · "+donor;
    return {words,witnesses,detail:tri("Words changed","Palabras cambiadas","Mots modifiés").map(s=>s+" · "+summary)};
  });
})();
