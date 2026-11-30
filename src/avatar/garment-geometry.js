import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, MathUtils, Matrix4, Vector3 } from 'three';

export const shellSides = 48;
// Open above the bust band — a low armhole cuts the chest from the side and looks torn.
// Collar / armhole top — 1.388 was a tall turtleneck; keep enough height for a
// short stand collar while front scoop opens the throat.
export const sleeveOpening = { bottom: 1.302, top: 1.370 };

function surfaceProjection(triangles) {
  const cells = new Map();
  const cell = coordinate => Math.floor(coordinate * 64);
  for (const [a, b, c] of triangles) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-10) continue;
    const firstX = cell(Math.min(a[0], b[0], c[0]));
    const lastX = cell(Math.max(a[0], b[0], c[0]));
    const firstY = cell(Math.min(a[1], b[1], c[1]));
    const lastY = cell(Math.max(a[1], b[1], c[1]));
    const triangle = { a, b, c, area };
    for (let x = firstX; x <= lastX; x++) {
      for (let y = firstY; y <= lastY; y++) {
        const key = x * 512 + y;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(triangle);
      }
    }
  }
  return (x, y, side = 1) => {
    let depth = -Infinity;
    for (const { a, b, c, area } of cells.get(cell(x) * 512 + cell(y)) || []) {
      const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
      const v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
      depth = Math.max(depth, side * (a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])));
    }
    return depth * side;
  };
}

export function createShoulderFit(skin, space) {
  const transform = new Matrix4().copy(space.matrixWorld).invert().multiply(skin.matrixWorld);
  const vertexCount = skin.geometry.getAttribute('position').count;
  const vertices = Array.from({ length: vertexCount }, (_, i) =>
    skin.getVertexPosition(i, new Vector3()).applyMatrix4(transform));
  const indices = skin.geometry.getIndex();
  const cornerCount = indices?.count ?? vertexCount;
  const triangles = [];
  for (let i = 0; i < cornerCount; i += 3) {
    const face = [i, i + 1, i + 2].map(corner => vertices[indices?.getX(corner) ?? corner]);
    if (face.every(point => point.y < 1.198 || Math.abs(point.x) > .28)) continue;
    triangles.push(face);
  }
  const depth = surfaceProjection(triangles.map(face => face.map(({ x, y, z }) => [x, y, z])));
  const top = surfaceProjection(triangles.map(face => face.map(({ x, y, z }) => [x, z, y])));

  return (geometry, { sleeves = true } = {}) => {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const clearance = .006;
    const outerNeck = geometry.userData.neckStart;
    const innerNeck = outerNeck + shellSides;
    for (let i = 0; i < positions.count; i++) {
      if (i >= innerNeck && i < innerNeck + shellSides) continue;
      const x = positions.getX(i), lateral = Math.abs(x);
      let y = positions.getY(i), z = positions.getZ(i);
      const originalY = y, originalZ = z;
      if (y < 1.20 || lateral > .265) continue;
      // Top-surface follow only on the outer shoulder — never climb the bust shelf.
      if (sleeves && lateral > .12 && y >= 1.32 && normals.getY(i) > .015) {
        const upper = top(x, z);
        if (upper > y - clearance && upper - y < .055) y = upper + clearance;
      }
      const front = normals.getZ(i);
      // Never pull the front of the torso onto skin — breast depth shelves every top.
      const chestBand = y >= 1.14 && y <= 1.36;
      const allowFront = sleeves && front > .065 && !chestBand && lateral > .13;
      if (front < -.065 || allowFront) {
        const side = Math.sign(front);
        const outside = depth(x, y, side);
        const excess = side * (outside - z);
        if (excess > -clearance && excess < .075) z = outside + side * clearance;
      }
      positions.setXYZ(i, x, y, z);
      if (i >= outerNeck && i < innerNeck) {
        const lining = i + shellSides;
        positions.setY(lining, positions.getY(lining) + y - originalY);
        positions.setZ(lining, positions.getZ(lining) + z - originalZ);
      }
    }
    geometry.computeVertexNormals();
  };
}

