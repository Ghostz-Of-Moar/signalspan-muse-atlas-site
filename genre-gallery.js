(() => {
    const field = document.querySelector("#genre-search");
    if (!field) return;
    const clear = document.querySelector("#genre-clear");
    const status = document.querySelector("#genre-status");
    const jump = document.querySelector(".genre-jump");
    const exactResult = document.querySelector("#genre-exact");
    const exactName = exactResult.querySelector("h2");
    const exactHint = exactResult.querySelector(".genre-exact-hint");
    const exactProof = exactResult.querySelector(".genre-exact-proof");
    const gallery = document.querySelector("#genre-cards");
    const source = document.querySelector("#genre-search-results").content;
    const normalize = value => value.normalize("NFD").replace(/\p{M}/gu, "")
        .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const cards = Array.from(source.querySelectorAll("[data-genre-card]"), card => {
        const family = normalize(card.querySelector("h2").textContent);
        const disclosure = card.querySelector(".genre-options");
        const summary = disclosure.querySelector("summary");
        const options = Array.from(disclosure.querySelectorAll("[data-option]"), item => {
            const label = item.querySelector("summary, span[lang=en]").textContent;
            const names = [label, ...(item.dataset.aliases?.split("|") ?? [])].map(normalize);
            return {item, label, names, source: [family, ...names].join(" ")};
        });
        return {card, disclosure, summary, options, allLabel: summary.textContent, openBeforeSearch: false};
    });
    const options = cards.flatMap(entry => entry.options);
    let filtering = false;
    let exactMatch = null;

    function showExact(match) {
        if (exactMatch === match) return;
        exactResult.hidden = !match;
        gallery.classList.toggle("genre-cards-exact", Boolean(match));
        if (match) {
            exactName.textContent = match.label;
            exactHint.textContent = match.item.querySelector(".genre-option-hint")?.textContent ?? "";
            exactHint.hidden = !exactHint.textContent;
            const figure = match.item.querySelector("figure");
            exactProof.replaceChildren();
            if (figure) exactProof.append(figure.cloneNode(true));
        } else {
            exactName.textContent = "";
            exactHint.textContent = "";
            exactProof.replaceChildren();
        }
        exactMatch = match;
    }

    function update(announce) {
        const query = normalize(field.value);
        const words = query ? query.split(" ") : [];
        if (query && source.childElementCount) gallery.append(source);
        gallery.hidden = !query;
        const exactOptions = query ? options.filter(option => option.names.includes(query)) : [];
        const match = exactOptions.length === 1 ? exactOptions[0] : null;
        showExact(match);

        let count = 0;
        for (const entry of cards) {
            if (!filtering && query) entry.openBeforeSearch = entry.disclosure.open;
            let matches = 0;
            for (const option of entry.options) {
                option.item.hidden = match ? option !== match : !words.every(word => option.source.includes(word));
                if (!option.item.hidden) matches++;
            }
            entry.card.hidden = matches === 0;
            entry.disclosure.hidden = Boolean(match);
            entry.summary.textContent = query
                ? entry.summary.dataset.matchLabel + " (" + matches + " / " + entry.options.length + ")"
                : entry.allLabel;
            if (query) entry.disclosure.open = !match && matches > 0;
            else if (filtering) entry.disclosure.open = entry.openBeforeSearch;
            count += matches;
        }
        const cleared = filtering && !query;
        filtering = Boolean(query);
        clear.hidden = !field.value;
        jump.hidden = filtering;
        if (announce) {
            const message = count ? status.dataset.matches + " " + count : status.dataset.none;
            if (cleared || status.textContent !== message) status.textContent = message;
        }
    }

    clear.addEventListener("click", () => {
        field.value = "";
        update(true);
        field.focus();
    });
    field.addEventListener("input", () => update(true));
    // An old family bookmark still reaches its link when a search is active.
    window.addEventListener("hashchange", () => {
        const family = document.getElementById(location.hash.slice(1));
        if (family?.closest(".genre-jump") && filtering) {
            field.value = "";
            update(true);
            family.scrollIntoView();
        }
    });
    field.closest(".genre-filter").hidden = false;
    update(false);
})();
