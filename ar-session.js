(() => {
    "use strict";

    const studio = document.querySelector("[data-ar-studio]");
    if (!studio) return;
    const find = selector => studio.querySelector(selector);
    const {labels, sample} = JSON.parse(find("[data-ar-config]").textContent);
    const fields = Object.fromEntries(Object.keys(sample).map(key => [key, find("#ar-" + key)]));
    const radios = [...studio.querySelectorAll("[name=ar-take]")];
    const ticket = find("[data-ar-ticket]");
    const copy = find("[data-ar-copy]");
    const feedback = find("[data-ar-feedback]");
    const status = find("[data-ar-status]");
    let previousA, previousB;
    let generation = 0;
    let loadedExample = null;
    function stillMatchesExample() {
        return loadedExample && Object.entries(fields).every(([key, field]) =>
            field.value === (loadedExample[key] ?? ""));
    }

    // A bounded longest common subsequence keeps matching words in reading order.
    // Use original text tokens for display so the songwriter's spacing survives.
    function splitVerse(text) {
        const parts = text.match(/\s+|[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]+/gu) || [];
        return {parts, words: parts.filter(part => part.trim())};
    }

    function matchingWords(a, b) {
        const columns = b.length + 1;
        const table = new Uint16Array((a.length + 1) * columns);
        for (let i = a.length - 1; i >= 0; i--) {
            for (let j = b.length - 1; j >= 0; j--) {
                const cell = i * columns + j;
                table[cell] = a[i] === b[j] ? 1 + table[cell + columns + 1]
                    : Math.max(table[cell + columns], table[cell + 1]);
            }
        }
        const left = new Set(), right = new Set();
        let i = 0, j = 0;
        while (i < a.length && j < b.length) {
            if (a[i] === b[j]) {
                left.add(i++);
                right.add(j++);
            } else if (table[(i + 1) * columns + j] >= table[i * columns + j + 1]) i++;
            else j++;
        }
        return [left, right];
    }

    function drawReading(node, parts, matches) {
        const result = document.createDocumentFragment();
        let index = 0;
        for (const part of parts) {
            if (!part.trim() || matches.has(index++)) result.append(part);
            else {
                const change = document.createElement("mark");
                change.textContent = part;
                result.append(change);
            }
        }
        node.replaceChildren(result);
    }

    function compare(a, b, complete) {
        const A = find('[data-ar-reading="a"]'), B = find('[data-ar-reading="b"]');
        find("[data-ar-readings]").hidden = !complete;
        A.textContent = complete ? a : "";
        B.textContent = complete ? b : "";
        const hint = find("[data-ar-compare-hint]");
        if (!complete || a === b) {
            hint.textContent = complete ? labels.same : labels.needCompare;
            return;
        }
        if (a.length + b.length > 18000) {
            hint.textContent = labels.long;
            return;
        }
        const left = splitVerse(a), right = splitVerse(b);
        if ((left.words.length + 1) * (right.words.length + 1) > 200000) {
            hint.textContent = labels.long;
            return;
        }
        const [keepA, keepB] = matchingWords(left.words, right.words);
        drawReading(A, left.parts, keepA);
        drawReading(B, right.parts, keepB);
        hint.textContent = keepA.size === left.words.length && keepB.size === right.words.length ? labels.same : labels.marks;
    }

    function update() {
        generation++;
        const a = fields.a.value, b = fields.b.value;
        for (const key of ["a", "b", "cue-a", "cue-b"]) {
            const field = fields[key];
            const nodes = [field];
            if (key === "a" || key === "b") nodes.push(find('[data-ar-reading="' + key + '"]'));
            for (const node of nodes) {
                if (loadedExample && field.value === loadedExample[key]) node.lang = "en";
                else node.removeAttribute("lang");
            }
        }
        const complete = Boolean(a.trim() && b.trim());
        if (a !== previousA || b !== previousB) {
            compare(a, b, complete);
            previousA = a;
            previousB = b;
        }
        find("[data-ar-choices]").disabled = !complete;
        find("[data-ar-choice-help]").hidden = complete;
        if (!complete) radios.forEach(radio => { radio.checked = false; });
        const selected = radios.find(radio => radio.checked)?.value;
        const cue = selected ? fields["cue-" + selected].value : "";
        const ready = Boolean(complete && selected && cue.trim());
        ticket.value = ready ? [labels[selected === "a" ? "original" : "revision"], fields[selected].value,
            "", labels.ticketCue, cue].join("\n") : "";
        find("[data-ar-help]").textContent = !complete ? labels.needBoth : !selected ? labels.needTake : ready ? labels.ready : labels.needCue;
        copy.disabled = !ready;
        const duplicate = find("[data-ar-duplicate]");
        duplicate.disabled = !a.trim() || b !== "";
        find("#ar-duplicate-help").textContent = b !== "" ? labels.occupied : a.trim() ? labels.dupHelp : labels.needOriginal;
        const empty = Object.values(fields).every(field => field.value === "");
        const pristineExample = stillMatchesExample();
        find("[data-ar-sample]").hidden = !empty;
        find("[data-ar-start-one]").hidden = !empty;
        find("[data-ar-own]").hidden = !pristineExample;
        status.textContent = "";
        feedback.textContent = "";
        studio.dispatchEvent(new Event("ar-session-updated"));
    }

    studio.addEventListener("input", event => {
        if (Object.values(fields).includes(event.target) || radios.includes(event.target)) update();
    });
    find("[data-ar-start-one]").addEventListener("click", () => {
        if (Object.values(fields).some(field => field.value !== "")) return;
        fields.a.value = sample.a;
        loadedExample = {a: sample.a};
        update();
        feedback.textContent = labels.startFeedback;
        fields.a.focus();
    });
    find("[data-ar-sample]").addEventListener("click", () => {
        if (Object.values(fields).some(field => field.value !== "")) return;
        for (const [key, value] of Object.entries(sample)) fields[key].value = value;
        loadedExample = sample;
        update();
        feedback.textContent = labels.loaded;
        fields.a.focus();
    });
    find("[data-ar-own]").addEventListener("click", () => {
        if (!stillMatchesExample()) return;
        for (const field of Object.values(fields)) field.value = "";
        loadedExample = null;
        update();
        feedback.textContent = labels.cleared;
        fields.a.focus();
    });
    find("[data-ar-duplicate]").addEventListener("click", () => {
        if (!fields.a.value.trim() || fields.b.value !== "") return;
        fields.b.value = fields.a.value;
        update();
        find("#ar-duplicate-help").textContent = labels.duplicated;
        fields.b.focus();
    });
    copy.addEventListener("click", async () => {
        if (!ticket.value || copy.disabled) return;
        const current = generation;
        try {
            await navigator.clipboard.writeText(ticket.value);
            if (current === generation) status.textContent = labels.copied;
        } catch {
            if (current !== generation) return;
            ticket.focus();
            ticket.select();
            status.textContent = labels.manual;
        }
    });
    studio.querySelectorAll("[data-ar-enhanced]").forEach(node => { node.hidden = false; });
    update();
})();
