/* Written word starts use the packaged compositing engine's 24 ticks per beat. */
(() => {
  "use strict";
  const ops = (globalThis.VerseChainOps ||= {});
  const words = (en, es, fr) => [en, es, fr];
  const number = (key, label, value, min, max) => ({key, label, type:"number", default:value, min, max});
  const select = (key, label, value, choices) => ({
    key, label, type:"select", default:value,
    options:choices.map(([value, ...label]) => ({value, label}))
  });
  const round = n => Math.sign(n) * Math.round(Math.abs(n));
  const event = (tokenIndex,startTick,durationTicks,voice) => ({tokenIndex,startTick,durationTicks,voice});
  const grid = (list,step,duration,voice,offset=0) =>
    list.map((_,i) => event(i,i*step+offset,duration,voice));
  const byTime = events => events.slice().sort((a,b) => a.startTick-b.startTick);
  const end = e => e.startTick+e.durationTicks;
  const starts = es => es.map(e => e.startTick);
  const ordered = es => es.every((e,i) => !i || e.startTick>=end(es[i-1]));
  const single = es => es.length && es.every(e=>e.voice===es[0].voice);
  const hasPrior = ctx => Boolean(ctx.previous?.events?.length);
  const prior = (ctx, fallback) => hasPrior(ctx) ? ctx.previous.events.map(({tokenIndex,startTick,durationTicks,voice}) =>
    event(tokenIndex,startTick,durationTicks,voice)) : fallback();
  const base = (ctx,voice='lead') => prior(ctx,()=>grid(ctx.a,24,8,voice));
  const invalid = words("Choose a setting within the displayed range.","Elige un valor dentro del intervalo indicado.","Choisis une valeur dans les limites indiquées.");
  const conflict = words("The proposed starts overlap or leave the written window. Move the target or reduce the strength.","Las entradas se superponen o salen del intervalo. Mueve el destino o reduce la intensidad.","Les départs se chevauchent ou sortent de la fenêtre. Déplace la cible ou réduis l’intensité.");
  const voiceError = words("This treatment needs one timed voice. Start with one line or a single-voice step.","Este tratamiento necesita una sola voz con tiempos. Empieza con un verso o con un paso de una sola voz.","Ce traitement demande une seule voix minutée. Pars d’un vers ou d’une étape à une voix.");
  const limit = words("Shorten the phrase or use fewer repeats to fit the written score.","Acorta la frase o reduce las repeticiones para que quepa en la partitura escrita.","Raccourcis la phrase ou réduis les répétitions pour qu’elle tienne dans la partition écrite.");
  const fail = error => ({error});
  const lockedError=words("That would move a word you protected or change its timing. Try another word or change the timing around it.","Este paso movería una palabra protegida o cambiaría sus tiempos.","Cette étape déplacerait un mot protégé ou modifierait son minutage.");
  function refs(ctx,side){
    const list=ctx[side],given=ctx[side+'Witnesses'];
    if(Array.isArray(given)&&given.length===list.length)return given;
    if(side==='a'&&ctx.previous?.witnesses?.length===list.length)return ctx.previous.witnesses;
    return list.map((w,i)=>{
      const tile=/^\[([A-Z0-9]+(?: [A-Z0-9]+)*)\]$/.exec(w);
      if(tile)return {kind:'phonetic',key:'tile:'+i,phones:tile[1].split(' ')};
      return side==='a'&&ctx.previous?{kind:'added'}:{kind:'word',key:side+':'+i};
    });
  }
  function knownPhones(ctx,w,ref){
    if(ref?.kind==='added')return [];
    return ref?.phones??ctx.phones(w)??[];
  }
  function result(list, events, detail, witnesses, endBound=true) {
    if (!list.length || list.length>512 || new TextEncoder().encode(list.join(' ')).length>16000 || events.length>1024 ||
        events.some(e=>!Number.isInteger(e.tokenIndex) || e.tokenIndex<0 || e.tokenIndex>=list.length ||
          !Number.isInteger(e.startTick) || e.startTick<0 || e.startTick>65535 || !Number.isInteger(e.durationTicks) ||
          e.durationTicks<1 || e.durationTicks>65535 || (endBound && end(e)>65535))) return fail(limit);
    return {words:list.slice(),witnesses,events:events.map(e=>({...e,word:list[e.tokenIndex]})),ticksPerBeat:24,detail};
  }
  function register(id,hint,fields,run) {
    ops[id]={hint,fields,run(ctx,opts={}) {
      ctx={...ctx,aWitnesses:refs(ctx,'a'),bWitnesses:refs(ctx,'b')};
      const cfg={};
      for(const f of fields) {
        const v=opts[f.key]??(typeof f.default==='function'?f.default(ctx):f.default);
        if(f.type==='number') {
          cfg[f.key]=Number(v);
          if(v==='' || !Number.isInteger(cfg[f.key]) || cfg[f.key]<f.min || cfg[f.key]>f.max) {
            return {error:invalid, invalidField:f.key};
          }
        } else if(f.type==='select') {
          if(!f.options.some(o=>o.value===v)) return fail(invalid);
          cfg[f.key]=v;
        } else cfg[f.key]=String(v);
      }
      const out=run(ctx,cfg);
      if(out.error)return out;
      const source=id===14?ctx.bWitnesses:ctx.aWitnesses;
      const before=id===14?[]:(ctx.previous?.events||[]);
      for(const [i,ref] of source.entries()){
        if(!ref.locked)continue;
        const old=before.filter(e=>e.tokenIndex===i),now=out.events.filter(e=>e.tokenIndex===i);
        if(out.witnesses[i]!==ref || old.length!==now.length || old.some((e,j)=>
          e.startTick!==now[j].startTick||e.durationTicks!==now[j].durationTicks||e.voice!==now[j].voice))return fail(lockedError);
      }
      return out;
    }};
  }
  const tick = words("Target position (beats from start)","Tick de destino (24 por pulso)","Position cible (24 unités par temps)");
  const strength = number("strength",words("Timing strength (%)","Intensidad del ajuste (%)","Intensité du réglage (%)"),100,0,100);
  function timingDetail(ctx, fresh, reused) {return hasPrior(ctx)?reused:fresh;}
  const standardGrid = words("Fresh A grid: one word per beat, held for a third of a beat.","Cuadrícula nueva de A: una palabra por pulso, de 8 ticks cada una.","Nouvelle grille A : un mot par temps, tenu pendant 8 unités.");
  const reusedGrid = words("Used the written timing from the preceding step.","Se usaron los tiempos escritos del paso anterior.","Les positions écrites proviennent de l’étape précédente.");
  register(7,words("Move the final entrance while keeping the first one fixed. A fresh line starts with one word per beat.","Mueve la última entrada sin mover la primera. Un verso nuevo empieza con una palabra por pulso.","Déplace la dernière entrée en gardant la première en place. Un vers neuf commence avec un mot par temps."),[
    number("landingTick",tick,ctx=>{
      const es=prior(ctx,()=>grid(ctx.a,24,24,'written'));const s=starts(es);
      return new Set(s).size<2?(s[0]||0):Math.min(65535,Math.max(...s)+12);
    },0,65535),
    number("strength",words("Bend the middle (−100 to 100)","Curvatura del centro (−100 a 100)","Courbure du milieu (−100 à 100)"),35,-100,100)
  ],(ctx,o)=>{
    const es=prior(ctx,()=>grid(ctx.a,24,24,'written'));
    const ss=[...new Set(starts(es))].sort((a,b)=>a-b);
    const first=ss[0],last=ss.at(-1),span=last-first;
    if(!ss.length || o.landingTick-first<ss.length-1 || (ss.length===1 && first!==o.landingTick))return fail(conflict);
    const lockedStarts=new Set(es.filter(e=>ctx.aWitnesses[e.tokenIndex].locked).map(e=>e.startTick));
    if(lockedStarts.has(last)&&last!==o.landingTick)return fail(lockedError);
    const anchors=ss.map((at,i)=>({at,i})).filter(({at})=>at===first||at===last||lockedStarts.has(at));
    anchors.at(-1).at=o.landingTick;
    const times=new Map([[first,first]]);
    for(let j=1;j<anchors.length;j++){
      const left=anchors[j-1],right=anchors[j];
      if(right.at-left.at<right.i-left.i)return fail(conflict);
      let previous=left.at;
      for(let i=left.i+1;i<right.i;i++){
        // A full native timing window can exceed Number's exact integer precision here.
        const x=BigInt(ss[i]-first),d=BigInt(span),denominator=100n*d*d;
        const numerator=BigInt(o.landingTick-first)*(100n*x*d+BigInt(o.strength)*x*(d-x));
        const target=first+Number((numerator+denominator/2n)/denominator);
        const value=Math.max(previous+1,Math.min(right.at-(right.i-i),target));
        times.set(ss[i],value);previous=value;
      }
      times.set(ss[right.i],right.at);
    }
    return result(ctx.a,es.map(e=>({...e,startTick:times.get(e.startTick)})),timingDetail(ctx,words("Fresh grid: one word per beat, each held for one beat.","Cuadrícula nueva: cada palabra entra cada 24 ticks y dura 24 ticks.","Nouvelle grille : un mot toutes les 24 unités, tenu pendant 24 unités."),reusedGrid),ctx.aWitnesses,false);
  });
  register(13,words("Give A the push and pull of a written B pattern. Set how early or late alternate B words begin.","Dale a A el vaivén de un patrón escrito para B. Adelanta o retrasa las palabras alternas de B.","Donne à A les avances et retards d’un motif écrit pour B. Décale un mot de B sur deux."),[
    number("offbeat",words("Delay every other B word (beats, negative = early)","Retraso en palabras alternas de B (negativo = adelanto), en ticks","Décalage d’un mot sur deux de B (négatif = avance), en unités"),6,-12,12),strength
  ],(ctx,o)=>{
    const es=base(ctx);if(!single(es))return fail(voiceError);
    if(!ctx.b.length)return fail(invalid);
    const sorted=byTime(es);
    const moved=sorted.map((e,i)=>({...e,startTick:e.startTick+(ctx.aWitnesses[e.tokenIndex].locked?0:round(o.strength*((i%ctx.b.length)%2?o.offbeat:0)/100))}));
    for(let i=0;i+1<moved.length;i++){const gap=moved[i+1].startTick-moved[i].startTick;if(gap>0)moved[i].durationTicks=Math.min(moved[i].durationTicks,gap);}
    if(!ordered(moved))return fail(conflict);
    const remap=new Map(sorted.map((e,i)=>[e,moved[i]]));
    const d=timingDetail(ctx,standardGrid,reusedGrid).map((s,i)=>s+' '+words("B uses a new alternating grid. Its offsets repeat along A.","B usa una cuadrícula alterna nueva. Sus desvíos se repiten a lo largo de A.","B utilise une nouvelle grille alternée. Ses décalages se répètent sur A.")[i]);
    return result(ctx.a,es.map(e=>remap.get(e)),d,ctx.aWitnesses);
  });
  const sides=[['early','At the start','Al principio','Au début'],['centre','In the middle','En el centro','Au milieu'],['late','At the end','Al final','À la fin']];
  register(14,words("Treat B as the revision of A. Keep the first exact shared words found in order and fit the new words around them.","Toma B como revisión de A. Conserva los primeros términos idénticos que aparezcan en el mismo orden y encaja las palabras nuevas.","Prends B comme nouvelle version de A. Garde les premiers mots identiques trouvés dans le même ordre et place les nouveaux autour d’eux."),[
    number("fillPercent",words("Fill the free interval (%)","Parte del hueco que se ocupa (%)","Part de l’intervalle à remplir (%)"),70,0,100),
    select("insertPlace",words("New words in each gap","Posición de las palabras nuevas","Place des nouveaux mots"),'centre',sides)
  ],(ctx,o)=>{
    const es=base(ctx).sort((a,b)=>a.tokenIndex-b.tokenIndex);
    if(es.length!==ctx.a.length || es.some((e,i)=>e.tokenIndex!==i))return fail(words("Each original word needs exactly one event. Choose a line without repeated timed entries.","Cada palabra original necesita una sola entrada. Elige un verso sin entradas repetidas.","Chaque mot d’origine doit avoir une seule entrée. Choisis un vers sans entrées répétées."));
    const fixed=new Map();let next=0;
    for(const [i,w] of ctx.b.entries()){
      const right=ctx.bWitnesses[i];
      const rightPhones=knownPhones(ctx,w,right);
      const j=ctx.a.findIndex((old,k)=>{
        if(k<next||old!==w)return false;
        const left=ctx.aWitnesses[k];
        return knownPhones(ctx,old,left).join(' ')===rightPhones.join(' ');
      });
      if(j<0)continue;
      fixed.set(i,{...es[j],tokenIndex:i,voice:'lead'});next=j+1;
    }
    if(!fixed.size || fixed.size>32)return fail(words("Use 1–32 shared words with the same spelling in both versions. Keep their order.","Usa entre 1 y 32 palabras con la misma grafía en ambas versiones y conserva su orden.","Garde de 1 à 32 mots de même graphie dans les deux versions et conserve leur ordre."));
    if(!ordered([...fixed.values()]))return fail(conflict);
    const window=Math.min(65535,Math.max(...es.map(end))+Math.max(24,ctx.b.length*4));
    const out=[];let lo=0;
    for(let i=0;i<ctx.b.length;){
      if(fixed.has(i)){out.push(fixed.get(i));lo=end(fixed.get(i));i++;continue;}
      let j=i+1;while(j<ctx.b.length&&!fixed.has(j))j++;
      const hi=fixed.get(j)?.startTick??window,n=j-i;
      if(hi-lo<n)return fail(conflict);
      const extra=round((hi-lo-n)*o.fillPercent/100),unused=hi-lo-n-extra;
      let at=lo+(o.insertPlace==='late'?unused:o.insertPlace==='centre'?Math.floor(unused/2):0);
      for(let k=0;k<n;k++){
        const len=1+round(extra*(k+1)/n)-round(extra*k/n);out.push(event(i+k,at,len,'lead'));at+=len;
      }
      i=j;
    }
    return result(ctx.b,out,timingDetail(ctx,words("A uses a new one-beat grid. Each original word lasts a third of a beat.","A usa una cuadrícula nueva de un pulso por palabra. Cada palabra original dura 8 ticks.","A utilise une nouvelle grille d’un temps par mot. Chaque mot d’origine dure 8 unités."),reusedGrid),ctx.bWitnesses);
  });
  register(15,words("Fit B between A’s entries. Each reply takes the duration you choose. A fresh line leaves two thirds of each beat open.","Encaja B entre las entradas de A. Elige cuánto dura cada respuesta. Un verso nuevo deja dieciséis ticks de silencio por pulso.","Place B entre les entrées de A. Choisis la durée de chaque réponse. Un vers neuf laisse seize unités de silence par temps."),[
    number("replyDurationTicks",words("Reply length (beats)","Duración de la respuesta en ticks","Durée de la réponse en unités"),ctx=>Math.min(1536,Math.max(12,ctx.b.length)),1,1536),
    number("maxReplies",words("Maximum replies","Máximo de respuestas","Nombre maximal de réponses"),2,1,16),
    select("slotPattern",words("Which gaps to use","Qué huecos usar","Quels silences utiliser"),'first',[
      ['first','First available gaps','Primeros huecos disponibles','Premiers silences disponibles'],
      ['every-other','Every other gap','Huecos alternos','Un silence sur deux'],['last','Last available gaps','Últimos huecos disponibles','Derniers silences disponibles']])
  ],(ctx,o)=>{
    const es=base(ctx);if(!single(es))return fail(voiceError);
    if(ctx.bWitnesses.some(ref=>ref.locked))return fail(lockedError);
    const n=ctx.b.length;if(!n||o.replyDurationTicks<n)return fail(words("Give each word in the reply more room.","Asigna al menos un tick a cada palabra de B en la respuesta.","Prévois au moins une unité par mot de B dans la réponse."));
    const intervals=[];
    for(const e of byTime(es)){
      const last=intervals.at(-1);
      if(last && e.startTick<=last[1])last[1]=Math.max(last[1],end(e));
      else intervals.push([e.startTick,end(e)]);
    }
    const window=Math.min(65535,intervals.at(-1)[1]+Math.max(24,o.replyDurationTicks));
    const slots=intervals.filter((item,i)=>(intervals[i+1]?.[0]??window)-item[1]>=o.replyDurationTicks).map(i=>i[1]);
    const selected=o.slotPattern==='last'?slots.slice(-o.maxReplies):slots.filter((_,i)=>o.slotPattern!=='every-other'||i%2===0).slice(0,o.maxReplies);
    const list=ctx.a.slice(),witnesses=ctx.aWitnesses.slice(),events=es.slice(),replyVoice=es[0].voice==='response'?'answer':'response';
    for(const at of selected){
      const offset=list.length;list.push(...ctx.b);witnesses.push(...ctx.bWitnesses);
      for(let i=0;i<n;i++){const from=Math.floor(i*o.replyDurationTicks/n),to=Math.floor((i+1)*o.replyDurationTicks/n);events.push(event(offset+i,at+from,to-from,replyVoice));}
    }
    return result(list,events,timingDetail(ctx,standardGrid,reusedGrid),witnesses);
  });
  const curve=select("curve",words("Approach to the target","Llegada al destino","Approche de la cible"),'linear',[
    ['linear','Even','Uniforme','Régulière'],['ease-in','Slow at first','Lenta al principio','Lente au début'],['ease-out','Slow at the end','Lenta al final','Lente à la fin']]);
  register(16,words("Bring the first and last entrances of two voices together. Choose their last meeting; B starts on a fresh one-beat grid.","Junta la primera y la última entrada de las dos voces. Elige el momento del último encuentro. B empieza con una cuadrícula nueva de un pulso.","Faites coïncider la première et la dernière entrée des deux voix. Choisis la dernière rencontre. B part d’une nouvelle grille d’un temps."),[
    number("meetingTick",tick,ctx=>Math.max(1,Math.max(ctx.a.length,ctx.b.length)-1)*24+12,1,65535),curve,strength
  ],(ctx,o)=>{
    const aa=base(ctx),vb=aa[0]?.voice==='reply'?'second':'reply',bb=grid(ctx.b,24,8,vb);
    if(!single(aa)||!bb.length)return fail(voiceError);
    if(aa.length<2||bb.length<2)return fail(words("Give each voice at least two entrances for two meeting points.","Dale al menos dos entradas a cada voz para que haya dos encuentros.","Donne à chaque voix au moins deux entrées pour fixer deux rencontres."));
    function move(es){
      const sorted=byTime(es),start=sorted[0].startTick,span=sorted.at(-1).startTick-start;
      if(!span)return null;
      const moved=sorted.map(e=>{
        const x=e.startTick-start;
        const numerator=o.curve==='ease-in'?x*x:o.curve==='ease-out'?(2*x*span-x*x):x;
        const denominator=o.curve==='linear'?span:span*span;
        const target=round(numerator*o.meetingTick/denominator);
        return {...e,startTick:e.startTick+round((target-e.startTick)*o.strength/100)};
      });
      if(!ordered(moved))return null;
      const remap=new Map(sorted.map((e,i)=>[e,moved[i]]));return es.map(e=>remap.get(e));
    }
    const outA=move(aa),outB=move(bb);if(!outA||!outB)return fail(conflict);
    if(outB.some((e,i)=>ctx.bWitnesses[e.tokenIndex].locked && e.startTick!==bb[i].startTick))return fail(lockedError);
    const d=timingDetail(ctx,standardGrid,reusedGrid).map((s,i)=>s+' '+words("B uses a one-beat grid and holds each word for a third of a beat.","B usa una cuadrícula nueva de un pulso, con palabras de 8 ticks.","B utilise une nouvelle grille d’un temps, avec des mots de 8 unités.")[i]);
    return result([...ctx.a,...ctx.b],[...outA,...outB.map(e=>({...e,tokenIndex:e.tokenIndex+ctx.a.length}))],d,[...ctx.aWitnesses,...ctx.bWitnesses]);
  });
  register(17,words("Choose a word and write the tick of its chord change. Shift the phrase to put that word on the chord.","Elige una palabra y escribe el tick del cambio de acorde. Desplaza la frase para que esa palabra caiga en el acorde.","Choisis un mot et la position écrite du changement d’accord. Décale la phrase pour que ce mot tombe sur l’accord."),[
    number("word",words("Word number in A","Número de palabra en A","Numéro du mot dans A"),ctx=>ctx.a.length,1,512),
    number("landingTick",tick,ctx=>{
      const es=base(ctx);const last=es.find(e=>e.tokenIndex===ctx.a.length-1);
      return Math.min(65535,(last?.startTick||0)+12);
    },0,65535),strength
  ],(ctx,o)=>{
    const es=base(ctx).sort((a,b)=>a.tokenIndex-b.tokenIndex);
    if(!single(es))return fail(voiceError);
    if(es.length!==ctx.a.length || es.some((e,i)=>e.tokenIndex!==i) || o.word>es.length)
      return fail(words("Choose a word in A with exactly one written event per word.","Elige una palabra de A. Cada palabra necesita una sola entrada escrita.","Choisis un mot de A. Chaque mot doit avoir une seule entrée écrite."));
    const delta=round((o.landingTick-es[o.word-1].startTick)*o.strength/100);
    const moved=es.map(e=>({...e,startTick:e.startTick+delta}));
    if(moved[0].startTick<0||!ordered(moved))return fail(conflict);
    return result(ctx.a,moved,timingDetail(ctx,standardGrid,reusedGrid),ctx.aWitnesses);
  });
  register(18,words("Repeat A and place a supplied B rhyme one word later on each return. Choose two rhyming words in B, or repeat the same word.","Repite A e inserta una rima de B una palabra más tarde en cada vuelta. Elige dos palabras de B que rimen o repite la misma.","Répète A et place une rime de B un mot plus loin à chaque reprise. Choisis deux mots de B qui riment, ou répète le même."),[
    number("repeats",words("Number of readings","Número de lecturas","Nombre de lectures"),ctx=>Math.max(1,Math.min(2,ctx.a.length-1)),1,16),
    number("firstDonor",words("First rhyme word number in B","Número de la primera palabra de rima en B","Numéro du premier mot rimé de B"),ctx=>Math.max(1,ctx.b.findIndex((w,i)=>rime(ctx,w,refs(ctx,'b')[i]).length)+1),1,128),
    number("secondDonor",words("Second rhyme word number in B","Número de la segunda palabra de rima en B","Numéro du deuxième mot rimé de B"),ctx=>{
      const source=refs(ctx,'b');const keys=ctx.b.map((w,i)=>rime(ctx,w,source[i]));const i=keys.findIndex(k=>k.length);if(i<0)return 1;
      const j=keys.findIndex((k,j)=>j>i&&k.join(' ')===keys[i].join(' ')&&ctx.b[j]!==ctx.b[i]);return(j<0?i:j)+1;
    },1,128),
    select("rhymeMatch",words("Match from the stressed vowel","Coincidencia desde la vocal tónica","Correspondance à partir de la voyelle accentuée"),'exact',[
      ['exact','Vowel and ending','Vocal y terminación','Voyelle et finale'],['vowel','Vowel only','Solo la vocal','Voyelle seule']])
  ],(ctx,o)=>{
    if(hasPrior(ctx))return fail(words("Rhyme placement needs untimed words. Choose a text-only source.","Para colocar rimas se necesitan palabras sin tiempos. Elige una fuente de solo texto.","Le placement des rimes demande des mots sans minutage. Choisis une source de texte seul."));
    if(ctx.a.length<2||ctx.a.length>64||o.repeats>=ctx.a.length||ctx.a.length*o.repeats>512)
      return fail(words("Use 2–64 words in A and fewer returns than words so each rhyme lands inside the line.","Usa entre 2 y 64 palabras en A y menos vueltas que palabras para que cada rima quede dentro del verso.","Utilise de 2 à 64 mots dans A et moins de reprises que de mots pour garder chaque rime à l’intérieur du vers."));
    const indexes=Array.from({length:o.repeats},(_,i)=>(i%2?o.secondDonor:o.firstDonor)-1);
    const donors=indexes.map(i=>ctx.b[i]), donorRefs=indexes.map(i=>ctx.bWitnesses[i]);
    if(donors.some(w=>!w))return fail(invalid);
    if(ctx.aWitnesses.some(ref=>ref.locked)||donorRefs.some(ref=>ref.locked))return fail(lockedError);
    if(donorRefs.some(ref=>!(ref.key && (ref.kind==='word'||(ref.kind==='fragment'&&ref.whole===true)))))
      return fail(words("Choose an intact source word for each rhyme.","Elige una palabra de origen completa para cada rima.","Choisis un mot source entier pour chaque rime."));
    const keys=donors.map((w,i)=>rime(ctx,w,donorRefs[i])).map(k=>o.rhymeMatch==='vowel'?k.slice(0,1).map(p=>p.replace(/[012]/g,'')):k);
    if(keys.some(k=>!k.length||k.join(' ')!==keys[0].join(' ')))return fail(words("Choose supplied words with matching stressed pronunciations, or choose the same word twice.","Elige palabras con pronunciaciones tónicas que coincidan o selecciona la misma palabra dos veces.","Choisis des mots dont les sons accentués correspondent, ou deux fois le même mot."));
    const list=[],witnesses=[];
    for(const [i,w] of donors.entries()){
      list.push(...ctx.a.slice(0,i+1),w,...ctx.a.slice(i+1));
      witnesses.push(...ctx.aWitnesses.slice(0,i+1),donorRefs[i],...ctx.aWitnesses.slice(i+1));
    }
    return result(list,[],words("The rhyme moves one word to the right on each return.","La rima avanza una palabra en cada vuelta.","La rime avance d’un mot à chaque reprise."),witnesses);
  });
  function rime(ctx,w,ref){
    const p=knownPhones(ctx,w,ref);let i=p.length-1;while(i>=0&&!/[12]$/.test(p[i]))i--;return i<0?[]:p.slice(i);
  }
  register(25,words("Gather two parts. Split A into odd and even words to recover their positions, or join A directly to B.","Reúne dos partes. Divide A en palabras pares e impares para recuperar sus posiciones o une A directamente a B.","Rassemble deux parties. Divise A en mots de rang impair et pair pour retrouver leurs positions, ou joins A directement à B."),[
    select("material",words("Parts to gather","Partes que se reúnen","Parties à rassembler"),'split',[
      ['split','Odd and even positions in A','Posiciones pares e impares de A','Positions paires et impaires de A'],
      ['both','Current A followed by B','A actual seguido de B','A actuel suivi de B']]),
    select("order",words("Gathering order","Orden de reunión","Ordre de regroupement"),'origin',[
      ['origin','Original positions','Posiciones originales','Positions d’origine'],['asGiven','First part, then second part','Primera parte y después la segunda','Première partie puis deuxième partie']]),
    select("first",words("First part","Primera parte","Première partie"),'odd',[
      ['odd','Odd-numbered words','Palabras en posiciones impares','Mots de rang impair'],['even','Even-numbered words','Palabras en posiciones pares','Mots de rang pair']])
  ],(ctx,o)=>{
    const both=o.material==='both';
    if(!both && ctx.a.length<2)return fail(words("Give A at least two words to make two parts.","Escribe al menos dos palabras en A para formar dos partes.","Donne au moins deux mots à A pour former deux parties."));
    const list=both?ctx.a.concat(ctx.b):ctx.a;
    const witnesses=both?ctx.aWitnesses.concat(ctx.bWitnesses):ctx.aWitnesses;
    const ordinals=list.map((_,i)=>i),parity=o.first==='odd'?0:1;
    const first=ordinals.filter(i=>both?i<ctx.a.length:i%2===parity);
    const second=ordinals.filter(i=>both?i>=ctx.a.length:i%2!==parity);
    const joined=first.concat(second);
    const sourceRanks=new Map();
    const places=joined.map(index=>{
      const ref=witnesses[index], m=ref.kind!=='added' && /^(.*):(\d+)$/.exec(ref.key||'');
      if(!m)return [Infinity,0];
      if(!sourceRanks.has(m[1]))sourceRanks.set(m[1],sourceRanks.size);
      return [sourceRanks.get(m[1]),Number(m[2])];
    });
    const byOrigin=joined.map((index,j)=>({index,j})).sort((l,r)=>
      places[l.j][0]-places[r.j][0]||places[l.j][1]-places[r.j][1]||l.j-r.j).map(e=>e.index);
    const placements=o.order==='origin'?byOrigin:joined;
    const kept=both&&placements.every((idx,i)=>idx===i)&&hasPrior(ctx)?prior(ctx,()=>[]):[];
    const d=words("Part 1","Parte 1","Partie 1").map((s,i)=>s+' · '+first.map(k=>list[k]).join(' ')+' / '+words("Part 2","Parte 2","Partie 2")[i]+' · '+second.map(k=>list[k]).join(' '));
    if(hasPrior(ctx))d.forEach((s,i)=>d[i]=s+' · '+(kept.length?
      words("The word positions kept their timing.","Las posiciones de las palabras conservan sus tiempos.","Les positions des mots gardent leur minutage."):
      words("The two parts were gathered without timing.","Se reunieron las dos partes sin tiempos.","Les deux parties ont été rassemblées sans minutage."))[i]);
    return result(placements.map(i=>list[i]),kept,d,placements.map(i=>witnesses[i]),false);
  });
})();
