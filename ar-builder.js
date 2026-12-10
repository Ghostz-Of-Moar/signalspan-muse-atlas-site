import {createRhymeIndex, findRhymeCandidates} from "./builder-rhyme.js";
import {makeSoundChant} from "./chant-engine.js";

let dictionaryRequest;
function dictionary() {
    if (!dictionaryRequest) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);
        dictionaryRequest = fetch("/assets/identity/chant-pronunciations.txt", {credentials: "omit", signal: controller.signal})
            .then(response => {
                if (!response.ok) throw new Error("Dictionary unavailable");
                return response.text();
            })
            .then(text => {
                const index = createRhymeIndex(text);
                if (!index.lookup("home")) throw new Error("Incomplete pronunciation dictionary");
                return index;
            })
            .catch(error => {
                dictionaryRequest = undefined;
                throw error;
            })
            .finally(() => clearTimeout(timeout));
    }
    return dictionaryRequest;
}

// Keep original UTF-16 offsets for slicing. Normalizing the line here would move
// the offsets in a writer's decomposed accents or change their original spelling.
function wordsIn(text) {
    return Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu));
}

function fitCase(word, candidate) {
    if (word === word.toUpperCase() && word !== word.toLowerCase()) return candidate.toUpperCase();
    const first = Array.from(word)[0];
    if (first !== first.toLowerCase() && word.slice(first.length) === word.slice(first.length).toLowerCase()) {
        return candidate.charAt(0).toUpperCase() + candidate.slice(1);
    }
    return candidate;
}

