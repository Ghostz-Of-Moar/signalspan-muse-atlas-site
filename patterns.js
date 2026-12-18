(() => {
    "use strict";
    const studio = document.querySelector(".pattern-studio");
    if (!studio) return;
    const find = selector => studio.querySelector(selector);
    const {examples, labels} = JSON.parse(find("[data-patterns]").textContent);
    const engine = globalThis.VerseEngine;
    const select = find("select");
    const list = find("ol");
    const title = find("h2");
    const note = find(".pattern-note");
    const edit = find("[data-edit]");
    const draft = find("[data-draft]");
    const editor = find("#pattern-editor");
    const input = find("textarea");
    const choices = [...studio.querySelectorAll("[data-preset]")];
    const margin = connect(find("canvas"), list);
    let current = examples[0], saved = null, revision = 0;

    function display(lines, code, message, trace) {
        const fragment = document.createDocumentFragment();
        lines.forEach((line, index) => {
            const li = document.createElement("li");
            const text = document.createElement("span");
            const end = document.createElement("em");
            const mark = document.createElement("b");
            const word = line.match(/\p{L}[\p{L}\p{M}]*(?:['’]\p{L}[\p{L}\p{M}]*)*(?=[^\p{L}\p{M}]*$)/u);
            if (word) {
                end.textContent = word[0];
                text.append(line.slice(0, word.index), end, line.slice(word.index + word[0].length));
            } else text.textContent = line;
            li.dataset.sound = mark.textContent = code[index];
            li.append(text, mark);
            fragment.append(li);
        });
        list.classList.toggle("long", lines.length > 5);
        list.classList.toggle("chain", code === "ABABCBCDC");
        list.replaceChildren(fragment);
        note.textContent = message;
        margin(trace);
    }

    function selected(slug) {
        select.value = slug;
        for (const button of choices) button.setAttribute("aria-pressed", String(slug === button.dataset.preset));
    }

    function editing(open) {
        editor.hidden = !open;
        edit.setAttribute("aria-expanded", String(open));
        edit.textContent = open ? labels[17] : labels[2];
    }

    function choose(slug, trace = true) {
        const preset = examples.find(item => item.slug === slug);
        if (!preset) return;
        revision++;
        current = preset;
        editing(false);
        selected(slug);
        title.textContent = preset.title;
        draft.hidden = saved === null;
        display(preset.lines, preset.code, preset.note + (preset.code.includes("X") ? " " + labels[7] : ""), trace);
    }

    async function analyze() {
        const token = ++revision;
        const lines = input.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        const last = lines.map(line => engine.tokenize(line)[0].at(-1));
        if (!lines.length || lines.length > 9 || last.some(word => !word)) {
            display([], "", labels[9], false);
            return;
        }
        try {
            const dictionary = await engine.dictionary();
            if (token !== revision) return;
            const soundOf = word => {
                const phones = dictionary.get(word.key);
                return phones && engine.stressedEnding(phones)?.join(" ");
            };
            const tails = last.map(soundOf);
            // Keep the ink of surviving pairs as the writer changes other lines.
            // Only reserve a letter for a sound that still occurs twice.
            const letters = new Map();
            saved.source.lines.forEach((line, i) => {
                const sound = soundOf(engine.tokenize(line)[0].at(-1));
                const letter = saved.source.code[i];
                if (sound && letter !== "X" && tails.indexOf(sound) !== tails.lastIndexOf(sound))
                    letters.set(sound, letter);
            });
            const available = [..."ABCD"].filter(letter => ![...letters.values()].includes(letter));
            const code = tails.map(sound => {
                if (!sound) return "?";
                if (tails.indexOf(sound) === tails.lastIndexOf(sound)) return "X";
                if (!letters.has(sound)) letters.set(sound, available.shift());
                return letters.get(sound);
            }).join("");
            display(lines, code, labels[16] + " · " + code + ". " + labels[10], false);
        } catch {
            if (token === revision) display(lines, "?".repeat(lines.length), labels[11], false);
        }
    }
    function own() {
        saved = {text:input.value, source:current};
        title.textContent = labels[3];
        selected("");
        draft.hidden = true;
        note.textContent = labels[8];
        analyze();
    }
    function openDraft(draft) {
        current = draft.source;
        input.value = draft.text;
        editing(true);
        own();
        input.focus();
    }
    input.addEventListener("input", own);
    draft.addEventListener("click", () => openDraft(saved));
    edit.addEventListener("click", () => {
        if (!editor.hidden) editing(false);
        else if (saved !== null && !select.value) openDraft(saved);
        else {
            editing(true);
            input.value = current.lines.join("\n");
            input.focus();
            engine.dictionary().catch(() => {}); // Retry on the next edit.
        }
    });
    choices.forEach(button => button.addEventListener("click", () => choose(button.dataset.preset)));
    select.addEventListener("change", () => choose(select.value));
    function follow(hash) {
        if (!hash.startsWith("#pattern-")) return;
        const slug = hash.slice(9);
        if (!examples.some(item => item.slug === slug)) return;
        choose(slug, false);
        title.focus({preventScroll:true});
        studio.scrollIntoView();
    }
    window.addEventListener("hashchange", () => follow(location.hash));
    document.addEventListener("click", e => {
        const link = e.target.closest(".try-pattern");
        if (link && link.hash === location.hash && !e.metaKey && !e.ctrlKey) follow(link.hash);
    });
    const placeholder = new Option(labels[3], "");
    placeholder.hidden = placeholder.disabled = true;
    select.prepend(placeholder);
    select.value = current.slug;
    find("[data-choices]").hidden = false;
    edit.hidden = !engine;
    document.querySelector("[data-static-patterns]").hidden = true;
    follow(location.hash);

    // Draw only in the outer margin. Each path joins consecutive occurrences
    // of the same letter. The vertex shader fits it to the rendered baselines.
    function connect(canvas, rows) {
        const reduce = matchMedia("(prefers-reduced-motion: reduce)");
        const forced = matchMedia("(forced-colors: active)");
        let visible = false, gl, program, frame, uniforms, geometry = "", lost = false;
        const vertex = `
            attribute vec2 strip;
            uniform vec2 size, ends;
            uniform float reach;
            varying vec2 uv;
            void main() {
                float angle = strip.x * 3.14159265;
                float radius = (ends.y - ends.x) * .5;
                vec2 p = vec2(3. + reach*sin(angle), ends.x + radius*(1.-cos(angle)));
                vec2 normal = normalize(vec2(-radius*sin(angle), reach*cos(angle)));
                p += normal * strip.y * 2.7;
                gl_Position = vec4(p/size * vec2(2.,-2.) + vec2(-1.,1.),0.,1.);
                uv = strip;
            }`;
        const fragment = `
            precision mediump float;
            uniform vec3 ink;
            uniform float progress;
            varying vec2 uv;
            void main() {
                if (uv.x > progress) discard;
                float tip = progress < 1. ? smoothstep(progress-.17, progress, uv.x) : 0.;
                float weight = .26 + .12*sin(uv.x*3.14159) + .36*tip;
                gl_FragColor = vec4(mix(ink,vec3(1.),tip*.48),1.-smoothstep(weight-.18,weight+.18,abs(uv.y)));
            }`;
        function setup() {
            gl = canvas.getContext("webgl",{alpha:true,premultipliedAlpha:false,depth:false,antialias:false});
            if (!gl || gl.isContextLost()) return false;
            program = gl.createProgram();
            for (const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
                const shader = gl.createShader(type);
                gl.shaderSource(shader,code);
                gl.compileShader(shader);
                gl.attachShader(program,shader);
                gl.deleteShader(shader);
            }
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
                gl.deleteProgram(program);
                program = null;
                return false;
            }
            gl.useProgram(program);
            uniforms = Object.fromEntries(["size","ends","reach","ink","progress"].map(name=>[name,gl.getUniformLocation(program,name)]));
            const strip = [];
            for (let i=0; i<=96; i++) strip.push(i/96,-1,i/96,1);
            const index = gl.getAttribLocation(program,"strip");
            gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
            gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(strip),gl.STATIC_DRAW);
            gl.enableVertexAttribArray(index);
            gl.vertexAttribPointer(index,2,gl.FLOAT,false,0,0);
            return true;
        }
        function stop() {
            cancelAnimationFrame(frame);
            canvas.hidden = true;
            geometry = "";
        }
        function redraw(trace=false, resize=false) {
            if (!visible || forced.matches || lost || document.hidden || !rows.children.length) return stop();
            try {
                const anchors = new Map(), links = [];
                const top = rows.getBoundingClientRect().top;
                for (const item of rows.children) {
                    const key = item.dataset.sound;
                    if (!"ABCD".includes(key)) continue;
                    const mark = item.querySelector("b");
                    const box = mark.getBoundingClientRect();
                    const y = box.top-top+box.height/2;
                    if (anchors.has(key)) {
                        const rgb = getComputedStyle(mark).color.match(/[\d.]+/g).slice(0,3).map(x=>x/255);
                        links.push([anchors.get(key),y,rgb,key]);
                    }
                    anchors.set(key,y);
                }
                if (!links.length) return stop();
                if (!program && !setup()) return stop();
                canvas.hidden = false;
                const {width,height} = canvas.getBoundingClientRect();
                const scale = Math.min(2,devicePixelRatio);
                const id = JSON.stringify([links,width,height,scale]);
                if (resize && geometry===id) return;
                geometry=id;
                cancelAnimationFrame(frame);
                canvas.width = Math.ceil(width*scale);
                canvas.height = Math.min(4096,Math.ceil(height*scale));
                gl.viewport(0,0,canvas.width,canvas.height);
                gl.uniform2f(uniforms.size,width,height);
                const start = performance.now();
                function paint(now) {
                    const t = trace && !reduce.matches ? Math.min(1,Math.max(0,(now-start)/360)) : 1;
                    gl.clear(gl.COLOR_BUFFER_BIT);
                    gl.uniform1f(uniforms.progress,1-(1-t)**2);
                    for (const [from,to,rgb,key] of links) {
                        const lane = Math.min(.92,.32+.62*(to-from)/height+.055*"ABCD".indexOf(key));
                        gl.uniform1f(uniforms.reach,(width-6)*lane);
                        gl.uniform2f(uniforms.ends,from,to);
                        gl.uniform3fv(uniforms.ink,rgb);
                        gl.drawArrays(gl.TRIANGLE_STRIP,0,194);
                    }
                    if (t<1) frame=requestAnimationFrame(paint);
                }
                paint(start);
            } catch { stop(); }
        }
        canvas.addEventListener("webglcontextlost",e=>{ e.preventDefault(); lost=true; program=null; stop(); });
        canvas.addEventListener("webglcontextrestored",()=>{lost=false; redraw();});
        for (const query of [reduce,forced]) query.addEventListener?.("change",()=>redraw());
        document.addEventListener("visibilitychange",()=>redraw());
        if ("ResizeObserver" in window) new ResizeObserver(()=>redraw(false,true)).observe(rows);
        else window.addEventListener("resize",()=>redraw());
        if ("IntersectionObserver" in window) {
            new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; redraw();}).observe(rows);
        } else { visible=true; redraw(); }
        return redraw;
    }
})();
