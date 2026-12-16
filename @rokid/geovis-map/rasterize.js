export function createStroke(color, width) {
  const rgb = color[0] | (color[1] << 8) | (color[2] << 16);
  return { rgb, radius: width / 2 };
}

function strokeSegment(pixels, size, from, to, { rgb, radius }) {
  const x0 = from[0] * size;
  const y0 = from[1] * size;
  const dx = (to[0] - from[0]) * size;
  const dy = (to[1] - from[1]) * size;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const axisLength = horizontal ? dx : dy;
  if (!axisLength) return;

  const axisStart = horizontal ? x0 : y0;
  const otherStart = horizontal ? y0 : x0;
  const slope = (horizontal ? dy : dx) / axisLength;
  const reach = radius * Math.sqrt(1 + slope * slope) + 0.5;
  const axisEnd = axisStart + axisLength;
  const first = Math.max(0, Math.floor(Math.min(axisStart, axisEnd)));
  const last = Math.min(size - 1, Math.ceil(Math.max(axisStart, axisEnd)) - 1);
  const alongStride = horizontal ? 1 : size;
  const crossStride = horizontal ? size : 1;

  let center = otherStart + slope * (first + 0.5 - axisStart);
  for (let along = first; along <= last; along += 1, center += slope) {
    const low = Math.max(0, Math.ceil(center - reach - 0.5));
    const high = Math.min(size - 1, Math.floor(center + reach - 0.5));
    const base = along * alongStride;
    for (let cross = low; cross <= high; cross += 1) {
      const coverage = reach - Math.abs(cross + 0.5 - center);
      const alpha = Math.min(255, Math.round(coverage * 255));
      const offset = base + cross * crossStride;
      if (alpha > pixels[offset] >>> 24) pixels[offset] = rgb | (alpha << 24);
    }
  }
}

export function paintPath(pixels, size, points, stroke) {
  for (let index = 1; index < points.length; index += 1) {
    strokeSegment(pixels, size, points[index - 1], points[index], stroke);
  }
}
