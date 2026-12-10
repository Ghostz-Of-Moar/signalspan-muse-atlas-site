(() => {
    "use strict";
    const workshop = document.querySelector("[data-workshop]");
    if (!workshop || !globalThis.VerseEngine) return;
    const {labels, methods, chainSample} = JSON.parse(workshop.querySelector("[data-workshop-config]").textContent);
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
            if (["multi-syllabic-rhyme","multisyllabic-clustering","chain-internal-rhyme","cross-line-internal-rhyme"].includes(item.dataset.rhymeMethod)) {
                const compareLink = element("a", labels.runAdvanced, "verse-use-method");
                compareLink.href = "#rhyme-chains";
                compareLink.addEventListener("click", () => {
                    if (location.hash === "#rhyme-chains") openAdvancedLink();
                });
                item.append(compareLink);
            }
        }
        for (const select of workshop.querySelectorAll("select")) select.append(group.cloneNode(true));
    }

    function parseInput() {
        input.lang = (input.value === sample || input.value === chainSample) ? "en" : document.documentElement.lang;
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
        let advancedResults = [];
        const depthControl = section.querySelector("[data-depth]");
        const depth = () => Number(depthControl.querySelector(":checked").value);
        depthControl.addEventListener("change", () => render());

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

        function advancedEvidence(id, results) {
            if (!results.length) return;
            const isChain = id === "chain";
            evidence.append(element("p", isChain ? labels.selectPath : labels.selectMulti, "verse-hint"));
            const actions = element("div", undefined, "verse-pairs");
            results.forEach((entry, index) => {
                let title;
                if (isChain) {
                    const first = entry.links[0].a.line + 1;
                    const last = entry.links[entry.links.length - 1].b.line + 1;
                    const kind = entry.links.length > 1 ? labels.chain : labels.bridge;
                    title = kind + " " + (index + 1) + " · " + labels.lines + " " + first + "–" + last;
                } else {
                    const match = [labels.exact, labels.nearOne, labels.nearTwo][entry.distance];
                    title = entry.a.text + " ↔ " + entry.b.text + " · " + match;
                }
                const button = element("button", title);
                button.type = "button";
                button.dataset.pair = String(index);
                actions.append(button);
            });
            evidence.append(actions, element("div", undefined, "verse-trace"));
        }

        function showAdvancedDetail() {
            const box = evidence.querySelector(".verse-trace");
            if (!box || selectedPair < 0) return;
            const entry = advancedResults[selectedPair];
            const content = document.createDocumentFragment();
            if (entry.links) {
                const list = element("ol", undefined, "verse-links");
                entry.links.forEach(({a, b}, index) => {
                    const row = element("li");
                    const button = element("button");
                    button.type = "button";
                    button.dataset.hop = String(index);
                    button.setAttribute("aria-pressed", "false");
                    button.append(element("span", labels.lines + " " + (a.line + 1) + " → " + (b.line + 1)),
                        element("strong", a.text + " → " + b.text));
                    row.append(button);
                    list.append(row);
                });
                content.append(list);
            } else {
                content.append(element("p", labels.sounds.replace("{n}", String(depth())), "verse-hint"));
                const sounds = element("dl", undefined, "verse-sounds");
                for (const [token, tail] of [[entry.a, entry.leftTail], [entry.b, entry.rightTail]]) {
                    const row = element("div");
                    row.append(element("dt", token.text + " · " + labels.line + " " + (token.line + 1)),
                        element("dd", tail.join(" ")));
                    sounds.append(row);
                }
                content.append(sounds);
            }
            box.replaceChildren(content);
        }

        function paintPairs() {
            const visible = selectedPair < 0 ? pairs : [pairs[selectedPair]];
            paintWords(new Set(visible.flat().map(token => token.id)), false);
            showAdvancedDetail();
            for (const button of evidence.querySelectorAll("[data-pair]")) {
                button.setAttribute("aria-pressed", String(Number(button.dataset.pair) === selectedPair));
            }
        }

        function render() {
            const id = select.value;
            const isGuided = guided.has(id);
            depthControl.hidden = id !== "multi";
            const method = methods[id];
            rule.textContent = isGuided ? select.selectedOptions[0].textContent + " · " + guided.get(id) : method.rule;
            task.textContent = isGuided ? labels.guidedHelp : method.try;
            selectedPair = -1;
            pairs = [];
            advancedResults = [];
            evidence.replaceChildren();
            poem.replaceChildren();
            let status = problem;
            if (!problem && isGuided) {
                if (!marksByMethod.has(id)) marksByMethod.set(id, new Set());
                const marked = marksByMethod.get(id);
                paintWords(marked, true);
                status = labels.marked + " · " + marked.size;
            } else if (!problem && (id === "opening" || dictionary)) {
                const result = compare(lines, id, dictionary, depth());
                pairs = result.pairs;
                status = pairs.length ? labels.connections + " · " + pairs.length : labels.none;
                if (id === "multi" || id === "chain") {
                    const chain = id === "chain";
                    advancedResults = chain ? result.chains : result.matches;
                    pairs = advancedResults.map(entry => chain ? entry.links.flatMap(link => [link.a, link.b]) : [entry.a, entry.b]);
                    selectedPair = pairs.length ? 0 : -1;
                    status = pairs.length ? (chain ? labels.routes : labels.connections) + " · " + pairs.length
                        : (chain ? labels.chainEmpty : labels.multiEmpty.replace("{n}", String(depth())));
                    advancedEvidence(id, advancedResults);
                } else if (pairs.length) {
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
            const hop = event.target.closest("[data-hop]");
            if (hop) {
                const isolate = hop.getAttribute("aria-pressed") === "false";
                for (const button of evidence.querySelectorAll("[data-hop]")) {
                    button.setAttribute("aria-pressed", String(isolate && button === hop));
                }
                const link = advancedResults[selectedPair].links[Number(hop.dataset.hop)];
                const tokens = isolate ? [link.a, link.b] : pairs[selectedPair];
                paintWords(new Set(tokens.map(token => token.id)), false);
                return;
            }
            const button = event.target.closest("[data-pair]");
            if (!button) return;
            const index = Number(button.dataset.pair);
            selectedPair = index === selectedPair && !advancedResults.length ? -1 : index;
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
    function chooseAdvanced() {
        panes[0].select.value = "multi";
        panes[1].select.value = "chain";
        active = true;
    }

    function useExample(text) {
        if (input.value === text) return;
        if (draft === null && input.value !== sample && input.value !== chainSample) {
            draft = input.value;
            restore.hidden = false;
        }
        input.value = text;
        for (const pane of panes) pane.marksByMethod.clear();
    }

    workshop.querySelector("[data-compare-advanced]").addEventListener("click", () => {
        chooseAdvanced();
        update();
        panes[0].select.focus();
    });
    workshop.querySelector("[data-chain-example]").addEventListener("click", () => {
        chooseAdvanced();
        panes[0].select.closest("[data-pane]").querySelector('[data-depth] input[value="2"]').checked = true;
        useExample(chainSample);
        update();
        input.focus();
    });
    workshop.querySelector("[data-sample]").addEventListener("click", () => {
        useExample(sample);
        update();
        input.focus();
    });
    function openAdvancedLink() {
        if (location.hash !== "#rhyme-chains") return;
        chooseAdvanced();
        if (input.value === sample && draft === null) useExample(chainSample);
        update();
    }
    window.addEventListener("hashchange", openAdvancedLink);
    restore.addEventListener("click", () => {
        if (draft !== null) input.value = draft;
        draft = null;
        restore.hidden = true;
        changeVerse();
        input.focus();
    });
    workshop.querySelector("[data-editor]").hidden = false;
    workshop.querySelector("[data-static]").hidden = true;
    workshop.querySelector("[data-chain-static]").hidden = true;
    if (location.hash === "#rhyme-chains") openAdvancedLink();
    else update();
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
