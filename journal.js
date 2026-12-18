(() => {
    const tool = document.querySelector('.type-size');
    if (!tool) return;
    const essay = document.querySelector('.article-shell article');
    tool.hidden = false;
    tool.addEventListener('click', () => {
        tool.setAttribute('aria-pressed', String(essay.classList.toggle('large-type')));
    });

    const links = [...essay.querySelectorAll('.toc a[href^="#"]')];
    const targets = links.map(link => document.getElementById(link.hash.slice(1)));
    if (!links.length || targets.includes(null)) return;
    let pending = false;
    function track() {
        pending = false;
        const at = targets.map(el => el.getBoundingClientRect().top).filter(y => y < innerHeight * .33).length - 1;
        links.forEach((link, i) => {
            if (i === at) link.setAttribute('aria-current','location');
            else link.removeAttribute('aria-current');
        });
    }
    function queue() {
        if (!pending) requestAnimationFrame(track);
        pending = true;
    }
    addEventListener('scroll', queue, {passive:true});
    addEventListener('resize', queue);
    if ('ResizeObserver' in window) new ResizeObserver(queue).observe(essay);
    track();
})();
