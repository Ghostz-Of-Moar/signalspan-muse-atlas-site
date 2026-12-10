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
    const normalize = value => value.normalize("NFD").replace(/\p{M}/gu, "")
        .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const cards = Array.from(gallery.querySelectorAll("[data-genre-card]"), card => {
        const family = normalize(card.querySelector("h2").textContent);
        const disclosure = card.querySelector(".genre-options");
        const summary = disclosure.querySelector("summary");
        const options = Array.from(disclosure.querySelectorAll("[data-option]"), item => {
            const label = item.querySelector("summary").textContent;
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
            exactHint.textContent = match.item.querySelector("p").textContent;
            exactProof.replaceChildren(match.item.querySelector("figure").cloneNode(true));
        } else {
            exactName.textContent = "";
            exactHint.textContent = "";
            exactProof.replaceChildren();
        }
        exactMatch = match;
    }

    function update() {
        const query = normalize(field.value);
        const words = query ? query.split(" ") : [];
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
        filtering = Boolean(query);
        clear.hidden = !field.value;
        jump.hidden = filtering;
        const message = !filtering ? "" : count ? status.dataset.matches + " · " + count : status.dataset.none;
        if (status.textContent !== message) status.textContent = message;
    }

    clear.addEventListener("click", () => {
        field.value = "";
        update();
        field.focus();
    });
    field.addEventListener("input", update);
    // Fragments sent from another page must still reach the family after a filtered visit.
    window.addEventListener("hashchange", () => {
        const family = cards.find(entry => "#" + entry.card.id === location.hash);
        if (family?.card.hidden) {
            field.value = "";
            update();
            family.card.scrollIntoView();
        }
    });
    field.closest(".genre-filter").hidden = false;
    update();
})();