function startBuilder(root) {
    const studio = root.closest("[data-ar-studio]");
    const inside = selector => root.querySelector(selector);
    const ui = JSON.parse(inside("[data-b-ui]").textContent);
    const a = studio.querySelector("#ar-a");
    const b = studio.querySelector("#ar-b");
    const cueB = studio.querySelector("#ar-cue-b");
    const lineChoice = inside("#ar-line");
    const wordChoice = inside("#ar-rhyme-word");
    const anchor = inside("#ar-anchor");
    const method = inside("#ar-method");
    const mode = inside("#ar-chant-mode");
    const line = inside("#ar-trial-line");
    const cue = inside("#ar-trial-cue");
    const search = inside("[data-ar-find-rhymes]");
    const candidates = inside("[data-ar-candidates]");
    const chant = inside("[data-ar-chant]");
    const chantPreview = inside("[data-ar-chant-preview]");
    const useChant = inside("[data-ar-use-chant]");
    const apply = inside("[data-ar-apply]");
    const discard = inside("[data-ar-discard]");
    const source = inside("[data-ar-source]");
    const status = inside("[data-ar-trial-status]");
    const rhymeStatus = inside("[data-ar-rhyme-status]");
    const chantStatus = inside("[data-ar-chant-status]");
    const applyHelp = inside("[data-ar-apply-help]");
    const chorusPreview = inside("[data-ar-b-preview]");
    const cuePreview = inside("[data-ar-b-cue-preview]");
    const chantLine = inside("[data-ar-chant-line]");
    const fullLine = inside("[data-ar-full-line]");
    const methodNote = inside("[data-ar-method-note]");
    const modeNote = inside("[data-ar-mode-note]");

    let base;
    let parts = [];
    let lineIndex = -1;
    let stale = false;
    let rhymeVersion = 0;
    let chantVersion = 0;
    let proposedChant = "";

    function message(key, values = {}) {
        return ui[key].replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
    }

    function show(node, value) {
        // Avoid repeated live announcements while someone is typing.
        if (node && node.textContent !== value) node.textContent = value;
    }

    function dirty() {
        return lineIndex >= 0 && (line.value !== parts[lineIndex * 2] || cue.value !== base.cue);
    }

    function workingChorus() {
        if (lineIndex < 0) return "";
        const updated = parts.slice();
        updated[lineIndex * 2] = line.value;
        return updated.join("");
    }

    function refresh() {
        const hasLine = lineIndex >= 0;
        const locked = !hasLine || stale;
        const pending = dirty();
        const canSearch = !locked && wordChoice.options.length > 0;
        lineChoice.disabled = locked || pending;
        line.disabled = !hasLine;
        cue.disabled = !hasLine;
        wordChoice.disabled = !canSearch;
        anchor.disabled = locked;
        method.disabled = locked;
        search.disabled = !canSearch;
        mode.disabled = locked;
        chant.disabled = locked;
        useChant.disabled = locked || !proposedChant;
        apply.disabled = locked || !pending;
        discard.disabled = !hasLine && !stale;
        const sourceLabel = !hasLine ? ui.needA : base.b.trim() ? ui.sourceB : ui.sourceA;
        show(source, stale ? ui.stale : pending ? sourceLabel + " " + ui.applyReady : sourceLabel);
        show(applyHelp, stale ? ui.stale : !hasLine ? ui.needA : pending ? ui.applyReady : ui.applyIdle);
        if (!locked && !canSearch) show(rhymeStatus, ui.needWord);
        show(chorusPreview, workingChorus());
        show(cuePreview, hasLine ? cue.value : "");
        show(chantLine, hasLine ? line.value : "");
        show(fullLine, hasLine ? line.value : "");
        if (methodNote) show(methodNote, ui.methods?.[method.value] || "");
        if (modeNote) show(modeNote, ui.modes?.[mode.value] || "");
    }

    function clearRhymes() {
        ++rhymeVersion;
        candidates.replaceChildren();
        show(rhymeStatus, "");
    }

    function clearChant() {
        ++chantVersion;
        proposedChant = "";
        show(chantPreview, "");
        chantPreview.hidden = true;
        show(chantStatus, "");
    }

    function fillWords(preferred) {
        const matches = wordsIn(line.value);
        const options = document.createDocumentFragment();
        matches.forEach(([word], i) => options.append(new Option(message("wordOption", {n: i + 1, word}), String(i))));
        wordChoice.replaceChildren(options);
        if (matches.length) {
            wordChoice.value = String(preferred < 0 ? matches.length - 1 : Math.min(preferred, matches.length - 1));
        }
        return matches;
    }

    function loadLine(index) {
        lineIndex = index;
        if (index >= 0) lineChoice.value = String(index);
        line.value = index >= 0 ? parts[index * 2] : "";
        cue.value = index >= 0 ? base.cue : "";
        const matches = fillWords(-1);
        anchor.value = matches.length ? matches[matches.length - 1][0] : "";
        clearRhymes();
        clearChant();
        show(status, "");
        refresh();
    }

    function loadSources() {
        base = {a: a.value, b: b.value, cue: cueB.value};
        stale = false;
        // The separators are captured so untouched blank lines, line endings and
        // trailing spaces are copied from the source when assembling the new take.
        parts = base.a.trim() ? (base.b.trim() ? base.b : base.a).split(/(\r\n|\r|\n)/u) : [];
        const options = document.createDocumentFragment();
        let firstIndex = -1;
        let preferredIndex = -1;
        for (let offset = 0; offset < parts.length; offset += 2) {
            const trimmed = parts[offset].trim();
            if (!trimmed) continue;
            const chars = Array.from(trimmed.slice(0, 122));
            const excerpt = chars.length > 60 ? chars.slice(0, 59).join("") + "…" : trimmed;
            const n = offset / 2;
            options.append(new Option(message("lineOption", {n: n + 1, line: excerpt}), String(n)));
            if (firstIndex < 0) firstIndex = n;
            if (lineIndex === n) preferredIndex = n;
        }
        lineChoice.replaceChildren(options);
        loadLine(preferredIndex >= 0 ? preferredIndex : firstIndex);
    }

    function syncSources() {
        if (base.a === a.value && base.b === b.value && base.cue === cueB.value) return;
        if (!stale && !dirty()) {
            loadSources();
        } else if (!stale) {
            stale = true;
            clearRhymes();
            clearChant();
            show(status, ui.stale);
            refresh();
        }
    }

    function chooseCandidate(candidate, index, version) {
        syncSources();
        if (stale || version !== rhymeVersion) return;
        const target = wordsIn(line.value)[index];
        if (!target || index !== wordChoice.selectedIndex) return;
        const word = target[0];
        line.value = line.value.slice(0, target.index) + fitCase(word, candidate) + line.value.slice(target.index + word.length);
        fillWords(index);
        clearChant();
        show(status, "");
        // Keep the other candidates for this search so another can be tried in place.
        refresh();
    }

    async function findRhymes() {
        syncSources();
        if (stale || lineIndex < 0) return;
        clearRhymes();
        const index = wordChoice.selectedIndex;
        const query = anchor.value.trim();
        if (index < 0) return show(rhymeStatus, ui.needWord);
        if (!query) return show(rhymeStatus, ui.needAnchor);
        const version = rhymeVersion;
        const kind = method.value;
        show(rhymeStatus, ui.loading);
        try {
            const lexicon = await dictionary();
            syncSources();
            if (version !== rhymeVersion) return;
            const result = findRhymeCandidates(lexicon, {anchor: query, method: kind, language: "en", limit: 8});
            if (result.status !== "ok" || !result.candidates.length) {
                const errors = {
                    "empty-anchor": "needAnchor", "invalid-anchor": "needAnchor", "unknown-word": "unknownAnchor",
                    "needs-two-syllables": "needTwo", "no-matches": "noMatches", "ok": "noMatches"
                };
                show(rhymeStatus, message(errors[result.status] || "unavailable", {word: query}));
                return;
            }
            const buttons = result.candidates.map(candidate => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "ar-action";
                button.lang = "en";
                button.textContent = candidate;
                button.addEventListener("click", () => chooseCandidate(candidate, index, version));
                return button;
            });
            candidates.replaceChildren(...buttons);
            show(rhymeStatus, message("found", {n: buttons.length}));
        } catch {
            if (version === rhymeVersion) show(rhymeStatus, ui.unavailable);
        }
    }

    async function previewChant() {
        syncSources();
        if (stale || lineIndex < 0) return;
        clearChant();
        refresh();
        const words = wordsIn(line.value).map(([word]) => word.normalize("NFC"));
        if (!words.length) return show(chantStatus, ui.chantEmpty);
        if (words.length > 64) return show(chantStatus, ui.chantBounds);
        const version = chantVersion;
        const kind = mode.value;
        show(chantStatus, ui.loading);
        try {
            const lexicon = await dictionary();
            syncSources();
            if (version !== chantVersion) return;
            const keep = kind === "pulse" ? 0 : Math.min(2, words.length);
            const result = makeSoundChant(words, word => lexicon.lookup(word), keep, 7);
            if (result.error) {
                const errors = {empty: "chantEmpty", unknown: "chantUnknown", unstressed: "chantUnstressed", bounds: "chantBounds", keep: "chantBounds"};
                return show(chantStatus, message(errors[result.error] || "unavailable", {word: result.word || ""}));
            }
            proposedChant = result.tokens.join(" ");
            if (kind === "echo") proposedChant += "\n" + result.tokens[result.tokens.length - 1];
            show(chantPreview, proposedChant);
            chantPreview.hidden = false;
            show(chantStatus, ui.chantReady);
            refresh();
        } catch {
            if (version === chantVersion) show(chantStatus, ui.unavailable);
        }
    }

    lineChoice.addEventListener("change", () => {
        syncSources();
        if (!stale && !dirty() && lineChoice.value !== "") loadLine(Number(lineChoice.value));
    });
    line.addEventListener("input", () => {
        const previous = wordChoice.selectedIndex;
        fillWords(previous);
        clearRhymes();
        clearChant();
        show(status, stale ? ui.stale : "");
        refresh();
    });
    cue.addEventListener("input", () => {
        show(status, stale ? ui.stale : "");
        refresh();
    });
    for (const control of [wordChoice, method]) {
        control.addEventListener("change", () => { clearRhymes(); refresh(); });
    }
    anchor.addEventListener("input", clearRhymes);
    anchor.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            findRhymes();
        }
    });
    mode.addEventListener("change", () => { clearChant(); refresh(); });
    search.addEventListener("click", findRhymes);
    chant.addEventListener("click", previewChant);
    useChant.addEventListener("click", () => {
        syncSources();
        if (stale || !proposedChant) return;
        cue.value = proposedChant;
        show(chantStatus, ui.chantUsed);
        show(status, "");
        refresh();
    });
    discard.addEventListener("click", () => {
        loadSources();
        show(status, ui.discarded);
    });
    apply.addEventListener("click", () => {
        syncSources();
        if (stale || !dirty()) return;
        b.value = workingChorus();
        cueB.value = cue.value;
        loadSources();
        b.dispatchEvent(new Event("input", {bubbles: true}));
        show(status, ui.applied);
    });
    studio.addEventListener("ar-session-updated", syncSources);
    loadSources();
    root.querySelectorAll("[data-b-enhanced]").forEach(node => { node.hidden = false; });
}

