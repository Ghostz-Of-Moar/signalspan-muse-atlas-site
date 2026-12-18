/* Local print previews. Only the active illustration needs a canvas. */
(() => {
    'use strict';
    const root = document.querySelector('.catalogue');
    if (!root) return;
    const guide = root.querySelector('.preview-guide');
    const mode = guide.querySelector('button');
    const hint = guide.querySelector('p');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const forced = matchMedia('(forced-colors: active)');
    const fine = matchMedia('(any-hover: hover)');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true');
    canvas.hidden = true;
    const clamp = x => Math.max(0, Math.min(1,x));
    let active, kind, parts, pointer = 0;
    const set = (part, key, value) => parts[part].setAttribute(key,value);

    // In print coordinates, the door pivots around its jamb, the shadow
    // retracts and the pencil and graphite share one point of contact.
    const arc = t => Math.sin(Math.PI*t);
    const move = (part,x,y) => set(part,'transform',`translate(${x} ${y})`);
    const turn = (part,angle,x,y) => set(part,'transform',`rotate(${angle} ${x} ${y})`);
    const poses = {
        room(t) {
            const angle = 1.12 + t*.41;
            const reach = 148*Math.cos(angle);
            const x = 252+reach, y = 21*Math.sin(angle);
            set('door','d',`M252 44 L${x} ${44+y} V${218-y/2} L252 218Z`);
            set('edge','d',`M${x-1} ${44+y}h2 V${218-y/2}h-2Z`);
            set('knob','cx',252 + .78*reach);
            set('knob','r',3 - t*1.4);
            set('shadow','d',`M252 218 L${x} ${218-y/2} ${x-41} 240 ${152+t*75} ${274-t*42}Z`);
        },
        street(t) {
            set('pool','opacity',.08+.88*t);
        },
        listen(t) {
            set('silence','opacity',.87*t);
            move('left',47*t,0);
            move('right',-47*t,0);
        },
        tower(t) {
            // The building references one master window, just as in the essay.
            set('sill','transform',`translate(0 ${-9*t}) skewX(${-6*t})`);
            set('lit','opacity',.93*t);
        },
        beat(t) {
            turn('hand',-26+52*t,145,243);
            move('key',81*t,-39*arc(t));
        },
        ticket(t) {
            set('receipt','transform',`translate(${26-42*t} ${48-86*t}) rotate(${10-19*t} 285 148)`);
        },
        stage(t) {
            set('beam','d',`M275 38H322L${281+217*t} 277H${92+217*t}Z`);
            move('footlight',217*t,0);
            turn('lamp',22-44*t,300,30);
        },
        lens(t) {
            move('glass',77-143*t,4*t);
            set('repeats','opacity',t*t);
        },
        stand(t) {
            const lift=arc(t);
            set('chorus','transform',`translate(${210*t} ${-57*t-42*lift}) rotate(${8-8*t-8*lift} 178 167)`);
        },
        snare(t) {
            const hit=clamp(t/.72);
            turn('stick',-14+14*hit*hit-5*clamp((t-.72)/.28),72,70);
            turn('other',21-21*Math.pow(clamp((t-.24)/.76),2),531,51);
            set('pulse','opacity',clamp((t-.62)*5)*.74);
        },
        chair(t) {
            set('seat','transform',`translate(${-162*t} 0) rotate(${-4*arc(t)} 400 285)`);
            turn('wash',82*t,158,165);
        },
        count(t) {
            // Each row slides in sequence. The first four beads leave a counting gap.
            for (let row=0;row<4;row++) {
                const n=row===3?6:8;
                for (let i=0;i<n;i++) {
                    const f=clamp((t-.14*row-.025*i)/.40);
                    move('b'+row+'_'+i,-(136+(8-n)*30-(i>=4?12:0))*f*(2-f),0);
                }
            }
        },
        shelf(t) {
            set('spine','transform',`translate(${20*t} ${-30*t}) rotate(${11*t} 408 265)`);
        },
        pairs(t) {
            for (let i=0;i<4;i++) {
                const side=i%2?1:-1;
                const flip=i>=2;
                const x=i%2?398:199;
                const width=flip?Math.abs(Math.cos(Math.PI*t)):1;
                const offset=flip && t<.5?-199*side:0;
                const tilt=side*5*t;
                set('tile'+i,'transform',
                    `translate(${offset+44*side*t} ${(flip?-1:1)*5*t}) rotate(${tilt} ${x} 166) translate(${x} 0) scale(${width} 1) translate(${-x} 0)`);
            }
        },
        slit(t) {
            move('top',0,-38*t);
            move('bottom',0,38*t);
        },
        drawer(t) {
            set('drawer','transform',`translate(${300*.18*t} ${-109*t}) scale(${1-.18*t} 1)`);
        },
        phone(t) {
            set('receiver','transform',`translate(${21*t} ${-38*t}) rotate(${-6*t} 300 100)`);
            set('hold','opacity',1-t);
            set('cord','d',`M${148+21*t} ${132-23*t} Q78 123 79 174`+'q-26 26 0 24q26-2 0-8'.repeat(5)+'Q67 290 120 275');
        },
        stamp(t) {
            const drop=clamp(t/.55);
            move('stamp',0,66*(drop*drop-clamp((t-.55)/.45)));
            set('seal','opacity',clamp((t-.49)*16));
        },
        branch(t) {
            turn('lever',-46+92*t,300,213);
            move('route',294*t,0);
        },
        table(t) {
            set('suggestion','transform',`translate(${42*t} ${157*t}) rotate(${-12+23*t} 268 87)`);
        },
        rain(t) {
            set('rain','transform',`translate(${-14*t} ${38*t})`);
            set('dusk','opacity',.36*t);
        },
        record(t) {
            set('label','transform',`rotate(${142*t} 315 164)`);
            set('shine','transform',`rotate(${36*t} 315 164)`);
        },
        page(t) {
            const x = 225+140*t, y = 265-17*t;
            set('pencil','transform',`translate(${x-339.7} ${y-278.6})`);
            set('underline','d',t===0?'':`M225 265L${x} ${y}`);
        }
    };

    // Only the fragment body for this print is compiled.
    const inks = {
        room: `
            float v = (p.y-218.)/112.;
            float edge = 252.+148.*cos(1.12+.41*t);
            float l = max(252.-202.*v, edge-157.*v);
            float r = 400.+106.*v;
            if (v>=0. && p.x>l && p.x<r) {
                float ray = (p.x-l)/(r-l);
                float glint = exp(-90.*sq(ray-.43-.16*aim));
                return vec4(1.,.84,.47, (.16+.21*glint)*t*(1.-v));
            }
            if (p.x<edge || p.x>400. || p.y<44. || p.y>218.) discard;
            float d = length(p-vec2(329.,131.));
            float halo = (1.-smoothstep(36.,88.,d))*(.17+.16*t);
            float water = step(179.,p.y)*(.5+.5*cos(p.y*1.25+11.*t));
            return vec4(1.,.93,.65,halo+.26*water*t);
        `,
        street: `
            float spread=distance(p,vec2(176.,62.));
            float beam=1.-smoothstep(10.,34.+.40*p.y,abs(p.x-176.-aim*9.));
            return gold(.48*exp(-spread*.022)+t*.34*beam*step(61.,p.y)*step(p.y,277.));
        `,
        listen: `
            if (p.y<129. || p.y>252. || p.x<188. || p.x>414.) discard;
            float sweep=1.-smoothstep(1.,22.,abs(p.x-204.-190.*t-aim*10.));
            return vec4(.53,1.,.87,.4*sweep);
        `,
        tower: `
            vec2 q=p-vec2(205.,44.);
            if(q.x<0. || q.y<0. || q.x>244. || q.y>243.) discard;
            vec2 pane=mod(q,vec2(65.,66.));
            if(pane.x>45. || pane.y>49.) discard;
            float l=1.-smoothstep(0.,8.,abs(pane.x+.35*pane.y-58.*t-7.*aim));
            return gold(l*.38);
        `,
        beat: `
            vec2 q=p-vec2(421.+81.*t,141.-39.*sin(t*3.14159));
            return gold(.65*(1.-smoothstep(1.,5.,abs(length(q)-26.)))*step(q.y,-1.));
        `,
        ticket: `
            vec2 q=p-vec2(307.-42.*t,179.-86.*t);
            if(abs(q.x)>82. || abs(q.y)>45.) discard;
            return gold(.32*(1.-smoothstep(0.,23.,abs(q.x+q.y*.3+69.-138.*t-aim*8.))));
        `,
        stage: `
            float f=clamp((p.y-38.)/239.,0.,1.);
            float centre=mix(298.,187.+217.*t,f);
            if(p.y<38. || p.y>275.) discard;
            return gold(.26*(1.-smoothstep(.1,17.+f*73.,abs(p.x-centre-aim*5.))));
        `,
        lens: `
            vec2 q=p-vec2(425.-143.*t,148.+4.*t);
            if(length(q)>84.) discard;
            return vec4(.88,1.,.94,.31*(1.-smoothstep(0.,17.,abs(q.x+.26*q.y+42.-26.*t-aim*16.))));
        `,
        stand: `
            vec2 q=p-vec2(178.+210.*t,161.-57.*t-42.*sin(t*3.14159));
            if(abs(q.x)>72. || abs(q.y)>57.) discard;
            return gold(.33*max(0.,1.-abs(q.y+51.-106.*t)/15.));
        `,
        snare: `
            vec2 q=(p-vec2(299.,144.))/vec2(1.,.27);
            float wave=abs(length(q)-max(0.,t-.68)*470.);
            return gold(.66*step(.68,t)*(1.-smoothstep(0.,11.,wave)));
        `,
        chair: `
            vec2 q=p-vec2(158.,165.);
            if(length(q)>41.) discard;
            return vec4(.6,1.,.88,.3*(1.-smoothstep(0.,8.,abs(q.x+q.y*.5+24.-48.*t))));
        `,
        count: `
            vec2 q=p-vec2(300.,163.);
            vec2 loc=vec2(.996*q.x-.087*q.y,.087*q.x+.996*q.y);
            if(abs(loc.x)>192.) discard;
            return gold(.26*max(0.,1.-abs(loc.y+75.-148.*t)/21.));
        `,
        shelf: `
            vec2 q=p-vec2(446.+39.*t,164.-21.*t);
            return gold(.26*max(0.,1.-abs(q.x+.18*t*q.y)/19.)*step(abs(q.y),81.));
        `,
        pairs: `
            if(abs(p.y-166.)>122.) discard;
            float x=abs(p.x-300.);
            return gold(t*.27*max(0.,1.-abs(x-94.-37.*t)/64.));
        `,
        slit: `
            vec2 q=p-vec2(300.,165.);
            if(length(q)>89. || abs(q.y)>38.*t) discard;
            return gold(.42*max(0.,1.-abs(q.x+74.-148.*t)/24.));
        `,
        drawer: `
            vec2 q=p-vec2(302.,270.-109.*t);
            return gold(.51*max(0.,1.-abs(q.x+31.-62.*t)/12.)*step(abs(q.y),4.));
        `,
        phone: `
            vec2 q=(p-vec2(300.,222.))/vec2(1.,.64);
            if(length(q)<43. || length(q)>91.) discard;
            return gold(.52*pow(max(0.,cos(atan(q.y,q.x)+2.-4.*t)),12.));
        `,
        stamp: `
            vec2 q=p-vec2(366.,206.);
            if(abs(q.x)>87. || abs(q.y)>23.) discard;
            return vec4(.57,.12,.06,.30*step(.53,t)*fleck(floor(p)));
        `,
        branch: `
            vec2 q=p-vec2(300.,213.);
            float a=1.6057*(t-.5);
            vec2 tip=vec2(102.*sin(a),-102.*cos(a));
            return gold(.67*max(0.,1.-length(q-tip+vec2(5.,6.))/14.));
        `,
        table: `
            vec2 q=p-vec2(268.+42.*t,87.+157.*t);
            if(abs(q.x)>33. || abs(q.y)>24.) discard;
            return gold(.24*max(0.,1.-abs(q.x-23.*t+10.)/14.));
        `,
        rain: `
            if(p.x<137. || p.x>509. || p.y<23. || p.y>260. ||
               abs(p.x-262.)<5. || abs(p.x-390.)<5. || abs(p.y-99.)<5. ||
               (p.x>353. && p.x<436. && p.y>217.)) discard;
            vec2 q = vec2(p.x+.375*p.y-5.*aim,p.y);
            float column = floor(q.x/19.);
            q.y -= t*(61.+79.*fleck(vec2(column,2.)));
            vec2 cell = floor(q/vec2(19.,43.));
            vec2 loc = mod(q,vec2(19.,43.))-vec2(9.5,21.5);
            loc.x += 12.*(fleck(cell)-.5);
            float wet = smoothstep(.06,.75,t+.2-fleck(cell+12.)*.44);
            float dash = (1.-smoothstep(.2,1.3,abs(loc.x)))*(1.-smoothstep(1.,13.,abs(loc.y)));
            float bead = 1.-smoothstep(.7,2.1,length(loc-vec2(0.,6.)));
            return vec4(.86,.97,1.,wet*(.49*dash+.62*bead));
        `,
        record: `
            vec2 d=p-vec2(315.,164.);
            float radius=length(d);
            if(radius<57. || radius>152. || (d.x>85. && d.y>36.)) discard;
            float theta=atan(d.y,d.x)-.68*t-.14*aim;
            float streak=pow(abs(cos(theta)),30.);
            float grooves=.5+.5*cos(radius*1.257);
            return vec4(.68,.94,.85,streak*(.10+.22*grooves));
        `,
        page: `
            float x=p.x-225.;
            float y=p.y-265.+.12143*x;
            if(x<0. || x>140.*t || abs(y)>6.) discard;
            float grain=fleck(floor(p));
            float ink = (1.-smoothstep(1.,3.5,abs(y+.6*sin(x*.1))))*(.42+.58*grain);
            return vec4(.47,.10,.045,ink);
        `
    };

    function makeRenderer() {
        const gl = canvas.getContext('webgl', {
            alpha:true, antialias:false, depth:false, premultipliedAlpha:false, powerPreference:'low-power'
        });
        if (!gl || gl.isContextLost()) return null;
        const program = gl.createProgram();
        function attach(type, source) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader,source);
            gl.compileShader(shader);
            gl.attachShader(program,shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER, `
            attribute vec2 xy;
            varying vec2 coord;
            void main(){
                coord=vec2(300.,165.)+xy*vec2(300.,-165.);
                gl_Position=vec4(xy,0.,1.);
            }`);
        attach(gl.FRAGMENT_SHADER, `
            precision mediump float;
            varying vec2 coord;
            uniform float t, aim;
            float sq(float a){return a*a;}
            float fleck(vec2 v){
                vec2 p=fract(v*vec2(.1031,.0973));
                p+=dot(p,p.yx+9.33);
                return fract(p.x*p.y);
            }
            vec4 gold(float alpha){return vec4(1.,.90,.59,alpha);}
            vec4 ink(vec2 p){${inks[kind]}}
            void main(){gl_FragColor=ink(coord);}`);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
            gl.deleteProgram(program);
            return null;
        }
        const xy=gl.getAttribLocation(program,'xy');
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(xy);
        gl.vertexAttribPointer(xy,2,gl.FLOAT,false,0,0);
        const phase=gl.getUniformLocation(program,'t');
        const aim=gl.getUniformLocation(program,'aim');
        return (amount,width,height) => {
            if (canvas.width!==width || canvas.height!==height) {
                canvas.width=width; canvas.height=height;
                gl.viewport(0,0,width,height);
            }
            gl.useProgram(program);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform1f(phase,amount);
            gl.uniform1f(aim,pointer);
            gl.drawArrays(gl.TRIANGLES,0,3);
            canvas.hidden=false;
        };
    }

    const programs = new Map();
    let off = false, lost = false, position = 0, frame = 0, delay = 0;
    const animate = () => !off && !reduced.matches && !forced.matches;

    function paint(value) {
        position = value;
        poses[kind](value);
        if (!animate() || lost) return;
        try {
            if (!programs.has(kind)) programs.set(kind, makeRenderer());
            const render = programs.get(kind);
            if (render) render(value,active.width,active.height);
        } catch {
            canvas.hidden = true;
            programs.set(kind,null);
        }
    }
    function label(item, end) {
        item.button.firstElementChild.setAttribute('aria-hidden',String(end));
        item.button.lastElementChild.setAttribute('aria-hidden',String(!end));
        item.button.classList.toggle('back', end);
    }
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries=>{
        for (const entry of entries) {
            if (active && entry.target === active.art && !entry.isIntersecting) clear();
        }
    }) : null;
    function clear() {
        clearTimeout(delay);
        cancelAnimationFrame(frame);
        if (!active) return;
        observer?.unobserve(active.art);
        poses[kind](0);
        label(active,false);
        canvas.hidden = true;
        active = null;
        position = 0;
    }
    function play(item, forward, temporary) {
        clearTimeout(delay);
        if (document.hidden || forced.matches) return;
        if (active !== item) {
            clear();
            active = item;
            kind = item.kind;
            parts = item.parts;
            observer?.observe(item.art);
            if (animate()) item.art.append(canvas);
        }
        item.temporary = temporary;
        item.forward = forward;
        label(item,forward);
        cancelAnimationFrame(frame);
        if (!animate()) {
            if (forward) paint(1);
            else clear();
            return;
        }
        const size = item.art.getBoundingClientRect();
        item.width = Math.round(Math.min(900, size.width*Math.min(2,devicePixelRatio || 1)));
        item.height = Math.round(item.width*.55);
        const start = performance.now(), from = position, to = Number(forward);
        const duration = (forward ? (['count','stamp','snare'].includes(kind)?880:650) : 360) * Math.abs(to-from);
        function tick(now) {
            const t = duration ? clamp((now-start)/duration) : 1;
            if (t === 1 && !forward) {clear();return;}
            paint(from+(to-from)*t*t*(3-2*t));
            if (t<1) frame = requestAnimationFrame(tick);
        }
        frame = requestAnimationFrame(tick);
    }

    for (const view of root.querySelectorAll('.vignette')) {
        const button = view.querySelector('button');
        const art = view.querySelector('.cover-art');
        const item = {button,art,kind:view.dataset.scene,
            parts:Object.fromEntries([...art.querySelectorAll('[data-part]')].map(el=>[el.dataset.part,el]))};
        // Dwell briefly so the page stays quiet when crossing it or scrolling.
        button.addEventListener('pointerenter',e=>{
            if (e.pointerType!=='mouse' || !animate() || (item===active && item.forward)) return;
            clearTimeout(delay);
            delay = setTimeout(()=>play(item,true,true),115);
        });
        button.addEventListener('pointerleave',e=>{
            if (e.pointerType!=='mouse') return;
            clearTimeout(delay);
            if (item===active && item.temporary && item.forward) play(item,false,true);
        });
        button.addEventListener('click',()=>{
            const showing = item===active && item.forward;
            play(item,!showing,false);
        });
        // Match the first frame on the individual article before any interaction.
        kind = item.kind;
        parts = item.parts;
        poses[kind](0);
        button.hidden = false;
    }
    canvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault();
        programs.clear();
        lost = true;
        canvas.hidden = true;
    });
    canvas.addEventListener('webglcontextrestored',()=>{
        lost = false;
        if (active) paint(position);
    });
    document.addEventListener('keydown',e=>{if(e.key==='Escape')clear();});
    document.addEventListener('click',e=>{if(!e.target.closest('.sample'))clear();});
    document.addEventListener('visibilitychange',clear);
    addEventListener('pagehide',clear);
    addEventListener('scroll',()=>{
        clearTimeout(delay);
        if (!observer && active) {
            const rect = active.art.getBoundingClientRect();
            if (rect.bottom<=0 || rect.top>=innerHeight) clear();
        }
    },{passive:true});
    function preferences() {
        clear();
        mode.hidden = reduced.matches;
        mode.setAttribute('aria-pressed',String(animate()));
        mode.textContent = animate()?'Motion on':'Motion off';
        hint.textContent = (fine.matches && animate()?'Hover or tap':'Select') + ' an illustration to try it. ';
        hint.append(document.createElement('br'),'Choose a title to read.');
        guide.hidden = forced.matches;
    }
    mode.addEventListener('click',()=>{off=!off;preferences();});
    for (const query of [reduced,forced,fine]) query.addEventListener?.('change',preferences);
    preferences();
})();
