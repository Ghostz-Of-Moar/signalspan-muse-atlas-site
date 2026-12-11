// Both writing exercises use temporary state in the open page.
function select(root, name, value) {
    const input = root.querySelector('input[name="' + name + '"][value="' + value + '"]');
    input.checked = true;
}
function selected(root, name) {
    return root.querySelector('input[name="' + name + '"]:checked').value;
}
function action(root, name) {
    return root.querySelector('[data-action="' + name + '"]');
}
function showEditor(root) {
    root.querySelector('[data-fallback]').hidden = true;
    root.querySelector('[data-editor]').hidden = false;
}

function startFlow(root) {
    const call = root.querySelector('#word-call');
    const answer = root.querySelector('#word-answer');
    const listing = root.querySelector('[data-flow-lines]');
    const restore = action(root, 'draft');
    const empty = root.querySelector('[data-empty]');
    const status = root.querySelector('[data-flow-status]');
    const statusMessages = JSON.parse(status.dataset.flowStatus);
    const snapshot = () => ({call:call.value, answer:answer.value, join:selected(root,'join')});
    const example = snapshot();
    let draft;
    let isDraft = false;
    let editAnnouncement;

    function render() {
        const lines = field => field.value.split(/\r?\n/).filter(line => line.trim());
        const calls = lines(call), answers = lines(answer);
        const fragment = document.createDocumentFragment();
        function add(line, field, voice) {
            const row = document.createElement('li');
            row.dataset.voice = voice;
            const role = document.createElement('span');
            role.textContent = field.labels[0].textContent;
            const words = document.createElement('span');
            words.dir = 'auto';
            words.textContent = line;
            row.append(role,words);
            fragment.append(row);
        }
        if (selected(root, 'join') === 'alternate') {
            for (let i = 0; i < Math.max(calls.length, answers.length); i++) {
                if (i < calls.length) add(calls[i], call, 'call');
                if (i < answers.length) add(answers[i], answer, 'answer');
            }
        } else {
            calls.forEach(line => add(line, call, 'call'));
            answers.forEach(line => add(line, answer, 'answer'));
        }
        empty.hidden = Boolean(fragment.childElementCount);
        listing.replaceChildren(fragment);
        restore.hidden = !draft;
    }
    function announce(message) {
        clearTimeout(editAnnouncement);
        status.textContent = message;
    }
    function display(state, own, message) {
        call.value = state.call;
        answer.value = state.answer;
        select(root, 'join', state.join);
        isDraft = own;
        render();
        announce(message);
    }
    for (const field of [call, answer]) {
        field.addEventListener('input', () => {
            isDraft = true;
            draft = snapshot();
            render();
            clearTimeout(editAnnouncement);
            editAnnouncement = setTimeout(() => {
                status.textContent = empty.hidden ? statusMessages.edited : empty.textContent;
            }, 350);
        });
    }
    root.addEventListener('change', event => {
        if (event.target.name === 'join') {
            if (isDraft) draft = snapshot();
            render();
            announce(empty.hidden ? statusMessages[event.target.value] : empty.textContent);
        }
    });
    action(root,'example').addEventListener('click', () => display(example, false, statusMessages.example));
    restore.addEventListener('click', () => display(draft, true, statusMessages.restored));
    render();
    showEditor(root);
}

let soundTools;
function loadSoundTools() {
    if (!soundTools) {
        soundTools = Promise.all([
            import('./chant-engine.js'),
            fetch('/assets/identity/chant-pronunciations.txt', {credentials:'omit'})
                .then(response => {
                    if (!response.ok) throw new Error('Dictionary unavailable');
                    return response.text();
                })
        ]).then(([engine, data]) => {
            const dictionary = new Map();
            for (const row of data.split('\n')) {
                const space = row.indexOf(' ');
                if (space > 0) dictionary.set(row.slice(0, space), row.slice(space+1));
            }
            if (!dictionary.has('river')) throw new Error('Dictionary incomplete');
            return {make:engine.makeSoundChant, lookup:key => dictionary.get(key)};
        }).catch(error => {soundTools = undefined; throw error;});
    }
    return soundTools;
}

function startChant(root) {
    const field = root.querySelector('#word-chant');
    const cue = root.querySelector('[data-cue]');
    const message = root.querySelector('[data-message]');
    const keep = root.querySelector('[data-keep]');
    const credit = root.querySelector('[data-credit]');
    const restore = action(root, 'own-line');
    const retry = action(root, 'retry');
    const labels = JSON.parse(message.dataset.labels);
    const snapshot = () => ({
        line:field.value, mode:selected(root,'chant-mode'), keep:selected(root,'chant-keep'), echo:selected(root,'chant-echo')
    });
    const example = snapshot();
    let draft;
    let isDraft = false;
    let engine;
    let sequence = 0;

    function status(key, word = '') {
        cue.textContent = '';
        message.textContent = (labels[key] || labels.bounds).replace('{word}', () => word);
    }
    async function render() {
        const current = ++sequence;
        const state = snapshot();
        const sounds = state.mode === 'sounds';
        // Match words, including accents and apostrophes, without putting input in a URL.
        const words = state.line.normalize('NFC').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’]+[\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu) || [];
        if (sounds) cue.lang = 'en';
        else cue.removeAttribute('lang');
        keep.hidden = !sounds;
        credit.hidden = !sounds;
        if (document.activeElement === retry) field.focus();
        retry.hidden = true;
        restore.hidden = !draft;
        if (!words.length) return status('empty');
        if (words.length > 64) return status('limit');
        // Keep the writer’s spelling and punctuation when working in whole words.
        let tokens = state.line.trim().split(/\s+/u).filter(part => /[\p{L}\p{N}]/u.test(part));
        if (sounds) {
            if (!engine) {
                status('loading');
                try {
                    engine = await loadSoundTools();
                } catch {
                    if (current === sequence) {
                        status('unavailable');
                        retry.hidden = false;
                    }
                    return;
                }
                if (current !== sequence) return;
            }
            const result = engine.make(words, engine.lookup, Number(state.keep));
            if (result.error) return status(result.error === 'keep' ? 'tooFew' : result.error, result.word);
            tokens = result.tokens;
        }
        const lines = [sounds ? tokens.join(' ') : state.line.trim()];
        for (let size = Math.min(Number(state.echo), tokens.length); size > 0; size--) {
            lines.push(tokens.slice(-size).join(' '));
        }
        cue.textContent = lines.join('\n');
        message.textContent = '';
    }
    function display(state, own) {
        field.value = state.line;
        select(root,'chant-mode',state.mode);
        select(root,'chant-keep',state.keep);
        select(root,'chant-echo',state.echo);
        isDraft = own;
        render();
    }
    field.addEventListener('input', () => {
        isDraft = true;
        draft = snapshot();
        render();
    });
    root.addEventListener('change', event => {
        if (event.target.type === 'radio') {
            if (isDraft) draft = snapshot();
            render();
        }
    });
    action(root,'words-example').addEventListener('click', () => display(example, false));
    action(root,'sound-example').addEventListener('click', () =>
        display({line:'Morning keeps the river bright', mode:'sounds', keep:'2', echo:'1'}, false));
    restore.addEventListener('click', () => display(draft, true));
    retry.addEventListener('click', render);
    render();
    showEditor(root);
}

for (const root of document.querySelectorAll('[data-studio]')) {
    if (root.dataset.studio === 'flowchart') startFlow(root);
    else if (root.dataset.studio === 'chant') startChant(root);
}
