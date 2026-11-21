import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createGroundCoverage } from '../forest-environment.js';
import { createForestTerrain } from '../forest-terrain.js';
import * as physics from '../physics.js';

const map = JSON.parse(await readFile(new URL('../assets/world/world3d.json', import.meta.url), 'utf8'));
const terrain = createForestTerrain(map, createGroundCoverage(map));

test('player capsule keeps contact with Hawkins terrain', async t => {
  await physics.init({ start: { x: -10, y: 0, z: -34 }, terrain });

  await t.test('walking stays above flat roads and forest slopes', () => {
    const starts = [[-10, -34], [-265.66, -105.82], [154, -6], [141, -8]];
    const headings = [[1, 0], [-1, 0], [0, 1], [0, -1], [Math.SQRT1_2, Math.SQRT1_2]];
    for (const dt of [1 / 60, 0.05]) {
      for (const [x, z] of starts) {
        for (const [dx, dz] of headings) {
          physics.setPlayerPosition(x, terrain.heightAt(x, z), z);
          let verticalSpeed = 0;
          let result;
          for (let frame = 0; frame < 140; frame++) {
            verticalSpeed -= 24 * dt;
            result = physics.moveCharacter({ x: dx * 5.2 * dt, y: verticalSpeed * dt, z: dz * 5.2 * dt });
            const floor = terrain.heightAt(result.x, result.z);
            assert.ok(result.feetY >= floor - 0.001, `feet below ground at ${result.x}, ${result.z}`);
            if (result.grounded && verticalSpeed < 0) verticalSpeed = 0;
          }
          assert.ok(Math.hypot(result.x - x, result.z - z) > 5, 'capsule should keep moving');
        }
      }
    }
  });

  await t.test('jump leaves the ground and lands above the woodland surface', () => {
    const x = -142, z = -86, floor = terrain.heightAt(x, z);
    physics.setPlayerPosition(x, floor - 0.5, z);
    let verticalSpeed = 7.4;
    let highest = floor;
    let result;
    const dt = 1 / 60;
    for (let frame = 0; frame < 90; frame++) {
      verticalSpeed -= 24 * dt;
      result = physics.moveCharacter({ x: 0, y: verticalSpeed * dt, z: 0 });
      assert.ok(result.feetY >= floor - 0.001);
      if (frame === 0) assert.equal(result.grounded, false);
      highest = Math.max(highest, result.feetY);
      if (result.grounded) break;
    }
    assert.ok(highest - floor > 0.8);
    assert.equal(result.grounded, true);
    assert.ok(result.feetY - floor < 0.08);
  });

  await t.test('solid walls still stop the capsule and the map edge still has ground', () => {
    physics.addStaticBox(-10, 0, -34, -9, 3, -32);
    physics.setPlayerPosition(-11.5, 0, -33);
    let result;
    for (let frame = 0; frame < 60; frame++) {
      result = physics.moveCharacter({ x: 0.1, y: -0.01, z: 0 });
    }
    assert.ok(result.x > -11.45 && result.x <= -10 - physics.P_RADIUS + 0.001);

    physics.setPlayerPosition(map.worldW / 2 - 1, 0, 0);
    for (let frame = 0; frame < 40; frame++) {
      result = physics.moveCharacter({ x: 0.1, y: -0.01, z: 0 });
    }
    assert.ok(result.x > map.worldW / 2);
    assert.ok(result.feetY >= 0 && result.feetY < 0.08);
  });
});
