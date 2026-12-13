// Playback of checked writer-engine results. The DOM and status change on the press.
(() => {
    const prefersMotion = matchMedia("(prefers-reduced-motion: no-preference)");
    const styles = getComputedStyle(document.documentElement);
    const duration = (name) => Number.parseFloat(styles.getPropertyValue(name));
    const motion = () => ({ duration: duration("--dur-base"), easing: styles.getPropertyValue("--ease-enter").trim() });
    const quickFade = () => ({ duration: duration("--dur-fast"), easing: "linear" });
    const fade = [{ opacity: 0 }, { opacity: 1 }];
    const orders = { AABB: [0, 1, 2, 3], ABAB: [0, 2, 1, 3], ABBA: [0, 2, 3, 1] };
    const signature = "Whole lines moved only — no word was changed, added or dropped.";
    // W8's first draft, run through writers-room-harness with line lengths 10,11,11,10.
    const refusal = "I can't make these four lines into AAAA — all four endings rhyming — without changing your words. There are two pairs here: door with before, and go with know. Try AABB, ABAB or ABBA to hear what those endings can do.";

    function shapeDemo(sheet) {
        const list = sheet.querySelector(".almanac-verse");
        const lines = [...list.children];
        const verdict = sheet.querySelector(".almanac-verdict");
        const controls = sheet.querySelector(".almanac-controls");
        const buttons = [...controls.querySelectorAll("button")];
        const marks = lines.map((line) => line.querySelector(".mark"));
        const groupLabels = lines.map((line) => line.querySelector(".sr-only"));
        const still = sheet.hasAttribute("data-still");
        let playing = [];
        let selected = "AABB";

        controls.addEventListener("click", ({ target }) => {
            const button = target.closest("button[data-shape]");
            if (!button) return;
            const shape = button.dataset.shape;
            const moving = shape in orders && shape !== selected;
            const slide = moving && !still && prefersMotion.matches && typeof list.animate === "function";
            const first = slide ? lines.map((line) => line.getBoundingClientRect().top) : [];
            playing.forEach((animation) => animation.cancel());
            playing = [];
            sheet.removeAttribute("data-intro");

            if (shape === "AAAA") {
                if (verdict.hasAttribute("data-refused")) {
                    verdict.removeAttribute("data-refused");
                    // Commit the reset so a second request can replay the note.
                    void verdict.offsetWidth;
                }
                sheet.classList.add("is-refused");
                verdict.textContent = refusal;
                verdict.setAttribute("data-refused", "");
                return;
            }

            sheet.classList.remove("is-refused");
            verdict.removeAttribute("data-refused");
            verdict.textContent = `${shape}: ${signature}`;
            if (!moving) return;

            // M2/M4: update the marks and status before playing M1.
            selected = shape;
            buttons.forEach((control) => control.setAttribute("aria-pressed", String(control === button)));
            orders[shape].forEach((original, position) => {
                const line = lines[original];
                const mark = marks[original];
                mark.textContent = shape[position];
                mark.dataset.r = shape[position];
                groupLabels[original].textContent = `Rhyme group ${shape[position]}.`;
                list.append(line);
            });

            if (still) return;
            if (slide) {
                const distances = lines.map((line, index) => first[index] - line.getBoundingClientRect().top);
                playing = lines.flatMap((line, index) => {
                    const distance = distances[index];
                    return distance ? [line.animate([
                        { transform: `translateY(${distance}px)` },
                        { transform: "translateY(0)" },
                    ], motion())] : [];
                });
            } else if (!prefersMotion.matches && typeof list.animate === "function") {
                playing = [list.animate(fade, quickFade())];
            }
        });

        // Respect a preference change even during a running Web Animation.
        prefersMotion.addEventListener?.("change", () => {
            playing.forEach((animation) => animation.cancel());
            sheet.removeAttribute("data-intro");
        });
        sheet.querySelector(".shape-fallback").hidden = true;
        sheet.querySelector(".shape-instruction").hidden = false;
        controls.hidden = false;
    }

    const returns = [
        "I would rather lose the argument than",
        "I would rather lose the argument",
        "I would rather lose the",
    ];

    function fallDemo(sheet) {
        const list = sheet.querySelector(".almanac-verse");
        const last = list.lastElementChild;
        const controls = sheet.querySelector(".almanac-controls");
        const status = sheet.querySelector(".almanac-verdict");
        const more = sheet.querySelector('[data-step="more"]');
        const less = sheet.querySelector('[data-step="less"]');
        let count = 0;

        function render() {
            status.textContent = count ? `${count} of ${returns.length} returns` : "No returns yet";
            more.setAttribute("aria-disabled", String(count === returns.length));
            less.setAttribute("aria-disabled", String(count === 0));
        }

        // aria-disabled keeps the focused button in place at either end of the range.
        less.disabled = false;
        controls.hidden = false;
        render();
        more.addEventListener("click", () => {
            if (count === returns.length) {
                status.textContent = "All three returns are on the page. Read them back, or take one away.";
                return;
            }
            const line = document.createElement("li");
            const mark = document.createElement("span");
            const words = document.createElement("span");
            mark.textContent = String(count + 1);
            words.textContent = returns[count];
            line.append(mark, words);
            line.classList.add("is-new");
            list.insertBefore(line, last);
            count += 1;
            render();
        });
        less.addEventListener("click", () => {
            if (!count) {
                status.textContent = "There is no return to take away yet. Add one to hear what comes back.";
                return;
            }
            last.previousElementSibling.remove();
            count -= 1;
            render();
        });
    }

    function openExercise() {
        const target = document.getElementById(location.hash.slice(1));
        if (target?.matches(".almanac-exercises details")) target.open = true;
    }

    document.querySelectorAll("[data-shape-demo]").forEach(shapeDemo);
    document.querySelectorAll("[data-fall-demo]").forEach(fallDemo);
    if (document.querySelector(".almanac-exercises")) {
        openExercise();
        addEventListener("hashchange", openExercise);
    }
})();