const builder = document.querySelector("#ar-builder");
if (builder) startBuilder(builder);

function addBuilderGalleries() {
    const labels = {
        en: {previous: "Previous", next: "Next", group: "App screenshots", count: (n, total) => `Image ${n} of ${total}`},
        es: {previous: "Anterior", next: "Siguiente", group: "Capturas de la aplicación", count: (n, total) => `Imagen ${n} de ${total}`},
        fr: {previous: "Précédente", next: "Suivante", group: "Captures d’écran de l’application", count: (n, total) => `Image ${n} sur ${total}`}
    };
    const text = labels[document.documentElement.lang.split("-")[0]] || labels.en;
    const photos = {
        exact: "builder-home-exact", near: "builder-home-near",
        vowel: "find-letter-vowel", multi: "find-letter-multi",
        pulse: "builder-chant-sounds", whole: "builder-chant-whole", echo: "builder-chant-echo"
    };

    for (const tool of document.querySelectorAll("#ar-builder .ar-builder-tool")) {
        const track = tool.querySelector(".app-walk-figures");
        if (!track || track.classList.contains("ar-gallery-track")) continue;
        const slides = Array.from(track.children);
        if (slides.length < 2) continue;
        track.id = tool.id + "-images";
        track.tabIndex = 0;
        track.setAttribute("role", "region");
        track.setAttribute("aria-label", text.group + " · " + tool.querySelector("h4").textContent);

        const controls = document.createElement("div");
        controls.className = "ar-gallery-controls";
        function button(label) {
            const element = document.createElement("button");
            element.className = "ar-action";
            element.type = "button";
            element.textContent = label;
            element.setAttribute("aria-controls", track.id);
            return element;
        }
        const previous = button(text.previous);
        const next = button(text.next);
        const count = document.createElement("span");
        count.setAttribute("role", "status");
        count.setAttribute("aria-atomic", "true");
        controls.append(previous, count, next);

        function offset(slide) {
            return slide.getBoundingClientRect().left - track.getBoundingClientRect().left;
        }
        function current() {
            return slides.reduce((nearest, slide, index) =>
                Math.abs(offset(slide)) < Math.abs(offset(slides[nearest])) ? index : nearest, 0);
        }
        function update(index) {
            const label = text.count(index + 1, slides.length);
            if (count.textContent !== label) count.textContent = label;
            // Keep keyboard focus on a control at the ends of this ordered set.
            const focused = document.activeElement;
            previous.disabled = index === 0;
            next.disabled = index === slides.length - 1;
            if (focused === previous && previous.disabled) next.focus({preventScroll: true});
            if (focused === next && next.disabled) previous.focus({preventScroll: true});
        }
        function go(index) {
            if (index < 0 || index >= slides.length) return;
            // Limit movement to this scrollport. A method can change far above it.
            track.scrollBy({left: offset(slides[index]), behavior: "instant"});
            update(current());
        }
        previous.addEventListener("click", () => go(current() - 1));
        next.addEventListener("click", () => go(current() + 1));
        track.addEventListener("keydown", event => {
            if (event.target !== track || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
            const index = current();
            const targets = {ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: slides.length - 1};
            if (!Object.hasOwn(targets, event.key)) return;
            event.preventDefault();
            go(targets[event.key]);
        });
        if ("onscrollend" in track) {
            track.addEventListener("scrollend", () => update(current()));
        } else {
            let timer;
            track.addEventListener("scroll", () => {
                clearTimeout(timer);
                timer = setTimeout(() => update(current()), 100);
            }, {passive: true});
        }
        const choice = tool.querySelector("#ar-method, #ar-chant-mode");
        function showChoice() {
            const name = photos[choice.value] + ".png";
            const index = slides.findIndex(slide => slide.querySelector("img")?.getAttribute("src")?.split("/").pop() === name);
            if (index >= 0) go(index);
        }
        update(0);
        track.before(controls);
        track.classList.add("ar-gallery-track");
        if (choice) {
            choice.addEventListener("change", showChoice);
            showChoice();
        }
    }
}

addBuilderGalleries();
