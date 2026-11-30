import { test } from 'node:test';
import assert from 'node:assert/strict';
import { framing } from '../src/scene/camera-presets.js';

test('full framing covers the avatar and mid framing targets higher', () => {
  const full = framing(0, 2, 'full', 35, 1.5);
  const mid = framing(0, 2, 'mid', 35, 1.5);
  assert.equal(full.targetY, 1);
  assert.ok(mid.targetY > full.targetY);
  assert.ok(mid.distance < full.distance);
  assert.ok(framing(0, 2, 'detail', 35, 1.5).distance < mid.distance);
  assert.ok(framing(0, 2, 'full', 35, 0.35).distance > full.distance);
});
