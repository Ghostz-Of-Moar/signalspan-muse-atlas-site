(() => {
    const desk = document.querySelector(".ar-commission");
    if (!desk) return;

    const config = JSON.parse(desk.querySelector("[data-commission-config]").textContent);
    const brief = desk.querySelector("[data-commission-form]");
    const sample = desk.querySelector("[data-commission-sample]");
    const exampleTitle = sample.querySelector(".commission-song").textContent.trim();
    const custom = desk.querySelector("[data-commission-custom]");
    const ownWords = brief.elements.namedItem("commission-own");
    const sourceTitle = brief.elements.namedItem("source");
    const fields = ["anchor", "owner", "recipient", "deliverable", "question"]
        .map((name) => brief.elements.namedItem(name));
    const guides = desk.querySelectorAll("[data-commission-guide]");
    const references = desk.querySelectorAll("[data-commission-reference]");
    const paths = brief.elements.namedItem("commission-path");
    const preview = desk.querySelector("#commission-preview");
    const status = desk.querySelector("[data-commission-status]");
    const emptyDraft = Object.fromEntries(fields.map((field) => [field.name, ""]));
    const ownDrafts = {};
    const linkedPath = new URLSearchParams(window.location.search).get("path");
    if (Array.from(paths).some((choice) => choice.value === linkedPath)) paths.value = linkedPath;
    let path = paths.value;
    let isOwn = ownWords.checked;

    function saveDraft() {
        const drafts = isOwn ? ownDrafts : config.drafts;
        drafts[path] = Object.fromEntries(fields.map((field) => [field.name, field.value]));
    }

    function renderBrief() {
        const selectedPath = brief.querySelector('input[name="commission-path"]:checked');
        const values = {
            source: isOwn ? sourceTitle.value.trim() : exampleTitle,
            branch: selectedPath.labels[0].querySelector("strong").textContent,
            ...Object.fromEntries(fields.map((field) => [field.name, field.value.trim()])),
        };
        preview.value = Object.entries(config.labels)
            .map(([key, label]) => label + "\n" + values[key])
            .join("\n\n");
        status.textContent = "";
    }

    function renderPath() {
        const drafts = isOwn ? ownDrafts : config.drafts;
        const draft = drafts[path] ?? emptyDraft;
        for (const field of fields) {
            field.value = draft[field.name];
            field.setCustomValidity("");
        }

        sample.hidden = isOwn;
        custom.hidden = !isOwn;
        sourceTitle.disabled = !isOwn;
        sourceTitle.required = isOwn;
        sourceTitle.setCustomValidity("");

        for (const guide of guides) {
            guide.hidden = guide.dataset.commissionGuide !== path;
        }
        for (const reference of references) {
            reference.hidden = isOwn || reference.dataset.commissionReference !== path;
        }
        renderBrief();
    }

    brief.addEventListener("input", (event) => {
        if (event.target === sourceTitle || fields.includes(event.target)) {
            event.target.setCustomValidity("");
            renderBrief();
        }
    });

    brief.addEventListener("change", (event) => {
        if (event.target !== ownWords && event.target.name !== "commission-path") return;
        saveDraft();
        path = paths.value;
        isOwn = ownWords.checked;
        renderPath();
    });

    brief.addEventListener("submit", async (event) => {
        event.preventDefault();
        const missing = [sourceTitle, ...fields].find(
            (field) => field.required && !field.value.trim()
        );
        if (missing) {
            missing.setCustomValidity(config.needsText);
            missing.reportValidity();
            return;
        }

        const text = preview.value;
        status.textContent = "";
        try {
            await navigator.clipboard.writeText(text);
            if (preview.value === text) status.textContent = config.copied;
        } catch {
            if (preview.value !== text) return;
            preview.focus();
            preview.select();
            status.textContent = config.manualCopy;
        }
    });

    desk.querySelector("[data-commission-options]").disabled = false;
    for (const field of fields) field.readOnly = false;

    for (const control of desk.querySelectorAll("[data-commission-enhanced]")) {
        control.hidden = false;
    }
    renderPath();
})();
