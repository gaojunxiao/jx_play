(() => {
  "use strict";
  const surface = document.querySelector(".art canvas");
  const context = surface.getContext('2d');
  if (!context || !("ResizeObserver" in window)) return;

  const particles = Array.from({ length: 38 }, (_, index) => ({
    angle: index * 2.399963,
    radius: 0.18 + 0.76 * Math.sqrt((index + 0.5) / 38),
    size: index % 9 === 0 ? 2 : 0.8 + (index % 5) * 0.16,
  }));
  let width = 0;
  let height = 0;
  function draw() {
    context.clearRect(0, 0, width, height);
    const points = particles.map(({ angle, radius, size }) => ({
      x: width * (0.5 + Math.cos(angle) * radius * 0.46),
      y: height * (0.5 + Math.sin(angle) * radius * 0.42),
      size,
    }));
    const scale = Math.min(width, height);
    const reach = scale * 0.38;
    context.strokeStyle = '#c4d3ff';
    context.lineWidth = 0.65;
    for (let i = 0; i < points.length; i++) {
      const current = points[i];
      for (let j = i + 1; j < points.length; j++) {
        const other = points[j];
        const distance = Math.hypot(current.x - other.x, current.y - other.y);
        if (distance >= reach) continue;
        context.globalAlpha = (1 - distance / reach) * 0.23;
        context.beginPath();
        context.moveTo(current.x, current.y);
        context.lineTo(other.x, other.y);
        context.stroke();
      }
    }
    for (const [index, point] of points.entries()) {
      context.fillStyle = index % 4 === 0 ? '#c4d3ff' : '#dbfba2';
      context.globalAlpha = point.size === 2 ? 0.87 : 0.46;
      context.beginPath();
      context.arc(point.x, point.y, point.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  const observer = new ResizeObserver(([entry]) => {
    const { width: nextWidth, height: nextHeight } = entry.contentRect;
    width = nextWidth;
    height = nextHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, 1200 / Math.max(width, height, 1));
    surface.width = Math.round(width * ratio);
    surface.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (width && height) draw();
  });
  observer.observe(surface);
})();

(() => {
  const art = document.querySelector('.art');
  const hero = art.closest(".hero");
  const layers = [...art.querySelectorAll('[data-depth]')].map(element => ({
    element, depth: Number(element.dataset.depth),
  }));
  const allowsMotion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  let frame = 0;
  let pointer = null;

  function paint() {
    frame = 0;
    const { left, top, width, height } = hero.getBoundingClientRect();
    const x = pointer && width ? (pointer.x - left) / width - 0.5 : 0;
    const y = pointer && height ? (pointer.y - top) / height - 0.5 : 0;
    for (const { element, depth } of layers) {
      element.style.transform = `translate3d(${x * depth}px, ${y * depth}px, 0)`;
    }
  }

  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = null;
    for (const { element } of layers) element.style.removeProperty('transform');
  }

  hero.addEventListener('pointermove', event => {
    if (!allowsMotion.matches || event.pointerType === 'touch') return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(paint);
  }, { passive: true });
  hero.addEventListener('pointerleave', reset);
  allowsMotion.addEventListener('change', reset);
})();