export function createGarmentShell(sections, {
  u = [0, 1], neckline = 0, folds = .0015, drape = false, ease = .004,
  thickness = .0018, flatten = 1, armhole = 0, backEase = 0, arms = [],
} = {}) {
  const positions = [], uv = [], fabricFacing = [], indices = [];
  const rows = [];
  const bottom = sections[0][0];
  const top = sections.at(-1)[0];

  function vertex(point, texCoord, front) {
    const index = positions.length / 3;
    positions.push(point.x, point.y, point.z);
    uv.push(...texCoord);
    fabricFacing.push(front);
    return index;
  }

  function position(index) {
    return new Vector3().fromArray(positions, index * 3);
  }

  function join(lower, upper, flip = false) {
    for (let i = 0; i < lower.length; i++) {
      const next = (i + 1) % lower.length;
      const a = lower[i], b = lower[next], c = upper[next], d = upper[i];
      if (flip) indices.push(a, c, b, a, d, c);
      else indices.push(a, b, c, a, c, d);
    }
  }

  // Drop near-duplicate heights so adjacent rings never collapse into a tear seam.
  const unique = [];
  for (const section of sections) {
    if (unique.length && Math.abs(section[0] - unique.at(-1)[0]) < .004) {
      unique[unique.length - 1] = section;
      continue;
    }
    unique.push(section);
  }
  const firstOpen = unique.findIndex(([y]) => y === sleeveOpening.bottom);
  const lastOpen = unique.findIndex(([y]) => y === sleeveOpening.top);
  unique.forEach(([y, width, back, front], row) => {
    const halfWidth = width + ease + thickness;
    const halfBack = back - ease * .45 - thickness - backEase * MathUtils.smoothstep(y, 1.215, 1.282);
    const halfFront = front + ease * .45 + thickness;
    const middle = (halfFront + halfBack) / 2;
    const progress = (y - bottom) / Math.max(1e-6, top - bottom);
    const ring = [];
    for (let i = 0; i < shellSides; i++) {
      const angle = i / shellSides * Math.PI * 2;
      const lateral = Math.sin(angle);
      const facing = Math.cos(angle);
      const depth = Math.sign(facing) * Math.abs(facing) ** flatten;
      const pleat = drape ? .004 * (1 - progress) ** 2 * Math.cos(angle * 7 + y * 5)
        : row < unique.length - 1 ? Math.cos(angle * 12) * folds : 0;
      const scoop = (neckline * Math.max(0, depth) ** 4 + armhole * Math.abs(lateral) ** 4 +
        (drape ? .045 * Math.max(0, -depth) ** 2 : 0)) * MathUtils.smoothstep(y, top - .10, top);
      const hem = drape ? .011 * (1 - progress) ** 8 * Math.cos(angle * 5 + .6) : 0;
      const point = new Vector3(lateral * (halfWidth + pleat), y - scoop + hem,
        middle + depth * ((halfFront - halfBack) / 2 + pleat));
      const projection = [MathUtils.lerp(u[0], u[1], lateral * .46 + .5), progress];
      ring.push(vertex(point, projection, facing));
    }
    rows.push(ring);
    if (!row) return;
    const lower = rows[row - 1];
    for (let i = 0; i < shellSides; i++) {
      const withinArmhole = (i >= 6 && i < 18) || (i >= 30 && i < 42);
      if (arms.length && firstOpen >= 0 && row > firstOpen && row <= lastOpen && withinArmhole) continue;
      const next = (i + 1) % shellSides;
      indices.push(lower[i], lower[next], ring[next], lower[i], ring[next], ring[i]);
    }
  });

  const neck = rows.at(-1);
  const centerZ = (sections.at(-1)[2] - backEase + sections.at(-1)[3]) / 2;
  // Thin lining rim only — a stronger lerp made a triangular fake collar flap.
  const innerNeck = neck.map(index => {
    const point = position(index);
    point.lerp(new Vector3(0, point.y - .008, centerZ), .025);
    return vertex(point, uv.slice(index * 2, index * 2 + 2), -1);
  });
  join(neck, innerNeck);

  for (const { side, joints: [shoulder, elbow, wrist], ease: sleeveEase } of arms) {
    const front = side > 0 ? 6 : 42;
    const back = side > 0 ? 18 : 30;
    const rise = lastOpen - firstOpen;
    const width = Math.abs(back - front);
    const rim = [], angles = [];
    function point(row, column, quarter, fraction) {
      rim.push(rows[row][column]);
      angles.push((quarter - .5 + fraction) * Math.PI / 2);
    }
    for (let i = 0; i < rise; i++) point(firstOpen + i, front, 0, i / rise);
    for (let i = 0; i < width; i++) point(lastOpen, front + side * i, 1, i / width);
    for (let i = 0; i < rise; i++) point(lastOpen - i, back, 2, i / rise);
    for (let i = 0; i < width; i++) point(firstOpen, back - side * i, 3, i / width);

    const upperArm = elbow.clone().sub(shoulder).normalize();
    const forearm = wrist.clone().sub(elbow).normalize();
    // Wider near the deltoid so posed arms do not poke through the sleeve.
    const sleeveRows = [
      [shoulder.clone().addScaledVector(upperArm, .048), .050, .048],
      [shoulder.clone().lerp(elbow, .55), .038, .036],
      [elbow, .030, .029],
      [elbow.clone().lerp(wrist, .52), .024, .025],
      [wrist.clone().addScaledVector(forearm, .004), .020, .022],
    ];
    const centerline = new CatmullRomCurve3(sleeveRows.map(([center]) => center), false, 'catmullrom');
    const shape = new CatmullRomCurve3(sleeveRows.map(([, height, depth]) =>
      new Vector3(height, depth, 0)), false, 'catmullrom');
    const depthAxis = new Vector3(0, 0, 1);
    let lower = rim;
    for (let row = 0; row <= 20; row++) {
      const progress = row / 20;
      const center = centerline.getPoint(progress);
      const tangent = centerline.getTangent(progress);
      const up = depthAxis.clone().cross(tangent).normalize().multiplyScalar(side);
      const forward = tangent.clone().cross(up).multiplyScalar(side);
      const radius = shape.getPoint(progress).multiplyScalar(sleeveEase);
      const ring = angles.map(angle => {
        const vertical = Math.sin(angle);
        const pos = center.clone().addScaledVector(up, radius.x * vertical)
          .addScaledVector(forward, radius.y * Math.cos(angle));
        return vertex(pos, [.5 + vertical * .34, 1 - progress], -1);
      });
      if (row === 0) {
        for (const t of [.14, .28, .42, .56, .70, .84]) {
          const blend = rim.map((index, i) => {
            const to = ring[i];
            const texCoord = [
              MathUtils.lerp(uv[index * 2], uv[to * 2], t),
              MathUtils.lerp(uv[index * 2 + 1], uv[to * 2 + 1], t),
            ];
            return vertex(position(index).lerp(position(to), t), texCoord,
              MathUtils.lerp(fabricFacing[index], -1, t));
          });
          join(lower, blend, side > 0);
          lower = blend;
        }
      }
      join(lower, ring, side > 0);
      lower = ring;
    }

    const cuff = centerline.getPoint(1);
    const folded = lower.map(index => vertex(position(index).lerp(cuff, .16)
      .addScaledVector(forearm, -.001), uv.slice(index * 2, index * 2 + 2), -1));
    join(lower, folded, side > 0);
  }

  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('uv', new Float32BufferAttribute(uv, 2))
    .setAttribute('fabricFacing', new Float32BufferAttribute(fabricFacing, 1))
    .setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.neckStart = neck[0];
  return geometry;
}
