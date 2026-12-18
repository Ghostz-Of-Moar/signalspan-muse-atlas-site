/* The score is an in-page timing sketch. It does not write to the song or the URL. */
(() => {
'use strict';
const methods=[...document.querySelectorAll('li[data-rhyme-method]')];
if(!methods.length)return;
const lang=({en:0,es:1,fr:2})[document.documentElement.lang.split('-')[0]]||0;
const t=`Edit words & timing|Editar letra y ritmo|Modifier les mots et le rythme
Close|Cerrar|Fermer
Your lines|Tus versos|Vos vers
Only on this page. Copy your lines before leaving.|Solo en esta página. Copia tus versos antes de salir.|Vos vers restent sur cette page. Copiez-les avant de partir.
Play timing|Ver ritmo|Lire le rythme
Pause|Pausa|Pause
Start over|Volver al inicio|Revenir au début
Step|Avanzar|Avancer
Tempo|Tempo|Tempo
Bar|Compás|Mesure
Previous bar|Compás anterior|Mesure précédente
Next bar|Compás siguiente|Mesure suivante
Drag a word or select it and tap a beat. Each column is an eighth note.|Arrastra una palabra o selecciónala y toca un tiempo. Cada columna es una corchea.|Déplacez un mot ou sélectionnez-le puis touchez un temps. Chaque colonne vaut une croche.
Earlier|Antes|Plus tôt
Later|Después|Plus tard
Shorter|Acortar|Raccourcir
Longer|Alargar|Allonger
Start|Inicio|Début
Length|Duración|Durée
Undo|Deshacer|Annuler
Reset example|Restablecer el ejemplo|Rétablir l’exemple
Selected word|Palabra elegida|Mot sélectionné
Line|Verso|Vers
Enter a line to start.|Escribe un verso para empezar.|Écrivez un vers pour commencer.
Choose a word. The lines connect matching endings in US English.|Elige una palabra. Las curvas unen finales que suenan igual en inglés de EE. UU.|Choisissez un mot. Les courbes relient les sons finaux identiques en anglais américain.
The dictionary is unavailable. Links show repeated words.|El diccionario no está disponible. Los enlaces muestran palabras repetidas.|Dictionnaire indisponible. Les liens montrent les mots répétés.
Keep this line in order. Edit the text to change word order.|Mantén el orden del verso. Edita el texto para cambiar el orden.|Gardez l’ordre du vers. Modifiez le texte pour changer l’ordre des mots.
One eighth note is the shortest length.|La duración mínima es una corchea.|La durée minimale est une croche.
One bar is the longest word.|La duración máxima es un compás.|La durée maximale est une mesure.
No more space in this plan.|No queda espacio en este plan.|Il ne reste plus de place.
Use up to 40 lines, 240 words and 12,000 characters. Your text stays here.|Usa hasta 40 versos, 240 palabras y 12.000 caracteres. Tu texto se conserva aquí.|Utilisez jusqu’à 40 vers, 240 mots et 12 000 caractères. Votre texte reste ici.
Undo the last timing or text change|Deshacer el último cambio|Annuler la dernière modification
Nothing to undo yet|Todavía no hay cambios|Aucune modification à annuler
No words in this bar|Este compás está vacío|Aucun mot dans cette mesure
Move here|Mover aquí|Déplacer ici
eighth notes|corcheas|croches
Timing · 4/4|Ritmo · 4/4|Rythme · 4/4
Reset timing|Restablecer el ritmo|Réinitialiser le rythme
Use my lines|Usar mis versos|Utiliser mes vers
Use the edited example|Usar el ejemplo modificado|Utiliser l’exemple modifié
Words in this line keep their order. Later words move to make room.|El orden se conserva. Las palabras siguientes se desplazan para dejar espacio.|Les mots gardent leur ordre. Les suivants se décalent pour laisser de la place.
Links show repeated words and matching US English endings. Read other sounds by ear.|Los enlaces muestran repeticiones y finales que coinciden en inglés de EE. UU. Escucha los demás sonidos.|Les liens montrent les répétitions et les finales communes en anglais américain. Écoutez les autres sons.
Timing and words|Ritmo y letra|Rythme et mots
Reading the local dictionary…|Leyendo el diccionario local…|Lecture du dictionnaire local…
Resume|Continuar|Reprendre
Tap a word to find it on the grid.|Toca una palabra para localizarla en la cuadrícula.|Touchez un mot pour le retrouver sur la grille.
Use the original example|Usar el ejemplo original|Utiliser l’exemple initial
Scroll across for the rest of the bar.|Desplázate para ver el resto del compás.|Faites défiler pour voir la suite de la mesure.
Change the order in the text. Timing edits keep that order.|Cambia el orden en el texto. El ritmo respeta ese orden.|Modifiez l’ordre dans le texte. Le rythme respecte cet ordre.
Word and beat|Palabra y tiempo|Mot et temps
One eighth note|Una corchea|Une croche
End of the last bar|Fin del último compás|Fin de la dernière mesure
1 beat = 2 columns|1 tiempo = 2 columnas|1 temps = 2 colonnes`.split('\n').map(line=>line.split('|')[lang]);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const contrast=matchMedia('(forced-colors: active)');
const mode=document.querySelector('.trace-mode');
const moves=()=>!reduced.matches&&!contrast.matches&&mode?.getAttribute('aria-pressed')!=='false';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const el=(tag,cls,text)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!=null)n.textContent=text;
    return n;
};
function button(text,cls,action,label){
    const b=el('button',cls,text);
    b.type='button';
    if(label){b.setAttribute('aria-label',label);b.title=label;}
    b.addEventListener('click',action);
    return b;
}
function svg(tag,attrs){
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    return n;
}
let open=null,dict=null,failed=false;
const drafts=new Map();
const textOf=reading=>Array.from(reading.querySelectorAll('.example-ink span'),s=>s.textContent).join('\n');
function sample(item,second=false){
    const name=item.dataset.rhymeMethod;
    let text=textOf(item.querySelectorAll('.reading')[+second]);
    if(['overlapping-response','leader-chorus-overlap'].includes(name))text=text.replace(/^.*? · /gm,'');
    return text.replace(/ · /g,' ').replace(/ [↑↗↘]+/g,'');
}
function parse(text,key,previous=[],original=false){
    const lines=text.split('\n'),words=[];
    let cursor=0;
    for(const [i,line] of lines.entries()){
        const parts=line.match(/\S+/gu)||[];
        if(!parts.length)continue;
        const same=previous.filter(w=>w.line===i);
        const overlap=original&&i>0&&['overlapping-response','leader-chorus-overlap'].includes(key);
        if(overlap)cursor=Math.max(0,cursor-2);
        if(same.length)cursor=same[0].at;
        for(const [j,token] of parts.entries()){
            const old=same[j];
            const w={token,line:i,at:Math.max(cursor,old?.at??0),len:old?.len??2};
            words.push(w);cursor=w.at+w.len;
            if(words.length>240)return [];
        }
    }
    return words;
}
const endOf=words=>Math.max(0,...words.map(w=>w.at+w.len));
function sound(token){
    const clean=token.normalize('NFC').toLowerCase().replace(/’/g,"'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu,'');
    if(!clean)return '';
    const phones=dict?.get(clean);
    const rhyme=phones&&globalThis.VerseEngine.stressedEnding(phones);
    return rhyme?'r:'+rhyme.join('.'):'w:'+clean;
}
function close(restore=false){
    if(!open)return;
    const last=open;open=null;last.destroy();
    if(restore)last.trigger.focus();
}
function launch(item,trigger){
    if(open?.trigger===trigger){close(true);return;}
    close();
    const key=item.dataset.rhymeMethod;
    const title=item.querySelector('h2,h4').textContent;
    const source=sample(item);
    const variant=sample(item,true);
    const pinned=item.querySelector('.experiment')?.getAttribute('aria-pressed')==='true';
    const initial=pinned?variant:source;
    const entry=drafts.get(key)||{state:{text:initial,words:parse(initial,key,[],!pinned),selected:0},history:[],bpm:90};
    drafts.set(key,entry);
    let state=entry.state,bar=0,frame=0,playing=false,position=0,then=0,layoutFrame=0,drag=null,alive=true,composing=false;
    let lastInput=-Infinity,rows=[],chips=[],tiles=[],links=[],keys=[],beat=-1;
    const host=el('section','timing-bench');
    host.id='timing-'+key;host.setAttribute('aria-label',t[42]+' · '+title);
    const head=el('div','tb-head'),h=el('h5','',title);
    h.tabIndex=-1;
    const cues=window.RhymeCues;
    const transport=el('div','tb-tools');
    const play=button(t[4],'tb-play',toggle);
    const rewind=button('↤','tb-icon',()=>{stop();position=0;bar=0;paint();},t[6]);
    const step=button(t[7],'tb-step',()=>{
        stop();
        if(!state.words.length)return;
        if(position>=endOf(state.words))position=0;
        const tick=Math.floor(position);
        locate(tick);highlight(tick);position=tick+1;
        if(cues?.enabled)cues.play('grid',state.words.filter(w=>w.at===tick).map(w=>[0,w.line,.15]));
    });
    const bpm=el('select','tb-bpm');
    for(let n=40;n<=200;n+=5)bpm.add(new Option(n+' BPM',String(n)));
    bpm.value=String(entry.bpm);bpm.setAttribute('aria-label',t[8]);
    bpm.addEventListener('change',()=>{stop();entry.bpm=Number(bpm.value)});
    const exit=button(t[1]+' ×','tb-close',()=>close(true));
    transport.append(rewind,play,step,bpm);
    if(cues)transport.append(cues.control());
    transport.append(exit);
    head.append(h,transport);
    const deck=el('div','tb-deck');
    const left=el('div','tb-writing'),input=el('textarea','tb-input');
    input.id=host.id+'-words';input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocorrect','off');
    input.setAttribute('autocapitalize','off');input.setAttribute('translate','no');input.dir='auto';input.value=state.text;
    input.rows=clamp(state.text.split('\n').length+1,3,6);
    const label=el('label','',t[2]);label.htmlFor=input.id;
    const privacy=el('small','tb-note',t[3]);privacy.id=input.id+'-notice';input.setAttribute('aria-describedby',privacy.id);
    const undo=button(t[19],'tb-undo',()=>{
        if(!entry.history.length){announce(t[32]);return;}
        stop();lastInput=-Infinity;state=entry.state=entry.history.pop();input.value=state.text;position=0;bar=selectedBar();paint();announce(t[19]);
    });
    const example=button(t[20],'tb-reset',()=>replace(source,true));
    const alt=button(t[39],'tb-alt',()=>replace(variant,false));
    const resetTime=button(t[37],'tb-reset-time',()=>replace(state.text,state.text===source));
    const actions=el('div','tb-actions');actions.append(undo,example,resetTime);
    left.append(label,input,privacy,actions);
    const right=el('div','tb-score'),nav=el('div','tb-nav'),page=el('span','tb-page');
    const prev=button('‹','tb-icon',()=>browse(-1),t[10]);
    const next=button('›','tb-icon',()=>browse(1),t[11]);
    nav.append(el('span','tb-sub',t[36]),prev,page,next);
    const scroller=el('div','tb-scroll'),grid=el('div','tb-grid');
    const ruler=el('div','tb-ruler');
    const cells=Array.from({length:8},(_,i)=>{
        const cell=button(i%2?'&':String(1+i/2),'tb-tick',()=>moveTo(bar*8+i));
        ruler.append(cell);return cell;
    });
    const lanes=el('div','tb-lanes'),cursor=el('i','tb-cursor');
    cursor.hidden=true;cursor.setAttribute('aria-hidden','true');
    grid.append(ruler,lanes,cursor);scroller.append(grid);
    const controls=el('div','tb-controls');
    const picked=el('strong','tb-picked');picked.dir='auto';
    const start=el('span'),duration=el('span');
    const early=button('−','tb-icon',()=>shift(-1),t[13]);
    const late=button('+','tb-icon',()=>shift(1),t[14]);
    const less=button('−','tb-icon',()=>lengthen(-1),t[15]);
    const more=button('+','tb-icon',()=>lengthen(1),t[16]);
    const group=(...kids)=>{const row=el('div','tb-field');row.append(...kids);return row};
    controls.append(picked,group(early,start,late),group(less,duration,more));
    const guide=el('div','tb-help',t[12]);
    const notice=el('div','tb-status');notice.setAttribute('role','status');
    const scrollHint=el('small','tb-note',t[47]);
    right.append(nav,scroller,scrollHint,controls,guide,notice);
    deck.append(left,right);
    const wordshelf=el('div','tb-sounds');
    const legend=el('div','tb-legend',t[43]),strand=el('div','tb-strand');
    const wire=svg('svg',{'aria-hidden':'true',class:'tb-wire'});
    wordshelf.append(legend,strand);
    const foot=el('div','tb-foot');foot.append(el('span','',t[48]),alt);
    host.append(head,deck,wordshelf,foot);
    item.append(host);
    trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',host.id);
    const count=at=>String(1+Math.floor(at/2))+(at%2?' &':'');
    const selected=()=>state.words[state.selected];
    const selectedBar=()=>Math.floor((selected()?.at||0)/8);
    const barCount=()=>Math.max(1,Math.ceil(endOf(state.words)/8));
    function announce(text){notice.textContent=text}
    function status(){
        const w=selected();
        return w?w.token+' · '+t[17]+' '+count(w.at)+' · '+t[18]+' '+w.len+' '+t[35]:'';
    }
    function save(coalesce=false){
        if(!coalesce||performance.now()-lastInput>750){
            entry.history.push({text:state.text,selected:state.selected,words:state.words.map(w=>({...w}))});
            if(entry.history.length>32)entry.history.shift();
        }
        lastInput=coalesce?performance.now():-Infinity;
    }
    function replace(text,original,typing=false){
        drag=null;
        stop();save(typing);
        const yes=text.length<=12000&&text.trim()&&text.split('\n').length<=40;
        const words=yes?parse(text,key,typing?state.words:[],original):[];
        state=entry.state={text,words,selected:typing?clamp(state.selected,0,Math.max(0,words.length-1)):0};
        if(input.value!==text)input.value=text;
        position=0;bar=selectedBar();paint();
    }
    input.addEventListener('compositionstart',()=>{composing=true;stop()});
    input.addEventListener('compositionend',()=>{composing=false;if(input.value!==state.text)replace(input.value,false,true)});
    input.addEventListener('input',()=>{if(!composing&&input.value!==state.text)replace(input.value,false,true)});
    function shift(by){if(selected())moveTo(selected().at+by)}
    function lengthen(by){
        const w=selected();if(!w)return;
        if(w.len+by<1||w.len+by>8){announce(t[by<0?27:28]);return;}
        change(w.at,w.len+by);
    }
    function earliest(){
        const w=selected(),before=state.words[state.selected-1];
        return before&&before.line===w.line?before.at+before.len:0;
    }
    function moveTo(at,focus=false){
        const w=selected();if(!w)return;
        if(at<earliest()){announce(t[26]);return;}
        if(at!==w.at)change(at,w.len,focus);
    }
    function change(at,len,focus=false){
        const w=selected(),units=state.words.map(u=>({...u}));
        Object.assign(units[state.selected],{at,len});
        let edge=at+len;
        for(const u of units.slice(state.selected+1)){
            if(u.line!==w.line)break;
            u.at=Math.max(u.at,edge);edge=u.at+u.len;
        }
        if(edge>4096){announce(t[29]);return;}
        stop();save();state.words=units;position=0;bar=selectedBar();drawGrid();describe();
        if(focus)focusTile();
        announce(status());reveal();
    }
    function browse(delta){
        const n=bar+delta;if(n<0||n>=Math.max(barCount()+1,2)||n>=512)return;
        stop();bar=n;drawGrid();describe();announce(page.textContent);
    }
    function choose(index,seek=true){
        stop();state.selected=index;position=0;
        if(seek&&bar!==selectedBar()){bar=selectedBar();drawGrid()}
        describe();announce(status());
        if(seek)reveal();
    }
    function focusTile(){tiles[state.selected]?.focus({preventScroll:true})}
    function reveal(){
        const tile=tiles[state.selected];if(!tile)return;
        const a=tile.getBoundingClientRect(),b=scroller.getBoundingClientRect();
        if(a.left<b.left||a.right>b.right)scroller.scrollLeft+=a.left-b.left-5;
    }
    function disable(btn,off,why){
        btn.setAttribute('aria-disabled',String(off));
        btn.title=off?why:btn.getAttribute('aria-label')||btn.textContent;
    }
    function describe(){
        const w=selected();
        play.hidden=!moves();
        play.textContent=playing?t[5]:position>0&&position<endOf(state.words)?t[44]:t[4];
        const reason=state.text.trim()?t[30]:t[23];
        for(const b of [play,step,rewind,less,more,early,late,resetTime])b.disabled=!w;
        disable(undo,!entry.history.length,t[32]);
        disable(prev,bar===0,t[6]);disable(next,bar>=Math.min(511,barCount()),t[51]);
        controls.hidden=!w;guide.hidden=!w;wordshelf.hidden=!w;scroller.hidden=!w;
        scrollHint.hidden=!w||scroller.scrollWidth<=scroller.clientWidth+2;
        if(!w){announce(reason);return;}
        picked.textContent=w.token;
        start.textContent=t[17]+' '+count(w.at);
        duration.textContent=t[18]+' '+w.len+'/8';
        disable(early,w.at===earliest(),t[26]);disable(less,w.len===1,t[27]);disable(more,w.len===8,t[28]);
        cells.forEach((cell,i)=>{
            cell.textContent=i%2?'&':String(bar*4+1+i/2);
            cell.classList.toggle('chosen',bar*8+i===w.at);
            cell.setAttribute('aria-label',t[34]+' · '+count(bar*8+i));
            disable(cell,bar*8+i<earliest(),t[26]);
        });
        for(const list of [chips,tiles])list.forEach((node,i)=>{
            node.setAttribute('aria-pressed',String(i===state.selected));
            node.classList.toggle('related',Boolean(keys[state.selected]&&keys[state.selected]===keys[i]));
        });
        for(const {a,b,path} of links)path.classList.toggle('related',a===state.selected||b===state.selected);
    }
    function dragWord(tile,i,e){
        if(drag||e.button!==0||!e.isPrimary)return;
        stop();
        tile.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,origin:e.clientX,step:ruler.getBoundingClientRect().width/8,at:state.words[i].at,tile,delta:0};
        choose(i,false);
    }
    function track(e){
        if(!drag||drag.id!==e.pointerId)return;
        const d=drag;
        d.delta=clamp(Math.round((e.clientX-d.origin)/d.step),earliest()-d.at,bar*8+7-d.at);
        if(!moves())return;
        d.tile.classList.add('moving');
        d.tile.style.transform='translateX('+d.delta*d.step+'px)';
        announce(t[17]+' '+count(d.at+d.delta));
    }
    function release(e,apply){
        if(!drag||drag.id!==e.pointerId)return;
        const d=drag;drag=null;d.tile.style.transform='';d.tile.classList.remove('moving');
        if(apply&&d.delta)moveTo(d.at+d.delta,true);
        else announce(status());
    }
    function drawGrid(){
        tiles=[];rows=[];lanes.replaceChildren();
        const index=bar*8;
        page.textContent=t[9]+' '+(bar+1)+' / '+Math.max(bar+1,barCount());
        state.words.forEach((w,i)=>{
            if(w.at>=index+8||w.at+w.len<=index)return;
            if(!rows[w.line]){
                const row=el('div','tb-lane');
                row.setAttribute('aria-label',t[22]+' '+(w.line+1));row.setAttribute('role','group');
                row.dataset.line=String(w.line+1);rows[w.line]=row;lanes.append(row);
            }
            const x=Math.max(index,w.at),span=Math.min(index+8,w.at+w.len)-x;
            const btn=button((w.at<index?'‹ ':'')+w.token+(w.at+w.len>index+8?' ›':''),'tb-tile',()=>choose(i,false),
                w.token+' · '+t[22]+' '+(w.line+1)+' · '+t[17]+' '+count(w.at)+' · '+t[18]+' '+w.len);
            btn.dir='auto';btn.dataset.i=i;
            btn.style.gridColumn=(x-index+1)+' / span '+span;
            btn.addEventListener('pointerdown',e=>dragWord(btn,i,e));
            btn.addEventListener('pointermove',track);
            btn.addEventListener('pointerup',e=>release(e,true));
            for(const type of ['pointercancel','lostpointercapture'])btn.addEventListener(type,e=>release(e,false));
            btn.addEventListener('keydown',e=>{
                if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
                e.preventDefault();choose(i,false);moveTo(w.at+(e.key==='ArrowLeft'?-1:1),true);
            });
            rows[w.line].append(btn);tiles[i]=btn;
        });
        if(!lanes.children.length)lanes.append(el('div','tb-empty',t[33]));
    }

    function connect(){
        layoutFrame=0;
        wire.replaceChildren();links=[];
        const base=strand.getBoundingClientRect();
        if(!base.width||!alive)return;
        const seen=new Map(),points=chips.map(chip=>{
            const r=chip.getBoundingClientRect();
            return [r.x-base.x+r.width/2,r.top-base.top,r.bottom-base.top];
        });
        keys.forEach((k,b)=>{
            if(!k)return;
            const a=seen.get(k);seen.set(k,b);
            if(a===undefined)return;
            const [x,y,bottom]=points[a],[u,v]=points[b];
            const rise=Math.min(21,7+Math.abs(u-x)/16);
            const d=Math.abs(y-v)<1
                ?'M'+x+' '+y+' C'+x+' '+(y-rise)+' '+u+' '+(v-rise)+' '+u+' '+v
                 :v-bottom<32
                ?'M'+x+' '+bottom+' C'+x+' '+(bottom+16)+' '+u+' '+(v-16)+' '+u+' '+v
                :'M'+x+' '+bottom+' v9 H6 V'+(v-9)+' H'+u+' V'+v;
            const path=svg('path',{d});
            path.classList.toggle('related',a===state.selected||b===state.selected);
            links.push({a,b,path});wire.append(path);
        });
        scrollHint.hidden=!selected()||scroller.scrollWidth<=scroller.clientWidth+2;
    }
    function reflow(){
        cancelAnimationFrame(layoutFrame);layoutFrame=requestAnimationFrame(connect);
    }
    function drawWords(){
        chips=[];keys=state.words.map(w=>sound(w.token));
        legend.textContent=t[dict?41:failed?25:43];
        strand.replaceChildren(wire);
        let line;
        state.words.forEach((w,i)=>{
            if(!i||state.words[i-1].line!==w.line){
                line=el('div','tb-verse');strand.append(line);
            }
            const chip=button(w.token,'tb-chip',()=>choose(i),w.token+' · '+t[22]+' '+(w.line+1));
            chip.dir='auto';
            line.append(chip);chips.push(chip);
        });
        reflow();
    }
    function paint(){
        announce('');drawGrid();drawWords();describe();
    }
    function locate(tick){
        const n=Math.floor(tick/8);
        if(n!==bar){bar=n;drawGrid();describe();}
    }
    function highlight(tick){
        if(tick===beat)return;
        beat=tick;
        cells.forEach((c,i)=>c.classList.toggle('sounding',tick>=0&&i===tick%8));
        state.words.forEach((w,i)=>{
            const on=tick>=w.at&&tick<w.at+w.len;
            chips[i]?.classList.toggle('sounding',on);
            tiles[i]?.classList.toggle('sounding',on);
        });
    }
    function score(){
        if(!playing||!cues?.enabled)return;
        const unit=30000/entry.bpm;
        const notes=state.words.filter(w=>w.at>=position).map(w=>[
            (w.at-position)*unit,w.line,Math.min(.26,.072+w.len*unit*.00019)
        ]);
        cues.play('grid',notes,then);
    }
    function stop(){
        cues?.stop('grid');
        playing=false;cancelAnimationFrame(frame);cursor.hidden=true;
        highlight(-1);
        play.textContent=position>0&&position<endOf(state.words)?t[44]:t[4];
    }
    function run(now){
        if(!playing)return;
        position+=(now-then)*entry.bpm/30000;then=now;
        if(position>=endOf(state.words)){position=0;stop();return;}
        const tick=Math.floor(position);
        locate(tick);highlight(tick);
        cursor.style.left=(position%8*12.5)+'%';
        frame=requestAnimationFrame(run);
    }
    function toggle(){
        if(playing||!moves()||!selected()){stop();return;}
        if(position>=endOf(state.words))position=0;
        playing=true;play.textContent=t[5];cursor.hidden=false;
        then=performance.now();score();run(then);
    }
    const size=globalThis.ResizeObserver?new ResizeObserver(reflow):null;
    size?.observe(strand);
    const view=globalThis.IntersectionObserver?new IntersectionObserver(entries=>{
        if(!entries[entries.length-1].isIntersecting)stop();
    }):null;
    view?.observe(host);
    function escape(e){
        if(e.key!=='Escape'||e.isComposing)return;
        if(drag)release({pointerId:drag.id},false);
        else close(true);
    }
    host.addEventListener('keydown',escape);
    document.addEventListener('rhyme-fx-change',score);
    document.addEventListener('visibilitychange',stop);
    window.addEventListener('pagehide',stop);
    window.addEventListener('resize',reflow);
    open={trigger,refresh(){keys=state.words.map(w=>sound(w.token));legend.textContent=t[dict?41:25];reflow();describe()},
        prefs(){stop();describe()},
        destroy(){
            alive=false;stop();size?.disconnect();view?.disconnect();cancelAnimationFrame(layoutFrame);
            document.removeEventListener('rhyme-fx-change',score);
            document.removeEventListener('visibilitychange',stop);
            window.removeEventListener('pagehide',stop);
            window.removeEventListener('resize',reflow);
            trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-controls');
            host.remove();
        }};
    bar=selectedBar();paint();
    h.focus({preventScroll:true});
    host.scrollIntoView({behavior:'instant',block:host.offsetHeight>innerHeight-120?'start':'nearest'});
    loadDictionary();
}
let loading=false;
async function loadDictionary(){
    if(dict||loading)return;
    loading=true;
    try{dict=await globalThis.VerseEngine.dictionary();}
    catch{failed=true}
    finally{loading=false;open?.refresh()}
}
// Trace the marks in the first reading once. The text is always readable.
const active=new Set();
const arrivals=globalThis.IntersectionObserver&&Element.prototype.animate?new IntersectionObserver(entries=>{
    for(const entry of entries){
        if(!entry.isIntersecting)continue;
        const art=entry.target;
        arrivals.unobserve(art);
        if(!moves())continue;
        const marks=art.querySelectorAll('path:not([stroke-dasharray]),rect,circle,line');
        let i=0;
        for(const mark of marks){
            if(i>=32)break;
            const length=mark.localName==='path'&&mark.getAttribute('fill')==='none'?mark.getTotalLength():0;
            const frames=length>10?[{strokeDasharray:length+'px',strokeDashoffset:length+'px'},{strokeDasharray:length+'px',strokeDashoffset:'0px'}]:[{opacity:.45},{opacity:1}];
            const anim=mark.animate(frames,{duration:410,delay:Math.min(180,i++*18),easing:'ease-out',fill:'backwards'});
            active.add(anim);
            anim.onfinish=anim.oncancel=()=>active.delete(anim);
        }
    }
},{rootMargin:'0px 0px -5% 0px'}):null;
function preference(){
    if(!moves())for(const animation of active)animation.cancel();
    open?.prefs();
}
for(const query of [reduced,contrast])query.addEventListener?.('change',preference);
if(mode)new MutationObserver(preference).observe(mode,{attributes:true,attributeFilter:['aria-pressed']});
for(const item of methods){
    const snippet=item.querySelector('.snippet');
    if(!snippet||snippet.querySelectorAll('.reading').length!==2)continue;
    const name=item.querySelector('h2,h4').textContent;
    const launchButton=button(t[0],'tb-launch',()=>launch(item,launchButton),t[0]+' · '+name);
    launchButton.setAttribute('aria-expanded','false');
    snippet.append(launchButton);
    const art=snippet.querySelector('.method-art');
    if(art)arrivals?.observe(art);
}
})();
