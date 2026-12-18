// The existing shape demo owns the line order. Only the margin is rendered in WebGL.
(() => {
    const sheet = document.querySelector('.score');
    if (!sheet) return;
    const canvas = sheet.querySelector('canvas');
    const list = sheet.querySelector('ol');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const forced = matchMedia('(forced-colors: active)');
    const status = sheet.querySelector('[role=status]');
    const readings = {
        AABB: 'Two pairs. The verse ends on “know”.',
        ABAB: 'The rhymes alternate. “Before” now comes between “go” and “know”.',
        ABBA: 'The outer lines rhyme. The last image is the warmth of his hands.'
    };
    // Preserve the original refusal for AAAA. It leaves the previous order intact.
    sheet.querySelector('fieldset').addEventListener('click', e => {
        const key = e.target.closest('button')?.dataset.shape;
        if (!readings[key]) return;
        status.textContent = readings[key];
        draw(true);
    });

    let gl, program, frame, visible = false;
    const vertex = 'attribute vec2 point; void main(){gl_Position=vec4(point,0.,1.);}';
    // Two half ellipses through the measured letter centres. The gap at a crossing
    // keeps each pair distinct even when the two strokes have similar luminance.
    const fragment = `
        precision highp float;
        uniform vec2 size, pixels;
        uniform vec4 ends;
        uniform float progress;
        vec2 stroke(vec2 p, vec2 pair) {
            float radius = max(1.,(pair.y-pair.x)*.5);
            vec2 q = vec2(size.x-4.-p.x,p.y-pair.x-radius);
            vec2 r = vec2(min(size.x-7.,size.x*.24 + radius*.28),radius);
            vec2 n = q/r;
            float d = abs(length(n)-1.)/max(.0001,length(normalize(n)/r));
            float along = atan(n.y,max(.0001,n.x))/3.141593+.5;
            float dotDist = length(vec2(q.x,abs(q.y)-radius));
            float width = .78+1.2*(1.-smoothstep(0.,.14,abs(along-progress)));
            float ink = (1.-smoothstep(width-.55,width+.55,d))*step(0.,q.x);
            ink = max(ink,1.-smoothstep(2.,3.,dotDist));
            return vec2(ink*step(along,progress),d);
        }
        void main() {
            vec2 p=vec2(gl_FragCoord.x,pixels.y-gl_FragCoord.y)*size/pixels;
            vec2 a=stroke(p,ends.xy), b=stroke(p,ends.zw);
            float lower=b.x*smoothstep(2.,4.,a.y);
            gl_FragColor=vec4(mix(vec3(.557,.882,.839),vec3(.961,.761,.502),a.x),max(a.x,lower));
        }`;
    function initialize() {
        gl = canvas.getContext('webgl', {alpha:true, premultipliedAlpha:false, depth:false, antialias:false});
        if (!gl || gl.isContextLost()) return false;
        program = gl.createProgram();
        for (const [kind,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
            const shader = gl.createShader(kind);
            gl.shaderSource(shader,source);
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
        const index = gl.getAttribLocation(program,'point');
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(index);
        gl.vertexAttribPointer(index,2,gl.FLOAT,false,0,0);
        return true;
    }
    function draw(animate=false) {
        cancelAnimationFrame(frame);
        if (!visible || document.hidden || forced.matches) {
            canvas.hidden = true;
            return;
        }
        try {
            if (!program && !initialize()) return;
            canvas.hidden = false;
            const box = canvas.getBoundingClientRect();
            const scale = Math.min(devicePixelRatio,2);
            canvas.width = Math.round(box.width*scale);
            canvas.height = Math.min(4096,Math.round(box.height*scale));
            gl.viewport(0,0,canvas.width,canvas.height);
            const uniform = name => gl.getUniformLocation(program,name);
            gl.uniform2f(uniform('size'),box.width,box.height);
            gl.uniform2f(uniform('pixels'),canvas.width,canvas.height);
            const ys = ['A','B'].flatMap(letter =>
                [...list.querySelectorAll('[data-r="'+letter+'"]')].map(mark => {
                    const r=mark.getBoundingClientRect();
                    return r.top-box.top+r.height/2;
                }));
            gl.uniform4fv(uniform('ends'),ys);
            const start = performance.now(), progress = uniform('progress');
            function paint(t) {
                const u = animate && !still.matches ? Math.min(1,Math.max(0,(t-start)/360)) : 1;
                gl.uniform1f(progress,1-(1-u)**2);
                gl.drawArrays(gl.TRIANGLES,0,3);
                if (u<1) frame=requestAnimationFrame(paint);
            }
            paint(start);
        } catch {
            canvas.hidden = true;
        }
    }
    canvas.addEventListener('webglcontextlost', e => {
        e.preventDefault();
        cancelAnimationFrame(frame);
        program = null;
        canvas.hidden = true;
    });
    canvas.addEventListener('webglcontextrestored',()=>draw());
    for (const query of [still,forced]) query.addEventListener?.('change',()=>draw());
    document.addEventListener('visibilitychange',()=>draw());
    if ('ResizeObserver' in window) new ResizeObserver(()=>draw()).observe(list);
    else window.addEventListener('resize',()=>draw());
    if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entry])=>{
            visible = entry.isIntersecting;
            draw();
        }).observe(list);
    } else { visible=true; draw(); }
})();
