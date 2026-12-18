(() => {
    "use strict";

    for (const proof of document.querySelectorAll("[data-rhyme-proof]")) {
        const controls = proof.querySelector("[data-rhyme-switch]");
        const readings = Array.from(proof.querySelectorAll("[data-rhyme-reading]"));
        const announcement = document.createElement("p");
        announcement.className = "rhyme-sr-only";
        announcement.setAttribute("role", "status");
        proof.append(announcement);

        function displayReading(announce) {
            const selected = controls.querySelector("input:checked") || controls.querySelector("input");
            selected.checked = true;
            for (const reading of readings) {
                reading.hidden = reading.dataset.rhymeReading !== selected.value;
                if (announce && !reading.hidden) {
                    announcement.textContent = reading.querySelector(".rhyme-note").textContent;
                }
            }
        }

        controls.addEventListener("change", () => displayReading(true));
        window.addEventListener("pageshow", () => displayReading(false));
        displayReading(false);
        controls.hidden = false;
        proof.classList.add("rhyme-ready");
    }

    function searchText(value) {
        return value.normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/œ/g, "oe")
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim();
    }

    for (const library of document.querySelectorAll("[data-rhyme-library]")) {
        const form = library.querySelector("[data-rhyme-filters]");
        const query = form.querySelector("[data-rhyme-search]");
        const category = form.querySelector("[data-rhyme-category]");
        const count = library.querySelector("[data-rhyme-count]");
        const empty = library.querySelector("[data-rhyme-empty]");
        const groups = Array.from(library.querySelectorAll("[data-rhyme-group]"));
        const items = Array.from(library.querySelectorAll("[data-rhyme-method]"), element => ({
            element,
            kind: element.dataset.rhymeKind,
            text: searchText([element.dataset.rhymeMethod, ...Array.from(
                element.querySelectorAll(":scope > h4, :scope > p"), node => node.textContent
            )].join(" ")),
        }));
        let countTimer;

        function update(delayCount = false) {
            const words = searchText(query.value).split(" ").filter(Boolean);
            const visibleKinds = new Set();
            let visible = 0;
            for (const item of items) {
                const match = (!category.value || category.value === item.kind) &&
                    words.every(word => item.text.includes(word));
                item.element.hidden = !match;
                if (match) {
                    visible += 1;
                    visibleKinds.add(item.kind);
                }
            }
            for (const group of groups) {
                group.hidden = !visibleKinds.has(group.dataset.rhymeGroup);
                const results = group.querySelector("details");
                results.open = !group.hidden && Boolean(category.value || words.length);
                group.querySelector("[data-total]").textContent = group.querySelectorAll("[data-rhyme-method]:not([hidden])").length;
            }
            empty.hidden = visible !== 0;
            clearTimeout(countTimer);
            const showCount = () => { count.textContent = String(visible); };
            if (delayCount) {
                countTimer = setTimeout(showCount, 150);
            } else {
                showCount();
            }
        }

        function resetFilters() {
            query.value = "";
            category.value = "";
            update();
        }

        function revealFragment(hash) {
            const target = document.getElementById(hash.slice(1));
            if (!target || !library.contains(target) || !target.closest("[data-rhyme-group]")) return null;
            if (target.closest("[hidden]")) resetFilters();
            const group = target.closest("[data-rhyme-group]");
            group.querySelector("details").open = true;
            return target;
        }

        query.addEventListener("input", () => update(true));
        category.addEventListener("change", () => update());
        form.addEventListener("submit", event => {
            event.preventDefault();
            update();
        });
        form.addEventListener("reset", event => {
            event.preventDefault();
            resetFilters();
        });
        // Reveal a filtered destination before the browser follows an in-page link.
        library.addEventListener("click", event => {
            const link = event.target.closest('a[href^="#"]');
            if (link) revealFragment(link.hash);
        });
        window.addEventListener("hashchange", () => {
            const revealed = revealFragment(location.hash);
            if (revealed) revealed.scrollIntoView();
        });

        function restoreFilters() {
            update();
            const target = revealFragment(location.hash);
            if (target) target.scrollIntoView();
        }

        window.addEventListener("pageshow", restoreFilters);
        restoreFilters();
        form.hidden = false;
    }
})();
