import { BufferGeometry, Float32BufferAttribute, LinearInterpolant, MathUtils } from 'three';
import { torsoSectionAt } from './fitting-body.js';

// Rest-pose measurements from the exported VRM. Rows give height, inner and
// outer leg edges, back and front, in avatar-local meters.
const legSections = [
  [.105,.032,.080,-.092,.012], [.155,.038,.080,-.067,-.001],
  [.245,.039,.094,-.073,.000], [.34,.032,.112,-.086,.006],
  [.43,.034,.115,-.082,.012], [.53,.025,.106,-.059,.030],
  // Soften upper-thigh front so the side view has no forward spike.
  [.62,.022,.113,-.054,.042], [.72,.020,.126,-.062,.050],
  [.81,.013,.136,-.065,.062], [.87,.008,.140,-.068,.066],
];
const crotch = .922;
const waist = 1.12;
const halfSides = 24;
const sides = halfSides * 2;

export function createTrouserGeometry([cuff, legEase, hipEase]) {
  const positions = [], uv = [], fabricFacing = [], indices = [];
  function vertex(x, y, z, facing) {
    const index = positions.length / 3;
    positions.push(x, y, z);
    uv.push(MathUtils.clamp(.5 + x / .34, .02, .98), (y - legSections[0][0]) / (waist - legSections[0][0]));
    fabricFacing.push(facing);
    return index;
  }

  function connect(lower, upper, flip = false) {
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const a = lower[i], b = lower[next], c = upper[next], d = upper[i];
      if (flip) indices.push(a, c, b, a, d, c);
      else indices.push(a, b, c, a, c, d);
    }
  }

  function hipPoint(y, angle) {
    const [, width, back, front] = torsoSectionAt(y);
    const ease = .004 + hipEase;
    const depth = Math.cos(angle);
    // Keep pants outside the body front without a sharp shelf spike.
    const frontCap = Math.min(front, .088);
    const thighDepth = .002 * (1 - MathUtils.smoothstep(y, .922, 1.01));
    return [
      (width + ease) * Math.sin(angle),
      (frontCap + back) / 2 + ((frontCap - back) / 2 + ease + thighDepth) *
        Math.sign(depth) * Math.abs(depth) ** .9,
    ];
  }

  // The outer arcs join into the first hip ring. Both legs share the same
  // inner curve, forming a crotch seam with no overlapping surfaces.
  const hip = Array.from({ length: sides }, (_, i) => {
    const angle = i * 2 * Math.PI / sides;
    const [x, z] = hipPoint(crotch, angle);
    return vertex(x, crotch, z, Math.cos(angle));
  });
  const inner = Array.from({ length: halfSides - 1 }, (_, i) => {
    const angle = (i + 1) * Math.PI / halfSides;
    const [, z] = hipPoint(crotch, Math.PI + angle);
    return vertex(0, crotch - .025 * Math.sin(angle), z, -Math.cos(angle));
  });

  const heights = legSections.map(([y]) => y);
  // Linear — cubic overshoot was shelving the front thigh past .12 from the side.
  const measurements = new LinearInterpolant(heights, legSections.flatMap(([, ...shape]) => shape), 4);
  const legHeights = heights.flatMap((y, i) => i + 1 === heights.length ? [y] :
    [y, MathUtils.lerp(y, heights[i + 1], .33), MathUtils.lerp(y, heights[i + 1], .67)]);

  for (const side of [1, -1]) {
    let lower;
    for (const y of legHeights) {
      const [min, max, back, front] = measurements.evaluate(y);
      const flare = MathUtils.lerp(legEase, cuff, 1 - MathUtils.smoothstep(y, .105, .62));
      const ease = .006 + flare;
      const thighDepth = .001 * MathUtils.smoothstep(y, .77, .87);
      const inside = min - ease * (1 - Math.exp(-(min - .003) / ease));
      const outside = max + ease;
      const center = (inside + outside) / 2;
      const width = (outside - inside) / 2;
      const bridge = MathUtils.smoothstep(y, .74, .917) * .47;
      const frontCap = Math.min(Math.max(front, .070), .090);
      const row = Array.from({ length: sides }, (_, i) => {
        const angle = i * 2 * Math.PI / sides;
        const lateral = Math.sin(angle);
        const facing = Math.cos(angle);
        const [seamX, seamZ] = hipPoint(crotch, angle);
        const x = MathUtils.lerp(center + width * lateral, Math.max(0, seamX), bridge);
        const z = MathUtils.lerp(
          (frontCap + back) / 2 + ((frontCap - back) / 2 + ease + thighDepth) *
            Math.sign(facing) * Math.abs(facing) ** .9,
          Math.min(seamZ, .092), bridge * .75);
        return vertex(side * x, y, z, facing);
      });
      if (lower) connect(lower, row, side < 0);
      lower = row;
    }
    const outer = Array.from({ length: halfSides + 1 }, (_, i) => hip[side > 0 ? i : (sides - i) % sides]);
    const joined = outer.concat(inner);
    const thigh = lower;
    for (const amount of [.2, .4, .6, .8]) {
      const row = joined.map((to, i) => {
        const from = thigh[i] * 3, target = to * 3;
        const shape = MathUtils.smoothstep(amount, -.15, 1);
        return vertex(MathUtils.lerp(positions[from], positions[target], shape),
          MathUtils.lerp(positions[from + 1], positions[target + 1], amount),
          MathUtils.lerp(positions[from + 2], positions[target + 2], shape),
          Math.cos(i * 2 * Math.PI / sides));
      });
      connect(lower, row, side < 0);
      lower = row;
    }
    connect(lower, joined, side < 0);
  }

  let lower = hip;
  for (const y of [.95, .98, 1.01, 1.04, 1.07, 1.095, waist]) {
    const row = Array.from({ length: sides }, (_, i) => {
      const angle = i * 2 * Math.PI / sides;
      const [x, z] = hipPoint(y, angle);
      return vertex(x, y, z, Math.cos(angle));
    });
    connect(lower, row);
    lower = row;
  }

  // Soft front ceiling — cover the body, but cut cubic/seam spikes past a fitted silhouette.
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (y < .55 || y > 1.12) continue;
    const band = MathUtils.smoothstep(y, .58, .72) * (1 - MathUtils.smoothstep(y, 1.05, 1.12));
    const limit = MathUtils.lerp(.078, .094, MathUtils.smoothstep(y, .70, .95));
    if (band > 0 && z > limit) positions[i + 2] = MathUtils.lerp(z, limit, band * .85);
  }

  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('uv', new Float32BufferAttribute(uv, 2))
    .setAttribute('fabricFacing', new Float32BufferAttribute(fabricFacing, 1))
    .setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
