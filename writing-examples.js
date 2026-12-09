// Each control selects a recorded result of the creative engine.
for (const demo of document.querySelectorAll("[data-demo]")) {
    const controls = demo.querySelector("fieldset");
    const readings = demo.querySelector(".demo-readings");
    const results = Array.from(readings.querySelectorAll("[data-result]"));

    function showReading() {
        const choice = controls.querySelector("input:checked");
        const selected = Number(choice.value);
        results.forEach((result, index) => {
            result.hidden = index !== selected;
        });
    }

    showReading();
    demo.classList.add("demo-ready");
    controls.hidden = false;
    readings.setAttribute("role", "status");
    readings.setAttribute("aria-live", "polite");
    readings.setAttribute("aria-atomic", "true");
    controls.addEventListener("change", () => {
        demo.classList.add("demo-used");
        showReading();
    });
    // Firefox can restore radio selections during a history traversal.
    window.addEventListener("pageshow", showReading);
}
