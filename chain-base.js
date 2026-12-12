/* Chain adapters for the seven workbench treatments. Token arrays preserve sound tiles. */
(() => {
  "use strict";
  const ops = (globalThis.VerseChainOps ||= {});
  const tr = (en,es,fr) => [en,es,fr];
  const number = (key,label,value,min,max) => ({key,label,type:"number",default:value,min,max});
  const text = (key,label,value) => ({key,label,type:"text",default:value});
  const sourceWord=(ctx,index)=>Math.max(1,Math.min(index,ctx.a.length));
  const donorWord=(ctx,index)=>Math.max(1,Math.min(index,ctx.b.length));
  const ns = [
    [2,"weave",tr("Switch between A and B after each group of words.","Alterna entre A y B después de cada grupo de palabras.","Alterne entre A et B après chaque groupe de mots."),[
      number("chunkA",tr("A words per turn","Palabras de A por turno","Mots de A par tour"),3,1,16),
      number("chunkB",tr("B words per turn","Palabras de B por turno","Mots de B par tour"),3,1,16),
      {key:"start",label:tr("First voice","Primera voz","Première voix"),type:"select",default:"A",options:["A","B"].map(value=>({value,label:[value,value,value]}))}
    ]],
    [3,"melt",tr("Move through the sound changes from A to B. Brackets show sounds waiting for a spelling.","Recorre los cambios de sonido de A a B. Los corchetes señalan sonidos que aún no tienen grafía.","Parcours les changements de son de A à B. Les crochets indiquent des sons encore sans graphie."),[
      number("amount",tr("Distance from A to B (%)","Distancia de A a B (%)","Distance de A à B (%)"),25,0,100)
    ]],
    [5,"grow",tr("Replace each exact match, then read the new line on the next pass. Use up to eight replacement words.","Sustituye cada coincidencia exacta. En la siguiente pasada se lee el verso nuevo. Puedes escribir hasta ocho palabras de sustitución.","Remplace chaque mot identique, puis repars du nouveau vers au passage suivant. Donne jusqu’à huit mots de remplacement."),[
      text("match",tr("Word to find","Buscar esta palabra","Mot à chercher"),c=>c.a.at(-1)||""),
      text("replacement",tr("Replace with","Sustituir por","Remplacer par"),c=>Array(2).fill(c.a.at(-1)||"").join(" ")),
      number("passes",tr("Passes","Pasadas","Passages"),1,0,8)
    ]],
    [6,"clocks",tr("Repeat A and B on separate cycles. Choose a cycle long enough for every written event in that voice.","Repite A y B en ciclos distintos. Cada ciclo debe dar cabida a todas las entradas escritas de su voz.","Répète A et B selon deux cycles distincts. Chaque cycle doit contenir toutes les entrées écrites de sa voix."),[
      number("initialGridTicks",tr("Fresh grid in ticks per word (24 per beat)","Cuadrícula nueva en ticks por palabra (24 por pulso)","Grille neuve en unités par mot (24 par temps)"),c=>clockDefaults(c).spacing,1,1536),
      number("cycleA",tr("A cycle in ticks","Ciclo de A en ticks","Cycle de A en unités"),c=>clockDefaults(c).a,1,1536),
      number("cycleB",tr("B cycle in ticks","Ciclo de B en ticks","Cycle de B en unités"),c=>clockDefaults(c).b,1,1536),
      number("phaseTicks",tr("Delay B in ticks","Retraso de B en ticks","Retard de B en unités"),0,0,65535)
    ]],
    [9,"windows",tr("Read the same number of words from two places. Take one word from each window in turn.","Lee el mismo número de palabras en dos lugares. Toma una de cada ventana por turno.","Lis autant de mots à deux endroits. Prends tour à tour un mot de chaque fenêtre."),[
      number("position",tr("First word in A (1 = first)","Palabra inicial de A (1 = primera)","Premier mot de A (1 = début)"),1,1,128),
      number("separation",tr("Shift B’s window in words","Desplazar la ventana de B en palabras","Décalage de la fenêtre B en mots"),c=>Math.min(2,Math.max(0,c.b.length-Math.min(2,c.a.length,c.b.length))),-32,32),
      number("width",tr("Words in each window","Palabras en cada ventana","Mots par fenêtre"),c=>Math.min(2,c.a.length,c.b.length),1,16)
    ]],
    [10,"route",tr("Keep the beginning and end of A. Replace the middle with a piece of B.","Conserva el principio y el final de A. Sustituye el centro por un fragmento de B.","Garde le début et la fin de A. Remplace le milieu par un passage de B."),[
      number("keepStart",tr("Opening words to keep","Palabras iniciales que se conservan","Mots du début à garder"),c=>Math.max(1,Math.min(2,c.a.length-2)),1,32),
      number("keepEnd",tr("Final words to keep","Palabras finales que se conservan","Mots de la fin à garder"),c=>Math.max(1,Math.min(3,c.a.length-1-Math.max(1,Math.min(2,c.a.length-2)))),1,32),
      number("routeAt",tr("First donor word in B (1 = first)","Palabra inicial de B (1 = primera)","Premier mot à prendre dans B (1 = début)"),c=>1+Math.min(2,Math.max(0,c.b.length-Math.min(2,c.b.length))),1,128),
      number("width",tr("Words to borrow","Palabras que se toman de B","Mots à emprunter"),c=>Math.min(2,c.b.length),1,16)
    ]],
    [27,"swap",tr("Replace one word in A with a word from B. Existing timing stays with that position.","Sustituye una palabra de A por otra de B. Si esa posición tiene tiempos, los conserva.","Remplace un mot de A par un mot de B. La position garde son minutage."),[
      number("word",tr("Word to replace in A (1 = first)","Palabra que se cambia en A (1 = primera)","Mot à remplacer dans A (1 = début)"),c=>sourceWord(c,3),1,512),
      number("candidate",tr("Word to take from B (1 = first)","Palabra que se toma de B (1 = primera)","Mot à prendre dans B (1 = début)"),c=>donorWord(c,4),1,512)
    ]]
  ];
  function clockDefaults(c){
    const events=c.previous?.events||[];
    const spacing=Math.min(12,Math.max(1,Math.floor(1152/Math.max(1,c.a.length,c.b.length))));
    const requiredA=events.length?Math.max(...events.map(e=>e.startTick+e.durationTicks)):c.a.length*spacing;
    const unit=Math.max(1,Math.ceil(requiredA/72),Math.ceil(c.b.length*spacing/96));
    if(unit<=16)return {spacing,a:unit*72,b:unit*96};
    const same=Math.min(1536,Math.max(requiredA,c.b.length*spacing));
    return {spacing,a:same,b:same};
  }
  const timedError=tr("Place this word change before the timing step, or choose an untimed input.","Pon este cambio antes del paso de ritmo o elige una entrada sin tiempos.","Place ce changement avant le minutage, ou choisis une entrée sans minutage.");
  const errors={
    emptyLine:tr("Choose lines with words.","Elige versos que tengan palabras.","Choisis des vers contenant des mots."),
    invalidSetting:tr("Use a value within the range shown for each setting.","Usa un valor dentro del intervalo de cada ajuste.","Utilise une valeur dans la plage de chaque réglage."),
    invalidEvents:tr("I couldn’t place those words in time. Check where they start, or shorten the voice name.","Esta partitura tiene posiciones de palabra no válidas o un nombre de voz demasiado largo para repetirlo.","Cette partition contient des positions invalides ou un nom de voix trop long pour être répété."),
    routeLength:tr("Leave at least one word between the opening and ending of A.","Deja al menos una palabra entre el principio y el final de A.","Laisse au moins un mot entre le début et la fin de A."),
    windowRange:tr("Move the window inside the selected line, or make it shorter.","Desplaza la ventana para que quede dentro del verso o acórtala.","Replace la fenêtre à l’intérieur du vers ou réduis sa longueur."),
    wordRange:tr("Choose a word number that exists in the line.","Elige un número de palabra que exista en el verso.","Choisis un numéro de mot qui existe dans le vers."),
    growRule:tr("Give me a word to match and one to eight words to put in its place. If a word is too long, shorten it and try again.","Escribe la palabra buscada y de una a ocho palabras de sustitución, con un máximo de 128 bytes UTF-8 por palabra.","Saisis le mot à chercher et un à huit mots de remplacement, de 128 octets UTF-8 au maximum chacun."),
    growBudget:tr("Use fewer passes or a shorter replacement. This rule allows 128 output words and 32 replacements.","Reduce las pasadas o acorta la sustitución. Esta regla admite 128 palabras de salida y 32 sustituciones.","Réduis les passages ou raccourcis le remplacement. Cette règle accepte 128 mots en sortie et 32 remplacements."),
    phoneLimit:tr("Use at most 256 sounds in each input line.","Usa un máximo de 256 sonidos en cada verso de entrada.","Utilise au plus 256 sons dans chaque vers de départ."),
    invalidPhones:tr("Check the sound symbols and the stress mark on each vowel.","Revisa los símbolos de sonido y el acento de cada vocal.","Vérifie les symboles de son et l’accent de chaque voyelle."),
    clockBudget:tr("These cycles don’t fit on this score. Shorten them or use lengths that share a factor.","Acorta los ciclos o usa duraciones con factores comunes. Caben 1024 entradas en 65 535 ticks.","Raccourcis les cycles ou donne-leur des facteurs communs. La partition accepte 1 024 entrées sur 65 535 unités."),
    outputLimit:tr("Use a shorter result (up to 512 words and 16,000 UTF-8 bytes).","Acorta el resultado (hasta 512 palabras y 16 000 bytes UTF-8).","Raccourcis le résultat (jusqu’à 512 mots et 16 000 octets UTF-8).")
  };
  function refusal(r){
    if(r.code==="missingPhones")return tr("Add pronunciations for: ","Añade pronunciaciones para: ","Ajoute une prononciation pour : ").map(s=>s+r.unknown.join(", "));
    if(r.code==="addedPhones")return tr("Move this sound change before the step that added ","Pon este cambio de sonido antes del paso que añadió ","Place ce changement de son avant l’étape qui a ajouté ").map(s=>s+'«'+r.field+'».');
    if(r.code==="clockCycle")return tr("Increase cycle ","Amplía el ciclo ","Allonge le cycle ").map((s,i)=>s+r.field.toUpperCase()+tr(" to at least "," hasta un mínimo de "," à au moins ")[i]+r.min+tr(" ticks."," ticks."," unités.")[i]);
    return errors[r.code]||errors.invalidSetting;
  }
  const tile=/^\[([A-Z0-9]+(?: [A-Z0-9]+)*)\]$/;
  function witness(w,i,prefix){
    const match=tile.exec(w);
    return match?{key:prefix+i,kind:"phonetic",phones:match[1].split(" ")}:{key:prefix+i,kind:"word"};
  }
  function run(id,fields,ctx,opts) {
    const engine=globalThis.BowlEngine;
    const cfg={};
    for(const f of fields){
      const v=opts[f.key]??(typeof f.default==="function"?f.default(ctx):f.default);
      if(f.type==="number"){
        cfg[f.key]=Number(v);
        if(v===""||!Number.isInteger(cfg[f.key])||cfg[f.key]<f.min||cfg[f.key]>f.max)return {error:errors.invalidSetting};
      } else if(f.type==="select"&&!f.options.some(o=>o.value===v))return {error:errors.invalidSetting};
      else cfg[f.key]=v;
    }
    if(id==="route")cfg.routeAt--;
    if(id==="windows")cfg.position--;
    if(id==="swap"){cfg.word--;cfg.candidate--;}
    const timed=ctx.previous?.events?.length>0;
    if(timed && !["clocks","swap","melt"].includes(id))return {error:timedError};
    const prior=ctx.previous?.witnesses;
    const wa=ctx.aWitnesses?.length===ctx.a.length ? ctx.aWitnesses :
      prior?.length===ctx.a.length ? prior : ctx.a.map((w,i)=>{
        const ref=witness(w,i,ctx.previous?"tile:":"a:");
        return ctx.previous && ref.kind!=="phonetic" ? {kind:"added"} : ref;
      });
    const wb=ctx.bWitnesses?.length===ctx.b.length ? ctx.bWitnesses : ctx.b.map((w,i)=>witness(w,i,"b:"));
    const pronunciations=new Map();
    if(id==="melt")for(const w of new Set([...ctx.a,...ctx.b])){
      if(tile.test(w))continue;
      const phones=ctx.phones(w);
      if(phones?.length)pronunciations.set(w.toLowerCase().replace(/’/g,"'"),phones);
    }
    const resources={witnessA:wa,witnessB:wb,pronunciations,eventsA:ctx.previous?.events};
    const r=engine.runTokens(id,ctx.a,ctx.b,cfg,resources);
    if(!r.ok)return {error:refusal(r)};
    if(timed&&id==="melt"&&(r.edit!==0||cfg.amount===100))return {error:timedError};
    const ret={words:r.words};
    if(id==="melt"||id==="grow")ret.witnesses=r.witnesses;
    else if(id==="clocks")ret.witnesses=[...wa,...wb];
    else {
      // Apply the same positional operation to token references, including repeated spellings.
      const a=wa.map((_,i)=>'a'+i),b=wb.map((_,i)=>'b'+i);
      const refs=engine.runTokens(id,a,b,cfg);
      ret.witnesses=refs.words.map(k=>(k[0]==='a'?wa:wb)[Number(k.slice(1))]);
    }
    if(id==="clocks"){
      ret.events=r.events;ret.ticksPerBeat=24;
      ret.detail=timed?tr("A keeps its written starts and durations. B starts on the selected grid.","A conserva sus entradas y duraciones escritas. B empieza en la cuadrícula elegida.","A garde ses entrées et ses durées écrites. B part de la grille choisie."):
        tr("A and B start on the selected fresh grid, with one word per grid step.","A y B empiezan en la cuadrícula nueva, con una palabra por división.","A et B partent de la nouvelle grille, avec un mot par division.");
    } else if(timed){
      ret.events=ctx.previous.events.map(e=>({...e,word:ret.words[e.tokenIndex]}));
      ret.ticksPerBeat=ctx.previous.ticksPerBeat||24;
    }
    if(id==="melt")ret.detail=tr("sound edits","cambios de sonido","modifications de son").map(s=>r.edit+" / "+r.totalEdits+" "+s);
    if(id==="grow")ret.detail=tr("Replacements","Sustituciones","Remplacements").map(s=>s+" · "+r.changes);
    return ret;
  }
  for(const [n,id,hint,fields] of ns)ops[n]={hint,fields,run:(ctx,opts={})=>run(id,fields,ctx,opts)};
})();
