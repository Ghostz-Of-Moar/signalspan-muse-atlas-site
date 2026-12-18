/* Follow the printed sounds. Previews never read the draft or select a verse. */
(() => {
    'use strict';
    const prints = [...document.querySelectorAll('.soundscape[data-trace]')];
    if (!prints.length&&!document.querySelector('.snippet')) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const forced = matchMedia('(forced-colors: active)');
    const mode = document.querySelector('.trace-mode');
    const tip=document.querySelector('.hover-tip');
    const clamp = x=>Math.max(0,Math.min(1,x));
    let still=false, active, frame=0, timer=0, lost=false, draw;
    const motion=()=>!still && !reduced.matches && !forced.matches;
    const canvas=document.createElement('canvas');
    canvas.hidden=true;
    canvas.setAttribute('aria-hidden','true');

    // One low-power context for the travelling glint on the seven printed scores.
    function renderer(){
        const gl=canvas.getContext('webgl',{alpha:true,antialias:false,depth:false,powerPreference:'low-power',premultipliedAlpha:false});
        if (!gl) return null;
        const program=gl.createProgram();
        function attach(type,code){
            const s=gl.createShader(type);
            gl.shaderSource(s,code);gl.compileShader(s);gl.attachShader(program,s);gl.deleteShader(s);
        }
        attach(gl.VERTEX_SHADER,`attribute vec2 pos;varying vec2 uv;
            void main(){gl_Position=vec4(pos,0.,1.);uv=.5+pos*vec2(.5,-.5);}`);
        attach(gl.FRAGMENT_SHADER,`precision mediump float;
            varying vec2 uv;uniform vec2 point,size;uniform vec3 tint;
            void main(){float d=length(uv*size-point);
                float strength=1.-smoothstep(0.,17.,d);
                gl_FragColor=vec4(mix(tint,vec3(1.),1.-smoothstep(1.,5.,d)),strength*strength);}`);
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return null;}
        gl.useProgram(program);
        const pos=gl.getAttribLocation(program,'pos');
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
        const point=gl.getUniformLocation(program,'point'),size=gl.getUniformLocation(program,'size'),tint=gl.getUniformLocation(program,'tint');
        return (item,path,t)=>{
            if (item.width!==canvas.width||item.height!==canvas.height){
                canvas.width=item.width; canvas.height=item.height;
                gl.viewport(0,0,canvas.width,canvas.height);
            }
            const {x,y}=path.getPointAtLength(t*item.lengths.get(path));
            gl.uniform2f(size,...(item.units||[item.code.length*72,174]));
            gl.uniform2f(point,x,y);
            gl.uniform3fv(tint,item.colors.get(path));
            gl.drawArrays(gl.TRIANGLES,0,3);
            canvas.hidden=false;
        };
    }
    function trace(item,t){
        let route;
        // After a match is traced, hold the heavier stroke until the reader leaves.

        for(const [i,path] of item.paths.entries()){
            const u=clamp(t*item.paths.length-i);
            path.style.opacity=t===0||item.versions?1:.68+.32*u;
            path.style.strokeWidth=(item.versions?2:2.6)+1.35*u;
            if(u>0 && u<1)route=[path,u];
        }
        if(!route || lost || !motion())canvas.hidden=true;
        else try{
            if(draw===undefined)draw=renderer();
            draw?.(item,...route);
        }catch{draw=null;canvas.hidden=true;}
        for(const [i,obj] of item.objects.entries()){
            obj.classList.toggle('lit',t>0&&i<item.code.length*t);
        }
        item.marks.forEach((m,i)=>{
            const on = t>0 && (i+.1)/item.marks.length<=t && item.code[i]!=='X' && item.code[i]!=='D';
            m.classList.toggle('landed',on);
        });
    }
    function title(item,show){
        const btn=item.btn,label=show?btn.dataset.end:btn.dataset.start;
        btn.textContent=label;
        btn.setAttribute('aria-label',label+' · '+btn.dataset.title);
        item.el.classList.toggle('traced',show);
    }
    const observer='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
        for(const e of entries)if(active?.el===e.target&&!e.isIntersecting)reset();
    }):null;
    function reset(){
        clearTimeout(timer);cancelAnimationFrame(frame);
        window.RhymeCues?.stop('preview');
        if(!active)return;
        observer?.unobserve(active.el);
        trace(active,0);
        if(active.versions)reading(active,false);else title(active,false);
        active=null;
    }
    // Scrolling and closing a panel can fire pointerenter under a still mouse.
    // Require a real move over the score before starting a hover preview.
    let pointed;
    document.addEventListener('pointermove',e=>{
        if(e.pointerType==='mouse')pointed=e.target.closest?.('.soundscape,.snippet');
    },{passive:true});
    document.addEventListener('pointerdown',()=>{pointed=null},{passive:true});
    function start(item,temporary){
        reset();
        if(forced.matches || document.hidden)return;
        active=item;item.temporary=temporary;observer?.observe(item.el);
        title(item,true);
        const duration=item.code.length===9?1550:item.art?980:Math.min(1400,310+item.marks.length*160);
        if(!motion()){
            trace(item,1);
            window.RhymeCues?.preview(item.marks,duration);
            return;
        }
        if(item.art){
            item.art.append(canvas);
            item.width=Math.max(1,Math.round(Math.min(1200,item.art.offsetWidth*Math.min(2,devicePixelRatio||1))));
            item.height=Math.max(1,Math.round(item.width*174/(72*item.code.length)));
            for(const path of item.paths)item.lengths.set(path,path.getTotalLength());
        }
        const then=performance.now();
        window.RhymeCues?.preview(item.marks,duration,then);
        function tick(now){
            const t=clamp((now-then)/duration);
            trace(item,t);if(t<1)frame=requestAnimationFrame(tick);
        }
        frame=requestAnimationFrame(tick);
    }
    for(const el of prints){
        const btn=el.querySelector('.trace'),art=el.querySelector('.rhyme-art');
        const paths=[...el.querySelectorAll('[data-join]')];
        const objects=[...el.querySelectorAll('.object')];
        const item={el,btn,art,paths,objects,code:el.dataset.code||'',lengths:new Map(),

            colors:new Map(paths.map(p=>[p,p.getAttribute('stroke').slice(1).match(/../g).map(n=>parseInt(n,16)/255)])),
            marks:[...el.querySelectorAll('[data-tone]')]};
        btn.addEventListener('pointerenter',e=>{
            if(e.pointerType!=='mouse'||!motion()||active===item)return;
            clearTimeout(timer);timer=setTimeout(()=>{if(pointed===el)start(item,true)},110);
        });
        btn.addEventListener('pointerleave',e=>{
            if(e.pointerType!=='mouse')return;
            clearTimeout(timer);if(active===item&&item.temporary)reset();
        });
        btn.addEventListener('click',()=>active===item?reset():start(item,false));
        btn.hidden=false;
    }
    // Each lesson contains its own scored edit. A hover is temporary. A tap
    // holds that reading for comparison until undo, escape or another lesson.
    const status=document.createElement('span');
    status.className='rhyme-sr-only';
    status.setAttribute('role','status');
    document.body.append(status);
    function reading(item,second,announce=false){
        const {el,btn,versions}=item;
        el.classList.toggle('traced',second);
        versions[0].setAttribute('aria-hidden',String(second));
        versions[1].setAttribute('aria-hidden',String(!second));
        btn.setAttribute('aria-pressed',String(second&&!item.temporary));
        if(announce){
            const example=versions[Number(second)].querySelector('.example-ink');
            status.lang=example.lang;
            status.textContent=Array.from(example.children,l=>l.textContent).join(' / ');
        }
    }
    function animateEdit(item){
        const panel=item.versions[1];
        item.marks=Array.from(panel.querySelectorAll('mark'));
        const duration=Math.min(1100,430+item.marks.length*95);
        if(!motion()){
            item.marks.forEach(mark=>mark.classList.add('landed'));
            window.RhymeCues?.preview(item.marks,duration);
            return;
        }
        const art=panel.querySelector('.method-art');
        const svg=art.querySelector('svg');
        item.art=art;
        item.paths=Array.from(svg.querySelectorAll('[data-join]'));
        const sizes=svg.viewBox.baseVal;
        item.units=[sizes.width,sizes.height];
        if(item.paths.length){
            art.append(canvas);
            item.width=Math.max(1,Math.round(Math.min(960,art.offsetWidth*Math.min(2,devicePixelRatio||1))));
            item.height=Math.round(item.width*sizes.height/sizes.width);
            for(const path of item.paths){
                item.lengths.set(path,path.getTotalLength());
                item.colors.set(path,path.getAttribute('stroke').slice(1).match(/../g).map(n=>parseInt(n,16)/255));
            }
        }
        // One pass along the sound links, or across the timed marks when
        // the score represents beats. Body text never moves.
        const then=performance.now();
        window.RhymeCues?.preview(item.marks,duration,then);
        function paint(now){
            const t=clamp((now-then)/duration);
            trace(item,t);
            if(t<1)frame=requestAnimationFrame(paint);
        }
        frame=requestAnimationFrame(paint);
    }
    for(const el of document.querySelectorAll('.snippet')){
        const btn=el.querySelector('button'),versions=el.querySelectorAll('.reading');
        const item={el,btn,versions,marks:[],objects:[],paths:[],code:'',lengths:new Map(),colors:new Map()};
        function apply(temporary){
            reset();
            active=item;
            item.temporary=temporary;
            observer?.observe(el);
            reading(item,true,!temporary);
            animateEdit(item);
        }
        const diagram=el;
        diagram.addEventListener('pointerenter',e=>{
            if(e.pointerType!=='mouse'||!motion()||active===item)return;
            if(e.clientY>=btn.getBoundingClientRect().top)return;
            clearTimeout(timer);timer=setTimeout(()=>{if(pointed===el)apply(true)},180);
        });
        el.addEventListener('pointerleave',e=>{
            if(e.pointerType!=='mouse')return;
            clearTimeout(timer);
            if(active===item&&item.temporary)reset();
        });
        btn.addEventListener('click',()=>{
            if(active===item&&!item.temporary){reset();reading(item,false,true)}
            else if(active===item){item.temporary=false;reading(item,true,true)}
            else apply(false);
        });
        btn.hidden=false;
    }


    function prefs(){
        reset();
        if(tip)tip.hidden=!motion();
        if(!mode)return;
        mode.hidden=reduced.matches||forced.matches;
        mode.setAttribute('aria-pressed',String(motion()));
        mode.textContent=motion()?mode.dataset.on:mode.dataset.off;
    }
    mode?.addEventListener('click',()=>{still=!still;prefs();});
    for(const q of [reduced,forced])q.addEventListener?.('change',prefs);
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();canvas.hidden=true;lost=true;draw=undefined;});
    canvas.addEventListener('webglcontextrestored',()=>{lost=false;});
    document.addEventListener('visibilitychange',reset);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')reset();});
    document.addEventListener('click',e=>{if(!e.target.closest('.trace,.experiment'))reset();});
    document.addEventListener('input',reset);
    addEventListener('pagehide',reset);
    addEventListener('scroll',()=>{
        pointed=null;
        clearTimeout(timer);
        if(!observer && active){
            const box=active.el.getBoundingClientRect();
            if(box.bottom<=0||box.top>=innerHeight)reset();
        }
    },{passive:true});
    prefs();

    const shelf=document.querySelector('.print-shelf');
    if(!shelf)return;
    const arrows=document.querySelector('.print-arrows'),[prev,next]=arrows.querySelectorAll('button');
    const cards=Array.from(shelf.children);
    function current(){
        const first=cards[0].offsetLeft;
        return cards.reduce((best,node,i)=>Math.abs(node.offsetLeft-first-shelf.scrollLeft)<Math.abs(cards[best].offsetLeft-first-shelf.scrollLeft)?i:best,0);
    }
    function update(){
        const i=current();
        arrows.querySelector('span').textContent=(i+1)+' / '+cards.length;
        prev.setAttribute('aria-disabled',String(i===0));next.setAttribute('aria-disabled',String(i===cards.length-1));
    }
    for(const btn of [prev,next])btn.addEventListener('click',()=>{
        const card=cards[current()+(btn===next?1:-1)];
        if(card)shelf.scrollTo({left:card.offsetLeft-cards[0].offsetLeft,behavior:motion()?'smooth':'instant'});
    });
    let settle;
    shelf.addEventListener('scroll',()=>{clearTimeout(timer);clearTimeout(settle);settle=setTimeout(update,100);},{passive:true});
    addEventListener('resize',update);
    arrows.hidden=false;update();
})();
