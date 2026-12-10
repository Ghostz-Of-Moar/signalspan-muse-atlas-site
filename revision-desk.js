// This writing exercise lives only in the current document.
const desk = document.querySelector("[data-chorus-desk]");
if (desk) {
    const editor = desk.querySelector("fieldset");
    const input = editor.querySelector("input");
    const buttons = [...editor.querySelectorAll("button[data-example]")];
    const sheets = desk.querySelectorAll("[data-sheet]");
    const lines = sheets[0].querySelectorAll("[data-linked-line]");
    const note = sheets[0].querySelector("[data-reading-note]");
    const examples = [...sheets].map(sheet => ({
        line: sheet.querySelector("[data-linked-line]").textContent,
        note: sheet.querySelector("[data-reading-note]").textContent
    }));

    const ownButton = editor.querySelector("[data-own-chorus]");
    let ownChorus = null;

    function render() {
        const line = input.value;
        for (const target of lines) target.textContent = line;
        const match = examples.findIndex(example => example.line === line);
        for (const [index, button] of buttons.entries()) {
            button.setAttribute("aria-pressed", String(index === match));
        }
        ownButton.hidden = ownChorus === null;
        ownButton.setAttribute("aria-pressed", String(ownChorus !== null && line === ownChorus));
        note.textContent = match >= 0 ? examples[match].note :
            (line.trim() ? desk.dataset.custom : desk.dataset.empty);
    }

    for (const [index, button] of buttons.entries()) {
        button.addEventListener("click", () => {
            input.value = examples[index].line;
            render();
        });
    }
    ownButton.addEventListener("click", () => {
        input.value = ownChorus;
        render();
    });
    input.addEventListener("input", () => {
        if (input.value.trim() && !examples.some(example => example.line === input.value)) {
            ownChorus = input.value;
        }
        render();
    });
    sheets[1].hidden = true;
    sheets[0].querySelector("[data-static-label]").hidden = true;
    editor.hidden = false;
    render();
    window.addEventListener("pageshow", render);
}
