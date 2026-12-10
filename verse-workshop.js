(() => {
    "use strict";
    const workshop = document.querySelector("[data-workshop]");
    if (!workshop || !globalThis.VerseEngine) return;
    const {labels, methods} = JSON.parse(workshop.querySelector("[data-workshop-config]").textContent);
    const {tokenize, parseDictionary, compare} = globalThis.VerseEngine;
    const input = workshop.querySelector("#verse-input");
    const sample = input.defaultValue;
    const restore = workshop.querySelector("[data-restore]");
    const guided = new Map();
    const panes = [];
    let draft = null;
    let dictionary = null;
    let dictionaryState = "idle";
    let active = false;
    let raw = [];
    let lines = [];
    let problem = "";

    function element(tag, text, css) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (css) node.className = css;
        return node;
    }

    // The published directory is also the source of the exercise names and instructions.
    for (const category of document.querySelectorAll("[data-rhyme-group]")) {
        const group = element("optgroup");
        group.label = labels.guided + " · " + category.querySelector("h3").textContent.trim();
        for (const item of category.querySelectorAll("[data-rhyme-method]")) {
            const id = "guide/" + item.dataset.rhymeMethod;
            const name = item.querySelector("h4").textContent.trim();
            guided.set(id, item.querySelector("p:last-of-type").textContent.trim());
            group.append(new Option(name, id));
            const use = element("button", labels.fromDirectory, "verse-use-method");
            use.type = "button";
            use.setAttribute("aria-label", labels.fromDirectory + " · " + name);
            use.addEventListener("click", () => {
                const second = panes[1];
                second.select.value = id;
                second.render();
                second.select.focus();
            });
            item.append(use);
        }
        for (const select of workshop.querySelectorAll("select")) select.append(group.cloneNode(true));
    }

    function parseInput() {
        input.lang = input.value === sample ? "en" : document.documentElement.lang;
        for (const node of workshop.querySelectorAll("[data-poem]")) node.lang = input.lang;
        raw = input.value.split("\n");
        lines = [];
        problem = "";
        if (raw.length > 40 || input.value.length > 16000) {
            problem = labels.limit;
            return;
        }
        lines = tokenize(input.value);
        const count = lines.reduce((sum, line) => sum + line.length, 0);
        if (count === 0) problem = labels.empty;
        if (count > 240) problem = labels.limit;
    }

    async function loadDictionary() {
        if (!active || dictionaryState !== "idle" || problem) return;
        if (!panes.some(p => methods[p.select.value] && p.select.value !== "opening")) return;
        dictionaryState = "loading";
        try {
            const response = await fetch("/assets/identity/chant-pronunciations.txt", {credentials: "omit"});
            if (!response.ok) throw new Error("Dictionary unavailable");
            const loaded = parseDictionary(await response.text());
            if (!loaded.has("brass") || !loaded.has("glass")) throw new Error("Incomplete dictionary");
            dictionary = loaded;
            dictionaryState = "ready";
        } catch {
            dictionaryState = "failed";
        }
        for (const pane of panes) {
            if (methods[pane.select.value] && pane.select.value !== "opening") pane.render();
        }
    }

    function preparePane(section) {
        const select = section.querySelector("select");
        const poem = section.querySelector("[data-poem]");
        const evidence = section.querySelector("[data-evidence]");
        const message = section.querySelector("[data-message]");
        const rule = section.querySelector("[data-rule]");
        const task = section.querySelector("[data-task]");
        const marksByMethod = new Map();
        let selectedPair = -1;
        let pairs = [];

        function paintWords(marked, interactive) {
            const list = element("ol");
            let first = true;
            raw.forEach((line, i) => {
                const row = element("li");
                row.dir = "auto";
                let offset = 0;
                for (const token of lines[i]) {
                    row.append(line.slice(offset, token.start));
                    if (interactive) {
                        const word = element("button", token.text, "verse-word");
                        word.type = "button";
                        word.dataset.token = token.id;
                        word.setAttribute("aria-pressed", String(marked.has(token.id)));
                        word.tabIndex = first ? 0 : -1;
                        first = false;
                        row.append(word);
                    } else if (marked.has(token.id)) {
                        row.append(element("mark", token.text));
                    } else {
                        row.append(token.text);
                    }
                    offset = token.end;
                }
                row.append(line.slice(offset));
                list.append(row);
            });
            poem.replaceChildren(list);
        }

        function paintPairs() {
            const visible = selectedPair < 0 ? pairs : [pairs[selectedPair]];
            paintWords(new Set(visible.flat().map(token => token.id)), false);
            for (const button of evidence.querySelectorAll("[data-pair]")) {
                button.setAttribute("aria-pressed", String(Number(button.dataset.pair) === selectedPair));
            }
        }

        function render() {
            const id = select.value;
            const isGuided = guided.has(id);
            const method = methods[id];
            rule.textContent = isGuided ? select.selectedOptions[0].textContent + " · " + guided.get(id) : method.rule;
            task.textContent = isGuided ? labels.guidedHelp : method.try;
            selectedPair = -1;
            pairs = [];
            evidence.replaceChildren();
            poem.replaceChildren();
            let status = problem;
            if (!problem && isGuided) {
                if (!marksByMethod.has(id)) marksByMethod.set(id, new Set());
                const marked = marksByMethod.get(id);
                paintWords(marked, true);
                status = labels.marked + " · " + marked.size;
            } else if (!problem && (id === "opening" || dictionary)) {
                const result = compare(lines, id, dictionary);
                pairs = result.pairs;
                status = pairs.length ? labels.connections + " · " + pairs.length : labels.none;
                if (pairs.length) {
                    evidence.append(element("p", labels.pairHelp, "verse-hint"));
                    const actions = element("div", undefined, "verse-pairs");
                    pairs.forEach(([a,b], index) => {
                        const button = element("button", a.text + " ↔ " + b.text + " · " + (a.line + 1) +
                            (a.line === b.line ? "" : " / " + (b.line + 1)));
                        button.type = "button";
                        button.dataset.pair = String(index);
                        button.setAttribute("aria-label", a.text + ", " + labels.line + " " + (a.line+1) +
                            " ↔ " + b.text + ", " + labels.line + " " + (b.line+1));
                        actions.append(button);
                    });
                    evidence.append(actions);
                }
                paintPairs();
                if (result.unknown.length) evidence.append(element("p", labels.unknown + " · " +
                    result.unknown.join(", "), "verse-detail"));
            } else if (!problem) {
                paintWords(new Set(), false);
                status = dictionaryState === "failed" ? labels.failed : labels.loading;
                if (dictionaryState === "failed") {
                    const retry = element("button", labels.retry, "verse-retry");
                    retry.type = "button";
                    retry.addEventListener("click", () => {
                        select.focus();
                        dictionaryState = "idle";
                        update();
                    });
                    evidence.append(retry);
                }
            }
            if (message.textContent !== status) message.textContent = status;
        }

        evidence.addEventListener("click", event => {
            const button = event.target.closest("[data-pair]");
            if (!button) return;
            const index = Number(button.dataset.pair);
            selectedPair = index === selectedPair ? -1 : index;
            paintPairs();
        });
        poem.addEventListener("click", event => {
            const word = event.target.closest("[data-token]");
            if (!word) return;
            const marked = marksByMethod.get(select.value);
            const key = word.dataset.token;
            if (marked.has(key)) marked.delete(key);
            else marked.add(key);
            word.setAttribute("aria-pressed", String(marked.has(key)));
            message.textContent = labels.marked + " · " + marked.size;
        });
        poem.addEventListener("focusin", event => {
            const word = event.target.closest("[data-token]");
            if (!word) return;
            const previous = poem.querySelector('[data-token][tabindex="0"]');
            if (previous) previous.tabIndex = -1;
            word.tabIndex = 0;
        });
        poem.addEventListener("keydown", event => {
            const moves = ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"];
            if (!event.target.matches("[data-token]") || !moves.includes(event.key)) return;
            event.preventDefault();
            const words = [...poem.querySelectorAll("[data-token]")];
            const index = words.indexOf(event.target);
            let next = index + (["ArrowLeft","ArrowUp"].includes(event.key) ? -1 : 1);
            if (event.key === "Home") next = 0;
            if (event.key === "End") next = words.length-1;
            words[Math.max(0, Math.min(words.length-1, next))].focus();
        });
        select.addEventListener("change", () => { active = true; loadDictionary(); render(); });
        return {select, render, marksByMethod};
    }

    function update() {
        parseInput();
        loadDictionary();
        panes.forEach(pane => pane.render());
    }
    function changeVerse() {
        for (const pane of panes) pane.marksByMethod.clear();
        update();
    }

    panes.push(...[...workshop.querySelectorAll("[data-pane]")].map(preparePane));
    input.addEventListener("input", () => {
        active = true;
        changeVerse();
    });
    workshop.querySelector("[data-sample]").addEventListener("click", () => {
        if (input.value !== sample) {
            if (draft === null) draft = input.value;
            restore.hidden = false;
            input.value = sample;
            changeVerse();
        }
        input.focus();
    });
    restore.addEventListener("click", () => {
        if (draft !== null) input.value = draft;
        draft = null;
        restore.hidden = true;
        changeVerse();
        input.focus();
    });
    workshop.querySelector("[data-editor]").hidden = false;
    workshop.querySelector("[data-static]").hidden = true;
    update();
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                active = true;
                loadDictionary();
                observer.disconnect();
            }
        });
        observer.observe(workshop);
    } else {
        active = true;
        loadDictionary();
    }
})();
