(() => {
    const field = document.querySelector("#genre-search");
    if (!field) return;
    const clear = document.querySelector("#genre-clear");
    const status = document.querySelector("#genre-status");
    const jump = document.querySelector(".genre-jump");
    const normalize = value => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const cards = Array.from(document.querySelectorAll("[data-genre-card]"), card => ({
        card,
        family: normalize(card.querySelector("h2").textContent),
        options: Array.from(card.querySelectorAll("[data-option]"), item => ({
            item, name: normalize(item.querySelector("summary").textContent)
        })),
        disclosure: card.querySelector(".genre-options"),
        summary: card.querySelector(".genre-options > summary"),
        allLabel: card.querySelector(".genre-options > summary").textContent,
        openBeforeSearch: false
    }));
    let filtering = false;
    function update() {
        const query = normalize(field.value);
        const words = query.split(" ").filter(Boolean);
        let count = 0;
        for (const entry of cards) {
            if (!filtering && query) entry.openBeforeSearch = entry.disclosure.open;
            let matches = 0;
            for (const {item, name} of entry.options) {
                const source = entry.family + " " + name;
                item.hidden = !words.every(word => source.includes(word));
                if (!item.hidden) matches++;
            }
            entry.card.hidden = matches === 0;
            entry.summary.textContent = query
                ? entry.summary.dataset.matchLabel + " (" + matches + " / " + entry.options.length + ")"
                : entry.allLabel;
            if (query) entry.disclosure.open = matches > 0;
            else if (filtering) entry.disclosure.open = entry.openBeforeSearch;
            count += matches;
        }
        filtering = Boolean(query);
        clear.hidden = !field.value;
        jump.hidden = filtering;
        status.textContent = !filtering ? "" : count ? status.dataset.matches + " · " + count : status.dataset.none;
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
