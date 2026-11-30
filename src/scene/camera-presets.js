export function framing(bottom, top, preset, fov, aspect) {
  const height = top - bottom;
  const detail = preset === 'detail';
  const mid = preset === 'mid';
  const halfHeight = height * (detail ? 0.12 : mid ? 0.31 : 0.70);
  const halfWidth = height * (detail ? 0.11 : 0.25);
  return {
    targetY: bottom + height * (detail ? 0.91 : mid ? 0.77 : 0.5),
    distance: Math.max(halfHeight, halfWidth / aspect) / Math.tan(fov * Math.PI / 360),
  };
}
