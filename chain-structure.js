/* Each visible word position starts at 1. Source words retain their spelling and punctuation. */
(() => {
  'use strict';
  const ops = globalThis.VerseChainOps ||= {};
  const T = (en, es, fr) => [en, es, fr];
  const text = (key, label, value) => ({key, label, type:'text', default:value});
  const num = (key, label, value, min, max) => ({key, label, type:'number', default:value, min, max});
  const option = (value, ...label) => ({value, label});
  const select = (key, label, value, ...options) => ({key, label, type:'select', default:value, options});
  const fail = (...message) => ({error:message});
  const int = (v, lo, hi) => String(v).trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi;
  const utf8 = s => new TextEncoder().encode(s).length;
  const mid = words => Math.max(1, Math.floor(words.length / 2));
  const posError = () => fail('Use whole word numbers starting at 1. Check the length of each selected line.',
    'Usa números enteros a partir de 1. Comprueba la longitud de cada verso.',
    'Numérote les mots à partir de 1. Vérifie la longueur de chaque vers.');
  const rangeError = () => fail('Enter whole numbers within the limits beside each setting.',
    'Escribe números enteros dentro de los límites de cada ajuste.', 'Saisis des nombres entiers dans les limites de chaque réglage.');
  function slots(s, length) {
    const parts=String(s).trim().split(/[\s,]+/);
    if (parts.some(p=>!/^\d+$/.test(p) || !int(p,1,length))) return null;
    const ns=parts.map(Number);
    return ns.some((n,i)=>i>0 && n<=ns[i-1])?null:ns;
  }
  function fragments(words, cuts) {
    const ends=slots(cuts,words.length);
    if (!ends || ends.length>16 || ends.at(-1)!==words.length) return null;
    return ends.map((end,i)=>words.slice(i?ends[i-1]:0,end));
  }
  function ends(words) {
    return words.length>1 ? mid(words)+', '+words.length : String(words.length);
  }
  function shared(ctx) {
    for (let i=0; i<ctx.a.length; i++) {
      const j=ctx.b.findIndex(w=>w.toLowerCase()===ctx.a[i].toLowerCase());
      if (j!==-1) return [i+1,j+1];
    }
    return [1,1];
  }
  const hasLock = list => list.some(w=>w.locked === true);
  const lockError = () => fail('Keep protected words in place. Change the selection or move this step earlier.',
    'Mantén las palabras protegidas en su sitio. Cambia la selección o adelanta este paso.',
    'Garde les mots protégés à leur place. Modifie la sélection ou déplace cette étape plus tôt.');
  const provenanceError = () => fail('Choose words that still have a source, or move this step before the change that introduced new words.',
    'Elige palabras que conserven su origen o adelanta este paso al cambio que introdujo palabras nuevas.',
    'Choisis des mots dont on connaît encore la source ou place cette étape avant l’ajout de nouveaux mots.');
  const sourcePaths = witness => witness.origins || [witness];
  function wholeWord(witness) {
    return witness.kind==='word' || (witness.kind==='fragment' && sourcePaths(witness).length>=2 &&
      sourcePaths(witness).every(item=>item.kind==='word'));
  }
  function inputWitnesses(ctx, side) {
    const words=ctx[side], supplied=ctx[side+'Witnesses'] ?? (side==='a'?ctx.previous?.witnesses:null);
    if(supplied!=null) return Array.isArray(supplied) && supplied.length===words.length &&
      supplied.every(w=>w && typeof w.kind==='string' && w.kind!=='unknown') ? supplied : null;
    if(side==='a' && ctx.previous) return null;
    return words.map((word,i)=>({kind:'word',key:side+':'+i}));
  }
  ops[1]={
    hint:T('Count from 1. Pick the same word in A and B. Keep A up to that word, then finish with B.',
      'Cuenta desde 1. Marca la misma palabra en A y B. Conserva A hasta esa palabra y termina con B.',
      'Compte à partir de 1. Repère le même mot dans A et B. Garde A jusqu’à ce mot, puis termine avec B.'),
    fields:[
      num('left',T('Joining word in A','Palabra de unión en A','Mot de jonction dans A'),c=>shared(c)[0],1,128),
      num('right',T('Joining word in B','Palabra de unión en B','Mot de jonction dans B'),c=>shared(c)[1],1,128),
      select('letterCase',T('Letter case','Mayúsculas','Majuscules'),'fold',option('fold','Ignore case','Ignorar mayúsculas','Ignorer les majuscules'),option('exact','Match exactly','Exigir coincidencia exacta','Respecter les majuscules'))
    ],
    run({a,b,wa,wb,phones},o){
      if(!int(o.left,1,a.length)||!int(o.right,1,b.length))return posError();
      const x=a[o.left-1], y=b[o.right-1];
      if((o.letterCase==='exact'?x!==y:x.toLowerCase()!==y.toLowerCase()))return fail(
        'Pick the positions of a word both lines share, or write that word into A and B.',
        'Marca las posiciones de una palabra común o escribe esa palabra en A y B.',
        'Indique les positions d’un mot commun, ou ajoute ce mot dans A et B.');
      if(hasLock(wa.slice(o.left-1)) || hasLock(wb)) return lockError();
      const left=wa[o.left-1], right=wb[o.right-1];
      if(left.kind==='added'||right.kind==='added') return provenanceError();
      const origins=x===y?sourcePaths(left).concat(sourcePaths(right)):sourcePaths(left);
      if(origins.length>256) return provenanceError();
      const leftPhones=left.phones ?? phones?.(x), rightPhones=right.phones ?? phones?.(y);
      const seam={kind:'fragment',key:left.key,origins,locked:false};
      if(Array.isArray(leftPhones)&&Array.isArray(rightPhones)){
        seam.phones=x!==y || JSON.stringify(leftPhones)===JSON.stringify(rightPhones)?leftPhones:[];
      }
      return {words:a.slice(0,Number(o.left)).concat(b.slice(Number(o.right))),
        witnesses:[...wa.slice(0,o.left-1),seam,...wb.slice(o.right)]};
    }
  };
  ops[8]={
    hint:T('List the positions to fill in A, e.g. 2, 4. Take one word from B for each mark. The list wraps when B runs out.',
      'Marca en A las posiciones que quieras llenar, por ejemplo 2, 4. Toma una palabra de B por marca. Al llegar al final de B, vuelve al principio.',
      'Marque dans A les positions à remplir, par exemple 2, 4. Prends un mot de B par marque. Au bout de B, repars du début.'),
    fields:[
      text('marks',T('Marked word numbers in A','Números marcados en A','Positions marquées dans A'),c=>String(Math.min(3,c.a.length))),
      num('donor',T('First donor in reading order','Primera palabra en el orden elegido','Premier mot dans le sens choisi'),1,1,128),
      select('order',T('Read B','Leer B','Lire B'),'forward',option('forward','Forward','Hacia delante','Dans l’ordre'),option('reverse','Backward','Al revés','En sens inverse'))
    ],
    run({a,b,wa,wb,phones},o){
      const targets=slots(o.marks,a.length);
      if(!targets||targets.length>16)return fail('Mark 1 to 16 positions in A, in increasing order, e.g. 1, 3.',
        'Marca de 1 a 16 posiciones de A en orden creciente, por ejemplo 1, 3.',
        'Marque de 1 à 16 positions de A dans l’ordre croissant, par exemple 1, 3.');
      if(!int(o.donor,1,b.length))return posError();
      const words=a.slice(), witnesses=wa.slice();
      for(const [i,position] of targets.entries()) {
        const offset=(Number(o.donor)-1+i)%b.length;
        const index=o.order==='reverse'?b.length-1-offset:offset;
        if(wa[position-1].locked || wb[index].locked) return lockError();
        words[position-1]=b[index];
        witnesses[position-1]=wb[index];
      }
      return {words,witnesses};
    }
  };
  ops[11]={
    hint:T('Split A into two openings and B into two endings. Enter the last word number of each first part. Read each opening with the other ending.',
      'Divide A en dos comienzos y B en dos finales. Indica el número de la última palabra de cada primera parte. Lee cada comienzo con el otro final.',
      'Découpe A en deux débuts de phrase et B en deux fins. Donne la position du dernier mot de chaque première partie. Lis chaque début avec l’autre fin.'),
    fields:[num('headCut',T('Split A after word','Dividir A tras la palabra','Couper A après le mot'),c=>mid(c.a),1,16),
      num('tailCut',T('Split B after word','Dividir B tras la palabra','Couper B après le mot'),c=>mid(c.b),1,16)],
    run({a,b,wa,wb,phones},o){
      if(!int(o.headCut,1,Math.min(16,a.length-1))||!int(o.tailCut,1,Math.min(16,b.length-1))||a.length-o.headCut>16||b.length-o.tailCut>16)
        return fail('Choose two lines of 2–32 words. Split each into two groups of 1–16 words.',
          'Elige dos versos de 2 a 32 palabras. Divide cada uno en dos grupos de 1 a 16 palabras.',
          'Choisis deux vers de 2 à 32 mots. Découpe chacun en deux groupes de 1 à 16 mots.');
      if(hasLock(wa)||hasLock(wb)) return lockError();
      const one=a.slice(0,+o.headCut).concat(b.slice(+o.tailCut)), two=a.slice(+o.headCut).concat(b.slice(0,+o.tailCut));
      if ([one,two].some(x=>utf8(x.join(' '))>512)) return fail('Shorten each paired phrase to 512 UTF-8 bytes.','Acorta cada frase combinada a 512 bytes UTF-8.','Raccourcis chaque phrase formée à 512 octets UTF-8.');
      const rendition=one.join(' ')+' / '+two.join(' ');
      return {words:one.concat(two),witnesses:[...wa.slice(0,+o.headCut),...wb.slice(+o.tailCut),...wa.slice(+o.headCut),...wb.slice(0,+o.tailCut)],detail:T('Two phrases · '+rendition,'Dos frases · '+rendition,'Deux phrases · '+rendition)};
    }
  };
  ops[20]={
    hint:T('Put the fragments in A. List the last word number of each fragment, including the final word. To allow only certain joins, write 1>2, 2>3. Choose an answer that fits.',
      'Pon los fragmentos en A. Anota el número de la última palabra de cada fragmento, incluida la última del verso. Para restringir las uniones, escribe 1>2, 2>3. Elige una solución.',
      'Place les fragments dans A. Note la position du dernier mot de chaque fragment, jusqu’au dernier mot du vers. Pour limiter les enchaînements, écris 1>2, 2>3. Choisis une solution.'),
    fields:[text('ends',T('Fragment end positions in A','Posiciones finales en A','Fins de fragments dans A'),c=>ends(c.a)),
      num('pieces',T('Fragments to use once each','Fragmentos distintos que usar','Nombre de fragments distincts'),c=>Math.min(2,c.a.length),1,8),
      num('maxWords',T('Word limit','Máximo de palabras','Nombre maximal de mots'),c=>Math.min(64,c.a.length),1,64),
      text('joins',T('Allowed joins (blank allows all)','Uniones permitidas (vacío permite todas)','Enchaînements permis (vide pour tous)'),''),
      num('answer',T('Answer number','Número de solución','Numéro de solution'),1,1,8)],
    run({a,wa},o){
      if(hasLock(wa)) return lockError();
      const pool=fragments(a,o.ends);
      if(!pool) return fail('End each fragment at a later word. Include the last word of A. Mark up to 16 fragments.',
        'Termina cada fragmento más adelante. Incluye la última palabra de A. Marca hasta 16 fragmentos.',
        'Termine chaque fragment plus loin que le précédent. Inclus le dernier mot de A. Marque au plus 16 fragments.');
      if(!int(o.pieces,1,8)||!int(o.answer,1,8)||!int(o.maxWords,1,64))return rangeError();
      const joins=new Set();
      if(String(o.joins).trim()) for (const pair of String(o.joins).split(',')) {
        const m=pair.trim().match(/^(\d+)\s*>\s*(\d+)$/);
        if(!m||!int(m[1],1,pool.length)||!int(m[2],1,pool.length))return fail('Use fragment numbers in each join, e.g. 1>2, 2>3.','Usa números de fragmento en cada unión, por ejemplo 1>2, 2>3.','Indique deux numéros de fragment par enchaînement, par exemple 1>2, 2>3.');
        joins.add(Number(m[1])+'>'+Number(m[2]));
      }
      // The native dispatcher mixes request seed 17 with the stage identifier "step-1".
      const stageSeed=Array.from("step-1").reduce((n,c)=>(n*33+c.codePointAt(0))%2147483647,17);
      const order=pool.map((_,i)=>(stageSeed+i)%pool.length);
      let visited=0, found=0;
      function search(path,length) {
        if(++visited>50000)return null;
        if(path.length===+o.pieces) return ++found===+o.answer?path:null;
        for(const i of order) {
          if(visited>50000)break;
          if(path.includes(i)||length+pool[i].length>+o.maxWords)continue;
          if(path.length && joins.size && !joins.has((path.at(-1)+1)+'>'+(i+1)))continue;
          const result=search([...path,i],length+pool[i].length);
          if(result)return result;
        }
        return null;
      }
      const chosen=search([],0);
      if(visited>50000) return fail('The search reached its limit. Use fewer fragments or allow fewer joins.',
        'La búsqueda llegó a su límite. Usa menos fragmentos o permite menos uniones.',
        'La recherche a atteint sa limite. Réduis le nombre de fragments ou d’enchaînements permis.');
      if(!chosen) return fail('Try answer 1, allow another join, raise the word limit, or use fewer fragments.',
        'Prueba la solución 1, permite otra unión, sube el límite de palabras o usa menos fragmentos.',
        'Essaie la solution 1, autorise un autre enchaînement, relève la limite de mots ou réduis le nombre de fragments.');
      const route=chosen.map(n=>n+1).join(' → ');
      const marked=fragments(wa,o.ends);
      return {words:chosen.flatMap(i=>pool[i]),witnesses:chosen.flatMap(i=>marked[i]),detail:T('Fragment order · '+route,'Orden de fragmentos · '+route,'Ordre des fragments · '+route)};
    }
  };
  ops[21]={
    hint:T('Provide both versions yourself. In each line, mark where each matching phrase ends. A and B are working labels: enter your language names and check the pairs. No translation is inferred.',
      'Escribe tú las dos versiones. Marca dónde termina cada frase equivalente en cada verso. A y B son etiquetas provisionales: escribe los idiomas y revisa las parejas. La herramienta no traduce.',
      'Écris les deux versions. Marque la fin de chaque phrase correspondante dans chaque vers. A et B sont des noms provisoires : indique les langues et vérifie les paires. Tu fournis la traduction.'),
    fields:[
      text('aEnds',T('Phrase ends in A','Finales de frase en A','Fins de phrases dans A'),c=>ends(c.a)),
      text('bEnds',T('Matching phrase ends in B','Finales correspondientes en B','Fins correspondantes dans B'),c=>ends(c.b)),
      text('langA',T('Language of A','Idioma de A','Langue de A'),'A'),text('langB',T('Language of B','Idioma de B','Langue de B'),'B'),
      text('route',T('Voice for each pair, e.g. A B A','Voz de cada pareja, p. ej. A B A','Voix de chaque paire, par ex. A B A'),'A B'),
      select('echo',T('After each phrase','Después de cada frase','Après chaque phrase'),'none',
        option('none','Go to the next pair','Pasar a la siguiente pareja','Passer à la paire suivante'),
        option('answer','Add its partner as a reply','Añadir su pareja como respuesta','Ajouter sa partenaire en réponse'))
    ],
    run({a,b,wa,wb,phones},o){
      const first=fragments(a,o.aEnds),second=fragments(b,o.bEnds);
      if(!first||!second||first.length<2||first.length!==second.length)return fail('Mark 2–16 phrases in each line, one matching pair at a time. Include each line’s last word number.',
        'Marca de 2 a 16 frases en cada verso, una pareja cada vez. Incluye el número de la última palabra de cada verso.',
        'Marque 2 à 16 phrases dans chaque vers, paire par paire. Termine par la position du dernier mot de chaque vers.');
      const names=[String(o.langA).trim(),String(o.langB).trim()];
      if(names[0]===names[1] || names.some(n=>!/^[-\p{L}]+$/u.test(n)||utf8(n)>16))
        return fail('Give each version a different language label of 1–16 UTF-8 bytes. Use letters or a hyphen.',
          'Asigna a cada versión una etiqueta de idioma distinta de 1 a 16 bytes UTF-8, con letras o guion.',
          'Nomme chaque langue différemment, en 1 à 16 octets UTF-8. Utilise des lettres ou un trait d’union.');
      const steps=String(o.route).trim().toUpperCase().split(/[\s,]+/);
      if(steps.length!==first.length||!steps.includes('A')||!steps.includes('B')||steps.some(s=>s!=='A'&&s!=='B'))
        return fail('Write A or B for each pair. Include both voices, e.g. A B for two pairs.',
          'Escribe A o B para cada pareja. Incluye las dos voces, por ejemplo A B para dos parejas.',
          'Écris A ou B pour chaque paire. Fais intervenir les deux voix, par exemple A B pour deux paires.');
      if(hasLock(wa)||hasLock(wb)) return lockError();
      if(!wa.every(wholeWord)||!wb.every(wholeWord)) return provenanceError();
      const follow=(first,second)=>steps.flatMap((s,i)=>{
        const [take,reply]=s==='A'?[first[i],second[i]]:[second[i],first[i]];
        return o.echo==='answer'?take.concat(reply):take;
      });
      const words=follow(first,second), witnesses=follow(fragments(wa,o.aEnds),fragments(wb,o.bEnds));
      const alignment=first.map((f,i)=>f.join(' ')+' ↔ '+second[i].join(' ')).join(' / ');
      const path=steps.map(s=>names[s==='A'?0:1]).join(' → ');
      return {words,witnesses,detail:T('Review your pairs · '+alignment+' · '+path,'Revisa tus parejas · '+alignment+' · '+path,'Vérifie tes paires · '+alignment+' · '+path)};
    }
  };
  const plain=s=>s.toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu,'');
  ops[22]={
    hint:T('Enter a phrase exactly as it occurs in A. Every matching phrase stays. Use the percentage to replace other words with B in source order.',
      'Escribe una frase que aparezca en A. Se conservan sus apariciones. El porcentaje decide cuántas de las otras palabras se sustituyen por palabras de B, en orden.',
      'Saisis une phrase de A. Chaque occurrence reste en place. Le pourcentage règle le nombre d’autres mots à remplacer par des mots de B dans leur ordre.'),
    fields:[text('phrase',T('Phrase to keep in A','Frase que conservar en A','Phrase à garder dans A'),c=>c.a[0]||''),
      num('amount',T('Other words to replace (%)','Otras palabras que sustituir (%)','Autres mots à remplacer (%)'),50,0,100),
      num('start',T('Start borrowing at word B','Primera palabra que tomar de B','Premier mot à prendre dans B'),1,1,128),
      select('changeFrom',T('Where to change A','Dónde cambiar A','Où modifier A'),'start',option('start','From the start','Desde el principio','Depuis le début'),option('end','From the end','Desde el final','Depuis la fin'),option('spread','Spread changes','Repartir los cambios','Répartir les changements'))],
    run({a,b,wa,wb,phones},o){
      if(!int(o.amount,0,100)||!int(o.start,1,128))return rangeError();
      const label=String(o.phrase).trim(),wanted=label.split(/\s+/).map(plain).filter(Boolean),seen=a.map(plain);
      const held=new Set();
      let matches=0;
      if(utf8(label)<=64 && wanted.length) for(let i=0;i+wanted.length<=a.length && matches<16;){
        if(wanted.every((w,j)=>w===seen[i+j])){
          for(let j=0;j<wanted.length;j++)held.add(i+j);
          matches++;i+=wanted.length;
        } else i++;
      }
      if (!matches) return fail('Copy a phrase of up to 64 UTF-8 bytes from A into the phrase field.',
        'Copia una frase de A de hasta 64 bytes UTF-8 en el campo de frase.',
        'Copie dans le champ une phrase de A de 64 octets UTF-8 au plus.');
      const pool=a.map((_,i)=>i).filter(i=>!held.has(i) && !wa[i].locked);
      const n=Math.floor(pool.length*Number(o.amount)/100);
      const chosen=o.changeFrom==='end'?pool.slice(pool.length-n):o.changeFrom==='spread'?
        Array.from({length:n},(_,i)=>pool[Math.floor((i*pool.length+Math.floor(n/2))/n)]):pool.slice(0,n);
      if(n && +o.start-1+n>b.length) return fail('Use a lower percentage, start earlier in B, or give B more words.',
        'Baja el porcentaje, empieza antes en B o añade palabras a B.',
        'Réduis le pourcentage, pars plus tôt dans B ou ajoute des mots à B.');
      const words=a.slice(), witnesses=wa.slice();
      for(const [i,p] of chosen.entries()) {
        const j=+o.start-1+i;
        if(wb[j].locked) return lockError();
        if(!wholeWord(wb[j])) return provenanceError();
        words[p]=b[j];witnesses[p]=wb[j];
      }
      return {words,witnesses,detail:T('Occurrences kept: '+matches+' · Words selected: '+n,'Apariciones conservadas: '+matches+' · Palabras seleccionadas: '+n,'Occurrences gardées : '+matches+' · Mots sélectionnés : '+n)};
    }
  };

  // Each tile retains a numeric witness: A positions come first, then B positions.
  // Constraint Compass compares witnesses to rank candidates before comparing printed words.
  function wovenIds(aCount,bCount,chunkA,chunkB) {
    const ids=[];
    let i=0,j=0;
    while(i<aCount||j<bCount){
      for(let k=0;k<chunkA&&i<aCount;k++)ids.push(i++);
      for(let k=0;k<chunkB&&j<bCount;k++)ids.push(aCount+j++);
    }
    return ids;
  }
  const sizeB=num('chunkB',T('Words per turn in B','Palabras por turno en B','Mots par tour dans B'),1,1,16);
  function woven(a,b,sizeA,sizeB){
    const source=a.concat(b), ids=wovenIds(a.length,b.length,sizeA,sizeB);
    return ids.map(i=>source[i]);
  }
  ops[23]={
    hint:T('Vary the size of A’s turn in a weave. Set the first and last sizes, then move the repeat position to hear a different reading.',
      'Varía la duración del turno de A en el entrelazado. Fija los tamaños inicial y final y cambia la posición de la repetición para probar otra lectura.',
      'Fais varier la longueur du tour de A dans le tressage. Règle le premier et le dernier tour, puis déplace la reprise pour lire une autre version.'),
    fields:[num('from',T('First turn size in A','Tamaño inicial del turno de A','Mots par tour de A au début'),1,1,16),
      num('to',T('Last turn size in A','Tamaño final del turno de A','Mots par tour de A à la fin'),4,1,16),
      num('position',T('Repeat position (%)','Posición de la repetición (%)','Position de la reprise (%)'),50,0,100),
      select('curve',T('Rate of change','Ritmo del cambio','Progression'),'linear',option('linear','Even','Uniforme','Régulière'),option('ease-in','Slow start','Inicio lento','Lente au début'),option('ease-out','Slow finish','Final lento','Lente à la fin')),sizeB],
    run({a,b,wa,wb,phones},o){
      if(!int(o.from,1,16)||!int(o.to,1,16)||!int(o.position,0,100)||!int(o.chunkB,1,16))return rangeError();
      if(hasLock(wa)||hasLock(wb)) return lockError();
      const pos=+o.position,weight=o.curve==='ease-in'?pos*pos:o.curve==='ease-out'?10000-(100-pos)**2:pos*100;
      const signed=(+o.to-o.from)*weight;
      const effective=+o.from+Math.sign(signed)*Math.floor((Math.abs(signed)+5000)/10000);
      const rendered=[+o.from,effective,+o.to].map(n=>n+' · '+woven(a,b,n,+o.chunkB).join(' ')).join(' / ');
      return {words:woven(a,b,effective,+o.chunkB),witnesses:woven(wa,wb,effective,+o.chunkB),detail:T('First / selected / last reading · '+rendered,'Primera / elegida / última lectura · '+rendered,'Première lecture / lecture choisie / dernière lecture · '+rendered)};
    }
  };
  ops[24]={
    hint:T('Compare nearby sizes for A’s turn in a weave. Set a center and a radius. Keep one of up to three different readings that meet your word limit.',
      'Compara tamaños cercanos del turno de A en el entrelazado. Fija un centro y un radio. Elige entre hasta tres lecturas distintas dentro de tu límite de palabras.',
      'Compare des longueurs voisines pour le tour de A. Donne une valeur centrale et un rayon. Garde une des trois lectures distinctes au plus qui respectent ta limite de mots.'),
    fields:[num('center',T('Center (words in A’s turn)','Centro (palabras por turno de A)','Centre (mots par tour de A)'),2,1,16),
      num('radius',T('Radius (words)','Radio (palabras)','Rayon (mots)'),2,0,15),sizeB,
      num('limit',T('Maximum output words','Máximo de palabras del resultado','Nombre maximal de mots du résultat'),c=>c.a.length+c.b.length,1,512),
      num('answer',T('Reading to keep (1–3)','Lectura que conservar (1–3)','Lecture à garder (1 à 3)'),1,1,3)],
    run({a,b,wa,wb,phones},o){
      if(!int(o.center,1,16)||!int(o.radius,0,15)||!int(o.limit,1,512)||!int(o.answer,1,3)||!int(o.chunkB,1,16))return rangeError();
      if(hasLock(wa)||hasLock(wb)) return lockError();
      const source=a.concat(b),witnesses=wa.concat(wb),center=+o.center;
      const signatures=source.map((word,i)=>JSON.stringify([word,witnesses[i]]));
      if(source.length>+o.limit) return fail('Raise the output limit or shorten A and B. Weaving keeps every word.',
        'Sube el límite o acorta A y B. El entrelazado conserva todas las palabras.',
        'Relève la limite ou raccourcis A et B. Le tressage conserve tous les mots.');
      const candidates=[];
      const seenIds=new Set();
      for (let distance=0;distance<=+o.radius;distance++){
        for(const value of distance?[center-distance,center+distance]:[center]){
          if(value<1||value>16)continue;
          const ids=wovenIds(a.length,b.length,value,+o.chunkB),key=JSON.stringify(ids.map(i=>signatures[i]));
          if(seenIds.has(key))continue;
          seenIds.add(key);
          const changed=b.length+ids.slice(0,a.length).filter((v,i)=>signatures[v]!==signatures[i]).length;
          candidates.push({value,distance,changed,words:ids.map(i=>source[i]),witnesses:ids.map(i=>witnesses[i])});
        }
      }
      candidates.sort((x,y)=>x.distance-y.distance||x.changed-y.changed||x.value-y.value);
      const seenWords=new Set();
      const shown=candidates.filter(c=>{
        const key=JSON.stringify(c.words);
        if(seenWords.has(key))return false;
        seenWords.add(key);return true;
      }).slice(0,3);
      const selected=shown[+o.answer-1];
      if(!selected)return fail('Choose an available reading from 1 to '+shown.length+', or widen the radius.',
        'Elige una lectura entre 1 y '+shown.length+' o amplía el radio.',
        'Choisis une lecture entre 1 et '+shown.length+' ou augmente le rayon.');
      const examples=shown.map((c,i)=>(i+1)+'. A='+c.value+' · '+c.words.join(' ')).join(' / ');
      return {words:selected.words,witnesses:selected.witnesses,detail:T('Feasible readings · '+examples,'Lecturas posibles · '+examples,'Lectures possibles · '+examples)};
    }
  };

  // Do not silently discard the previous stage's score. All eight native operations
  // (including the two Weave wrappers) require untimed input.
  for (const id of [1,8,11,20,21,22,23,24]) {
    const operation=ops[id], perform=operation.run;
    operation.run=(ctx, options={})=>{
      if (ctx.previous?.events?.length) return fail('Move this treatment before the step that assigns word times.',
        'Coloca este tratamiento antes del paso que asigna los tiempos a las palabras.',
        'Place ce traitement avant l’étape qui règle les entrées des mots.');
      if (!ctx.a.length || (id!==20 && !ctx.b.length)) return fail('Select source lines that contain words.',
        'Elige versos de origen que contengan palabras.', 'Choisis des vers sources qui contiennent des mots.');
      const cfg={};
      for (const field of operation.fields) {
        const value=options[field.key] ?? (typeof field.default==='function'?field.default(ctx):field.default);
        if (field.type==='number' && !int(value,field.min,field.max)) return rangeError();
        if (field.type==='select' && !field.options.some(item=>item.value===value)) return rangeError();
        if (field.type==='text' && typeof value!=='string') return rangeError();
        cfg[field.key]=field.type==='number'?Number(value):value;
      }
      const wa=inputWitnesses(ctx,'a'), wb=inputWitnesses(ctx,'b');
      if(!wa||!wb) return provenanceError();
      const result=perform({...ctx,wa,wb},cfg);
      if (result.words && (result.words.length>512 || utf8(result.words.join(' '))>16000)) {
        return fail('Shorten the source or the result to 512 words and 16,000 UTF-8 bytes.',
          'Acorta el texto de origen o el resultado a 512 palabras y 16 000 bytes UTF-8.',
          'Raccourcis la source ou le résultat à 512 mots et 16 000 octets UTF-8.');
      }
      return result;
    };
  }
})();
