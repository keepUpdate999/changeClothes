import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { createTorsoGeometry, fitTorsoGeometry } from '../src/avatar/fitting-body.js';
import { createTrouserGeometry } from '../src/avatar/fitted-trousers.js';
import { createGarmentShell, shellSides, sleeveOpening } from '../src/avatar/garment-geometry.js';

test('jacket cuffs and collar are open with no boundary edges at the stitched sleeve roots', () => {
  const sections = [
    [1.06,.104,-.043,.104],
    [sleeveOpening.bottom,.107,-.083,.131],
    [1.28,.116,-.090,.131],
    [1.32,.112,-.091,.091],
    [1.36,.100,-.085,.044],
    [sleeveOpening.top,.072,-.079,.031],
    [1.404,.048,-.067,.024],
  ];
  const arms = [-1, 1].map(side => ({
    side,
    ease: 1.1,
    joints: [[.123,1.362,-.024], [.250,1.227,-.024], [.344,1.118,-.024]]
      .map(([x, y, z]) => new Vector3(side * x, y, z)),
  }));
  const jacket = createGarmentShell(sections, { arms });
  const edges = new Map();
  const indices = jacket.index.array;
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j], b = indices[i + (j + 1) % 3];
      const key = a < b ? a + '/' + b : b + '/' + a;
      const edge = edges.get(key) || { count: 0, direction: 0 };
      edge.count++;
      edge.direction += a < b ? 1 : -1;
      edges.set(key, edge);
    }
  }
  const cuffSides = 2 * (4 + 12);
  let boundaries = 0;
  for (const edge of edges.values()) {
    if (edge.count === 1) boundaries++;
    else assert.deepEqual(edge, { count: 2, direction: 0 });
  }
  assert.equal(boundaries, 2 * shellSides + 2 * cuffSides);
});

test('fitting the waist preserves the original shoulder and armpit vertices', () => {
  const source = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    .14, 1.08, .07,
    .08, 1.38, -.02,
    .12, 1.29, .005,
  ], 3));
  source.computeVertexNormals();
  const fitted = fitTorsoGeometry(source).getAttribute('position');
  const original = source.getAttribute('position');
  assert.ok(fitted.getX(0) < original.getX(0));
  assert.deepEqual(fitted.array.slice(3), original.array.slice(3));
});

test('trousers join both legs into one surface with only cuff and waist openings', () => {
  const trousers = createTrouserGeometry([0, .001, .003]);
  const indices = trousers.index.array;
  const positions = trousers.getAttribute('position');
  const edges = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j];
      const b = indices[i + (j + 1) % 3];
      const key = [Math.min(a, b), Math.max(a, b)].join('/');
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  const openings = new Map();
  for (const [edge, count] of edges) {
    assert.ok(count === 1 || count === 2);
    if (count === 2) continue;
    const [a, b] = edge.split('/').map(Number);
    assert.equal(positions.getY(a), positions.getY(b));
    const height = positions.getY(a).toFixed(3);
    openings.set(height, (openings.get(height) || 0) + 1);
  }
  assert.deepEqual(Object.fromEntries(openings), { '0.105': 96, '1.120': 48 });

  const outerThigh = Array.from({ length: positions.count }, (_, i) => i)
    .filter(i => Math.abs(positions.getY(i) - .87) < 1e-5)
    .map(i => positions.getX(i));
  assert.ok(Math.min(...outerThigh) < -.139 && Math.max(...outerThigh) > .139);
});

test('fitting torso is a closed mesh with normalized skin weights', () => {
  const torso = createTorsoGeometry({ hips: 2, chest: 9 });
  torso.computeBoundingBox();
  assert.ok(torso.boundingBox.min.y > .94);
  const indices = torso.index.array;
  const edgeUse = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3);
    for (let j = 0; j < triangle.length; j++) {
      const a = triangle[j];
      const b = triangle[(j + 1) % triangle.length];
      const key = [Math.min(a, b), Math.max(a, b)].join('/');
      edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
    }
  }
  assert.ok(edgeUse.size > 0);
  assert.ok([...edgeUse.values()].every(count => count === 2));

  const weights = torso.getAttribute('skinWeight');
  for (let i = 0; i < weights.count; i++) {
    assert.ok(Math.abs(weights.getX(i) + weights.getY(i) - 1) < 1e-6);
  }
});
