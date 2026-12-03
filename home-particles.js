(() => {
  "use strict";
  const surface = document.querySelector(".art canvas");
  const context = surface.getContext('2d');
  if (!context || !("ResizeObserver" in window)) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const particles = Array.from({ length: 38 }, (_, index) => ({
    angle: index * 2.399963,
    radius: 0.18 + 0.76 * Math.sqrt((index + 0.5) / 38),
    size: index % 9 === 0 ? 2 : 0.8 + (index % 5) * 0.16,
  }));
  let width = 0;
  let height = 0;
  let frame = 0;
  let elapsed = 0;
  let lastFrame;
  // Keep decorative motion under five seconds, then leave the pattern in place.
  const duration = 4600;

  function draw(seconds) {
    context.clearRect(0, 0, width, height);
    const scale = Math.min(width * 0.48, height * 0.81);
    const points = particles.map(({ angle, radius, size }, index) => {
      const rotation = angle + seconds * (0.09 + (index % 3) * 0.018);
      return {
        x: width * 0.63 + Math.cos(rotation) * radius * scale * 1.44,
        y: height * 0.43 + Math.sin(rotation) * radius * scale * 0.65,
        size,
      };
    });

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

  function animate(timestamp) {
    elapsed = Math.min(duration, elapsed + (lastFrame === undefined ? 0 : timestamp - lastFrame));
    lastFrame = timestamp;
    draw(elapsed / 1000);
    frame = elapsed < duration ? requestAnimationFrame(animate) : 0;
  }

  function updatePlayback() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = undefined;
    if (!width || !height) return;
    draw(reducedMotion.matches ? 0 : elapsed / 1000);
    if (!document.hidden && !reducedMotion.matches && elapsed < duration) {
      frame = requestAnimationFrame(animate);
    }
  }

  const observer = new ResizeObserver(([entry]) => {
    const { width: nextWidth, height: nextHeight } = entry.contentRect;
    width = nextWidth;
    height = nextHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2, 3000 / Math.max(width, height, 1));
    surface.width = Math.round(width * ratio);
    surface.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    updatePlayback();
  });
  observer.observe(surface);
  document.addEventListener('visibilitychange', updatePlayback);
  reducedMotion.addEventListener('change', updatePlayback);
})();

(() => {
  const art = document.querySelector('.art');
  const hero = art.closest(".hero");
  const layers = art.querySelectorAll('.art-layer');
  const allowsMotion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  let frame = 0;
  let x = 0;
  let y = 0;

  function paint() {
    frame = 0;
    layers.forEach(layer => {
      const depth = Number(layer.dataset.depth);
      layer.style.setProperty('--layer-x', x * depth + 'px');
      layer.style.setProperty('--layer-y', y * depth + 'px');
    });
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function reset() {
    x = 0;
    y = 0;
    schedule();
  }

  hero.addEventListener('pointermove', event => {
    if (!allowsMotion.matches || event.pointerType === 'touch') return;
    const { left, top, width, height } = art.getBoundingClientRect();
    x = (event.clientX - left) / width - 0.5;
    y = (event.clientY - top) / height - 0.5;
    schedule();
  });
  hero.addEventListener('pointerleave', reset);
  allowsMotion.addEventListener('change', reset);
})();
