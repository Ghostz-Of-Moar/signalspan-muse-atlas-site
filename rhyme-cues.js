/* Local ear training. Only pitch numbers and times reach Web Audio. */
(() => {
    'use strict';
    const Context=window.AudioContext||window.webkitAudioContext;
    const language=document.documentElement.lang.split('-')[0];
    const [name,on,off,unavailable,hint]=({
        en:['Sound effects','Sound on','Sound off','Sound unavailable','A tone for each rhyme group or lyric line.'],
        es:['Efectos de sonido','Con sonido','Sin sonido','Sonido no disponible','Un tono por grupo de rimas o verso.'],
        fr:['Effets sonores','Son activé','Son coupé','Son indisponible','Une note par groupe de rimes ou par vers.']
    })[language]||['Sound effects','Sound on','Sound off','Sound unavailable','A tone for each rhyme group or lyric line.'];
    const pitches=[293.66,440,349.23,523.25];
    let context,enabled=false,failed=!Context,idle;
    const tracks=new Map();
    function update(button){
        button.setAttribute('aria-pressed',String(enabled));
        button.textContent=failed?unavailable:enabled?on:off;
        button.setAttribute('aria-label',failed?unavailable:name);
        button.title=failed?unavailable:hint;
        button.disabled=failed;
    }
    function sync(){
        document.querySelectorAll('button.rhyme-fx').forEach(update);
        document.dispatchEvent(new Event('rhyme-fx-change'));
    }
    function control(){
        const b=document.createElement('button');
        b.type='button';b.className='rhyme-fx';
        update(b);b.addEventListener('click',toggle);
        return b;
    }
    function sleep(){
        clearTimeout(idle);
        if(context&&!tracks.size)idle=setTimeout(()=>{
            if(context?.state==='running'&&!tracks.size)context.suspend().catch(()=>{});
        },900);
    }
    function stop(key){
        const track=tracks.get(key);
        if(!track)return;
        clearTimeout(track.timer);tracks.delete(key);
        const bus=track.bus;
        if(bus){
            const now=context.currentTime;
            bus.gain.setTargetAtTime(0,now,.003);
            setTimeout(()=>bus.disconnect(),24);
        }
        sleep();
    }
    function silence(){for(const key of tracks.keys())stop(key)}
    function fail(){
        failed=true;enabled=false;silence();sync();
    }
    function wake(){
        if(!context||context.state==='closed')context=new Context({latencyHint:'interactive'});
        clearTimeout(idle);
        if(context.state!=='running')context.resume().catch(fail);
    }
    function toggle(){
        enabled=!enabled;
        if(!enabled)silence();
        else{
            try{wake()}catch{fail();return}
        }
        sync();
        if(enabled&&!tracks.size)play('check',[[0,0,.11]]);
    }
    // A short wooden attack and a softer ringing body. No samples or microphone.
    function tap(bus,when,pitch,seconds,voices){
        const hz=pitches[pitch%pitches.length];
        const level=.115/voices;
        for(const [ratio,volume,duration] of [[1,level,seconds],[2.76,level*.32,.038]]){
            const osc=context.createOscillator(),env=context.createGain();
            osc.frequency.value=hz*ratio;
            env.gain.setValueAtTime(0,when);
            env.gain.linearRampToValueAtTime(volume,when+.004);
            env.gain.exponentialRampToValueAtTime(.00005,when+duration);
            osc.connect(env);env.connect(bus);
            osc.onended=()=>{osc.disconnect();env.disconnect()};
            osc.start(when);osc.stop(when+duration+.003);
        }
    }
    // Offsets are milliseconds from the visual start. A short lookahead lets
    // the audio clock keep the rhythm between frames without queuing a song.
    function play(key,notes,origin=performance.now()){
        stop(key);
        if(!enabled||!notes.length||document.hidden)return;
        if(key==='preview'&&tracks.has('grid'))return;
        if(key!=='check')stop('check');
        if(key==='grid')stop('preview');
        notes.sort((a,b)=>a[0]-b[0]);
        const voices=new Map();
        for(const [ms] of notes)voices.set(ms,(voices.get(ms)||0)+1);
        const track={};
        tracks.set(key,track);
        let index=0;
        function queue(){
            if(tracks.get(key)!==track)return;
            try{
                const elapsed=performance.now()-origin;
                if(context.state!=='running'){
                    if(elapsed>600){fail();return}
                    track.timer=setTimeout(queue,16);return;
                }
                if(!track.bus){
                    track.bus=context.createGain();
                    track.bus.connect(context.destination);
                }
                const now=context.currentTime;
                while(index<notes.length&&notes[index][0]<=elapsed+100){
                    const [at,pitch,seconds]=notes[index++];
                    if(at<elapsed-75)continue;
                    tap(track.bus,now+Math.max(.003,(at-elapsed)/1000),pitch,seconds,voices.get(at));
                }
                if(index===notes.length){
                    track.timer=setTimeout(()=>{if(tracks.get(key)===track)stop(key)},Math.max(0,notes.at(-1)[0]-elapsed)+310);
                }else track.timer=setTimeout(queue,Math.max(22,notes[index][0]-elapsed-80));
            }catch{fail()}
        }
        try{wake();queue()}catch{fail()}
    }
    function preview(marks,duration,origin){
        if(!enabled)return;
        const score=[];
        marks.forEach((m,i)=>{
            const group='ABC'.indexOf(m.dataset.tone);
            if(group>=0)score.push([(i+.1)/marks.length*duration,group,.16]);
        });
        play('preview',score,origin);
    }
    document.addEventListener('visibilitychange',()=>{if(document.hidden)silence()});
    addEventListener('pagehide',silence);
    window.RhymeCues=Object.freeze({control,preview,play,stop,get enabled(){return enabled}});
    document.querySelector('.trace-mode')?.after(control());
})();
